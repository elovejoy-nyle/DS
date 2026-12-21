/* Page Builder CAD import adapter. Original code for this application.
 * Decoder data schema: @mlightcad/libredwg-web 0.7.x.
 * This adapter never writes the source drawing and never makes network requests.
 * Source layer state is preserved: off/frozen geometry remains in the project/export but is hidden in the editor by default.
 * Unsupported entities and approximations are collected in a report.
 */
(function(root){
'use strict';
const TAU=Math.PI*2, DEG=180/Math.PI, LIMIT=60000;
const number=(v,d=0)=>Number.isFinite(Number(v))?Number(v):d;
const point=p=>Array.isArray(p)?{x:number(p[0]),y:number(p[1]),z:number(p[2])}:{x:number(p&&p.x),y:number(p&&p.y),z:number(p&&p.z)};
const identity=[1,0,0,1,0,0];
const entries=t=>Array.isArray(t)?t:(t&&Array.isArray(t.entries)?t.entries:[]);
const prop=(o,names,d)=>{for(const n of names)if(o&&o[n]!==undefined&&o[n]!==null)return o[n];return d;};
const pprop=(o,names)=>point(prop(o,names,{x:0,y:0,z:0}));
const apply=(m,p)=>({x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]});
function multiply(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];}
function rotation(a,x=0,y=0,sx=1,sy=1){const c=Math.cos(a),s=Math.sin(a);return [c*sx,s*sx,-s*sy,c*sy,x,y];}
function scalar(m){const x=Math.hypot(m[0],m[1]),y=Math.hypot(m[2],m[3]);return {x,y,uniform:Math.abs(x-y)<1e-8*Math.max(1,x,y)&&Math.abs(m[0]*m[2]+m[1]*m[3])<1e-8*Math.max(1,x*y),det:m[0]*m[3]-m[1]*m[2]};}
function angleSweep(a,b,ccw=true){let d=ccw?b-a:a-b;while(d<0)d+=TAU;return Math.abs(d)<1e-10?TAU:Math.min(d,TAU);}
const unitTable={1:['inches',25.4],2:['feet',304.8],4:['millimetres',1],5:['centimetres',10],6:['metres',1000],7:['kilometres',1e6],8:['microinches',0.0000254],9:['mils',0.0254],10:['yards',914.4],11:['angstroms',1e-7],12:['nanometres',1e-6],13:['microns',0.001],14:['decimetres',100],15:['decametres',10000],16:['hectometres',100000],21:['US survey feet',1200000/3937]};
function plainText(s){
 return String(s==null?'':s).replace(/\\U\+([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
 .replace(/%%d/gi,'\u00b0').replace(/%%p/gi,'\u00b1').replace(/%%c/gi,'\u2300')
 .replace(/\\P/g,'\n').replace(/\\~/g,' ').replace(/\\[LlOoKk]/g,'')
 .replace(/\\S([^;]*);/g,(_,v)=>v.replace(/[\^#]/g,'/'))
 .replace(/\\[ACcFfHhQqTtWwpa][^;]*;/g,'').replace(/[{}]/g,'').replace(/\\([\\{}])/g,'$1');
}
function extractPageWindows(db,paperRecords){
 const layouts=(db.objects&&db.objects.LAYOUT)||[];
 const named=layouts.filter(l=>!/^(model)?$/i.test(String(prop(l,['layoutName','layout_name','name'],'')).trim())).slice().sort((a,b)=>number(prop(a,['tabOrder','tab_order'],0))-number(prop(b,['tabOrder','tab_order'],0)));
 const records=paperRecords||[];
 const windows=[];
 const asPoint=v=>point(v||{});
 function viewportWindow(v){
  const id=number(prop(v,['id','viewportId','viewport_id','number','viewportNumber'],0));
  if(id===1)return null;
  const vc=asPoint(prop(v,['viewCenter','view_center','VIEWCTR','viewCtr'],null));
  const ph=Math.abs(number(prop(v,['height','paperHeight','paper_height'],0))),pw=Math.abs(number(prop(v,['width','paperWidth','paper_width'],0)));
  let vh=Math.abs(number(prop(v,['viewHeight','view_height','VIEWSIZE','viewSize'],0))),vw=Math.abs(number(prop(v,['viewWidth','view_width'],0)));
  if(!(vh>0)&&vw>0&&pw>0&&ph>0)vh=vw*ph/pw;
  if(!(vw>0)&&vh>0&&pw>0&&ph>0)vw=vh*pw/ph;
  if(!(vh>0&&vw>0)||!Number.isFinite(vc.x)||!Number.isFinite(vc.y))return null;
  const twist=number(prop(v,['twistAngle','twist_angle','viewTwist','view_twist'],0));
  if(Math.abs(twist)>1e-7)return null; // page repair currently assumes axis-aligned schematic pages.
  return {x:vc.x-vw/2,y:vc.y-vh/2,w:vw,h:vh,paperViewportWidth:pw,paperViewportHeight:ph,viewportId:id};
 }
 records.forEach((record,i)=>{
  const viewports=(record.entities||[]).filter(e=>e&&e.type==='VIEWPORT').map(viewportWindow).filter(Boolean);
  if(!viewports.length)return;
  // The dominant viewport is the best representation of the sheet's model page; details are smaller.
  viewports.sort((a,b)=>(b.paperViewportWidth*b.paperViewportHeight)-(a.paperViewportWidth*a.paperViewportHeight));
  const layout=named[i]||{};
  const name=String(prop(layout,['layoutName','layout_name','name'],'Page '+(i+1)))||('Page '+(i+1));
  let paperWidth=Math.abs(number(prop(layout,['paperWidth','paper_width','plotPaperWidth','plot_paper_width'],0)));
  let paperHeight=Math.abs(number(prop(layout,['paperHeight','paper_height','plotPaperHeight','plot_paper_height'],0)));
  // Plot settings in DXF commonly store paper width/height directly in mm.
  if(!(paperWidth>=50&&paperWidth<=5000))paperWidth=0;
  if(!(paperHeight>=50&&paperHeight<=5000))paperHeight=0;
  windows.push({...viewports[0],name,tabOrder:number(prop(layout,['tabOrder','tab_order'],i+1)),paperWidth,paperHeight,source:'layout'});
 });
 return windows.sort((a,b)=>a.tabOrder-b.tabOrder);
}

function decodeDatabase(db,options={}){
 if(!db||!Array.isArray(db.entities))throw Error('The DWG reader returned an unrecognized database. Save the diagnostic JSON so the adapter can be updated.');
 const report={sourceName:options.name||'Drawing',sourceEntityTypes:{},expandedEntityTypes:{},skipped:{},approximated:{},notes:[],decoderStats:options.stats||{},decodedModelEntities:db.entities.length};
 const bump=(obj,key,n=1)=>obj[key]=(obj[key]||0)+n;
 const skipped=(reason,e)=>{bump(report.skipped,reason);if(e&&report.examples===undefined)report.examples=[];if(e&&report.examples.length<30)report.examples.push({type:e.type,handle:e.handle,reason});};
 const approximation=reason=>bump(report.approximated,reason);
 const layers=new Map(entries(db.tables&&db.tables.LAYER).map(x=>[x.name,x]));
 const blocks=new Map(entries(db.tables&&db.tables.BLOCK_RECORD).map(x=>[x.name,x]));
 const blockRecords=entries(db.tables&&db.tables.BLOCK_RECORD);
 const modelRecord=blockRecords.find(b=>/^\*?model_space$/i.test(b.name));
 const paperRecords=blockRecords.filter(b=>/^\*?paper_space/i.test(b.name));
 const paperOwners=new Set(paperRecords.map(b=>b.handle).filter(Boolean));
 const paperEntityHandles=new Set(paperRecords.flatMap(b=>(b.entities||[]).flatMap(e=>[e.handle,...(e.attribs||[]).map(a=>a.handle)])).filter(Boolean));
 // LibreDWG-Web's entity list can include paper-space objects without an isInPaperSpace flag.
 // Prefer the actual Model block ownership list; otherwise classify by owner handles.
 const source=modelRecord&&modelRecord.entities&&modelRecord.entities.length?modelRecord.entities:db.entities;
 report.decodedModelEntities=source.filter(e=>!e.isInPaperSpace&&!paperOwners.has(e.ownerBlockRecordSoftId)&&!paperEntityHandles.has(e.handle)).length;
 if(paperRecords.length)report.skipped['Paper-space definitions (Model import only)']=paperRecords.reduce((n,b)=>n+(b.entities||[]).length,0);
 const attachedRootHandles=new Set(source.filter(e=>e.type==='INSERT').flatMap(e=>(e.attribs||[]).map(a=>a.handle)).filter(Boolean));
 const output=[];let sourceGroup=null,sourceCounter=0;
 if(number(report.decoderStats.unknownEntityCount)>0)report.skipped['Entities not described by the DWG decoder']=report.decoderStats.unknownEntityCount;
 function emit(type,props,source,layer){
  if(output.length>=LIMIT)throw Error('Import would exceed '+LIMIT+' objects. The current project has not been changed.');
  const e={id:'imp_'+output.length,type,...props,layer:layer||source.layer||'0',literal:true,sourceType:source.type,sourceHandle:String(source.handle||'')};
  if(source.isVisible===false)e.sourceInvisible=true;
  if(Number.isInteger(source.colorIndex))e.colorIndex=source.colorIndex;
  if(Number.isInteger(source.color)&&source.color>=0&&source.color<=0xffffff)e.trueColor=source.color;
  const ly=layers.get(e.layer);
  if((e.colorIndex===undefined||e.colorIndex===256)&&ly)e.colorIndex=ly.colorIndex;
  if(e.trueColor===undefined&&ly&&Number.isInteger(ly.color)&&ly.color>0)e.trueColor=ly.color;
  if(source.lineType&& !/^(bylayer|byblock|continuous)$/i.test(source.lineType))e.sourceLineType=source.lineType;
  else if(ly&&ly.lineType&&!/^continuous$/i.test(ly.lineType))e.sourceLineType=ly.lineType;
  if(sourceGroup){e.importGroup=sourceGroup.id;e.importGroupName=sourceGroup.name;}
  output.push(e);
 }
 function line(a,b,m,e,layer){a=apply(m,point(a));b=apply(m,point(b));emit('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y},e,layer);}
 function path(points,m,e,layer,closed=false){if(points.length<2){skipped('Empty or degenerate curve',e);return;}emit('path',{points:points.map(p=>apply(m,point(p))),closed},e,layer);}
 function arc(center,r,a,b,m,e,layer,ccw=true){
  center=point(center);r=Math.abs(number(r));if(!r){skipped('Zero-radius arc',e);return;}
  const sc=scalar(m),sweep=angleSweep(a,b,ccw);
  if(sc.uniform){const c=apply(m,center),p1=apply(m,{x:center.x+r*Math.cos(a),y:center.y+r*Math.sin(a)}),p2=apply(m,{x:center.x+r*Math.cos(b),y:center.y+r*Math.sin(b)});
   if(sweep>TAU-1e-8)emit('circle',{x:c.x,y:c.y,r:r*sc.x},e,layer);
   else {let start=Math.atan2(p1.y-c.y,p1.x-c.x)*DEG,end=Math.atan2(p2.y-c.y,p2.x-c.x)*DEG;if((sc.det<0)===ccw)[start,end]=[end,start];emit('arc',{x:c.x,y:c.y,r:r*sc.x,start,end},e,layer);}return;
  }
  approximation('Non-uniformly scaled arcs/circles converted to polylines');
  const n=Math.max(12,Math.min(720,Math.ceil(sweep/(Math.PI/90)))),ps=[];
  for(let i=0;i<=n;i++){const t=a+(ccw?1:-1)*sweep*i/n;ps.push({x:center.x+r*Math.cos(t),y:center.y+r*Math.sin(t)});}path(ps,m,e,layer,sweep>TAU-1e-8);
 }
 function poly(vertices,closed,m,e,layer){
  if(!vertices||vertices.length<2){skipped('Empty polyline',e);return;}
  const hasBulge=vertices.some(v=>Math.abs(number(v.bulge))>1e-10);
  if(!hasBulge){path(vertices.map(v=>v.position||v.point||v),m,e,layer,closed);return;}
  approximation('Bulged polylines split into editable lines/arcs');
  const n=vertices.length;
  for(let i=0;i<n-(closed?0:1);i++){
   const a=point(vertices[i].position||vertices[i]),b=point(vertices[(i+1)%n].position||vertices[(i+1)%n]),bulge=number(vertices[i].bulge);
   if(Math.abs(bulge)<1e-10){line(a,b,m,e,layer);continue;}
   const dx=b.x-a.x,dy=b.y-a.y,chord=Math.hypot(dx,dy);if(!chord)continue;
   const t=(1-bulge*bulge)/(4*bulge),c={x:(a.x+b.x)/2-dy*t,y:(a.y+b.y)/2+dx*t},r=chord*(1+bulge*bulge)/(4*Math.abs(bulge));
   arc(c,r,Math.atan2(a.y-c.y,a.x-c.x),Math.atan2(b.y-c.y,b.x-c.x),m,e,layer,bulge>0);
  }
 }
 function textEntity(e,m,layer){
  const isM=e.type==='MTEXT',v=e.type==='ATTRIB'||e.type==='ATTDEF'?(typeof e.text==='object'?e.text:{...e,text:e.text||e.defaultValue||''}):e;
  if((e.type==='ATTRIB'||e.type==='ATTDEF')&&(number(e.flags)&1)){skipped('Invisible attributes',e);return;}
  const raw=v.text==null?'':v.text,content=isM?plainText(raw):String(raw).replace(/\\U\+([0-9a-fA-F]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(/%%d/gi,'\u00b0').replace(/%%p/gi,'\u00b1').replace(/%%c/gi,'\u2300');
  const h=number(v.textHeight||v.height,2.5);if(!(h>0))return;
  const a=isM&&v.direction&&Math.hypot(number(v.direction.x),number(v.direction.y))>1e-9?Math.atan2(v.direction.y,v.direction.x):number(v.rotation),dx={x:Math.cos(a),y:Math.sin(a)},dy={x:-Math.sin(a),y:Math.cos(a)};
  const sx=Math.hypot(m[0]*dx.x+m[2]*dx.y,m[1]*dx.x+m[3]*dx.y),sy=Math.hypot(m[0]*dy.x+m[2]*dy.y,m[1]*dy.x+m[3]*dy.y);
  const angle=Math.atan2(m[1]*dx.x+m[3]*dx.y,m[0]*dx.x+m[2]*dx.y)*DEG;
  let pos=point(isM?v.insertionPoint:v.startPoint||v.insertionPoint),halign=number(v.halign),valign=number(v.valign);
  if(!isM&&(halign||valign)&&v.endPoint)pos=point(v.endPoint);
  if(halign>2){halign=0;approximation('Aligned/fitted text approximated using its stored height and width');}
  if(isM){approximation('MTEXT formatting/wrapping simplified to editable text lines');const attach=Math.max(1,number(v.attachmentPoint,1));halign=(attach-1)%3;valign=0;
   const ls=content.split('\n'),pitch=h*1.667*number(v.lineSpacing,1),height=ls.length*pitch;
   let offset=attach<=3?-h:attach<=6?height/2-h:height-h;
   ls.forEach((s,i)=>{const pp=apply(m,{x:pos.x+dy.x*(offset-i*pitch),y:pos.y+dy.y*(offset-i*pitch)});emit('text',{...pp,h:h*sy,text:s,angle,widthFactor:sx/Math.max(sy,1e-9),halign,valign:0},e,layer);});
  }else{const p=apply(m,pos);emit('text',{...p,h:h*sy,text:content,angle,widthFactor:number(v.xScale,1)*sx/Math.max(sy,1e-9),halign,valign},e,layer);}
  if(number(v.obliqueAngle))approximation('Oblique text displayed without slant');
  if(number(v.generationFlag)||scalar(m).det<0)approximation('Mirrored text displayed readable; verify placement');
 }
 function flat(e,m=identity,layer='0',stack=[]){
  if(!e||!e.type)return;
  bump(report.expandedEntityTypes,e.type);
  layer=e.layer&&e.layer!=='0'?e.layer:layer;
  const ly=layers.get(layer);
  const ex=e.extrusionDirection||e.normal;
  if(ex&&(Math.abs(number(ex.x))>1e-8||Math.abs(number(ex.y))>1e-8)){skipped('Non-XY entity (3D projection not supported)',e);return;}
  const original=m;
  if(ex&&number(ex.z,1)<0&&!['LINE','ELLIPSE','SPLINE','MTEXT'].includes(e.type))m=multiply(m,[-1,0,0,1,0,0]);
  try{
   switch(e.type){
    case 'LINE':line(e.startPoint,e.endPoint,m,e,layer);break;
    case 'CIRCLE':arc(e.center,e.radius,0,TAU,m,e,layer);break;
    case 'ARC':arc(e.center,e.radius,number(e.startAngle),number(e.endAngle),m,e,layer);break;
    case 'TEXT':case 'MTEXT':case 'ATTRIB':textEntity(e,m,layer);break;
    case 'ATTDEF':if(number(e.flags)&2)textEntity(e,m,layer);else bump(report.skipped,'Nonconstant attribute definitions (instance attributes used)');break;
    case 'LWPOLYLINE':poly(e.vertices,!!(number(e.flag)&512)||e.closed===true,m,e,layer);if(e.constantWidth||e.vertices.some(v=>v.startWidth||v.endWidth))approximation('Polyline widths simplified to centreline strokes');break;
    case 'POLYLINE':case 'POLYLINE_2D':case 'POLYLINE_3D':case 'POLYLINE2D':case 'POLYLINE3D':poly(e.vertices||e.points,!!(number(e.flag)&1),m,e,layer);break;
    case 'INSERT':case 'MINSERT':{
     const b=blocks.get(e.name);if(!b){skipped('Missing block definition: '+e.name,e);break;}
     if(stack.includes(e.name)||stack.length>30){skipped('Recursive or overly nested block: '+e.name,e);break;}
     const base=point(b.basePoint),pos=point(e.insertionPoint),angle=number(e.rotation),sx=number(e.xScale,1),sy=number(e.yScale,1);
     const rows=Math.max(1,number(e.rowCount,1)),cols=Math.max(1,number(e.columnCount,1));
     if(rows*cols>10000)throw Error('Block array is too large.');
     for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
      const rr=rotation(angle,pos.x,pos.y),off=[sx,0,0,sy,col*number(e.columnSpacing)-sx*base.x,row*number(e.rowSpacing)-sy*base.y],mat=multiply(m,multiply(rr,off));
      (b.entities||[]).forEach(child=>flat(child,mat,layer,[...stack,e.name]));
     }
     // Attached attribute coordinates are in the containing space, not block-local.
     (e.attribs||[]).forEach(a=>flat(a,original,layer,stack));
     approximation('Block references expanded to editable geometry');
     if((number(b.flags)&12)&&!(b.entities||[]).length)skipped('Unresolved external drawing reference: '+e.name,e);
     break;
    }
    case 'DIMENSION':{
     const b=blocks.get(e.name);if(b&&b.entities&&b.entities.length){b.entities.forEach(ch=>flat(ch,m,layer,[...stack,e.name]));approximation('Dimensions imported as static geometry/text');}else skipped('Dimension without a cached block picture',e);break;
    }
    case 'ELLIPSE':{
     const c=point(e.center),v=point(e.majorAxisEndPoint),ratio=number(e.axisRatio,1),a=number(e.startAngle),sweep=angleSweep(a,number(e.endAngle,TAU)),n=Math.max(24,Math.ceil(sweep/(Math.PI/90))),ps=[];
     for(let i=0;i<=n;i++){const t=a+sweep*i/n;ps.push({x:c.x+v.x*Math.cos(t)-v.y*ratio*Math.sin(t),y:c.y+v.y*Math.cos(t)+v.x*ratio*Math.sin(t)});}path(ps,m,e,layer,sweep>TAU-1e-8);approximation('Ellipses sampled to editable polylines (2-degree steps)');break;
    }
    case 'SPLINE':{
     const ps=e.controlPoints||[],ks=e.knots||[],deg=number(e.degree,3),ws=e.weights||[];
     if(ps.length<=deg||ks.length!==ps.length+deg+1){skipped('Spline without valid control points/knots',e);break;}
     function value(u){let k=deg;while(k<ps.length-1&&u>=ks[k+1])k++;const d=[];for(let j=0;j<=deg;j++){const i=k-deg+j,p=point(ps[i]),w=number(ws[i],1);d[j]=[p.x*w,p.y*w,w];}for(let r=1;r<=deg;r++)for(let j=deg;j>=r;j--){const i=k-deg+j,den=ks[i+deg-r+1]-ks[i],a=den?(u-ks[i])/den:0;d[j]=d[j].map((v,t)=>(1-a)*d[j-1][t]+a*v);}return{x:d[deg][0]/d[deg][2],y:d[deg][1]/d[deg][2]};}
     const start=ks[deg],end=ks[ps.length],n=Math.min(1000,Math.max(60,ps.length*12)),out=[];for(let i=0;i<=n;i++)out.push(value(start+(end-start)*i/n));path(out,m,e,layer,!!(number(e.flag)&1));approximation('Splines sampled to editable polylines');break;
    }
    case 'SOLID':case 'TRACE':{
     let ps=[e.corner1,e.corner2,e.corner4||e.corner3,e.corner3].map(point);emit('fill',{loops:[ps.map(p=>apply(m,p))]},e,layer);break;
    }
    case 'HATCH':{
     const loops=[];
     for(const p of e.boundaryPaths||[]){let ps=[];if(p.vertices){const verts=p.vertices;for(let i=0;i<verts.length;i++){const v=verts[i],w=verts[(i+1)%verts.length],a=point(v),b=point(w),bulge=number(v.bulge);ps.push(a);if(Math.abs(bulge)>1e-9){const dx=b.x-a.x,dy=b.y-a.y,t=(1-bulge*bulge)/(4*bulge),c={x:(a.x+b.x)/2-dy*t,y:(a.y+b.y)/2+dx*t},r=Math.hypot(a.x-c.x,a.y-c.y),start=Math.atan2(a.y-c.y,a.x-c.x),sweep=4*Math.atan(bulge);for(let j=1;j<24;j++){const q=start+sweep*j/24;ps.push({x:c.x+r*Math.cos(q),y:c.y+r*Math.sin(q)});}}}}
      else for(const edge of p.edges||[]){if(edge.type===1){ps.push(point(edge.start),point(edge.end));}else if(edge.type===2){const c=point(edge.center),a=number(edge.startAngle),sw=angleSweep(a,number(edge.endAngle),edge.isCCW!==false),n=Math.max(12,Math.ceil(sw/(Math.PI/90)));for(let i=0;i<=n;i++){const q=a+(edge.isCCW===false?-1:1)*sw*i/n;ps.push({x:c.x+edge.radius*Math.cos(q),y:c.y+edge.radius*Math.sin(q)});}}else{skipped('Unsupported hatch boundary edge',e);ps=[];break;}}
      if(ps.length>2)loops.push(ps.map(p=>apply(m,p)));
     }
     if(!loops.length){skipped('Hatch without supported boundary',e);break;}
     if(e.solidFill===1)emit('fill',{loops},e,layer);
     else {loops.forEach(points=>emit('path',{points,closed:true},e,layer));approximation('Pattern hatches imported as outlines only');}
     if(e.boundaryPaths.some(p=>p.edges||p.vertices&&p.vertices.some(v=>v.bulge)))approximation('Curved hatch boundaries sampled');break;
    }
    case 'LEADER':path(e.vertices||[],m,e,layer);approximation('Leader arrowheads/associations not reconstructed');break;
    case 'VIEWPORT':case 'SEQEND':case 'VERTEX':case 'BLOCK':case 'ENDBLK':break;
    default:skipped('Unsupported '+e.type,e);
   }
  }catch(err){if(output.length>=LIMIT)throw err;skipped('Could not translate '+e.type+': '+err.message,e);}
 }
 for(const e of source){bump(report.sourceEntityTypes,e.type||'unknown');if(e.isInPaperSpace||paperOwners.has(e.ownerBlockRecordSoftId)||paperEntityHandles.has(e.handle)){bump(report.skipped,'Paper-space entities (Model import only)');continue;}if(e.type==='ATTRIB'&&e.handle&&attachedRootHandles.has(e.handle))continue;sourceGroup={id:'src_'+(sourceCounter++),name:e.type==='INSERT'||e.type==='MINSERT'?(e.name||'CAD block'):e.type};flat(e);sourceGroup=null;}
 if(!output.length)throw Error('No supported visible Model geometry was found. This importer does not yet reconstruct paper-space-only drawings.');
 // Reject bad numeric geometry instead of allowing it to break the canvas/exporter.
 const valid=output.filter(e=>{const vals=e.type==='line'?[e.x1,e.y1,e.x2,e.y2]:e.type==='path'?e.points.flatMap(p=>[p.x,p.y]):e.type==='fill'?e.loops.flatMap(l=>l.flatMap(p=>[p.x,p.y])):[e.x,e.y,e.h||e.r];if(vals.some(v=>!Number.isFinite(v))){skipped('Invalid numeric geometry',e);return false;}return true;});
 const unitCode=number(db.header&&(db.header.INSUNITS??db.header.$INSUNITS)),unit=unitTable[unitCode];
 report.unitCode=unitCode;report.unitName=unit?unit[0]:'unspecified';report.suggestedScale=unit?unit[1]:null;
 report.layoutNames=(db.objects&&db.objects.LAYOUT||[]).map(x=>x.layoutName||x.layout_name||x.name).filter(Boolean);
 const sourceLayers=Array.from(layers.values()).map(l=>({name:String(l.name||'0'),off:!!l.off||number(l.colorIndex,7)<0,frozen:!!l.frozen,colorIndex:Math.max(1,Math.min(255,Math.abs(number(l.colorIndex,7)))),lineType:String(l.lineType||'Continuous')}));
 const pageWindows=extractPageWindows(db,paperRecords);
 report.importedObjects=valid.length;report.detectedViewportPages=pageWindows.length;
 report.hiddenLayers=sourceLayers.filter(l=>l.off||l.frozen).map(l=>l.name);
 report.notes.push('Source layer visibility is preserved. Off/frozen layers remain in the project and DXF export but are hidden in the editor unless requested.');
 report.notes.push(pageWindows.length?'Found '+pageWindows.length+' model page window(s) from existing Sheet viewport(s).':'No usable Sheet viewport page windows were decoded; automatic page-border detection will be tried after units are known.');
 report.notes.push('Existing title-block lettering is imported as literal editable text, not automatically bound to page variables.');
 report.notes.push('Fonts are substituted with Arial in the browser and Standard in DXF. Verify text fit. Original line patterns/weights are not fully reproduced.');
 if(Object.keys(report.skipped).length)report.notes.push('Review all skipped items before using this import as a complete drawing.');
 return {entities:valid,layers:sourceLayers,pageWindows,report};
}
function bounds(es){
 let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
 function add(x,y){if(!Number.isFinite(x)||!Number.isFinite(y))return;xmin=Math.min(xmin,x);ymin=Math.min(ymin,y);xmax=Math.max(xmax,x);ymax=Math.max(ymax,y);}
 for(const e of es){
  if(e.type==='line'||e.type==='rect'){add(e.x1,e.y1);add(e.x2,e.y2);}
  else if(e.type==='circle'||e.type==='arc'){add(e.x-e.r,e.y-e.r);add(e.x+e.r,e.y+e.r);}
  else if(e.type==='path')e.points.forEach(p=>add(p.x,p.y));
  else if(e.type==='fill')e.loops.forEach(l=>l.forEach(p=>add(p.x,p.y)));
  else {const w=String(e.text).length*e.h*0.95*number(e.widthFactor,1),a=number(e.angle)/DEG,c=Math.cos(a),s=Math.sin(a),left=e.halign===1?-w/2:e.halign===2?-w:0,low=e.valign===3?-e.h:e.valign===2?-e.h/2:-e.h*.2;[[left,low],[left+w,low],[left,low+e.h*1.2],[left+w,low+e.h*1.2]].forEach(([x,y])=>add(e.x+c*x-s*y,e.y+s*x+c*y));}
 }
 if(xmin===Infinity)return{x:0,y:0,w:0,h:0};return{x:xmin,y:ymin,w:xmax-xmin,h:ymax-ymin};
}
function scaleEntity(e,scale){
 const q=JSON.parse(JSON.stringify(e)),mul=p=>({x:p.x*scale,y:p.y*scale});
 if(q.type==='line'||q.type==='rect'){q.x1*=scale;q.y1*=scale;q.x2*=scale;q.y2*=scale;}
 else if(q.type==='path')q.points=q.points.map(mul);
 else if(q.type==='fill')q.loops=q.loops.map(l=>l.map(mul));
 else {q.x*=scale;q.y*=scale;if(q.r!==undefined)q.r*=scale;if(q.h!==undefined)q.h*=scale;}
 return q;
}
function moveEntity(e,dx,dy){
 const q=JSON.parse(JSON.stringify(e));
 if(q.type==='line'||q.type==='rect'){q.x1+=dx;q.y1+=dy;q.x2+=dx;q.y2+=dy;}
 else if(q.type==='path')q.points=q.points.map(p=>({x:p.x+dx,y:p.y+dy}));
 else if(q.type==='fill')q.loops=q.loops.map(l=>l.map(p=>({x:p.x+dx,y:p.y+dy})));
 else {q.x+=dx;q.y+=dy;}
 return q;
}
function commonPaper(w,h){
 const list=[['letter','portrait',215.9,279.4],['letter','landscape',279.4,215.9],['legal','portrait',215.9,355.6],['legal','landscape',355.6,215.9],['a4','portrait',210,297],['a4','landscape',297,210]];
 let best=null;for(const [preset,orientation,W,H] of list){const err=Math.max(Math.abs(w-W)/W,Math.abs(h-H)/H);if(!best||err<best.err)best={preset,orientation,width:W,height:H,err};}
 return best&&best.err<=.09?best:{preset:'custom',orientation:w>h?'landscape':'portrait',width:w,height:h,err:1};
}
function paperFromAspect(w,h){
 const list=[['letter','portrait',215.9,279.4],['letter','landscape',279.4,215.9],['legal','portrait',215.9,355.6],['legal','landscape',355.6,215.9],['a4','portrait',210,297],['a4','landscape',297,210]];
 const ar=w/Math.max(1e-12,h);let best=null;for(const [preset,orientation,W,H] of list){const err=Math.abs(ar-W/H)/(W/H);if(!best||err<best.err)best={preset,orientation,width:W,height:H,err};}
 return best&&best.err<=.08?best:{preset:'custom',orientation:w>h?'landscape':'portrait',width:w,height:h,err:1};
}
function median(a){const b=a.filter(Number.isFinite).sort((x,y)=>x-y);if(!b.length)return 0;return b[Math.floor(b.length/2)];}
function detectPageFrames(entities){
 const overall=bounds(entities),minDim=Math.max(1,Math.min(overall.w,overall.h));
 const minSide=Math.max(80,minDim*.03),maxSide=Math.max(overall.w,overall.h)*.95,tol=Math.max(.75,minSide*.001),candidates=[];
 const add=(x,y,w,h,why)=>{if(w<minSide||h<minSide||w>maxSide||h>maxSide)return;candidates.push({x,y,w,h,source:'border',name:'',why});};
 for(const e of entities){
  if(e.type!=='path'||!e.closed||e.points.length<4||e.points.length>8)continue;
  const b=bounds([e]),ps=e.points,axis=ps.every((p,i)=>{const q=ps[(i+1)%ps.length];return Math.abs(p.x-q.x)<tol||Math.abs(p.y-q.y)<tol;});
  if(axis)add(b.x,b.y,b.w,b.h,'closed polyline');
 }
 const hs=[],vs=[];
 for(const e of entities){if(e.type!=='line')continue;const dx=e.x2-e.x1,dy=e.y2-e.y1;
  if(Math.abs(dy)<=tol){const x1=Math.min(e.x1,e.x2),x2=Math.max(e.x1,e.x2),len=x2-x1;if(len>=minSide&&len<=maxSide)hs.push({x1,x2,y:(e.y1+e.y2)/2});}
  else if(Math.abs(dx)<=tol){const y1=Math.min(e.y1,e.y2),y2=Math.max(e.y1,e.y2),len=y2-y1;if(len>=minSide&&len<=maxSide)vs.push({x:(e.x1+e.x2)/2,y1,y2});}
 }
 const close=(a,b)=>Math.abs(a-b)<=tol*2;
 // Pair horizontal edges, then confirm matching vertical edges. A scan is more robust than exact hash keys for legacy drawings.
 for(let i=0;i<hs.length;i++)for(let j=i+1;j<hs.length;j++){
   const a=hs[i],z=hs[j],height=Math.abs(z.y-a.y);if(height<minSide||height>maxSide)continue;
   if(Math.abs(a.x1-z.x1)>tol*4||Math.abs(a.x2-z.x2)>tol*4)continue;
   const y1=Math.min(a.y,z.y),y2=Math.max(a.y,z.y),x1=(a.x1+z.x1)/2,x2=(a.x2+z.x2)/2,width=x2-x1;
   if(width<minSide||width>maxSide)continue;
   const left=vs.some(v=>close(v.x,x1)&&close(v.y1,y1)&&close(v.y2,y2)),right=vs.some(v=>close(v.x,x2)&&close(v.y1,y1)&&close(v.y2,y2));
   if(left&&right)add(x1,y1,width,height,'four lines');
 }
 // Deduplicate the same physical border represented more than once.
 const uniq=[];for(const c of candidates.sort((a,b)=>b.w*b.h-a.w*a.h)){const cx=c.x+c.w/2,cy=c.y+c.h/2;if(uniq.some(u=>Math.hypot(cx-(u.x+u.w/2),cy-(u.y+u.h/2))<Math.max(3,tol*6)&&Math.abs(c.w-u.w)<Math.max(6,c.w*.01)&&Math.abs(c.h-u.h)<Math.max(6,c.h*.01)))continue;uniq.push(c);}
 if(!uniq.length)return [];
 // Cluster dimensions by ~1%. Page borders are large and repeat spatially; symbols may repeat more often but are much smaller.
 const groups=[];
 for(const c of uniq){let g=groups.find(g=>Math.abs(c.w-g.w)/Math.max(c.w,g.w)<.015&&Math.abs(c.h-g.h)/Math.max(c.h,g.h)<.015);if(!g){g={w:c.w,h:c.h,items:[]};groups.push(g);}g.items.push(c);g.w=median(g.items.map(x=>x.w));g.h=median(g.items.map(x=>x.h));}
 const standardAspects=[215.9/279.4,279.4/215.9,215.9/355.6,355.6/215.9,210/297,297/210];
 let best=[],bestScore=-Infinity;
 for(const g of groups){const area=g.w*g.h,aspect=g.w/g.h,aspectErr=Math.min(...standardAspects.map(r=>Math.abs(aspect-r)/r));
   // Count * linear size strongly favors repeated page-sized frames over repeated connector/symbol boxes.
   const score=g.items.length*Math.sqrt(area)*(aspectErr<.08?1.35:1)*(g.items.length>=2?1:.15);
   if(g.items.length>=2&&score>bestScore){best=g.items;bestScore=score;}
 }
 if(!best.length)return [];
 const rowTol=Math.max(10,median(best.map(x=>x.h))*.25);
 return best.slice().sort((a,b)=>Math.abs((a.y+a.h/2)-(b.y+b.h/2))>rowTol?(b.y+b.h/2)-(a.y+a.h/2):a.x-b.x).map((w,i)=>({...w,name:'Page '+(i+1)}));
}
function assignGroupsToWindows(entities,windows){
 const groups=new Map();for(const e of entities){const k=e.importGroup||e.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
 const pages=windows.map(()=>[]),intersection=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
 for(const es of groups.values()){
  const b=bounds(es),cx=b.x+b.w/2,cy=b.y+b.h/2;let best=0,score=-1;
  windows.forEach((w,i)=>{let s=intersection(b,w);if(cx>=w.x&&cx<=w.x+w.w&&cy>=w.y&&cy<=w.y+w.h)s+=Math.max(1,b.w*b.h)*10;if(s>score){score=s;best=i;}});
  if(score<=0){let d=Infinity;windows.forEach((w,i)=>{const dd=Math.hypot(cx-(w.x+w.w/2),cy-(w.y+w.h/2));if(dd<d){d=dd;best=i;}});}
  pages[best].push(...es);
 }
 return pages;
}
function makeObjects(entities,grouped,name){
 if(!grouped||!entities.length)return entities;
 const groups=new Map();for(const e of entities){const key=e.importGroup||e.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}
 let objects=Array.from(groups.values()).map(es=>es.length===1?es[0]:{id:'group_'+es[0].id,type:'group',name:es[0].importGroupName||'CAD object',entities:es});
 return [{id:'import_group_'+Math.random().toString(36).slice(2),type:'group',name,imported:true,sourceName:name,entities:objects}];
}
function makeProject(decoded,base,scale,grouped=true,options={}){
 scale=Number(scale);if(!Number.isFinite(scale)||scale<=0||scale>1e6)throw Error('Choose a positive millimetres-per-drawing-unit value.');
 const p=JSON.parse(JSON.stringify(base)),absolute=decoded.entities.map((e,i)=>{const q=scaleEntity(e,scale);q.id='import_'+i+'_'+Date.now().toString(36);return q;});
 if(!absolute.length)throw Error('The decoded Model contains no supported geometry.');
 p.version=6;p.sourceLayers=JSON.parse(JSON.stringify(decoded.layers||[]));p.editor=p.editor||{};p.editor.showHiddenLayers=!!options.showHiddenLayers;
 const layoutWindows=(decoded.pageWindows||[]).map(w=>({...w,x:w.x*scale,y:w.y*scale,w:w.w*scale,h:w.h*scale}));
 const hiddenLayerNames=new Set((decoded.layers||[]).filter(l=>l.off||l.frozen).map(l=>l.name));
 const detectionGeometry=absolute.filter(e=>!e.sourceInvisible&&!hiddenLayerNames.has(e.layer));
 const borderWindows=detectPageFrames(detectionGeometry);let windows=[],method='single';const pageMode=options.pageMode||'auto';
 if(pageMode==='layouts') {windows=layoutWindows;method=windows.length?'sheet viewports':'single';}
 else if(pageMode==='borders') {windows=borderWindows;method=windows.length?'repeated page borders':'single';}
 else if(pageMode==='single')windows=[];
 else if(layoutWindows.length>=2){windows=layoutWindows;method='sheet viewports';}
 else if(borderWindows.length>=2){windows=borderWindows;method='repeated page borders';}
 else if(layoutWindows.length===1){windows=layoutWindows;method='single sheet viewport';}
 else if(borderWindows.length===1){windows=borderWindows;method='single detected border';}
 if(windows.length){
  const wModel=median(windows.map(w=>w.w)),hModel=median(windows.map(w=>w.h));
  const sourcePW=median(windows.map(w=>w.paperWidth).filter(v=>v>=50&&v<=5000)),sourcePH=median(windows.map(w=>w.paperHeight).filter(v=>v>=50&&v<=5000));
  const guessed=(sourcePW&&sourcePH)?commonPaper(sourcePW,sourcePH):paperFromAspect(wModel,hModel),paperW=guessed.width,paperH=guessed.height;
  p.paper={preset:guessed.preset,orientation:guessed.orientation,width:paperW,height:paperH};p.margin=0;p.gap=10;p.titleBlock.enabled=false;
  const assigned=assignGroupsToWindows(absolute,windows);p.pages=windows.map((win,i)=>{
    // Imported schematic Model pages are normalized onto physical paper-sized page canvases. This is intentionally NTS repair workflow.
    const pageScale=Math.min(paperW/Math.max(win.w,1e-12),paperH/Math.max(win.h,1e-12)),scaledW=win.w*pageScale,scaledH=win.h*pageScale;
    const dx=(paperW-scaledW)/2-win.x*pageScale,dy=(paperH-scaledH)/2-win.y*pageScale;
    const local=assigned[i].map(e=>moveEntity(scaleEntity(e,pageScale),dx,dy));
    const title=(win.name||'Page '+(i+1)).replace(/^(layout|sheet)\s*/i,'').trim()||('Page '+(i+1));
    return {id:'page_import_'+i+'_'+Date.now().toString(36),frame:false,title,number:'',revision:'',productionStartDate:'',productionEndDate:'',model:'',drawnBy:'',checked:'',scale:'NTS',entities:makeObjects(local,grouped,title)};
  });
  p.importInfo={...decoded.report,groupedImport:grouped,mmPerSourceUnit:scale,pageDetection:method,detectedPages:windows.length,sourceLayers:p.sourceLayers.length,hiddenLayers:(p.sourceLayers||[]).filter(l=>l.off||l.frozen).map(l=>l.name),modelBoundsSourceUnits:bounds(decoded.entities)};
 }else{
  const b=bounds(absolute),pad=10,entities=absolute.map(e=>moveEntity(e,pad-b.x,pad-b.y)),width=Math.max(50,b.w+2*pad),height=Math.max(50,b.h+2*pad);
  if(width>1e6||height>1e6)throw Error('Resulting drawing is too large. Check the import units.');
  p.paper={preset:'custom',orientation:width>height?'landscape':'portrait',width,height};p.margin=0;p.titleBlock.enabled=false;
  p.pages=[{id:'page_import_'+Date.now().toString(36),frame:false,title:decoded.report.sourceName.replace(/\.(dwg|dxf|json)$/i,''),number:'',revision:'',productionStartDate:'',productionEndDate:'',model:'',drawnBy:'',checked:'',scale:'NTS',entities:makeObjects(entities,grouped,decoded.report.sourceName||'Imported drawing')}];
  p.importInfo={...decoded.report,groupedImport:grouped,mmPerSourceUnit:scale,pageDetection:'single model canvas',detectedPages:1,sourceLayers:p.sourceLayers.length,hiddenLayers:(p.sourceLayers||[]).filter(l=>l.off||l.frozen).map(l=>l.name),sourceOrigin:{x:b.x/scale,y:b.y/scale},translationMm:{x:pad-b.x,y:pad-b.y},modelBoundsSourceUnits:bounds(decoded.entities)};
 }
 return p;
}
// A small ASCII DXF front end produces the same typed database used by the DWG adapter.
// Unknown records are kept by type so they can be reported, never silently ignored.
function parseDXF(contents){
 if(contents.startsWith('AutoCAD Binary DXF'))throw Error('Binary DXF is not supported; save as ASCII DXF.');
 const lines=contents.replace(/^\ufeff/,'').split(/\r\n|\n|\r/),pairs=[];
 for(let i=0;i+1<lines.length;i+=2){const c=Number(lines[i].trim());if(!Number.isInteger(c))throw Error('Invalid ASCII DXF group code at line '+(i+1));pairs.push([c,lines[i+1].trim()]);}
 const header={},records=[],blocks=[],layers=[],layouts=[];let section='',currentBlock=null,insert=null,poly=null;
 const get=(a,c,d)=>{const p=a.find(t=>t[0]===c);return p?p[1]:d;},getn=(a,c,d=0)=>number(get(a,c,d),d);
 const pt=(a,c)=>({x:getn(a,c),y:getn(a,c+10),z:getn(a,c+20)});
 function convert(a){
  const type=get(a,0,''),common={type,handle:get(a,5,''),layer:get(a,8,'0'),colorIndex:getn(a,62,256),isVisible:getn(a,60)===0,isInPaperSpace:getn(a,67)===1,layoutName:get(a,410,''),lineType:get(a,6,'ByLayer')};
  if(get(a,420)!==undefined)common.color=getn(a,420);
  if(get(a,210)!==undefined)common.extrusionDirection=pt(a,210);
  const pos=()=>pt(a,10);
  switch(type){
   case 'LINE':return{...common,startPoint:pos(),endPoint:pt(a,11)};
   case 'ARC':case 'CIRCLE':return{...common,center:pos(),radius:getn(a,40),startAngle:getn(a,50)/DEG,endAngle:getn(a,51,360)/DEG};
   case 'TEXT':case 'ATTRIB':case 'ATTDEF':{const t={text:get(a,1,''),startPoint:pos(),endPoint:pt(a,11),textHeight:getn(a,40,2.5),rotation:getn(a,50)/DEG,xScale:getn(a,41,1),halign:getn(a,72),valign:getn(a,type==='TEXT'?73:74),generationFlag:getn(a,71),obliqueAngle:getn(a,51)/DEG};return type==='TEXT'?{...common,...t}:{...common,text:t,flags:getn(a,70),tag:get(a,2,'')};}
   case 'MTEXT':return{...common,insertionPoint:pos(),text:a.filter(t=>t[0]===1||t[0]===3).map(t=>t[1]).join(''),textHeight:getn(a,40),rectWidth:getn(a,41),rotation:get(a,50)!==undefined?getn(a,50)/DEG:Math.atan2(getn(a,21),getn(a,11,1)),attachmentPoint:getn(a,71,1),lineSpacing:getn(a,44,1)};
   case 'INSERT':return{...common,name:get(a,2,''),insertionPoint:pos(),xScale:getn(a,41,1),yScale:getn(a,42,1),rotation:getn(a,50)/DEG,rowCount:getn(a,71,1),columnCount:getn(a,70,1),rowSpacing:getn(a,45),columnSpacing:getn(a,44),attribs:[]};
   case 'VIEWPORT':return{...common,center:pos(),width:getn(a,40),height:getn(a,41),viewCenter:{x:getn(a,12),y:getn(a,22),z:0},viewHeight:getn(a,45),viewWidth:getn(a,45)*(Math.abs(getn(a,41))>1e-12?Math.abs(getn(a,40)/getn(a,41)):1),id:getn(a,69),twistAngle:getn(a,51)};
   case 'DIMENSION':return{...common,name:get(a,2,'')};
   case 'LWPOLYLINE':{const vertices=[];let v;for(const [c,s]of a){if(c===10){v={x:number(s),y:0,bulge:0};vertices.push(v);}else if(v&&c===20)v.y=number(s);else if(v&&c===42)v.bulge=number(s);}return{...common,vertices,flag:(getn(a,70)&1)?512:0,constantWidth:getn(a,43)};}
   case 'POLYLINE':return{...common,vertices:[],flag:getn(a,70)};
   case 'VERTEX':return{...pos(),bulge:getn(a,42)};
   case 'ELLIPSE':return{...common,center:pos(),majorAxisEndPoint:pt(a,11),axisRatio:getn(a,40),startAngle:getn(a,41),endAngle:getn(a,42,TAU)};
   case 'SOLID':case 'TRACE':return{...common,corner1:pos(),corner2:pt(a,11),corner3:pt(a,12),corner4:pt(a,13)};
   case 'SPLINE':{const ps=[],knots=[],weights=[];let p;for(const [c,s]of a){if(c===10){p={x:number(s),y:0};ps.push(p);}else if(c===20&&p)p.y=number(s);else if(c===40)knots.push(number(s));else if(c===41)weights.push(number(s));}return{...common,degree:getn(a,71,3),controlPoints:ps,knots,weights,flag:getn(a,70)};}
   case 'HATCH':{const paths=[];for(let j=0;j<a.length;j++)if(a[j][0]===92){const flag=number(a[j][1]),verts=[];let closed=true;if(!(flag&2))return common;let v;for(j++;j<a.length&&a[j][0]!==92&&a[j][0]!==97;j++){const [c,s]=a[j];if(c===73)closed=!!number(s);if(c===10){v={x:number(s),y:0,bulge:0};verts.push(v);}else if(c===20&&v)v.y=number(s);else if(c===42&&v)v.bulge=number(s);}paths.push({vertices:verts,isClosed:closed});j--;}return{...common,solidFill:getn(a,70),boundaryPaths:paths};}
   default:return common;
  }
 }
 for(let i=0;i<pairs.length;){
  const [code,val]=pairs[i];
  if(code===0&&val==='SECTION'){section=pairs[i+1]&&pairs[i+1][1];i+=2;continue;}
  if(code===0&&val==='ENDSEC'){section='';i++;continue;}
  if(section==='HEADER'&&code===9){header[val.replace(/^\$/,'')]=pairs[i+1]?pairs[i+1][1]:'';i+=2;continue;}
  if(code!==0){i++;continue;}
  let j=i+1;while(j<pairs.length&&pairs[j][0]!==0)j++;const a=pairs.slice(i,j);i=j;
  if(section==='TABLES'&&val==='LAYER'){layers.push({name:get(a,2,'0'),colorIndex:getn(a,62,7),off:getn(a,62,7)<0,frozen:!!(getn(a,70)&1),lineType:get(a,6,'Continuous')});continue;}
  if(section==='OBJECTS'&&val==='LAYOUT'){const names=a.filter(t=>t[0]===1);layouts.push({layoutName:names.length?names[names.length-1][1]:'',tabOrder:getn(a,71),paperWidth:Math.abs(getn(a,44)),paperHeight:Math.abs(getn(a,45))});continue;}
  if(section==='BLOCKS'){
   if(val==='BLOCK'){currentBlock={name:get(a,2,''),basePoint:pt(a,10),flags:getn(a,70),entities:[]};blocks.push(currentBlock);insert=null;poly=null;continue;}
   if(val==='ENDBLK'){currentBlock=null;insert=null;poly=null;continue;}
   if(!currentBlock)continue;
  }else if(section!=='ENTITIES')continue;
  const out=currentBlock?currentBlock.entities:records,e=convert(a);
  if(val==='VERTEX'&&poly){poly.vertices.push(e);continue;}
  if(val==='ATTRIB'&&insert){insert.attribs.push(e);continue;}
  if(val==='SEQEND'){insert=null;poly=null;continue;}
  if(val==='INSERT')insert=e;else if(val!=='ATTRIB')insert=null;
  if(val==='POLYLINE')poly=e;else if(val!=='VERTEX')poly=null;
  // Paper-space blocks are not part of the Model entity stream.
  out.push(e);
 }
 const model=blocks.find(b=>/^\*?model_space$/i.test(b.name));
 if(!records.some(e=>!e.isInPaperSpace)&&model)records.push(...model.entities);
 // Some DXF writers place the first paper-space viewport in ENTITIES instead of the *Paper_Space block.
 const paperBlocks=blocks.filter(b=>/^\*?paper_space/i.test(b.name)),namedLayouts=layouts.filter(l=>!/^(model)?$/i.test(l.layoutName||'')).slice().sort((a,b)=>a.tabOrder-b.tabOrder);
 for(const e of records.filter(e=>e.isInPaperSpace&&e.type==='VIEWPORT')){const li=namedLayouts.findIndex(l=>l.layoutName===e.layoutName),bi=li>=0?li:0,b=paperBlocks[bi];if(b&&!b.entities.some(q=>q.handle&&q.handle===e.handle))b.entities.push(e);}
 return {header,entities:records,tables:{BLOCK_RECORD:{entries:blocks},LAYER:{entries:layers}},objects:{LAYOUT:layouts}};
}
root.CadImport={decodeDatabase,parseDXF,makeProject,bounds,unitTable,plainText};
if(typeof module!=='undefined'&&module.exports)module.exports=root.CadImport;
})(typeof globalThis!=='undefined'?globalThis:this);
