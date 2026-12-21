/* Page Builder browser UI. Pointer events support both click-click and drag drawing. */
(function () {
 'use strict';
 const C=window.PageBuilderCore, $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
 if(!C) { $('bootError').textContent='Could not load core.js. Use the single-file HTML or keep the source files together.'; return; }
 const canvas=$('canvas'), STORE='draftsight-page-builder-v6';
 // Canvas colors (Nyle theme). Drawing ink itself comes from C.ink() / CAD colors.
 const THEME={select:'#1d5fae',selectFill:'#1d5fae18',grid:'#dcdee1',gridMajor:'#c3c6cb',gridDot:'#b4b8be',
  page:'#a6a8ad',pageActive:'#1d5fae',pageShadow:'#11121418',frame:'#55585d',label:'#4a4b50',tbOutline:'#a6a8ad',cut:'#cc2128'};
 let bundledDefaultLibrary=C.clone(window.PageBuilderDefaultLibrary||{format:'PageBuilderPartsLibrary',version:1,parts:[]});
 let project=C.newProject(), selectedPageId=project.pages[0].id;
 let mode='model',tool='select',selection=null,pending=null,pointer=null,moving=null,spaceDown=false,transformMode='resize';
 // Break tool: breaking = first point picked {target,entityId,q}; breakHover = what the mouse is over.
 let breaking=null,breakHover=null;
 // Polyline tool: poly = {target, points, cursor} while placing corners.
 // Eraser: eraseDrag = {target, ids} while the button is held; eraseHover = shape under the mouse.
 let poly=null,eraseDrag=null,eraseHover=null;
 let camera={x:-15,y:-230,w:310,h:240}, undo=[],redo=[],timer=null,backupTimer=null;
 let grid=true,snap=true,step=1,restored=false,viewInitialized=false,gridStyle='lines',showHiddenLayers=false;
 // Object snap: lock onto ends, middles, centers and quadrants of existing shapes (F3 toggles).
 let osnap=true,snapIndex=null,snapHint=null;
 let placing=null,boxSelection=null,resizing=null,rotating=null,lastLegendId=null,lastInspectorKey='';
 const measureCanvas=document.createElement('canvas'),measure=measureCanvas.getContext('2d');
 try { const saved=localStorage.getItem(STORE)||localStorage.getItem('draftsight-page-builder-v5')||localStorage.getItem('draftsight-page-builder-v4')||localStorage.getItem('draftsight-page-builder-v3')||localStorage.getItem('draftsight-page-builder-v3-import-beta')||localStorage.getItem('draftsight-page-builder-v2'); if(saved){project=C.validateProject(JSON.parse(saved));selectedPageId=project.pages[0].id;restored=true;} } catch (_) { /* Browser storage is optional, including for file:// usage. */ }
 syncEditorState();
 const page=()=>project.pages.find(p=>p.id===selectedPageId)||project.pages[0];
 const pageIndex=()=>project.pages.indexOf(page());
 const libraryItems=()=>C.mergedLibrary(project);
 const customPartById=id=>(project.customLibrary||[]).find(d=>d.id===id);
 const defaultPartById=id=>C.defaultLibrary().find(d=>d.id===id);
 // --- Part designer -----------------------------------------------------------------
 // Edits a draft of the official library (parts-library.json). The draft sits on
 // project.partDesigner so undo covers it, is kept in its own browser key, is never written
 // into project files, and survives New / Open project. Part geometry is shown offset by
 // PART_PAD so there is room around it; the offset is removed again on download, so
 // untouched parts keep their exact coordinates.
 const DESIGNER_STORE='page-builder-part-designer',PART_PAD=20;
 const partFields=d=>({id:d.id,name:d.name,prefix:d.prefix,abbreviation:d.abbreviation,description:d.description});
 // validateLibrary gives shapes new ids; put the original ids back (same order) so a
 // downloaded library only differs from the old file where parts really changed.
 function keepIds(valid,src){if(Array.isArray(src)&&src.length===valid.length)valid.forEach((e,i)=>{const id=src[i]&&src[i].id;if(typeof id==='string'&&id)e.id=id.slice(0,80);});return valid;}
 function newPartId(){const used=new Set(designer().parts.map(p=>p.id));let id;do{id='part-'+Math.random().toString(36).slice(2,8);}while(used.has(id));return id;}
 function freshDesigner(){
   const raw=((window.PageBuilderDefaultLibrary||{}).parts)||[];
   const parts=C.defaultLibrary().map((d,i)=>({...partFields(d),geometry:keepIds(d.geometry,raw[i]&&raw[i].geometry).map(e=>C.moved(e,PART_PAD,PART_PAD))}));
   return {parts,current:parts.length?parts[0].id:null,downloadedKey:null};
 }
 function designer(){if(!project.partDesigner)project.partDesigner=freshDesigner();return project.partDesigner;}
 function designerPart(){const d=designer();return d.parts.find(p=>p.id===d.current)||null;}
 function partTarget(){
   const part=designerPart();if(!part)return null;
   const b=part.geometry.length?C.unionBounds(part.geometry.map(e=>entityBounds(e))):{x:0,y:0,w:0,h:0};
   return {scope:'part',id:part.id,ox:0,width:Math.max(100,b.x+b.w+PART_PAD),height:Math.max(70,b.y+b.h+PART_PAD)};
 }
 // Library parts hold plain shapes only: groups, placed parts and legends are flattened.
 function flatPrimitives(list){return list.flatMap(e=>['group','symbol','legend'].includes(e.type)?C.expandEntity(e,project,pageIndex()):[e]);}
 // Library as it would be published: designer offset removed, validated.
 function designerLibraryParts(){
   const ids=new Set();
   return designer().parts.map(p=>{
     if(!C.text(p.name).trim())throw Error('Every part needs a name.');
     if(!p.geometry.length)throw Error('"'+p.name+'" has no shapes yet. Draw it or delete it.');
     if(ids.has(p.id))throw Error('Two parts share the id "'+p.id+'".');ids.add(p.id);
     const flat=flatPrimitives(p.geometry),v=C.validateLibrary([{...partFields(p),geometry:flat.map(e=>C.moved(e,-PART_PAD,-PART_PAD))}])[0];
     keepIds(v.geometry,flat);return {...v,builtin:true};
   });
 }
 // Comparable fingerprint of a parts list (primitive ids ignored).
 function libraryKey(parts){return JSON.stringify(parts.map(p=>({...partFields(p),geometry:p.geometry.map(({id,...rest})=>rest)})));}
 try{const saved=JSON.parse(localStorage.getItem(DESIGNER_STORE)||'null');
   if(saved&&Array.isArray(saved.parts)){
     // Validate part by part: a new part may still be empty or unnamed while being drawn.
     const parts=saved.parts.slice(0,500).map(d=>{try{
       if(!Array.isArray(d.geometry)||!d.geometry.length||!C.text(d.name).trim())return {...partFields({...d,id:C.text(d.id)||C.uid(),name:C.text(d.name),prefix:C.text(d.prefix),abbreviation:C.text(d.abbreviation),description:C.text(d.description)}),geometry:flatPrimitives(d.geometry||[]).map(C.validatePrimitive)};
       const flat=flatPrimitives(d.geometry),v=C.validateLibrary([{...d,geometry:flat}])[0];return {...partFields(v),geometry:keepIds(v.geometry,flat)};
     }catch(_){return null;}}).filter(Boolean);
     project.partDesigner={parts,current:parts.some(p=>p.id===saved.current)?saved.current:(parts[0]||{}).id||null,downloadedKey:saved.downloadedKey||null};}
 }catch(_){/* No saved draft, or storage unavailable. */}
 function partUsesInstanceFields(e){return !!(e&&e.type==='symbol'&&(e.geometry||[]).some(q=>q.type==='text'&&/\[\[(REF|VALUE)\]\]/.test(q.text||'')));}
 function el(name,attrs={},value) {
  const node=document.createElementNS(NS,name);Object.entries(attrs).forEach(([k,v])=>node.setAttribute(k,String(v)));if(value!==undefined)node.textContent=value;return node;
 }
 function toast(msg,error=false) {
  clearTimeout(timer);$('toast').textContent=msg;$('toast').classList.toggle('error',error);$('toast').hidden=false;
  timer=setTimeout(()=>$('toast').hidden=true,error?9000:4500);
 }
 function backup() {
  clearTimeout(backupTimer);backupTimer=setTimeout(()=>{
   try {localStorage.setItem(STORE,JSON.stringify(project));$('saveStatus').textContent='Browser backup saved';
     if(project.partDesigner)localStorage.setItem(DESIGNER_STORE,JSON.stringify(project.partDesigner));}
   catch(_){$('saveStatus').textContent='Use Save project to keep your work';}
  },180);
 }
 function change(fn,fitAfter=false) {
  const before=JSON.stringify(project);
  try {fn();} catch(e){project=JSON.parse(before);toast(e.message,true);render();return false;}
  if(before!==JSON.stringify(project)){undo.push(before);if(undo.length>80)undo.shift();redo=[];backup();}
  if(fitAfter)fit(false);render();return true;
 }
 function history(direction) {
  const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;
  if(!from.length)return;
  // View settings (grid, snap, object snap...) are not part of undo: keep the current ones.
  const editor=project.editor;to.push(JSON.stringify(project));project=JSON.parse(from.pop());if(editor)project.editor=editor;
  if(!project.pages.some(p=>p.id===selectedPageId))selectedPageId=project.pages[0].id;
  selection=null;pending=null;moving=null;pointer=null;placing=null;resizing=null;rotating=null;boxSelection=null;transformMode='resize';syncEditorState();backup();fit(false);render();
 }
 function setInput(id,val){const n=$(id);if(document.activeElement!==n)n.value=val;}
 function snapValue(n){return C.num(snap?Math.round(n/step)*step:n);}
 // Snap points of every shape on a page (parts and groups expanded), bucketed into cells one
 // snap radius wide. Rebuilt when the page, the excluded shapes or the zoom changes, and
 // dropped after every edit (renderUI), so drags reuse it.
 const DRAW_TOOLS=['line','rect','circle','polyline'];
 function snapTol(){return pixelSize()*10;}
 function snapLookup(target,q,exclude){
   if(!osnap)return null;
   const ex=exclude||new Set(),cell=snapTol(),key=target.scope+'|'+target.id+'|'+[...ex].sort().join(',')+'|'+cell;
   if(!snapIndex||snapIndex.key!==key){
     const buckets=new Map(),idx=indexFor(target);
     for(const e of listFor(target)){
       if(ex.has(e.id))continue;
       if(!showHiddenLayers&&!['group','symbol','legend'].includes(e.type)&&C.entityHidden(project,e))continue;
       for(const part of C.expandEntity(e,project,idx))for(const p of C.snapPoints(part)){
         const k=Math.floor(p.x/cell)+','+Math.floor(p.y/cell);let b=buckets.get(k);if(!b)buckets.set(k,b=[]);b.push(p);
       }
     }
     snapIndex={key,buckets};
   }
   const cx=Math.floor(q.x/cell),cy=Math.floor(q.y/cell),rank={end:0,center:1,quadrant:2,mid:3};
   let best=null,bestScore=Infinity;
   for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const p of snapIndex.buckets.get((cx+i)+','+(cy+j))||[]){
     const d=Math.hypot(p.x-q.x,p.y-q.y);if(d>cell)continue;
     const score=d+rank[p.kind]*cell*.15;if(score<bestScore){bestScore=score;best=p;}
   }
   return best;
 }
 // Point for drawing: object snap first, then the grid. Sets snapHint for the marker.
 function pickPoint(target,world,exclude,clamp=true){
   const s=snapLookup(target,{x:world.x-target.ox,y:world.y},exclude);
   if(s){snapHint={...s,ox:target.ox};return {x:C.num(s.x),y:C.num(s.y)};}
   snapHint=null;return localPoint(target,world,clamp);
 }
 function drawSnapOverlay(parent){
   const s=snapHint;if(!s)return;
   if(!(pending||poly||(moving&&pointer)||(resizing&&pointer)||DRAW_TOOLS.includes(tool)))return;
   const x=s.ox+s.x,y=-s.y,r=pixelSize()*6,st={fill:'#fff','fill-opacity':.6,stroke:THEME.select,'stroke-width':pixelSize()*2,'pointer-events':'none'};
   if(s.kind==='end')parent.appendChild(el('rect',{x:x-r,y:y-r,width:2*r,height:2*r,...st}));
   else if(s.kind==='center')parent.appendChild(el('circle',{cx:x,cy:y,r,...st}));
   else if(s.kind==='mid')parent.appendChild(el('path',{d:`M ${x-r} ${y+r*.8} L ${x+r} ${y+r*.8} L ${x} ${y-r} Z`,...st}));
   else parent.appendChild(el('path',{d:`M ${x} ${y-r} L ${x+r} ${y} L ${x} ${y+r} L ${x-r} ${y} Z`,...st}));
   parent.appendChild(el('text',{x:x+r*1.5,y:y-r*1.3,'font-size':pixelSize()*11,'font-family':'system-ui','font-weight':600,fill:THEME.select,'pointer-events':'none'},{end:'End',mid:'Mid',center:'Center',quadrant:'Quadrant'}[s.kind]));
 }
 function localPoint(target,world,clamp=true){
  let x=snapValue(world.x-target.ox),y=snapValue(world.y);
  if(clamp){x=Math.max(0,Math.min(target.width,x));y=Math.max(0,Math.min(target.height,y));}
  return {x:C.num(x),y:C.num(y)};
 }
 function targetAt(world) {
  if(mode==='part'){const t=partTarget();return t&&world.x>=0&&world.x<=t.width&&world.y>=0&&world.y<=t.height?t:null;}
  if(mode==='title')return world.x>=0&&world.x<=project.titleBlock.width&&world.y>=0&&world.y<=project.titleBlock.height?
   {scope:'title',id:null,ox:0,width:project.titleBlock.width,height:project.titleBlock.height}:null;
  const pages=mode==='sheet'?[page()]:project.pages;
  for(const p of pages) {
   const i=project.pages.indexOf(p),ox=mode==='model'?C.origin(project,i).x:0;
   if(world.x>=ox&&world.x<=ox+project.paper.width&&world.y>=0&&world.y<=project.paper.height)
    return {scope:'page',id:p.id,ox,width:project.paper.width,height:project.paper.height};
  }
  return null;
 }
 function listFor(s){if(s.scope==='part'){const part=designer().parts.find(p=>p.id===s.id);return part?part.geometry:[];}return s.scope==='title'?project.titleBlock.entities:(project.pages.find(p=>p.id===s.id)||page()).entities;}
 function selectedEntity(){return selection?listFor(selection).find(e=>e.id===selection.entityId):null;}
 function bounds() {
   if(mode==='part'){const t=partTarget();return t?{x:0,y:0,w:t.width,h:t.height}:{x:0,y:0,w:100,h:70};}
   if(mode==='title')return C.unionBounds([{x:0,y:0,w:project.titleBlock.width,h:project.titleBlock.height},...project.titleBlock.entities.map(entityBounds)]);
   const pages=mode==='sheet'?[page()]:project.pages,boxes=[];
   for(const p of pages){const pi=project.pages.indexOf(p),ox=mode==='model'?C.origin(project,pi).x:0;
     boxes.push({x:ox,y:0,w:project.paper.width,h:project.paper.height});
     for(const e of p.entities){
       const primitives=C.expandEntity(e,project,pi).filter(q=>showHiddenLayers||!C.entityHidden(project,q));
       if(primitives.length){const b=C.unionBounds(primitives.map(entityBounds));boxes.push({...b,x:b.x+ox});}
     }
   }return C.unionBounds(boxes);
 }
 function fit(draw=true) {
  const b=bounds(),r=canvas.getBoundingClientRect(),aspect=Math.max(0.25,r.width/Math.max(1,r.height));
  let w=b.w+Math.min(30,b.w*.12),h=b.h+Math.min(30,b.h*.25);
  if(w/h<aspect)w=h*aspect;else h=w/aspect;
  camera={x:b.x+b.w/2-w/2,y:-b.y-b.h/2-h/2,w,h};
  viewInitialized=true;
  if(draw)renderCanvas();
 }
 function zoom(factor,anchor=null) {
  const r=canvas.getBoundingClientRect(),a=anchor||{x:camera.x+camera.w/2,y:camera.y+camera.h/2};
  const newW=Math.max(10,Math.min(1e7,camera.w*factor)),f=newW/camera.w;
  camera={x:a.x-(a.x-camera.x)*f,y:a.y-(a.y-camera.y)*f,w:newW,h:camera.h*f};
  renderCanvas();
 }
 function toWorld(evt) {
  const p=canvas.createSVGPoint();p.x=evt.clientX;p.y=evt.clientY;
  const matrix=canvas.getScreenCTM();if(!matrix)return {x:0,y:0};
  const q=p.matrixTransform(matrix.inverse());return {x:q.x,y:-q.y};
 }
 // Canvas width in screen pixels, measured once per redraw. Measuring inside the
 // per-entity render loop forced a browser layout for every object (seconds at 5k objects).
 let canvasPx=0;
 function measureStage(){canvasPx=canvas.getBoundingClientRect().width;}
 function pixelSize(){if(!canvasPx)measureStage();return camera.w/Math.max(1,canvasPx);}
 function textWidth(e,value){measure.font='100px Arial';return measure.measureText(value===undefined?e.text:value).width*e.h*C.TEXT_EM/100;}
 function entityBounds(e) {
   if(e.type==='group')return C.unionBounds(e.entities.map(entityBounds));
   if(e.type==='symbol'||e.type==='legend')return C.unionBounds(C.expandEntity(e,project,pageIndex()).map(entityBounds));
   if(e.type!=='text')return C.rawBounds(e);
   const value=e.literal?e.text:C.vars(e.text,page(),pageIndex(),project.pages.length);
   const w=textWidth(e,value)*(e.widthFactor||1),left=e.halign===1?-w/2:e.halign===2?-w:0;
   const low=-(C.textYOffset(e)||e.h*.25),a=(e.angle||0)*Math.PI/180;
   return C.unionBounds([[left,low],[left+w,low],[left+w,low+e.h*1.2],[left,low+e.h*1.2]].map(([x,y])=>({x:e.x+x*Math.cos(a)-y*Math.sin(a),y:e.y+x*Math.sin(a)+y*Math.cos(a),w:0,h:0})));
 }
 function distanceToLine(p,e) {
  const dx=e.x2-e.x1,dy=e.y2-e.y1,denom=dx*dx+dy*dy;
  const t=denom?Math.max(0,Math.min(1,((p.x-e.x1)*dx+(p.y-e.y1)*dy)/denom)):0;
  return Math.hypot(p.x-e.x1-t*dx,p.y-e.y1-t*dy);
 }
 function hit(target,point) {
   const tol=pixelSize()*6;
   function touches(e){
     if(!showHiddenLayers&&!['group','symbol','legend'].includes(e.type)&&C.entityHidden(project,e))return false;
     const b=entityBounds(e);
     if(point.x<b.x-tol||point.x>b.x+b.w+tol||point.y<b.y-tol||point.y>b.y+b.h+tol)return false;
     if(e.type==='group')return e.entities.some(touches);
     if(e.type==='symbol'||e.type==='legend'||e.type==='text')return true;
     if(e.type==='line')return distanceToLine(point,e)<=tol;
     if(e.type==='rect')return Math.min(Math.abs(point.x-b.x),Math.abs(point.x-b.x-b.w),Math.abs(point.y-b.y),Math.abs(point.y-b.y-b.h))<=tol;
     if(e.type==='circle'||e.type==='arc'){
       if(Math.abs(Math.hypot(point.x-e.x,point.y-e.y)-e.r)>tol)return false;
       if(e.type==='circle')return true;
       const a=Math.atan2(point.y-e.y,point.x-e.x)*180/Math.PI,span=((e.end-e.start)%360+360)%360||360;
       return (a-e.start+720)%360<=span+1;
     }
     if(e.type==='path'||e.type==='fill'){
       const loops=e.type==='path'?[e.points]:e.loops;
       for(const l of loops)for(let j=0;j<l.length-((e.closed||e.type==='fill')?0:1);j++){
         const a=l[j],b=l[(j+1)%l.length];if(distanceToLine(point,{x1:a.x,y1:a.y,x2:b.x,y2:b.y})<=tol)return true;
       }
       if(e.type==='fill'){
         let inside=false;for(const l of loops)for(let j=0,k=l.length-1;j<l.length;k=j++)
           if((l[j].y>point.y)!==(l[k].y>point.y)&&point.x<(l[k].x-l[j].x)*(point.y-l[j].y)/(l[k].y-l[j].y)+l[j].x)inside=!inside;
         return inside;
       }
     }
     return false;
   }
   return listFor(target).slice().reverse().find(touches)||null;
 }
 function renderEntity(parent,e,ox=0,settings={}) {
  if(['group','symbol','legend'].includes(e.type)){
    C.expandEntity(e,project,settings.pageIndex??pageIndex()).forEach(q=>{
      const i=settings.pageIndex??pageIndex(),p=project.pages[i]||page();
      renderEntity(parent,q,ox,{...settings,resolved:q.type==='text'?(q.literal?q.text:C.vars(q.text,p,i,project.pages.length)):undefined});
    });return;
  }
  const hidden=C.entityHidden(project,e);if(hidden&&!showHiddenLayers)return;
  const color=settings.selected?THEME.select:settings.preview?THEME.select:(settings.color||C.ink(e));
  const normalStroke=Math.max(.3,pixelSize()*.85);
  const attrs={stroke:color,'stroke-width':settings.selected||settings.preview?Math.max(.3,pixelSize()*1.6):normalStroke,fill:'none','pointer-events':'none',opacity:hidden?.28:1};
  if(settings.preview||hidden)attrs['stroke-dasharray']=`${pixelSize()*5} ${pixelSize()*3}`;
  let node;
  if(e.type==='line')node=el('line',{...attrs,x1:e.x1+ox,y1:-e.y1,x2:e.x2+ox,y2:-e.y2});
  else if(e.type==='rect')node=el('rect',{...attrs,x:ox+Math.min(e.x1,e.x2),y:-Math.max(e.y1,e.y2),width:Math.abs(e.x2-e.x1),height:Math.abs(e.y2-e.y1)});
  else if(e.type==='circle')node=el('circle',{...attrs,cx:ox+e.x,cy:-e.y,r:e.r});
  else if(['arc','path','fill'].includes(e.type))node=el('path',{...attrs,d:C.shapePath(C.moved(e,ox,0)),fill:e.type==='fill'?color:'none','fill-rule':'evenodd','stroke-width':e.type==='fill'?0:attrs['stroke-width']});
  else node=el('text',{transform:`translate(${ox+e.x} ${-e.y}) rotate(${-C.finite(e.angle,0)}) scale(${C.finite(e.widthFactor,1)} 1)`,x:0,y:C.textYOffset(e),'text-anchor':e.halign===1?'middle':e.halign===2?'end':'start','font-size':e.h*C.TEXT_EM,'font-family':'Arial, sans-serif',fill:color,opacity:hidden?.28:1,'pointer-events':'none'},settings.resolved===undefined?e.text:settings.resolved);
  node.dataset.entityId=e.id;parent.appendChild(node);
 }
 function draftEntity(p) {
  let end={...p.end};const start=p.start;
  if(p.shift&&p.type==='line'){
   if(Math.abs(end.x-start.x)>Math.abs(end.y-start.y))end.y=start.y;else end.x=start.x;
  }
  if(p.shift&&p.type==='rect') {
   const size=Math.min(Math.max(Math.abs(end.x-start.x),Math.abs(end.y-start.y)),
    end.x>=start.x?p.target.width-start.x:start.x,end.y>=start.y?p.target.height-start.y:start.y);
   end.x=start.x+(end.x>=start.x?size:-size);end.y=start.y+(end.y>=start.y?size:-size);
  }
  if(p.type==='circle')return {id:'preview',type:'circle',x:start.x,y:start.y,r:C.num(Math.hypot(end.x-start.x,end.y-start.y))};
  return {id:'preview',type:p.type,x1:start.x,y1:start.y,x2:C.num(end.x),y2:C.num(end.y)};
 }
 // Panning only moves the view window. Everything drawn depends on the camera only
 // through pixelSize() (camera.w), which a pan never changes, so no rebuild is needed.
 function applyView(){canvas.setAttribute('viewBox',`${camera.x} ${camera.y} ${camera.w} ${camera.h}`);}
 function renderCanvas() {
  measureStage();
  applyView();
  canvas.dataset.tool=tool;canvas.dataset.panning=String(!!(pointer&&pointer.type==='pan'));
  canvas.replaceChildren();
  const defs=el('defs'),scene=el('g',{id:'drawing-scene'}),overlay=el('g',{id:'drawing-overlay'});
  canvas.append(defs,scene,overlay);
  function drawGrid(x,w,h,id){
   if(!grid)return;
   let pitch=step;while(pitch/pixelSize()<6)pitch*=5;
   const minor=el('pattern',{id,x,y:0,width:pitch,height:pitch,patternUnits:'userSpaceOnUse'});
   if(gridStyle==='dots')minor.appendChild(el('circle',{cx:0,cy:0,r:pixelSize()*.9,fill:THEME.gridDot}));
   else minor.appendChild(el('path',{d:`M ${pitch} 0 H 0 V ${pitch}`,fill:'none',stroke:THEME.grid,'stroke-width':pixelSize()*.7}));
   defs.appendChild(minor);
   const major=el('pattern',{id:id+'-major',x,y:0,width:pitch*5,height:pitch*5,patternUnits:'userSpaceOnUse'});
   major.appendChild(el('path',{d:`M ${pitch*5} 0 H 0 V ${pitch*5}`,fill:'none',stroke:THEME.gridMajor,'stroke-width':pixelSize()*.9}));defs.appendChild(major);
   scene.appendChild(el('rect',{x,y:-h,width:w,height:h,fill:`url(#${id})`,'pointer-events':'none','data-grid':'minor'}));
   if(gridStyle==='lines')scene.appendChild(el('rect',{x,y:-h,width:w,height:h,fill:`url(#${id}-major)`,'pointer-events':'none','data-grid':'major'}));
  }
  function showEditable(entities,target,ox) {
   entities.forEach(e=>{
    const selected=isSelected(e,target),displayed=selected?displayedEntity(e):e;
    const i=indexFor(target),p=target.scope==='title'?page():project.pages[i];
    const resolved=e.type==='text'?(e.literal?e.text:C.vars(e.text,p,i,project.pages.length)):undefined;
    const shown=target.scope==='title'&&e.type==='text'?C.fitTemplateText(displayed,resolved,project.titleBlock):displayed;
    renderEntity(scene,shown,ox,{selected,resolved,pageIndex:i});
   });
  }
  if(mode==='part') {
   const t=partTarget(),part=designerPart();
   if(t){
    scene.appendChild(el('rect',{x:0,y:-t.height,width:t.width,height:t.height,fill:'#fff',stroke:THEME.tbOutline,'stroke-width':pixelSize()}));
    drawGrid(0,t.width,t.height,'part-grid');showEditable(part.geometry,{scope:'part',id:part.id},0);
    if(part.geometry.length){
      // Insertion point: parts are placed by the lower-left corner of their outline.
      const b=C.unionBounds(part.geometry.map(e=>entityBounds(e))),s=pixelSize()*9,w=pixelSize()*1.5;
      scene.appendChild(el('path',{d:`M ${b.x-s} ${-b.y} H ${b.x+s} M ${b.x} ${-b.y-s} V ${-b.y+s}`,stroke:THEME.cut,'stroke-width':w,fill:'none','pointer-events':'none'}));
      scene.appendChild(el('text',{x:b.x+pixelSize()*4,y:-b.y+pixelSize()*14,'font-size':pixelSize()*10,fill:THEME.cut,'pointer-events':'none'},'Insertion point'));
    }
    scene.appendChild(el('text',{x:0,y:-t.height-pixelSize()*9,'font-size':pixelSize()*12,fill:THEME.label},'Part designer - '+(part.name||'unnamed part')+(part.geometry.length?'':' (empty: draw it here)')));
   }
  } else if(mode==='title') {
   const tb=project.titleBlock;
   scene.appendChild(el('rect',{x:0,y:-tb.height,width:tb.width,height:tb.height,fill:'#fff',stroke:THEME.tbOutline,'stroke-width':pixelSize()}));
   drawGrid(0,tb.width,tb.height,'template-grid');showEditable(tb.entities,{scope:'title',id:null},0);
   scene.appendChild(el('text',{x:0,y:-tb.height-pixelSize()*9,'font-size':pixelSize()*12,fill:THEME.label},'Shared title block template - lower-left origin; variables preview the selected page'));
  } else {
   const pages=mode==='sheet'?[page()]:project.pages;
   pages.forEach(p=>{
    const i=project.pages.indexOf(p),x=mode==='model'?C.origin(project,i).x:0,W=project.paper.width,H=project.paper.height,m=project.margin;
    scene.appendChild(el('rect',{x:x+pixelSize()*3,y:-H+pixelSize()*3,width:W,height:H,fill:THEME.pageShadow}));
    scene.appendChild(el('rect',{x,y:-H,width:W,height:H,fill:'#fff',stroke:p.id===selectedPageId?THEME.pageActive:THEME.page,'stroke-width':pixelSize()*(p.id===selectedPageId?1.5:1)}));
    drawGrid(x,W,H,'grid-'+i);
    if(p.frame!==false)renderEntity(scene,{id:'border-'+i,type:'rect',x1:m,y1:m,x2:W-m,y2:H-m},x,{color:THEME.frame});
    showEditable(p.entities,{scope:'page',id:p.id},x);
    if(project.titleBlock.enabled){
     const bx=x+W-m-project.titleBlock.width;
     project.titleBlock.entities.forEach(e=>{
      const resolved=e.type==='text'?(e.literal?e.text:C.vars(e.text,p,i,project.pages.length)):undefined;
      const fitted=e.type==='text'?C.fitTemplateText(e,resolved,project.titleBlock):e;
      renderEntity(scene,C.moved(fitted,0,m),bx,{pageIndex:i,resolved});
     });
    }
    scene.appendChild(el('text',{x,y:-H-pixelSize()*8,'font-size':pixelSize()*12,fill:THEME.label},`Page ${i+1} - ${p.title || 'UNTITLED'}`));
   });
  }
  if(pending) {
   const e=draftEntity(pending);renderEntity(overlay,e,pending.target.ox,{preview:true});
   overlay.appendChild(el('circle',{cx:pending.target.ox+pending.start.x,cy:-pending.start.y,r:pixelSize()*3,fill:THEME.select}));
  }
  drawSelectionOverlay(overlay);drawBreakOverlay(overlay);drawPolyOverlay(overlay);drawEraseOverlay(overlay);drawSnapOverlay(overlay);
  if(boxSelection){const b=boxSelection,a=b.start,z=b.end;overlay.appendChild(el('rect',{x:b.target.ox+Math.min(a.x,z.x),y:-Math.max(a.y,z.y),width:Math.abs(z.x-a.x),height:Math.abs(z.y-a.y),fill:THEME.selectFill,stroke:THEME.select,'stroke-width':pixelSize(),'stroke-dasharray':`${pixelSize()*5} ${pixelSize()*3}`,'pointer-events':'none'}));}
  if(placing&&placing.target&&placing.preview)renderEntity(overlay,placing.preview,placing.target.ox,{preview:true,pageIndex:indexFor(placing.target)});
  let shown=step;while(shown/pixelSize()<6)shown*=5;
  $('visibleGridStep').textContent=grid?'Visible grid: '+C.num(shown)+' mm':'';

 }
 function inspector() {
  const all=selectedEntities(),single=all.length===1,e=single?all[0]:null;
  $('inspector').hidden=!all.length;$('savePartBtn').disabled=!all.length;$('sendToDesignerBtn').disabled=!all.length;
  const inspectorKey=selectedIds().join('|');if(inspectorKey&&inspectorKey!==lastInspectorKey)$('sidebar').scrollTop=0;lastInspectorKey=inspectorKey;
  $('editLegendBtn').hidden=!e||e.type!=='legend';
  $('updateLegendBtn').disabled=!(e&&e.type==='legend');
  $('groupBtn').disabled=!all.length||(single&&e.type==='group');
  $('ungroupBtn').disabled=!all.some(q=>q.type==='group');
  $('fitSelectionBtn').disabled=!all.length;$('copyBtn').disabled=!all.length;
  $('groupNameLabel').hidden=!single||e.type!=='group';
  if(single&&e.type==='group')setInput('groupName',e.name);
  $('selectionStatus').textContent=all.length?(single&&e.type==='group'?'1 group selected':all.length+' selected'):'Nothing selected';
  if(!all.length){lastLegendId=null;return;}

  $('selectionName').textContent=single&&e.type==='group'?(e.name+' ('+e.entities.length+(e.entities.length===1?' member)':' members)')):single?(e.type==='symbol'?e.name:'Selected '+(e.type==='rect'?'rectangle':e.type)):all.length+' selected objects';
  if(!$('geometryFields').contains(document.activeElement)){
   const fields=$('geometryFields');fields.replaceChildren();
   const keys=!single||['group','path','fill'].includes(e.type)?[]:['line','rect'].includes(e.type)?['x1','y1','x2','y2']:e.type==='circle'?['x','y','r']:e.type==='arc'?['x','y','r','start','end']:e.type==='text'?['x','y','h']:['x','y'];
   keys.forEach(key=>{
    const label=document.createElement('label');label.textContent=({r:'Radius',h:'Text height'}[key]||key.toUpperCase())+' (mm)';
    const input=document.createElement('input');input.type='number';input.step='0.1';input.value=C.num(e[key]);input.dataset.coordinate=key;
    input.onchange=()=>{const n=Number(input.value);if(!Number.isFinite(n)||Math.abs(n)>1e7||(key==='h'||key==='r')&&n<=0){toast('Enter a valid '+key+' value.',true);input.value=e[key];return;}change(()=>{const s=selectedEntity();if(s)s[key]=n;});};
    label.appendChild(input);fields.appendChild(label);
   });
  }
  $('selectedTextLabel').hidden=!e||e.type!=='text';if(e&&e.type==='text')setInput('selectedText',e.text);
  $('symbolFields').hidden=!e||e.type!=='symbol';
  if(e&&e.type==='symbol'){
    $('symbolInstanceFields').hidden=!partUsesInstanceFields(e);
    for(const [id,key] of [['selectedRef','ref'],['selectedValue','value'],['selectedAbbrev','abbreviation'],['selectedDescription','description']])setInput(id,e[key]||'');
  }
  $('rotateSelectionBtn').disabled=!all.length||!canRotateSelection();$('rotateSelectionBtn').classList.toggle('active',transformMode==='rotate'&&!!all.length);$('explodeBtn').disabled=!e||!['symbol','legend','group'].includes(e.type);
  const b=selectionBounds();setInput('selectionX',C.num(b.x));setInput('selectionY',C.num(b.y));setInput('resizeWidth',C.num(b.w));setInput('resizeHeight',C.num(b.h));$('resizeWidth').disabled=b.w<1e-8;$('resizeHeight').disabled=b.h<1e-8;
  $('keepAspect').disabled=mustKeepAspect();if(mustKeepAspect())$('keepAspect').checked=true;
  if(e&&e.type==='legend'&&lastLegendId!==e.id){fillLegendPanel(e);lastLegendId=e.id;}
  if(!e||e.type!=='legend')lastLegendId=null;
 }
 function renderSourceLayers(){
   const layers=project.sourceLayers||[],panel=$('sourceLayersPanel');if(!panel)return;
   panel.hidden=!layers.length;if(!layers.length)return;
   $('sourceLayerCount').textContent=layers.length+' layer'+(layers.length===1?'':'s');$('showHiddenLayers').checked=showHiddenLayers;
   const host=$('sourceLayerList');host.replaceChildren();
   for(const layer of layers){const hidden=!!(layer.off||layer.frozen),row=document.createElement('div');row.className='source-layer-row'+(hidden?' hidden-source':'');
     const left=document.createElement('span'),dot=document.createElement('span'),name=document.createElement('span'),state=document.createElement('span');dot.textContent='●';dot.style.color=hidden?'#929aa3':'#39a34a';dot.style.marginRight='6px';name.textContent=layer.name;left.append(dot,name);state.className='state';state.textContent=hidden?(layer.frozen?'frozen / hidden':'hidden'):'visible';row.append(left,state);host.appendChild(row);}
 }
 function renderUI() {
  $('importReportBtn').hidden=!project.importInfo;renderSourceLayers();
  if(!pending)$('coordinates').textContent=$('coordinates').textContent.replace(' - click to finish','');
  $('pageCount').textContent=project.pages.length;
  {const i=pageIndex(),p=project.pages[i];$('pagesCurrent').textContent=p?(i+1)+' · '+(p.title||'UNTITLED'):'';}
  const host=$('pageList'),scroll=host.scrollTop;host.replaceChildren();
  project.pages.forEach((p,i)=>{
   const row=document.createElement('button');row.className='page-row'+(p.id===selectedPageId?' active':'');row.dataset.pageId=p.id;
   const n=document.createElement('span');n.className='page-number';n.textContent=i+1;
   const title=document.createElement('span');title.className='page-name';title.textContent=p.title||'UNTITLED';
   const x=document.createElement('small');x.textContent=C.origin(project,i).x+' mm';row.append(n,title,x);
   row.onclick=()=>{selectedPageId=p.id;selection=null;pending=null;if(mode==='sheet')fit(false);render();};host.appendChild(row);
  });host.scrollTop=scroll;
  for(const [id,key] of [['productionStartDate','productionStartDate'],['productionEndDate','productionEndDate'],['modelField','model'],['drawnBy','drawnBy'],['checked','checked'],['scaleField','scale']])setInput(id,page()[key]||'');
  snapIndex=null;$('osnapEnabled').checked=osnap;
  $('gridEnabled').checked=grid;$('snapEnabled').checked=snap;setInput('snapStep',step);setInput('gridStyle',gridStyle);
  setInput('pageTitle',page().title);setInput('drawingNumber',page().number);setInput('revision',page().revision);
  setInput('orientation',project.paper.orientation);setInput('width',project.paper.width);setInput('height',project.paper.height);setInput('gap',project.gap);setInput('margin',project.margin);
  document.querySelectorAll('input[name=paper]').forEach(r=>r.checked=r.value===project.paper.preset);
  setInput('tbWidth',project.titleBlock.width);setInput('tbHeight',project.titleBlock.height);$('tbEnabled').checked=project.titleBlock.enabled;
  const i=pageIndex();$('pageLeftBtn').disabled=i===0;$('pageRightBtn').disabled=i===project.pages.length-1;$('deletePageBtn').disabled=project.pages.length===1;
  $('undoBtn').disabled=!undo.length;$('redoBtn').disabled=!redo.length;
  document.querySelectorAll('[data-tool]').forEach(b=>{if(b.tagName==='BUTTON')b.classList.toggle('active',b.dataset.tool===tool);});
  document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
  $('textOptions').hidden=tool!=='text';
  const instructions={polyline:poly?'Polyline: '+poly.points.length+' corner'+(poly.points.length===1?'':'s')+'. Click to add; click the last corner again or press Enter to finish; click the first corner to close. Backspace removes a corner, Shift = straight, Esc cancels.':'Polyline: click to place each corner. Double-click or press Enter to finish; click the first corner to close the shape.',
   erase:'Eraser: click a shape to delete it, or hold the button and drag across shapes. Red = about to be erased. Ctrl+Z brings them back.',
   break:breaking?'Now click the second point. The red dashed part will be removed (circles: counterclockwise from your first click). Same spot twice splits a line. Esc picks again.':'Break: click a point on a line, circle, arc, rectangle or polyline, then a second point. The part between is removed, so a circle becomes an arc.',box:'Box select: drag over objects, even on a dense drawing. Selects whole objects/groups inside the box. Hold Shift to add. Escape cancels.',select:'Click to select. Drag to move. Click the selected object again to switch resize / rotate handles. Rotation snaps to 90 degrees. Shift-click or Box select works on multiple objects.',
   line:'Line: click a start point, then an end point. Drag works too. Hold Shift for horizontal / vertical. Esc cancels.',
   rect:'Rectangle: click two opposite corners, or drag. Hold Shift for a square. Esc cancels.',
   circle:'Circle: click the centre, then a point on the circle, or drag. Esc cancels.',
   text:'Text: enter the text above, then click where its lower-left baseline should go. Variables are allowed.',
   part:'Click a page to place the generic symbol. Add identifiers separately with the Text tool. Escape cancels.',
   legend:'Click a page to place the legend. Select it later to edit its entries. Escape cancels.',
   pan:'Drag to move the view. Mouse wheel zooms. Middle-button drag or Space + drag also pans.'};
  $('toolHint').textContent=tool==='import'?'Click to place the imported group. Its scale is unchanged; resize it with the blue handles afterward. Escape cancels.':instructions[tool];
  const count=mode==='part'?(designerPart()?designerPart().geometry.length:0):mode==='title'?project.titleBlock.entities.length:page().entities.length;
  $('entityCount').textContent=count+(mode==='part'?' shapes in this part':mode==='title'?' template objects':' drawing objects on page '+(pageIndex()+1));
  inspector();renderLibrary();renderDesigner();
 }
 function render(){renderUI();renderCanvas();}
 function cancel(){if(!pending&&!placing&&!moving&&!resizing&&!rotating&&!boxSelection)selection=null;pending=null;moving=null;pointer=null;placing=null;resizing=null;rotating=null;boxSelection=null;breaking=null;breakHover=null;poly=null;eraseDrag=null;eraseHover=null;snapHint=null;tool='select';render();}
 function setTool(name){pending=null;moving=null;pointer=null;placing=null;resizing=null;rotating=null;boxSelection=null;breaking=null;breakHover=null;poly=null;eraseDrag=null;eraseHover=null;snapHint=null;tool=name;render();}
 // Polyline tool. Click to add corners; click the last corner again (or double-click) or press
 // Enter to finish; click the first corner to close. Backspace removes the last corner, Shift
 // keeps a segment horizontal/vertical, Esc throws the unfinished polyline away.
 function polyPoint(target,world,shift){
   const s=snapLookup(target,{x:world.x-target.ox,y:world.y});
   if(s){snapHint={...s,ox:target.ox};return {x:C.num(s.x),y:C.num(s.y)};}
   snapHint=null;let q=localPoint(target,world);
   if(shift&&poly&&poly.points.length){const l=poly.points[poly.points.length-1];if(Math.abs(q.x-l.x)>=Math.abs(q.y-l.y))q={x:q.x,y:l.y};else q={x:l.x,y:q.y};}
   return q;
 }
 function polyNearFirst(q){return poly&&poly.points.length>=3&&Math.hypot(q.x-poly.points[0].x,q.y-poly.points[0].y)<=pixelSize()*8;}
 function polyClick(target,world,evt){
   if(poly&&poly.target.id!==target.id){toast('Finish this polyline first (Enter), or press Esc.');return;}
   const q=polyPoint(target,world,evt.shiftKey);
   if(!poly){poly={target,points:[q],cursor:q};render();return;}
   const last=poly.points[poly.points.length-1];
   if(polyNearFirst(q)){finishPoly(true);return;}
   if(Math.hypot(q.x-last.x,q.y-last.y)<1e-6){finishPoly(false);return;}
   poly.points.push(q);poly.cursor=q;render();
 }
 function finishPoly(closed){
   if(!poly)return;const {target,points}=poly;poly=null;
   if(points.length<2){toast('A polyline needs at least two corners.');render();return;}
   const e=C.entity('path',{points:points.map(p=>({x:p.x,y:p.y})),closed:closed&&points.length>=3});
   change(()=>{listFor(target).push(e);selection=null;});
   toast((e.closed?'Closed polyline':'Polyline')+' with '+points.length+' corners added.');
 }
 function drawPolyOverlay(parent){
   if(tool!=='polyline'||!poly)return;
   const ox=poly.target.ox,pts=[...poly.points,poly.cursor],closing=polyNearFirst(poly.cursor);
   if(pts.length>=2)renderEntity(parent,{id:'poly-preview',type:'path',points:closing?poly.points:pts,closed:closing},ox,{preview:true});
   poly.points.forEach((p,i)=>parent.appendChild(el('circle',{cx:ox+p.x,cy:-p.y,r:pixelSize()*(i===0&&closing?6:3),fill:i===0&&closing?'#fff':THEME.select,stroke:THEME.select,'stroke-width':pixelSize()*1.5,'pointer-events':'none'})));
 }
 // Eraser. Click a shape to delete it, or drag across shapes; marked shapes turn red and are
 // deleted when the button is released (one undo step). Parts and groups go whole.
 function eraseAlong(from,to){
   if(!eraseDrag)return;const t=eraseDrag.target,steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/(pixelSize()*4)));
   for(let i=0;i<=steps;i++){const s=i/steps,q={x:from.x+(to.x-from.x)*s-t.ox,y:from.y+(to.y-from.y)*s};const e=hit(t,q);if(e)eraseDrag.ids.add(e.id);}
 }
 function finishErase(){
   const d=eraseDrag;eraseDrag=null;if(!d||!d.ids.size){renderCanvas();return;}
   change(()=>{const arr=listFor(d.target);for(let i=arr.length-1;i>=0;i--)if(d.ids.has(arr[i].id))arr.splice(i,1);selection=null;});
   toast(d.ids.size===1?'Erased 1 object.':'Erased '+d.ids.size+' objects.');
 }
 function drawEraseOverlay(parent){
   if(tool!=='erase')return;
   const mark=(t,e)=>{renderEntity(parent,e,t.ox,{color:THEME.cut});const n=parent.lastChild;if(n&&n.getAttribute&&n.getAttribute('stroke'))n.setAttribute('stroke-width',pixelSize()*2.5);};
   if(eraseDrag){const arr=listFor(eraseDrag.target);for(const e of arr)if(eraseDrag.ids.has(e.id))mark(eraseDrag.target,e);}
   else if(eraseHover)mark(eraseHover.target,eraseHover.entity);
 }
 // Break tool. First click picks a shape and a point on it; second click picks the other end.
 // The stretch between is removed (preview: dashed red). Esc drops the first point.
 function breakCandidate(world){
   const target=breaking?breaking.target:targetAt(world);if(!target)return null;
   const q={x:world.x-target.ox,y:world.y};
   const entity=breaking?listFor(target).find(x=>x.id===breaking.entityId):hit(target,q);
   return {target,q,entity:entity||null};
 }
 function updateBreakHover(world){
   const c=breakCandidate(world);
   if(c&&c.entity&&breaking)c.result=C.breakShape(c.entity,breaking.q,c.q);
   breakHover=c;
 }
 function breakClick(world){
   const c=breakCandidate(world);
   if(!c||!c.entity){toast('Click on a line, circle, arc, rectangle or polyline.');return;}
   if(!C.BREAKABLE.includes(c.entity.type)){toast(C.breakShape(c.entity).error,true);return;}
   if(!breaking){breaking={target:c.target,entityId:c.entity.id,q:c.q};updateBreakHover(world);render();return;}
   const r=C.breakShape(c.entity,breaking.q,c.q);
   if(r.error){toast(r.error,true);return;}
   const t=breaking.target,id=breaking.entityId;breaking=null;breakHover=null;
   change(()=>{const arr=listFor(t),i=arr.findIndex(x=>x.id===id);if(i>=0)arr.splice(i,1,...r.keep);selection=null;});
   toast(r.keep.length===1?'Done: 1 piece left.':'Done: '+r.keep.length+' pieces.');
 }
 function drawBreakOverlay(parent){
   const h=breakHover;if(tool!=='break'||!h||!h.entity||!C.BREAKABLE.includes(h.entity.type))return;
   const ox=h.target.ox,r=pixelSize()*3.5,dot=(p,fill)=>parent.appendChild(el('circle',{cx:ox+p.x,cy:-p.y,r,fill,stroke:'#fff','stroke-width':pixelSize(),'pointer-events':'none'}));
   if(!breaking){renderEntity(parent,h.entity,ox,{color:THEME.select});dot(C.breakPoint(h.entity,C.breakParam(h.entity,h.q)),THEME.select);return;}
   if(h.result&&!h.result.error){
     for(const e of h.result.removed){renderEntity(parent,e,ox,{color:THEME.cut});const n=parent.lastChild;if(n){n.setAttribute('stroke-width',pixelSize()*3);n.setAttribute('stroke-dasharray',`${pixelSize()*5} ${pixelSize()*3}`);}}
     dot(h.result.p1,THEME.cut);dot(h.result.p2,THEME.cut);
   }
 }
 function finishShape(){
  if(!pending)return;const p=pending,e=draftEntity(p);
  if(e.type==='circle'&&e.r<1e-6||e.type==='line'&&Math.hypot(e.x2-e.x1,e.y2-e.y1)<1e-6||e.type==='rect'&&(Math.abs(e.x2-e.x1)<1e-6||Math.abs(e.y2-e.y1)<1e-6)){
   toast('Choose a different end point.');return;
  }
  e.id=C.uid();pending=null;change(()=>{listFor(p.target).push(e);selection=null;});
 }
 function release(evt){try{if(canvas.hasPointerCapture(evt.pointerId))canvas.releasePointerCapture(evt.pointerId);}catch(_){}}
 canvas.addEventListener('pointerdown',evt=>{
  if(evt.button!==0&&evt.button!==1)return;
  evt.preventDefault();canvas.focus({preventScroll:true});
  try{canvas.setPointerCapture(evt.pointerId);}catch(_){}
  const world=toWorld(evt);
  if(evt.button===1||tool==='pan'||spaceDown){const r=canvas.getBoundingClientRect();pointer={type:'pan',x:evt.clientX,y:evt.clientY,camera:{...camera},w:Math.max(1,r.width),h:Math.max(1,r.height)};canvas.dataset.panning='true';return;}
  if(pending) {
   pending.end=pickPoint(pending.target,world);pending.shift=evt.shiftKey;
   pointer={type:'draw',second:true,x:evt.clientX,y:evt.clientY};renderCanvas();return;
  }
  if(tool==='select'&&!placing&&!evt.shiftKey&&selection){
    const st=selectionTarget();
    if(tryStartRotate(st,world)||tryStartResize(st,world)||tryStartMoveGrip(world)){renderCanvas();return;}
  }
  let target=targetAt(world);
  if((tool==='select'||tool==='box')&&!placing&&!target)target=selectionTarget()||activeTarget();
  if(!target){selection=null;render();release(evt);return;}

  if(target.scope==='page')selectedPageId=target.id;
  const point=DRAW_TOOLS.includes(tool)?pickPoint(target,world):localPoint(target,world);
  if(placing){placeAt(target,world);release(evt);return;}
  if(tool==='break'){breakClick(world);release(evt);return;}
  if(tool==='polyline'){polyClick(target,world,evt);release(evt);return;}
  if(tool==='erase'){
   eraseDrag={target,ids:new Set(),last:world};eraseHover=null;eraseAlong(world,world);
   pointer={type:'erase',x:evt.clientX,y:evt.clientY};renderCanvas();return;
  }
  if(tool==='select'||tool==='box') {
   const found=tool==='box'?null:hit(target,{x:world.x-target.ox,y:world.y});
   if(found){
    let ids=selection&&selection.id===target.id&&selection.scope===target.scope?selectedIds():[];
    const alreadySelected=ids.includes(found.id);
    if(evt.shiftKey){ids=alreadySelected?ids.filter(id=>id!==found.id):[...ids,found.id];setSelection(target,ids);render();return;}
    if(!alreadySelected)ids=[found.id];setSelection(target,ids);
    moving={target,originals:C.clone(selectedEntities()),start:world,dx:0,dy:0,toggleTransform:alreadySelected};pointer={type:'move',x:evt.clientX,y:evt.clientY};
   }else{
    const baseIds=evt.shiftKey&&selection&&selection.id===target.id?selectedIds():[];
    boxSelection={target,start:{x:world.x-target.ox,y:world.y},end:{x:world.x-target.ox,y:world.y},baseIds};
    if(!evt.shiftKey)selection=null;pointer={type:'box',x:evt.clientX,y:evt.clientY};
   }
   render();return;
  }
  if(tool==='text') {
   const value=C.text($('newText').value),h=Number($('newTextHeight').value);
   if(!value.trim()||!Number.isFinite(h)||h<=0){toast('Enter text and a positive text height first.',true);release(evt);return;}
   const e=C.entity('text',{x:point.x,y:point.y,h,text:value});
   change(()=>{listFor(target).push(e);selection={scope:target.scope,id:target.id,entityId:e.id};tool='select';});
   release(evt);return;
  }
  pending={type:tool,start:point,end:point,target,shift:evt.shiftKey};pointer={type:'draw',second:false,x:evt.clientX,y:evt.clientY};render();
 });
 canvas.addEventListener('pointermove',evt=>{
  if(pointer&&pointer.type==='pan'){
   // No layout reads here (toWorld, getBoundingClientRect): after a viewBox change they
   // would force a full re-layout of every object on each mouse move.
   const q=pointer;camera={...q.camera,x:q.camera.x-(evt.clientX-q.x)*q.camera.w/q.w,y:q.camera.y-(evt.clientY-q.y)*q.camera.h/q.h};applyView();return;
  }
  const world=toWorld(evt);lastWorld=world;
  if(tool==='break'&&!pointer){updateBreakHover(world);renderCanvas();}
  if(tool==='polyline'&&poly){poly.cursor=polyPoint(poly.target,world,evt.shiftKey);renderCanvas();}
  if(tool==='erase'){
   if(eraseDrag&&pointer&&pointer.type==='erase'){eraseAlong(eraseDrag.last,world);eraseDrag.last=world;renderCanvas();}
   else if(!pointer){const t=targetAt(world),e=t&&hit(t,{x:world.x-t.ox,y:world.y});const prev=eraseHover&&eraseHover.entity.id;eraseHover=e?{target:t,entity:e}:null;if((e&&e.id)!==prev)renderCanvas();}
  }
  if(rotating&&pointer&&pointer.type==='rotate'){updateRotate(world);renderCanvas();return;}
  if(resizing&&pointer&&pointer.type==='resize'){updateResize(world);renderCanvas();return;}
  if(boxSelection&&pointer&&pointer.type==='box'){boxSelection.end={x:world.x-boxSelection.target.ox,y:world.y};renderCanvas();return;}
  if(placing){const t=targetAt(world);placing.target=t;placing.preview=t?placementAt(t,world):null;renderCanvas();}
  if(moving&&pointer&&pointer.type==='move'){
   // Object snap while moving: if one of the moving shapes' own snap points comes near another
   // shape's, lock onto it exactly. Ignore the first few pixels so a plain click never moves.
   let dx=world.x-moving.start.x,dy=world.y-moving.start.y,locked=false;
   const dragged=Math.hypot(dx,dy)>=pixelSize()*4;
   if(osnap&&dragged){
     const idx=indexFor(moving.target),ex=new Set(moving.originals.map(e=>e.id));
     if(!moving.own)moving.own=moving.originals.flatMap(e=>C.expandEntity(e,project,idx).flatMap(C.snapPoints)).slice(0,200);
     let best=null;
     for(const p of moving.own){const s=snapLookup(moving.target,{x:p.x+dx,y:p.y+dy},ex);if(s){const d=Math.hypot(s.x-p.x-dx,s.y-p.y-dy);if(!best||d<best.d)best={d,s,p};}}
     if(best){dx=best.s.x-best.p.x;dy=best.s.y-best.p.y;snapHint={...best.s,ox:moving.target.ox};locked=true;}
   }
   if(!locked){snapHint=null;dx=dragged?snapValue(dx):0;dy=dragged?snapValue(dy):0;}
   moving.dx=C.num(dx);moving.dy=C.num(dy);renderCanvas();
  }
  if(pending){pending.end=pickPoint(pending.target,world);pending.shift=evt.shiftKey;renderCanvas();}
  else if(DRAW_TOOLS.includes(tool)&&!poly&&!pointer){
   // Before the first click: show what the point would lock onto.
   const t=targetAt(world),before=snapHint&&snapHint.x+','+snapHint.y;
   if(t)pickPoint(t,world);else snapHint=null;
   if((snapHint&&snapHint.x+','+snapHint.y)!==before)renderCanvas();
  }
  const t=pending?pending.target:targetAt(world);
  if(t){const q=localPoint(t,world,false);$('coordinates').textContent=(t.scope==='title'?'Template':('Page '+(project.pages.findIndex(p=>p.id===t.id)+1)))+`: X ${q.x.toFixed(2)}   Y ${q.y.toFixed(2)} mm`+(pending?' - click to finish':'');}
 });
 canvas.addEventListener('pointerup',evt=>{
  if(!pointer){release(evt);return;}
  const p=pointer;pointer=null;
  if(p.type==='rotate'&&rotating){
   updateRotate(toWorld(evt));const r=rotating;rotating=null;
   if(r.preview&&r.angle)change(()=>replaceSelected(r.preview));else render();
  } else if(p.type==='resize'&&resizing){
   updateResize(toWorld(evt));const r=resizing;resizing=null;
   if(r.preview)change(()=>replaceSelected(r.preview));else render();
  } else if(p.type==='box'&&boxSelection){
   const q=boxSelection;q.end={x:toWorld(evt).x-q.target.ox,y:toWorld(evt).y};boxSelection=null;
   const minX=Math.min(q.start.x,q.end.x),maxX=Math.max(q.start.x,q.end.x),minY=Math.min(q.start.y,q.end.y),maxY=Math.max(q.start.y,q.end.y);
   const ids=listFor(q.target).filter(e=>{const b=entityBounds(e);return b.x>=minX&&b.x+b.w<=maxX&&b.y>=minY&&b.y+b.h<=maxY;}).map(e=>e.id);
   setSelection(q.target,[...new Set([...q.baseIds,...ids])]);tool='select';render();
  } else if(p.type==='move'&&moving){
   const m=moving;moving=null;
   if(m.dx||m.dy)change(()=>replaceSelected(m.originals.map(e=>C.moved(e,m.dx,m.dy))));
   else if(m.toggleTransform&&Math.hypot(evt.clientX-p.x,evt.clientY-p.y)<5){transformMode=transformMode==='resize'?'rotate':'resize';render();}
   else render();
  } else if(p.type==='erase'){
   finishErase();
  } else if(p.type==='draw'&&pending){
   pending.end=pickPoint(pending.target,toWorld(evt));pending.shift=evt.shiftKey;
   if(p.second||Math.hypot(evt.clientX-p.x,evt.clientY-p.y)>4)finishShape();else renderCanvas();
  } else if(p.type==='pan')canvas.dataset.panning='false';
  else renderCanvas();
  release(evt);
 });
 canvas.addEventListener('pointercancel',evt=>{pointer=null;pending=null;moving=null;resizing=null;rotating=null;boxSelection=null;release(evt);renderCanvas();});
 canvas.addEventListener('contextmenu',evt=>{evt.preventDefault();cancel();});
 canvas.addEventListener('wheel',evt=>{evt.preventDefault();const p=toWorld(evt);zoom(Math.exp(Math.max(-300,Math.min(300,evt.deltaY))*.0015),{x:p.x,y:-p.y});},{passive:false});
 document.querySelectorAll('button[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
 document.querySelectorAll('button[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;selection=null;pending=null;moving=null;pointer=null;placing=null;resizing=null;boxSelection=null;fit(false);render();});
 $('fitBtn').onclick=()=>fit();$('zoomInBtn').onclick=()=>zoom(.8);$('zoomOutBtn').onclick=()=>zoom(1.25);
 $('undoBtn').onclick=()=>history('undo');$('redoBtn').onclick=()=>history('redo');$('cancelBtn').onclick=cancel;
 $('gridEnabled').onchange=()=>{grid=$('gridEnabled').checked;saveEditorState();};
 if($('showHiddenLayers'))$('showHiddenLayers').onchange=()=>{showHiddenLayers=$('showHiddenLayers').checked;saveEditorState();fit(false);render();};
 $('snapEnabled').onchange=()=>{snap=$('snapEnabled').checked;saveEditorState();};
 $('osnapEnabled').onchange=()=>{osnap=$('osnapEnabled').checked;snapHint=null;saveEditorState();};
 $('snapStep').onchange=()=>{const n=Number($('snapStep').value);if(n>0&&n<=100)step=n;else $('snapStep').value=step;saveEditorState();};
 $('variable').onchange=()=>{const v=$('variable').value;if(!v)return;const input=$('newText');input.value=input.value==='Note'?v:input.value+v;$('variable').value='';};
 function deleteSelected(){if(!selectedEntities().length)return;change(()=>{const arr=listFor(selection),ids=selectedIds();for(let i=arr.length-1;i>=0;i--)if(ids.includes(arr[i].id))arr.splice(i,1);selection=null;});}
 // Fresh ids for copies, and the next free reference (K1 -> K2) for any parts inside them.
 function freshCopies(entities,dx,dy){
   const used=new Set(C.walkEntities(project.pages.flatMap(p=>p.entities)).filter(e=>e.type==='symbol').map(e=>e.ref));
   return entities.map(e=>{const copy=C.copyEntity(C.moved(e,dx,dy));
     for(const q of C.walkEntities([copy]))if(q.type==='symbol'&&q.ref){let n=1,prefix=q.prefix||'P';while(used.has(prefix+n))n++;q.ref=prefix+n;used.add(q.ref);}
     return copy;});
 }
 function duplicateSelected(){
   const all=selectedEntities();if(!all.length)return;
   change(()=>{const arr=listFor(selection),copies=freshCopies(all,2,2);arr.push(...copies);setSelection(selection,copies.map(e=>e.id));});
 }
 // Clipboard (this tab only). Paste goes under the mouse when it is over a page or the title
 // block; otherwise onto the current page, offset 5 mm more on each paste.
 let clipboard=null,lastWorld=null;
 function copySelected(){
   const all=selectedEntities();if(!all.length)return false;
   clipboard={entities:C.clone(all),bounds:C.unionBounds(all.map(entityBounds)),scope:selection.scope,pastes:0};
   $('pasteBtn').disabled=false;toast(all.length===1?'Copied 1 object.':'Copied '+all.length+' objects.');return true;
 }
 // After a cut, the first off-canvas paste puts things back where they were (offset 0).
 function cutSelected(){if(copySelected()){clipboard.pastes=-1;deleteSelected();}}
 function pasteClipboard(){
   if(!clipboard)return;
   const b=clipboard.bounds,hover=lastWorld&&targetAt(lastWorld);
   let target,dx,dy;
   if(hover){
     target=hover;dx=snapValue(lastWorld.x-hover.ox-(b.x+b.w/2));dy=snapValue(lastWorld.y-(b.y+b.h/2));
   } else {
     target=mode==='title'?{scope:'title',id:null}:mode==='part'?{scope:'part',id:designer().current}:{scope:'page',id:selectedPageId};
     clipboard.pastes++;dx=dy=5*clipboard.pastes;
   }
   change(()=>{const copies=freshCopies(clipboard.entities,dx,dy);listFor(target).push(...copies);
     if(target.scope==='page')selectedPageId=target.id;setSelection(target,copies.map(e=>e.id));});
 }
 $('copyBtn').onclick=copySelected;$('pasteBtn').onclick=pasteClipboard;
 canvas.addEventListener('pointerleave',()=>{lastWorld=null;if(snapHint&&!pointer&&!pending&&!poly){snapHint=null;renderCanvas();}if(eraseHover&&!eraseDrag){eraseHover=null;renderCanvas();}});
 $('deleteEntityBtn').onclick=deleteSelected;$('duplicateEntityBtn').onclick=duplicateSelected;$('deselectBtn').onclick=()=>{selection=null;render();};
 // Collapsible sidebar sections: a toggle button hides the section body, the section gets a
 // .collapsed class, and the state is remembered between visits under storageKey.
 function collapsible(sectionId,toggleId,bodyId,storageKey,hideTitle,showTitle){
  const set=collapsed=>{
   $(bodyId).hidden=collapsed;$(sectionId).classList.toggle('collapsed',collapsed);
   const b=$(toggleId);b.setAttribute('aria-expanded',String(!collapsed));
   b.innerHTML=collapsed?'&#9656;':'&#9662;';b.title=collapsed?showTitle:hideTitle;
   try{localStorage.setItem(storageKey,collapsed?'1':'0');}catch(_){}
  };
  $(toggleId).onclick=()=>set(!$(bodyId).hidden);
  let start=false;try{start=localStorage.getItem(storageKey)==='1';}catch(_){}
  set(start);
 }
 // Selected-object panel: collapse keeps the selection and stays collapsed for later
 // selections. Close deselects.
 collapsible('inspector','inspectorToggle','inspectorBody','page-builder-inspector-collapsed','Hide details (selection stays)','Show details');
 $('inspectorClose').onclick=()=>{selection=null;render();};
 // Pages: collapsed shows the current page and keeps + Add page.
 collapsible('pagesSection','pagesToggle','pagesBody','page-builder-pages-collapsed','Hide pages list','Show pages list');
 $('selectedText').oninput=()=>{const value=$('selectedText').value;change(()=>{const e=selectedEntity();if(e)e.text=C.text(value);});};
 document.addEventListener('keydown',evt=>{
  const tag=evt.target.tagName,typing=['INPUT','TEXTAREA','SELECT'].includes(tag)||evt.target.isContentEditable;
  if(document.querySelector('dialog[open]'))return;
  if(evt.key==='Escape'){evt.preventDefault();if(breaking){breaking=null;breakHover=null;render();return;}if(poly){poly=null;render();return;}cancel();return;}
  if(poly&&!typing&&evt.key==='Enter'){evt.preventDefault();finishPoly(false);return;}
  if(poly&&!typing&&evt.key==='Backspace'){evt.preventDefault();poly.points.pop();if(!poly.points.length)poly=null;render();return;}
  if(typing)return;
  if(evt.key==='F3'){evt.preventDefault();osnap=!osnap;snapHint=null;saveEditorState();toast('Object snap '+(osnap?'on':'off')+' (F3)');return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='g'){evt.preventDefault();evt.shiftKey?ungroupSelected():groupSelected();return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='a'){evt.preventDefault();selectAll();return;}
  if(!evt.ctrlKey&&!evt.metaKey&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(evt.key)&&selectedEntities().length){
    evt.preventDefault();const d=step*(evt.shiftKey?10:1);moveSelection(evt.key==='ArrowLeft'?-d:evt.key==='ArrowRight'?d:0,evt.key==='ArrowDown'?-d:evt.key==='ArrowUp'?d:0);return;
  }

  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='z'){evt.preventDefault();history(evt.shiftKey?'redo':'undo');return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='y'){evt.preventDefault();history('redo');return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='s'){evt.preventDefault();saveProject();return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='d'){evt.preventDefault();duplicateSelected();return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='c'){if(selectedEntities().length){evt.preventDefault();copySelected();}return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='x'){if(selectedEntities().length){evt.preventDefault();cutSelected();}return;}
  if((evt.ctrlKey||evt.metaKey)&&evt.key.toLowerCase()==='v'){if(clipboard){evt.preventDefault();pasteClipboard();}return;}
  if(!evt.ctrlKey&&!evt.metaKey&&evt.key.toLowerCase()==='g'){evt.preventDefault();grid=!grid;saveEditorState();return;}
  if(evt.key==='Delete'||evt.key==='Backspace'){evt.preventDefault();deleteSelected();return;}
  if(evt.code==='Space'){evt.preventDefault();spaceDown=true;return;}
  if(!evt.ctrlKey&&!evt.metaKey&&!evt.altKey){const shortcuts={v:'select',b:'box',l:'line',r:'rect',c:'circle',t:'text',k:'break',p:'polyline',e:'erase',h:'pan'};const name=shortcuts[evt.key.toLowerCase()];if(name){evt.preventDefault();setTool(name);}}
 });
 document.addEventListener('keyup',evt=>{if(evt.code==='Space')spaceDown=false;});
 window.addEventListener('blur',()=>{spaceDown=false;pointer=null;moving=null;resizing=null;boxSelection=null;eraseDrag=null;});
 $('addPageBtn').onclick=()=>change(()=>{
  if(project.pages.length>=200)throw Error('Maximum 200 pages.');
  const p=C.newPage(project.pages.length+1);p.number=page().number;p.revision=page().revision;for(const k of C.PAGE_FIELDS)p[k]=page()[k];project.pages.push(p);selectedPageId=p.id;selection=null;pending=null;
 },true);
 $('deletePageBtn').onclick=()=>{
  if(project.pages.length<=1)return;
  if(!confirm('Delete this page and its drawing objects? Undo can restore it.'))return;
  change(()=>{const i=pageIndex();project.pages.splice(i,1);selectedPageId=project.pages[Math.max(0,i-1)].id;selection=null;pending=null;},true);
 };
 $('duplicatePageBtn').onclick=()=>change(()=>{
  if(project.pages.length>=200)throw Error('Maximum 200 pages.');
  const p=C.clone(page());p.id=C.uid();p.title+=' (copy)';p.entities=p.entities.map(C.copyEntity);project.pages.splice(pageIndex()+1,0,p);selectedPageId=p.id;selection=null;pending=null;
 },true);
 function reorder(delta){change(()=>{const i=pageIndex(),j=i+delta;if(j<0||j>=project.pages.length)return;[project.pages[i],project.pages[j]]=[project.pages[j],project.pages[i]];pending=null;},true);}
 $('pageLeftBtn').onclick=()=>reorder(-1);$('pageRightBtn').onclick=()=>reorder(1);
 [['pageTitle','title'],['drawingNumber','number'],['revision','revision']].forEach(([id,key])=>$(id).oninput=()=>{const val=$(id).value;change(()=>page()[key]=C.text(val));});
 function preset(){const sides=C.presets[project.paper.preset];if(!sides)return;[project.paper.width,project.paper.height]=project.paper.orientation==='landscape'?[sides[1],sides[0]]:sides;}
 function validNumber(id,min,max){const n=Number($(id).value);if(!Number.isFinite(n)||n<min||n>max)throw Error(id+' must be between '+min+' and '+C.num(max)+'.');return n;}
 function pageSizeChanged(){
  if(project.titleBlock.enabled&&(project.titleBlock.width>project.paper.width-2*project.margin||project.titleBlock.height>project.paper.height-2*project.margin))toast('The title block is larger than the page interior. Resize the template or switch it off.',true);
 }
 document.querySelectorAll('input[name=paper]').forEach(r=>r.onchange=()=>{change(()=>{project.paper.preset=r.value;preset();pending=null;},true);pageSizeChanged();});
 $('orientation').onchange=()=>{change(()=>{
  const previous=project.paper.orientation;project.paper.orientation=$('orientation').value;
  if(project.paper.preset==='custom'&&previous!==project.paper.orientation)[project.paper.width,project.paper.height]=[project.paper.height,project.paper.width];else preset();pending=null;
 },true);pageSizeChanged();};
 ['width','height'].forEach(id=>$(id).onchange=()=>{
  change(()=>{project.paper[id]=validNumber(id,50,1e6);project.paper.preset='custom';pending=null;},true);pageSizeChanged();
 });
 $('gap').onchange=()=>change(()=>{project.gap=validNumber('gap',0,5000);pending=null;},true);
 $('margin').onchange=()=>{change(()=>{project.margin=validNumber('margin',0,Math.min(project.paper.width,project.paper.height)/2-.1);pending=null;});pageSizeChanged();};
 $('tbEnabled').onchange=()=>change(()=>project.titleBlock.enabled=$('tbEnabled').checked);
 $('editTbBtn').onclick=()=>{mode='title';pending=null;selection=null;fit(false);render();};
 ['tbWidth','tbHeight'].forEach(id=>$(id).onchange=()=>{
  change(()=>{
   const tb=project.titleBlock,key=id==='tbWidth'?'width':'height',value=validNumber(id,1,5000),sx=key==='width'?value/tb.width:1,sy=key==='height'?value/tb.height:1;
   function resizeTemplate(e){
     if(e.type==='group')return {...C.clone(e),entities:e.entities.map(resizeTemplate)};
     if(!C.requiresUniform(e))return C.scaledEntity(e,sx,sy);
     const q=C.scaledEntity(e,Math.min(sx,sy),Math.min(sx,sy));q.x=e.x*sx;q.y=e.y*sy;return q;
   }tb.entities=tb.entities.map(resizeTemplate);
   tb[key]=value;pending=null;
  },true);pageSizeChanged();
 });
 $('resetTbBtn').onclick=()=>{if(!confirm('Replace the shared title block with the default template?'))return;change(()=>{project.titleBlock={enabled:true,width:145,height:40,entities:C.defaults()};selection=null;pending=null;},true);};
 $('clearTbBtn').onclick=()=>{if(!confirm('Remove all objects from the shared title block? Undo can restore them.'))return;change(()=>{project.titleBlock.entities=[];selection=null;pending=null;});};
 function download(filename,contents,type='text/plain') {
  const url=URL.createObjectURL(new Blob([contents],{type})),a=document.createElement('a');a.href=url;a.download=filename;a.hidden=true;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 function saveProject(){const {partDesigner,...file}=project;download('page-builder-project.json',JSON.stringify(file,null,2),'application/json');toast('Project JSON saved. Open it here to continue editing.');}
 function exportFile(type) {
  if(pending||placing){toast('Finish or cancel the current placement before exporting.',true);return;}
  try {
   if(type==='dxf'){download('model-and-sheets.dxf',C.dxf(project),'application/dxf');toast('DXF exported: '+project.pages.length+' model pages with linked Sheet viewports.');}
   else if(type==='svg'){download('model-pages.svg',C.svg(project),'image/svg+xml');toast('SVG exported with embedded drawing styles.');}
   else {download('model-only-fallback.lsp',C.lisp(project));toast('Model-only LISP saved. Load it in an empty test drawing, then run BUILDWEBPAGES.');}
  } catch(e){toast('Export failed: '+e.message,true);}
 }
 $('saveBtn').onclick=saveProject;$('dxfBtn').onclick=()=>exportFile('dxf');$('svgBtn').onclick=()=>exportFile('svg');$('lispBtn').onclick=()=>exportFile('lisp');
 $('loadBtn').onclick=()=>$('loadInput').click();
 function replaceProject(p){change(()=>{if(project.partDesigner)p.partDesigner=project.partDesigner;project=p;selectedPageId=p.pages[0].id;selection=null;pending=null;moving=null;pointer=null;placing=null;boxSelection=null;resizing=null;rotating=null;transformMode='resize';syncEditorState();mode='model';tool='select';},true);}
 $('loadInput').onchange=async evt=>{
  const f=evt.target.files[0];if(!f)return;
  try {if(f.size>40*1024*1024)throw Error('Project exceeds 40 MB.');const p=C.validateProject(JSON.parse(await f.text()));replaceProject(p);toast('Project opened.');}
  catch(e){toast('Could not open project: '+e.message,true);}evt.target.value='';
 };
 $('newBtn').onclick=()=>{if(confirm('Start a new project? Save project first to keep a file copy. Undo can restore this session.'))replaceProject(C.newProject());};
 $('sampleBtn').onclick=()=>{
  if(project.pages.some(p=>p.entities.length)&&!confirm('Replace this project with the sample? Save first to keep a file copy. Undo can restore it.'))return;
  replaceProject(featureSample());toast('Two sample pages loaded with parts, a live legend, and a 100 mm test line.');
 };
 // v0.3: composite parts / legends and selection resizing.
 function selectedIds(){return selection?(selection.ids||[selection.entityId]):[];}
 function selectedEntities(){return selection?listFor(selection).filter(e=>selectedIds().includes(e.id)):[];}
 function isSelected(e,target){return !!(selection&&selection.scope===target.scope&&selection.id===target.id&&selectedIds().includes(e.id));}
 function setSelection(target,ids){const old=selectedIds(),same=!!(selection&&selection.scope===target.scope&&selection.id===target.id&&old.length===ids.length&&old.every((v,i)=>v===ids[i]));selection=ids.length?{scope:target.scope,id:target.id,entityId:ids[ids.length-1],ids}:null;if(!same)transformMode='resize';return same;}
 function selectionTarget(){
   if(!selection)return null;
   if(selection.scope==='part'){const t=partTarget();return t?{...selection,ox:0,width:t.width,height:t.height}:null;}
   return selection.scope==='title'?{...selection,ox:0,width:project.titleBlock.width,height:project.titleBlock.height}:
     {...selection,ox:mode==='model'?C.origin(project,project.pages.findIndex(p=>p.id===selection.id)).x:0,width:project.paper.width,height:project.paper.height};
 }
 function indexFor(target){return target&&target.scope==='page'?project.pages.findIndex(p=>p.id===target.id):pageIndex();}
 function selectionBounds(){return C.unionBounds(selectedEntities().map(e=>entityBounds(e)));}
 function mustKeepAspect(){return selectedEntities().some(C.requiresUniform);}
 function syncEditorState(){
   const ed=project.editor||{};grid=ed.grid!==false;snap=ed.snap!==false;osnap=ed.osnap!==false;step=ed.step||1;gridStyle=ed.gridStyle||'lines';showHiddenLayers=!!ed.showHiddenLayers;
 }
 function saveEditorState(){project.editor={grid,snap,osnap,step,gridStyle,showHiddenLayers};backup();renderUI();renderCanvas();}
 function displayedEntity(e){
   if(rotating&&rotating.preview){const q=rotating.preview.find(p=>p.id===e.id);if(q)return q;}
   if(resizing&&resizing.preview){const q=resizing.preview.find(p=>p.id===e.id);if(q)return q;}
   return moving&&selectedIds().includes(e.id)?C.moved(e,moving.dx,moving.dy):e;
 }
 function handles() {
   const entities=selectedEntities();if(!entities.length||moving||boxSelection)return [];
   const displayed=entities.map(displayedEntity),b=C.unionBounds(displayed.map(e=>entityBounds(e)));
   if(transformMode==='resize'&&entities.length===1&&entities[0].type==='line'){
     const e=displayed[0];return [{key:'p1',x:e.x1,y:e.y1},{key:'p2',x:e.x2,y:e.y2}];
   }
   return [{key:'sw',x:b.x,y:b.y},{key:'se',x:b.x+b.w,y:b.y},{key:'ne',x:b.x+b.w,y:b.y+b.h},{key:'nw',x:b.x,y:b.y+b.h}];
 }
 function drawSelectionOverlay(parent) {
   if(!selection||!selectedEntities().length)return;
   const target=selectionTarget(),b=C.unionBounds(selectedEntities().map(displayedEntity).map(e=>entityBounds(e))),pad=pixelSize()*2;
   parent.appendChild(el('rect',{x:target.ox+b.x-pad,y:-b.y-b.h-pad,width:Math.max(pad*2,b.w+pad*2),height:Math.max(pad*2,b.h+pad*2),fill:'none',stroke:THEME.select,'stroke-width':pixelSize(),'stroke-dasharray':`${pixelSize()*4} ${pixelSize()*3}`,'pointer-events':'none'}));
   if(!resizing&&!rotating&&!boxSelection){const m=moveGrip();if(m){
     const w=pixelSize()*42,h=pixelSize()*18;
     parent.appendChild(el('rect',{'data-move-handle':'selection',x:target.ox+m.x-w/2,y:-m.y-h/2,width:w,height:h,rx:pixelSize()*3,fill:THEME.select,stroke:'#fff','stroke-width':pixelSize(),'pointer-events':'none'}));
     parent.appendChild(el('text',{x:target.ox+m.x,y:-m.y+pixelSize()*3.5,'text-anchor':'middle','font-size':pixelSize()*10,'font-family':'system-ui',fill:'#fff','pointer-events':'none'},'MOVE'));
   }}
   for(const h of handles()){const size=pixelSize()*8;if(transformMode==='rotate')parent.appendChild(el('circle',{'data-rotate-handle':h.key,cx:target.ox+h.x,cy:-h.y,r:size*.62,fill:'#fff',stroke:THEME.select,'stroke-width':pixelSize()*1.5,'pointer-events':'none'}));else parent.appendChild(el('rect',{'data-resize-handle':h.key,x:target.ox+h.x-size/2,y:-h.y-size/2,width:size,height:size,fill:'#fff',stroke:THEME.select,'stroke-width':pixelSize()*1.5,'pointer-events':'none'}));}
   const label=transformMode==='rotate'?'ROTATE 90° SNAP':'RESIZE';
   parent.appendChild(el('text',{x:target.ox+b.x+b.w/2,y:-b.y+pixelSize()*14,'text-anchor':'middle','font-size':pixelSize()*9,'font-family':'system-ui',fill:THEME.select,'pointer-events':'none'},label));
 }
 function tryStartResize(target,world) {
   if(transformMode!=='resize'||!selection||target.scope!==selection.scope||target.id!==selection.id)return false;
   const h=handles().find(h=>Math.hypot(world.x-target.ox-h.x,world.y-h.y)<pixelSize()*8);
   if(!h)return false;
   const b=selectionBounds(),key=h.key;
   const anchor={x:key==='sw'||key==='nw'?b.x+b.w:b.x,y:key==='sw'||key==='se'?b.y+b.h:b.y};
   resizing={target,key,b,anchor,originals:C.clone(selectedEntities()),preview:null,keep:mustKeepAspect()||$('keepAspect').checked};
   pointer={type:'resize'};return true;
 }
 function updateResize(world) {
   const r=resizing;if(!r)return;
   // Dragging a line end locks onto other shapes' snap points (not the line itself).
   const q=r.key==='p1'||r.key==='p2'?pickPoint(r.target,world,new Set(r.originals.map(e=>e.id)),false):localPoint(r.target,world,false);
   if(r.key==='p1'||r.key==='p2'){
     const e=C.clone(r.originals[0]),n=r.key==='p1'?'1':'2';e['x'+n]=q.x;e['y'+n]=q.y;r.preview=[e];return;
   }
   const b=r.b,a=r.anchor,signX=r.key==='sw'||r.key==='nw'?-1:1,signY=r.key==='sw'||r.key==='se'?-1:1;
   let sx=b.w>1e-8?Math.max(.001,(q.x-a.x)*signX/b.w):1,sy=b.h>1e-8?Math.max(.001,(q.y-a.y)*signY/b.h):1;
   if(r.keep){const dX=b.w*signX,dY=b.h*signY;const f=Math.max(.001,((q.x-a.x)*dX+(q.y-a.y)*dY)/(dX*dX+dY*dY||1));sx=sy=f;}
   r.preview=r.originals.map(e=>C.scaledEntity(e,sx,sy,a.x,a.y));
 }
 function containsLegend(e){return e.type==='legend'||e.type==='group'&&e.entities.some(containsLegend);}
 function canRotateSelection(){return selectedEntities().length>0&&!selectedEntities().some(containsLegend);}
 function rotatePointAbout(x,y,cx,cy,angle){const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return {x:C.num(cx+(x-cx)*c-(y-cy)*s),y:C.num(cy+(x-cx)*s+(y-cy)*c)};}
 function rotateEntityForSelection(e,angle,cx,cy){
   if(e.type==='group'){const q=C.clone(e);q.entities=e.entities.map(x=>rotateEntityForSelection(x,angle,cx,cy));return q;}
   if(e.type==='symbol'){
     const old=C.boundsOf(e,project,pageIndex()),oldCenter={x:old.x+old.w/2,y:old.y+old.h/2},dest=rotatePointAbout(oldCenter.x,oldCenter.y,cx,cy,angle),q=C.clone(e);
     q.rotation=C.num(((q.rotation||0)+angle)%360);const nb=C.boundsOf(q,project,pageIndex());return C.moved(q,dest.x-(nb.x+nb.w/2),dest.y-(nb.y+nb.h/2));
   }
   if(e.type==='legend')throw Error('Explode a live legend before rotating it.');
   return C.rotatedEntityAround(e,angle,cx,cy);
 }
 function tryStartRotate(target,world){
   if(transformMode!=='rotate'||!selection||target.scope!==selection.scope||target.id!==selection.id||!canRotateSelection())return false;
   const h=handles().find(h=>Math.hypot(world.x-target.ox-h.x,world.y-h.y)<pixelSize()*10);if(!h)return false;
   const b=selectionBounds(),center={x:b.x+b.w/2,y:b.y+b.h/2},q={x:world.x-target.ox,y:world.y};
   rotating={target,center,originals:C.clone(selectedEntities()),startAngle:Math.atan2(q.y-center.y,q.x-center.x),angle:0,preview:null};pointer={type:'rotate'};return true;
 }
 function updateRotate(world){
   const r=rotating;if(!r)return;const q={x:world.x-r.target.ox,y:world.y},a=Math.atan2(q.y-r.center.y,q.x-r.center.x),raw=(a-r.startAngle)*180/Math.PI;
   r.angle=Math.round(raw/90)*90;r.preview=r.originals.map(e=>rotateEntityForSelection(e,r.angle,r.center.x,r.center.y));
 }
 function rotateSelection90(){
   const all=selectedEntities();if(!all.length)return;if(!canRotateSelection()){toast('Explode a live legend before rotating it.',true);return;}
   const b=selectionBounds(),cx=b.x+b.w/2,cy=b.y+b.h/2;change(()=>replaceSelected(all.map(e=>rotateEntityForSelection(e,90,cx,cy))));transformMode='rotate';
 }
 function replaceSelected(transformed){const arr=listFor(selection);for(const e of transformed){const i=arr.findIndex(q=>q.id===e.id);if(i>=0)arr[i]=e;}}
 function numericResize(axis,value){
   const all=selectedEntities();if(!all.length)return;const b=selectionBounds();
   if(!Number.isFinite(value)||value<=0||value>1e7){toast('Enter a positive size.',true);render();return;}
   if(b[axis]<1e-8){toast('This dimension is zero. Edit the line endpoints instead.',true);return;}
   const f=value/b[axis],keep=mustKeepAspect()||$('keepAspect').checked,sx=axis==='w'||keep?f:1,sy=axis==='h'||keep?f:1;
   change(()=>replaceSelected(all.map(e=>C.scaledEntity(e,sx,sy,b.x,b.y))));
 }
 function fillLegendPanel(e){
   $('legendHeading').value=e.heading||'LEGEND';$('legendSource').value=e.source||'manual';$('legendWidth').value=e.w||130;$('legendFont').value=e.fontSize||2.5;
   $('legendEntries').value=(e.entries||[]).map(r=>r.abbrev+' - '+r.translation).join('\n');$('legendEnumerate').checked=!!e.enumerate;$('legendBorder').checked=e.border!==false;
 }
 function legendFromPanel(){
   return C.entity('legend',{x:0,y:0,w:validNumber('legendWidth',40,5000),fontSize:validNumber('legendFont',.5,20),scale:1,
     heading:C.text($('legendHeading').value)||'LEGEND',source:$('legendSource').value,enumerate:$('legendEnumerate').checked,border:$('legendBorder').checked,entries:C.parseLegend($('legendEntries').value)});
 }
 function startPlacement(e){
   if(mode==='title'||mode==='part'){mode='sheet';fit(false);}cancel();tool=e.type==='symbol'?'part':e.type==='group'?'import':'legend';placing={entity:e,target:null,preview:null};render();
   toast('Click the page to place the '+(e.type==='symbol'?'part':e.type==='group'?'imported group':'legend')+'. Escape cancels.');
 }
 function placementAt(target,world){
   const e=C.clone(placing.entity),q=localPoint(target,world),b=C.boundsOf(e,project,indexFor(target));
   if(e.type==='group')return C.moved(e,q.x-b.x,q.y-b.y);
   e.x=C.num(Math.max(0,Math.min(target.width-b.w,q.x)));e.y=C.num(Math.max(0,Math.min(target.height-b.h,q.y)));return e;
 }
 function placeAt(target,world){
   if(target.scope!=='page')return;const e=placementAt(target,world),b=C.boundsOf(e,project,indexFor(target));
   if(e.type!=='group'&&(b.w>target.width||b.h>target.height)){toast('This object is larger than the page. Reduce its size or choose a larger page.',true);return;}
   if(e.type==='legend'&&e.source==='manual'&&!e.entries.length){toast('Add legend entries first, or choose live parts.',true);return;}
   e.id=C.uid();change(()=>{listFor(target).push(e);setSelection(target,[e.id]);placing=null;tool='select';});
   if(e.type==='legend')fillLegendPanel(e);
   if(e.type==='group'){fitSelection();toast('Imported as one group. Blue corners resize; MOVE drags it. Ungroup exposes the members.');}
 }
 function libraryDef(){const items=libraryItems();return items.find(d=>d.id===$('partList').value)||items[0];}
 function renderLibrary(){
   const all=libraryItems(),query=$('partSearch').value.trim().toLowerCase(),items=all.filter(d=>(d.name+' '+d.abbreviation+' '+d.description).toLowerCase().includes(query));
   const select=$('partList'),old=select.value;select.replaceChildren();
   for(const d of items){const option=document.createElement('option');option.value=d.id;option.textContent=d.name+(customPartById(d.id)?' *':'');select.appendChild(option);}
   if(items.some(d=>d.id===old))select.value=old;else if(items.length)select.value=items[0].id;
   $('placePartBtn').disabled=!items.length;
   const d=items.find(d=>d.id===select.value),host=$('partPreview');host.replaceChildren();
   $('partsCount').textContent=all.length+' part'+(all.length===1?'':'s');
   const defaults=C.defaultLibrary().length,custom=(project.customLibrary||[]).length;
   $('partsSourceInfo').textContent='Master defaults: parts-library.json ('+defaults+'). Project custom/overrides: '+custom+'. A * marks a custom part or override.';
   const hasCustom=!!(d&&customPartById(d.id));
   $('removeCustomPartBtn').disabled=!hasCustom;
   $('removeCustomPartBtn').textContent=hasCustom&&defaultPartById(d.id)?'Revert selected override':'Remove custom part';
   $('clearCustomLibraryBtn').disabled=!custom;
   if(d){
     const e=C.instantiatePart(d,'',0,0,''),b=C.boundsOf(e,project,pageIndex());
     const w=Math.max(60,b.w+12),h=Math.max(24,b.h+8);
     host.setAttribute('viewBox',`${b.x-(w-b.w)/2} ${-b.y-b.h-(h-b.h)/2} ${w} ${h}`);
     for(const q of C.symbolGeometry(e))renderEntity(host,q,0,{});
   }
 }
 // Part designer side panel: part tiles, details, status and the single Download button.
 function renderDesigner(){
   const panel=$('designerPanel');panel.hidden=mode!=='part';if(panel.hidden)return;
   const d=designer(),part=designerPart(),host=$('designerTiles');host.replaceChildren();
   for(const p of d.parts){
     const tile=document.createElement('button');tile.type='button';tile.className='part-tile'+(p.id===d.current?' active':'');tile.title=p.name||'Unnamed part';
     const svg=document.createElementNS(NS,'svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('preserveAspectRatio','xMidYMid meet');
     if(p.geometry.length){const b=C.unionBounds(p.geometry.map(e=>entityBounds(e))),pad=Math.max(b.w,b.h)*.12+1;svg.setAttribute('viewBox',`${b.x-pad} ${-b.y-b.h-pad} ${b.w+2*pad} ${b.h+2*pad}`);for(const q of p.geometry)renderEntity(svg,q,0,{});}
     const label=document.createElement('span');label.textContent=p.name||'(unnamed)';tile.append(svg,label);
     tile.onclick=()=>selectDesignerPart(p.id);host.appendChild(tile);
   }
   $('designerCount').textContent=d.parts.length+' part'+(d.parts.length===1?'':'s');
   for(const [id,key] of [['designerName','name'],['designerPrefix','prefix'],['designerAbbrev','abbreviation'],['designerDescription','description']]){setInput(id,part?part[key]||'':'');$(id).disabled=!part;}
   $('designerCopyBtn').disabled=$('designerDeleteBtn').disabled=!part;
   let key=null,problem='';try{key=libraryKey(designerLibraryParts());}catch(e){problem=e.message;}
   const same=key&&key===libraryKey(C.defaultLibrary()),downloaded=key&&key===d.downloadedKey,st=$('designerStatus');
   st.textContent=problem?'Needs attention':same?'Same as published':downloaded?'Downloaded - push to publish':'Changed - not downloaded';
   st.className='pill '+(problem?'warn':same?'':'changed');
   $('designerProblem').textContent=problem;$('designerProblem').hidden=!problem;
 }
 function selectDesignerPart(id){const d=designer();if(d.current===id)return;selection=null;pending=null;poly=null;breaking=null;d.current=id;fit(false);render();}
 function openDesigner(partId){const d=designer();if(partId&&d.parts.some(p=>p.id===partId))d.current=partId;mode='part';selection=null;pending=null;placing=null;poly=null;tool='select';fit(false);render();}
 // Selected drawing objects -> a new part in the designer (shapes only, outline at the pad).
 function sendSelectionToDesigner(){
   const all=selectedEntities();if(!all.length){toast('Select the shapes for the part first.');return;}
   if(C.walkEntities(all).some(e=>e.type==='legend')){toast('A live legend cannot be a part. Explode it first.',true);return;}
   const geom=flatPrimitives(all),b=C.unionBounds(geom.map(C.rawBounds)),src=all.length===1&&all[0].type==='symbol'?all[0]:null;
   const part={id:newPartId(),name:src?src.name+' (new)':'New part',prefix:src?src.prefix||'P':'P',abbreviation:src?src.abbreviation||'':'',description:src?src.description||'':'',
     geometry:geom.map(e=>C.copyEntity(C.moved(e,PART_PAD-b.x,PART_PAD-b.y)))};
   change(()=>{const d=designer();d.parts.push(part);d.current=part.id;});
   openDesigner(part.id);setTimeout(()=>{$('designerName').focus();$('designerName').select();},0);
   toast('Sent '+geom.length+' shape'+(geom.length===1?'':'s')+' to the Part designer. Give it a name, then Download library.');
 }
 function designerHandlers(){
   for(const [id,key] of [['designerName','name'],['designerPrefix','prefix'],['designerAbbrev','abbreviation'],['designerDescription','description']])
     $(id).oninput=()=>{const v=C.text($(id).value);change(()=>{const p=designerPart();if(p)p[key]=v;});};
   $('designerNewBtn').onclick=()=>{const part={id:newPartId(),name:'New part',prefix:'P',abbreviation:'',description:'',geometry:[]};
     change(()=>{const d=designer();d.parts.push(part);d.current=part.id;selection=null;});fit(false);render();$('designerName').focus();$('designerName').select();};
   $('designerCopyBtn').onclick=()=>{const p=designerPart();if(!p)return;const copy={...C.clone(p),id:newPartId(),name:p.name+' copy',geometry:p.geometry.map(C.copyEntity)};
     change(()=>{const d=designer();d.parts.splice(d.parts.indexOf(designerPart())+1,0,copy);d.current=copy.id;selection=null;});};
   $('designerDeleteBtn').onclick=()=>{const p=designerPart();if(!p)return;
     change(()=>{const d=designer(),i=d.parts.findIndex(q=>q.id===p.id);d.parts.splice(i,1);d.current=(d.parts[i]||d.parts[i-1]||{}).id||null;selection=null;});
     fit(false);render();toast('Deleted "'+p.name+'". Ctrl+Z brings it back.');};
   $('designerDownloadBtn').onclick=()=>{
     try{
       const parts=designerLibraryParts(),old=window.PageBuilderDefaultLibrary||{};
       const data={format:'PageBuilderPartsLibrary',version:1,name:old.name||'Page Builder Default Parts',description:old.description||'Master default symbol library for Page Builder.',parts};
       download('parts-library.json',JSON.stringify(data,null,2)+'\n','application/json');
       designer().downloadedKey=libraryKey(parts);backup();render();
       toast('Downloaded parts-library.json ('+parts.length+' parts). Replace docs/parts-library.json in the repo, then commit and push in GitHub Desktop.');
     }catch(e){toast('Not downloaded: '+e.message,true);}
   };
   $('designerDiscardBtn').onclick=()=>{change(()=>{project.partDesigner=freshDesigner();selection=null;});fit(false);render();toast('Draft discarded; showing the published library. Ctrl+Z brings the draft back.');};
   $('sendToDesignerBtn').onclick=sendSelectionToDesigner;
   $('editPartBtn').onclick=()=>{const def=libraryDef();if(!def)return;
     if(!designer().parts.some(p=>p.id===def.id)){toast('That is a project custom part, not in the official library. Place it, select it, and use Send selection to Part designer.');return;}
     openDesigner(def.id);};
 }
 function customPartFromSelection(){
   const all=selectedEntities();if(!all.length)throw Error('Select the objects for the part first.');
   if(C.walkEntities(all).some(e=>e.type==='legend'))throw Error('A live legend is not a part definition. Explode it first if needed.');
   const geom=all.flatMap(e=>C.expandEntity(e,project,pageIndex())),b=C.unionBounds(geom.map(C.rawBounds));
   const name=C.text($('customPartName').value).trim();if(!name)throw Error('Enter a part name.');
   return C.validateLibrary([{id:C.uid(),name,prefix:C.text($('customPrefix').value).trim()||'P',abbreviation:C.text($('customAbbrev').value).trim(),description:C.text($('customDescription').value).trim(),geometry:geom.map(e=>C.moved(e,-b.x,-b.y))}])[0];
 }
 function featureSample(){
   const p=C.newProject();p.pages=[C.newPage(1),C.newPage(2)];p.pages[0].title='SYMBOLS + LEGEND';p.pages[1].title='RESIZE + REUSE';
   for(const q of p.pages){q.number='PB-DEMO';q.drawnBy='SENS';q.checked='';q.model='EDITOR TEST';q.revision='A';}
   const a=p.pages[0],b=p.pages[1];
   a.entities.push(C.entity('text',{x:18,y:247,h:4,text:'Reusable symbols'}),C.entity('text',{x:18,y:237,h:2.5,text:'Drafting examples - not a connected circuit'}));
   const positions=[['std-no',20,196],['std-nc',73,196],['std-coil',128,196],['std-3no',20,144],['std-ethernet',74,140],['std-ntc',134,150]];
   const lib=C.mergedLibrary(p);
   for(const [id,x,y] of positions){const def=lib.find(d=>d.id===id);if(def)a.entities.push(C.instantiatePart(def,'',x,y));}
   a.entities.push(C.entity('legend',{x:18,y:60,w:177,fontSize:2.4,scale:1,heading:'LEGEND',source:'page',entries:[],enumerate:true,border:true}));
   b.entities.push(C.entity('text',{x:18,y:247,h:4,text:'Select, resize, and reuse'}),C.entity('text',{x:18,y:235,h:2.5,text:'Drag the blue handles. Exact sizes are in the sidebar.'}));
   b.entities.push(C.entity('rect',{x1:22,y1:168,x2:72,y2:208}),C.entity('text',{x:22,y:217,h:2.5,text:'50 x 40 mm rectangle'}));
   b.entities.push(C.entity('line',{x1:25,y1:139,x2:125,y2:139}),C.entity('text',{x:25,y:146,h:2.5,text:'100 mm test line'}));
   b.entities.push(C.entity('circle',{x:143,y:187,r:15}),C.entity('text',{x:118,y:211,h:2.5,text:'30 mm circle'}));
   b.entities.push(C.entity('text',{x:22,y:96,h:2.5,text:'Shift-click pieces or drag a selection box.'}),C.entity('text',{x:22,y:86,h:2.5,text:'Then choose Save selection as a part.'}));
   // Demo groups retain their editable primitives and labels.
   const q=b.entities;
   q[8].text='Box select or Shift-click, then Group (Ctrl+G).';
   q[9].text='Ungroup (Ctrl+Shift+G) edits the individual pieces.';
   b.entities=[q[0],q[1],C.makeGroup([q[2],q[3]],'Frame + caption'),C.makeGroup([q[4],q[5]],'100 mm reference'),q[6],q[7],q[8],q[9]];
   return p;
 }
 function featureHandlers(){
   $('partSearch').oninput=renderLibrary;$('partList').onchange=()=>{renderLibrary();};
   $('placePartBtn').onclick=()=>{const d=libraryDef();if(!d)return;startPlacement(C.instantiatePart(d,'',0,0,''));};
   $('editLegendBtn').onclick=()=>{$('legendSettings').open=true;$('legendSettings').scrollIntoView({block:'nearest'});};
   $('placeLegendBtn').onclick=()=>{try{startPlacement(legendFromPanel());}catch(e){toast(e.message,true);}};
   $('updateLegendBtn').onclick=()=>{const e=selectedEntity();if(!e||e.type!=='legend')return;try{const n=legendFromPanel();change(()=>Object.assign(e,{...n,id:e.id,x:e.x,y:e.y,scale:e.scale}));}catch(err){toast(err.message,true);}};
   $('resizeWidth').onchange=()=>numericResize('w',Number($('resizeWidth').value));$('resizeHeight').onchange=()=>numericResize('h',Number($('resizeHeight').value));
   $('applyScaleBtn').onclick=()=>{const all=selectedEntities();if(!all.length)return;const b=selectionBounds(),v=Number($('resizePercent').value)/100;if(!Number.isFinite(v)||v<=0||v>1000){toast('Enter a positive scale percentage (up to 100000%).',true);return;}change(()=>replaceSelected(all.map(e=>C.scaledEntity(e,v,v,b.x,b.y))));$('resizePercent').value=100;};
   $('rotateSelectionBtn').onclick=rotateSelection90;
   $('explodeBtn').onclick=()=>{const e=selectedEntity();if(!e||!['symbol','legend','group'].includes(e.type))return;change(()=>{const arr=listFor(selection),i=arr.findIndex(q=>q.id===e.id),geometry=C.expandEntity(e,project,indexFor(selection));geometry.forEach(q=>q.id=C.uid());arr.splice(i,1,...geometry);setSelection(selection,geometry.map(q=>q.id));});toast('Converted to separate drawing objects. Undo restores the part or live legend.');};
   for(const [id,key] of [['selectedRef','ref'],['selectedValue','value'],['selectedAbbrev','abbreviation'],['selectedDescription','description']])$(id).oninput=()=>{const e=selectedEntity();if(e&&e.type==='symbol'){const v=C.text($(id).value);change(()=>e[key]=v);}};
   $('savePartBtn').onclick=()=>{if(!selectedEntities().length)return;const e=selectedEntity();$('customPartName').value=e&&e.type==='symbol'?e.name+' (custom)':'';$('customPrefix').value=e?.prefix||'P';$('customAbbrev').value=e?.abbreviation||'';$('customDescription').value=e?.description||'';$('partSaveError').textContent='';$('savePartDialog').showModal();};
   $('cancelPartSaveBtn').onclick=()=>$('savePartDialog').close();
   $('savePartForm').onsubmit=evt=>{evt.preventDefault();try{const d=customPartFromSelection();if((project.customLibrary||[]).length>=500)throw Error('Maximum 500 custom library parts.');change(()=>project.customLibrary.push(d));$('savePartDialog').close();$('partSearch').value='';renderLibrary();$('partList').value=d.id;renderLibrary();toast('Custom part saved in this project. Save project to keep it, or Save full library to make a master JSON.');}catch(e){$('partSaveError').textContent=e.message;}};
   $('exportLibraryBtn').onclick=()=>download('parts-library.json',JSON.stringify({format:'PageBuilderPartsLibrary',version:1,name:'Page Builder Parts Library',parts:libraryItems().map(d=>({...d,builtin:true}))},null,2),'application/json');
   $('exportCustomLibraryBtn').onclick=()=>download('page-builder-custom-parts.json',JSON.stringify({format:'PageBuilderPartsLibrary',version:1,name:'Project custom parts and overrides',parts:project.customLibrary||[]},null,2),'application/json');
   $('openMasterLibraryBtn').onclick=()=>$('masterLibraryInput').click();
   $('masterLibraryInput').onchange=async evt=>{const f=evt.target.files[0];if(!f)return;try{if(f.size>10*1024*1024)throw Error('Library exceeds 10 MB.');const data=JSON.parse(await f.text());if(data.format!=='PageBuilderPartsLibrary'||data.version!==1)throw Error('Not a Page Builder parts library.');const parts=C.validateLibrary(data.parts);window.PageBuilderDefaultLibrary={...data,parts};renderLibrary();toast('Session master library loaded: '+parts.length+' parts. Project custom overrides are still applied.');}catch(e){toast('Master library not loaded: '+e.message,true);}evt.target.value='';};
   $('importLibraryBtn').onclick=()=>$('libraryInput').click();
   $('libraryInput').onchange=async evt=>{const f=evt.target.files[0];if(!f)return;try{if(f.size>10*1024*1024)throw Error('Library exceeds 10 MB.');const data=JSON.parse(await f.text());if(data.format!=='PageBuilderPartsLibrary'||data.version!==1)throw Error('Not a Page Builder parts library.');const parts=C.validateLibrary(data.parts).map(d=>({...d,builtin:false}));const oldIds=new Set((project.customLibrary||[]).map(d=>d.id));let replaced=0,added=0;change(()=>{project.customLibrary=project.customLibrary||[];for(const d of parts){const i=project.customLibrary.findIndex(q=>q.id===d.id);if(i>=0){project.customLibrary[i]=d;replaced++;}else{project.customLibrary.push(d);added++;}}if(project.customLibrary.length>500)throw Error('Maximum 500 custom library parts.');});toast('Library merged by ID: '+added+' added, '+replaced+' replaced. Matching IDs do not duplicate.');renderLibrary();}catch(e){toast('Library not loaded: '+e.message,true);}evt.target.value='';};
   $('removeCustomPartBtn').onclick=()=>{const id=$('partList').value,i=(project.customLibrary||[]).findIndex(d=>d.id===id);if(i<0)return;change(()=>project.customLibrary.splice(i,1));renderLibrary();toast(defaultPartById(id)?'Custom override removed; bundled default restored.':'Custom part removed.');};
   $('clearCustomLibraryBtn').onclick=()=>{if(!(project.customLibrary||[]).length)return;if(!confirm('Remove all project custom parts and overrides? Placed symbols stay unchanged.'))return;change(()=>project.customLibrary=[]);renderLibrary();toast('Project custom parts cleared.');};
   $('reloadDefaultsBtn').onclick=()=>{window.PageBuilderDefaultLibrary=C.clone(bundledDefaultLibrary);renderLibrary();toast('Bundled master library reloaded. Project custom parts were not changed.');};
   $('gridStyle').onchange=()=>{gridStyle=$('gridStyle').value;saveEditorState();};
   for(const [id,key] of [['productionStartDate','productionStartDate'],['productionEndDate','productionEndDate'],['modelField','model'],['drawnBy','drawnBy'],['checked','checked'],['scaleField','scale']])$(id).oninput=()=>{const v=C.text($(id).value);change(()=>page()[key]=v);};
 }


 function activeTarget(){
   if(mode==='part')return partTarget()||{scope:'part',id:null,ox:0,width:100,height:70};
   return mode==='title'?{scope:'title',id:null,ox:0,width:project.titleBlock.width,height:project.titleBlock.height}:
     {scope:'page',id:page().id,ox:mode==='model'?C.origin(project,pageIndex()).x:0,width:project.paper.width,height:project.paper.height};
 }
 function selectAll(){
   cancel();const t=activeTarget();setSelection(t,listFor(t).map(e=>e.id));tool='select';render();
 }
 function moveGrip(){
   const es=selectedEntities();if(!es.length)return null;const b=C.unionBounds(es.map(displayedEntity).map(entityBounds));
   return {x:b.x+b.w/2,y:b.y+b.h+pixelSize()*16};
 }
 function tryStartMoveGrip(world){
   const t=selectionTarget(),g=moveGrip();if(!t||!g)return false;
   if(Math.abs(world.x-t.ox-g.x)>pixelSize()*24||Math.abs(world.y-g.y)>pixelSize()*11)return false;
   moving={target:t,originals:C.clone(selectedEntities()),start:world,dx:0,dy:0};pointer={type:'move'};return true;
 }
 function moveSelection(dx,dy){
   if(!Number.isFinite(dx)||!Number.isFinite(dy)||Math.abs(dx)>1e9||Math.abs(dy)>1e9){toast('Enter a valid coordinate.',true);return;}
   const all=selectedEntities();if(!all.length)return;change(()=>replaceSelected(all.map(e=>C.moved(e,dx,dy))));
 }
 function groupSelected(){
   const all=selectedEntities();if(!all.length||(all.length===1&&all[0].type==='group'))return;
   const t=selectionTarget(),ids=new Set(selectedIds());
   const depth=e=>e.type==='group'?1+Math.max(...e.entities.map(depth)):0;
   if(Math.max(...all.map(depth))>=16){toast('Maximum nested group depth reached.',true);return;}
   change(()=>{const arr=listFor(t),i=arr.findIndex(e=>ids.has(e.id)),g=C.makeGroup(all,'Group');
     for(let j=arr.length-1;j>=0;j--)if(ids.has(arr[j].id))arr.splice(j,1);
     arr.splice(i,0,g);setSelection(t,[g.id]);
   });toast('Grouped. Click any member to move the whole group; Ungroup restores the pieces.');
 }
 function ungroupSelected(){
   const all=selectedEntities();if(!all.some(e=>e.type==='group'))return;
   const ids=new Set(selectedIds()),t=selectionTarget();
   change(()=>{const arr=listFor(t),next=[];
     for(let i=arr.length-1;i>=0;i--){const e=arr[i];if(!ids.has(e.id))continue;
       if(e.type==='group'){arr.splice(i,1,...e.entities);next.push(...e.entities.map(q=>q.id));}else next.push(e.id);
     }setSelection(t,next);
   });toast('Ungrouped one level. Members stay selected; nested parts/groups keep their structure.');
 }
 function fitSelection(){
   if(!selectedEntities().length)return;const t=selectionTarget(),b=selectionBounds(),r=canvas.getBoundingClientRect(),aspect=r.width/Math.max(1,r.height);
   let w=Math.max(10,b.w*1.25),h=Math.max(10,b.h*1.3);if(w/h<aspect)w=h*aspect;else h=w/aspect;
   camera={x:t.ox+b.x+b.w/2-w/2,y:-b.y-b.h/2-h/2,w,h};renderCanvas();
 }
 function insertImported(p){
   const checked=C.validateProject(p);if(checked.pages.length!==1)throw Error('Multi-page imports must be opened as a new project so their recovered Sheets are preserved.');
   const es=checked.pages[0].entities;if(!es.length)throw Error('The imported drawing is empty.');
   const byName=new Map((project.sourceLayers||[]).map(l=>[l.name,l]));for(const l of checked.sourceLayers||[])if(!byName.has(l.name))byName.set(l.name,C.clone(l));project.sourceLayers=Array.from(byName.values());
   const g=es.length===1&&es[0].type==='group'?C.copyEntity(es[0]):C.makeGroup(es,checked.pages[0].title||'Imported drawing',{imported:true});
   const b=C.boundsOf(g,project,pageIndex());startPlacement(C.moved(g,-b.x,-b.y));
 }
 function loadImported(p){
   const checked=C.validateProject(p);replaceProject(checked);
   if(page().entities.length===1&&page().entities[0].type==='group'){setSelection(activeTarget(),[page().entities[0].id]);render();}
 }
 $('groupBtn').onclick=groupSelected;$('ungroupBtn').onclick=ungroupSelected;$('selectAllBtn').onclick=selectAll;$('fitSelectionBtn').onclick=fitSelection;
 $('groupName').onchange=()=>{const e=selectedEntity();if(e?.type==='group'){const name=C.text($('groupName').value).trim()||'Group';change(()=>e.name=name);}};
 for(const [id,key] of [['selectionX','x'],['selectionY','y']])$(id).onchange=()=>{const value=Number($(id).value),b=selectionBounds();moveSelection(key==='x'?value-b.x:0,key==='y'?value-b.y:0);};

 featureHandlers();designerHandlers();
 const observer=new ResizeObserver(()=>{
  if(!viewInitialized)fit(false);
  else {const r=canvas.getBoundingClientRect();const h=camera.w*Math.max(1,r.height)/Math.max(1,r.width);camera.y+=(camera.h-h)/2;camera.h=h;}
  renderCanvas();
 });observer.observe($('stage'));
 window.addEventListener('error',evt=>{if(evt.message){$('bootError').hidden=false;$('bootError').textContent='Drawing engine error: '+evt.message;}});
 window.PageBuilder=Object.freeze({loadImported,insertImported,getProject:()=>C.clone(project),getView:()=>({mode,tool,camera:{...camera},pending:!!pending||!!placing,selectedPageId,selection:selection?C.clone(selection):null,transformMode,showHiddenLayers}),exportDXF:()=>C.dxf(project)});
 fit(false);render();$('bootError').hidden=true;
 // On the live site, read parts-library.json itself, so a pushed library update needs no
 // build step. parts-library.js (generated by build.py) remains the offline / file:// copy.
 if(/^https?:$/.test(location.protocol))fetch('parts-library.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(data=>{
   if(!data||data.format!=='PageBuilderPartsLibrary'||data.version!==1||!Array.isArray(data.parts))return;
   C.validateLibrary(data.parts);window.PageBuilderDefaultLibrary=data;bundledDefaultLibrary=C.clone(data);render();
 }).catch(()=>{});
 if(restored)toast(project.migrationInfo?.library||'Restored the last browser backup. Save project for a portable JSON copy.');
})();

