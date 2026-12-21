/* Page Builder 0.65. Project geometry, source layers, libraries, and text exporters; no network calls. */
(function (root) {
  'use strict';
  const VERSION = '0.65.0';
  // CAD TEXT height describes glyph height, not a browser CSS em square.
  // Arial's approximate cap-height ratio keeps browser previews closer to CAD.
  const TEXT_EM = 1.4;
  const clone = x => JSON.parse(JSON.stringify(x));
  const uid = () => 'e_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const num = n => Number(Number(n).toFixed(6));
  const finite = (x, fallback) => Number.isFinite(Number(x)) ? Number(x) : fallback;
  const text = x => String(x == null ? '' : x).replace(/[\r\n\t]/g, ' ').slice(0, 250);
  const presets = {letter:[215.9,279.4], legal:[215.9,355.6], a4:[210,297]};
  function entity(type, props) { return Object.assign({id:uid(), type}, props); }

// Match our existing template as defualt.
function defaults() {
  return [
    // Outer boundary: 145 x 40 mm.
    // Coordinates start at the title block's bottom-left corner.
    entity('rect', {
      x1: 0, y1: 0,
      x2: 145, y2: 40
    }),

    // Horizontal row dividers.
    entity('line', {x1: 0, y1: 28,   x2: 145, y2: 28}),
    entity('line', {x1: 0, y1: 15.5, x2: 145, y2: 15.5}),
    entity('line', {x1: 0, y1: 8,    x2: 145, y2: 8}),

    // Main divider: production/drawing personnel on the left.
    entity('line', {x1: 55, y1: 0, x2: 55, y2: 40}),

    // DWG NUMBER / REV divider, in the third row only.
    entity('line', {x1: 120, y1: 8, x2: 120, y2: 15.5}),

    // SCALE / SHEET divider, in the bottom row only.
    entity('line', {x1: 110, y1: 0, x2: 110, y2: 8}),

    // Row 1: PRODUCTION START DATE | TITLE
    entity('text', {
      x: 1.5, y: 37.5, h: 1.8,
      text: 'PRODUCTION START DATE'
    }),
    entity('text', {
      x: 2, y: 31.5, h: 3,
      text: '{PRODUCTION_START_DATE}'
    }),
    entity('text', {
      x: 56.5, y: 37.5, h: 1.8,
      text: 'TITLE'
    }),
    entity('text', {
      x: 78, y: 31.5, h: 4,
      text: '{TITLE}'
    }),

    // Row 2: PRODUCTION END DATE | MODEL
    entity('text', {
      x: 1.5, y: 25.5, h: 1.8,
      text: 'PRODUCTION END DATE'
    }),
    entity('text', {
      x: 2, y: 19, h: 3,
      text: '{PRODUCTION_END_DATE}'
    }),
    entity('text', {
      x: 56.5, y: 25.5, h: 1.8,
      text: 'MODEL'
    }),
    entity('text', {
      x: 74, y: 19, h: 4,
      text: '{MODEL}'
    }),

    // Row 3: DRAWN BY | DWG NUMBER | REV
    entity('text', {
      x: 1.5, y: 13.1, h: 1.8,
      text: 'DRAWN BY'
    }),
    entity('text', {
      x: 2, y: 9.3, h: 2.8,
      text: '{DRAWN_BY}'
    }),
    entity('text', {
      x: 56.5, y: 13.1, h: 1.8,
      text: 'DWG NUMBER'
    }),
    entity('text', {
      x: 84, y: 9.3, h: 2.8,
      text: '{DRAWING_NUMBER}'
    }),
    entity('text', {
      x: 121.5, y: 13.1, h: 1.8,
      text: 'REV'
    }),
    entity('text', {
      x: 130, y: 9.3, h: 2.8,
      text: '{REVISION}'
    }),

    // Row 4: CHECKED | SCALE | SHEET
    entity('text', {
      x: 1.5, y: 5.6, h: 1.8,
      text: 'CHECKED'
    }),
    entity('text', {
      x: 2, y: 1.6, h: 2.8,
      text: '{CHECKED}'
    }),
    entity('text', {
      x: 56.5, y: 5.6, h: 1.8,
      text: 'SCALE'
    }),
    entity('text', {
      x: 77, y: 1.6, h: 3,
      text: '{SCALE}'
    }),
    entity('text', {
      x: 111.5, y: 5.6, h: 1.8,
      text: 'SHEET'
    }),
    entity('text', {
      x: 118, y: 1.6, h: 3,
      text: '{PAGE} OF {PAGECOUNT}'
    })
  ];
}
  function newPage(n=1) { return {id:uid(),frame:true,title:n===1?'UNTITLED':'PAGE '+n,number:'DWG-001',revision:'A',productionStartDate:'',productionEndDate:'',model:'',drawnBy:'',checked:'',scale:'NTS',entities:[]}; }
  function newProject() {
    return {format:'DraftSightPageBuilder',version:6,units:'mm',coordinateSystem:'cad-y-up',
		paper: {
		  preset: 'letter',
		  orientation: 'portrait',
		  width: 215.9,
		  height: 279.4
		},
		  gap:10,margin:8,
      titleBlock:{enabled:true,width:145,height:40,entities:defaults()},customLibrary:[],sourceLayers:[],editor:{grid:true,snap:true,osnap:true,step:1,gridStyle:'lines',showHiddenLayers:false},pages:[newPage()]};
  }
  function sampleProject() {
    const p=newProject();
    p.pages=[newPage(1),newPage(2)];
    p.pages[0].title='CONTROL POWER - SAMPLE';p.pages[1].title='ANALOG + COMS - SAMPLE';
    const a=p.pages[0].entities,b=p.pages[1].entities;
    a.push(entity('text',{x:25,y:184,h:5,text:'Drawing / export test'}));
    a.push(entity('text',{x:25,y:174,h:3,text:'Sample geometry only - not a wiring design'}));
    a.push(entity('line',{x1:30,y1:140,x2:130,y2:140}));
    a.push(entity('line',{x1:30,y1:137,x2:30,y2:143}));
    a.push(entity('line',{x1:130,y1:137,x2:130,y2:143}));
    a.push(entity('text',{x:50,y:146,h:3,text:'100 mm test line'}));
    a.push(entity('rect',{x1:35,y1:75,x2:85,y2:115}));
    a.push(entity('text',{x:41,y:93,h:3,text:'50 x 40 mm'}));
    a.push(entity('line',{x1:85,y1:95,x2:130,y2:95}));
    a.push(entity('circle',{x:140,y:95,r:10}));
    a.push(entity('line',{x1:150,y1:95,x2:205,y2:95}));
    a.push(entity('text',{x:129,y:111,h:3,text:'R10 mm'}));
    b.push(entity('text',{x:25,y:184,h:5,text:'Second page'}));
    b.push(entity('text',{x:25,y:173,h:3,text:'This is a separate sheet showing this model page.'}));
    for(let i=0;i<4;i++) {
      b.push(entity('rect',{x1:35,y1:125-i*15,x2:55,y2:135-i*15}));
      b.push(entity('text',{x:40,y:128-i*15,h:2.8,text:'X'+(i+1)}));
      b.push(entity('line',{x1:55,y1:130-i*15,x2:165,y2:130-i*15}));
    }
    b.push(entity('rect',{x1:165,y1:75,x2:220,y2:145}));
    b.push(entity('text',{x:174,y:109,h:3,text:'CONTROLLER'}));
    return p;
  }
  function validateProject(input) {
    if(!input || typeof input!=='object' || !Array.isArray(input.pages) || input.pages.length<1 || input.pages.length>200)
      throw Error('Project must contain between 1 and 200 pages.');
    if(![1,2,3,4,5,6].includes(input.version)) throw Error('Unsupported project version.');
    const p=newProject();
    const number=(value,min,max,label)=>{const n=Number(value);if(!Number.isFinite(n)||n<min||n>max)throw Error(label+' must be between '+min+' and '+max+'.');return n;};
    const paper=input.paper || {};
    p.paper={preset:paper.preset in presets?paper.preset:'custom',orientation:paper.orientation==='portrait'?'portrait':'landscape',
      width:number(paper.width,50,1e6,'Paper width'),height:number(paper.height,50,1e6,'Paper height')};
    p.gap=number(input.gap,0,5000,'Page gap');
    p.margin=number(input.margin,0,Math.min(p.paper.width,p.paper.height)/2-0.1,'Border margin');
    let count=0,pointCount=0;
    function checked(e,depth=0) {
      if(!e || !['line','rect','circle','arc','path','fill','text','variable','symbol','legend','group'].includes(e.type)) throw Error('Unknown drawing entity.');
      if(++count>60000) throw Error('Project exceeds 60,000 entities, including group members.');
      if(depth>16)throw Error('Groups may be nested at most 16 levels.');
      const type=e.type==='variable'?'text':e.type;
      const out={id:uid(),type};
      if(type==='group') {
        if(!Array.isArray(e.entities)||!e.entities.length)throw Error('A group needs at least one member.');
        return {...out,name:text(e.name)||'Group',entities:e.entities.map(q=>checked(q,depth+1)),
          ...(e.imported?{imported:true}:{}),...(e.sourceName?{sourceName:text(e.sourceName)}:{})};
      }
      if(type==='symbol') {
        const def=validateLibrary([{...e,id:e.libraryId||uid(),geometry:e.geometry}])[0];
        if((count+=def.geometry.length)>60000)throw Error('Project exceeds 60,000 objects.');
        const rotation=number(e.rotation||0,0,270,'Part rotation');
        if(rotation%90)throw Error('Part rotation must be 0, 90, 180, or 270.');
        return {...instantiatePart(def,text(e.ref),number(e.x,-1e7,1e7,'X'),number(e.y,-1e7,1e7,'Y'),text(e.value)),
          rotation,scale:number(e.scale??1,.0001,10000,'Part scale')};
      }
      if(type==='legend') {
        const entries=e.entries||[];if(!Array.isArray(entries)||entries.length>200)throw Error('Invalid legend entries.');
        return {...out,x:number(e.x,-1e7,1e7,'X'),y:number(e.y,-1e7,1e7,'Y'),w:number(e.w,40,5000,'Legend width'),
          scale:number(e.scale??1,.0001,10000,'Legend scale'),fontSize:number(e.fontSize,.5,20,'Legend text height'),
          heading:text(e.heading)||'LEGEND',enumerate:!!e.enumerate,border:e.border!==false,
          source:['manual','page','project'].includes(e.source)?e.source:'manual',
          entries:entries.map(row=>{if(!row||!text(row.abbrev).trim()||!text(row.translation).trim())throw Error('Legend entries need an abbreviation and translation.');return {abbrev:text(row.abbrev).slice(0,40),translation:text(row.translation)};})};
      }

      const primitive=validatePrimitive({...e,type});
      pointCount+=(primitive.points||[]).length+(primitive.loops||[]).reduce((n,l)=>n+l.length,0);
      if(pointCount>1000000)throw Error('Project exceeds one million path vertices.');
      return primitive;
    }
    const tb=input.titleBlock || {};
    p.titleBlock={enabled:tb.enabled!==false,width:number(tb.width,1,5000,'Title block width'),height:number(tb.height,1,5000,'Title block height'),
      entities:Array.isArray(tb.entities)?tb.entities.map(e=>checked(e)):defaults()};
    p.pages=input.pages.map((page,i)=>{
      if(!page || !Array.isArray(page.entities)) throw Error('Page '+(i+1)+' has no entity list.');
      const entities=page.entities.map(e=>checked(e));
      // Version 1 displayed user drawing coordinates with SVG's downward Y axis.
      // Its title-block template was already intended as CAD-up, so only migrate drawing entities.
      if(input.version===1) entities.forEach(e=>{
        if(e.type==='line'||e.type==='rect') {e.y1=p.paper.height-e.y1;e.y2=p.paper.height-e.y2;}
        else e.y=p.paper.height-e.y;
      });
      return {id:uid(),frame:page.frame!==false,title:text(page.title),number:text(page.number),revision:text(page.revision),...Object.fromEntries(PAGE_FIELDS.map(k=>[k,text(page[k]??(k==='scale'?'NTS':''))])),entities};
    });
    if(input.importInfo&&typeof input.importInfo==='object')p.importInfo=clone(input.importInfo);
    // v0.5 stores only project-specific parts/overrides. The master defaults live
    // outside the project in parts-library.json (embedded from that file in the portable build).
    if(input.version>=5) {
      p.customLibrary=validateLibrary(input.customLibrary||[]).map(d=>({...d,builtin:false}));
    } else {
      const legacy=validateLibrary(input.library||[]);
      const oldDefaultIds=new Set([
        'builtin-no','builtin-nc','builtin-3no','builtin-coil','builtin-ethernet','builtin-ntc',
        'builtin-resistor','builtin-fuse','builtin-terminal','builtin-earth','builtin-motor','builtin-connector',
        'sens-generic-unlabelled-v1-no','sens-generic-unlabelled-v1-nc','sens-generic-unlabelled-v1-3no',
        'sens-generic-unlabelled-v1-coil','sens-generic-unlabelled-v1-ethernet','sens-generic-unlabelled-v1-ntc',
        'sens-generic-unlabelled-v1-resistor','sens-generic-unlabelled-v1-fuse','sens-generic-unlabelled-v1-terminal',
        'sens-generic-unlabelled-v1-earth','sens-generic-unlabelled-v1-motor','sens-generic-unlabelled-v1-connector'
      ]);
      p.customLibrary=legacy.filter(d=>!d.builtin&&!oldDefaultIds.has(d.id)).map(d=>({...d,builtin:false}));
      if(legacy.length!==p.customLibrary.length)p.migrationInfo={library:'Removed embedded v0.4 starter/generic duplicates; v0.5 uses parts-library.json as the master default library.'};
    }
    const sourceLayers=Array.isArray(input.sourceLayers)?input.sourceLayers:[];
    p.sourceLayers=sourceLayers.slice(0,5000).map(row=>({
      name:text(row&&row.name||'0')||'0',off:!!(row&&row.off),frozen:!!(row&&row.frozen),
      colorIndex:Number.isInteger(row&&row.colorIndex)?Math.max(1,Math.min(255,Math.abs(row.colorIndex))):7,
      lineType:text(row&&row.lineType||'Continuous')||'Continuous'
    }));
    const ed=input.editor||{};
    p.editor={grid:ed.grid!==false,snap:ed.snap!==false,osnap:ed.osnap!==false,step:number(ed.step??1,.1,100,'Grid step'),gridStyle:ed.gridStyle==='dots'?'dots':'lines',showHiddenLayers:!!ed.showHiddenLayers};
    return p;
  }
	function vars(s, page, index, total) {
	  const values = {
		TITLE:                 page.title               ?? '',
		DRAWING_NUMBER:        page.number              ?? '',
		REVISION:              page.revision            ?? '',
		PAGE:                  index + 1,
		PAGECOUNT:             total,

		PRODUCTION_START_DATE: page.productionStartDate ?? '',
		PRODUCTION_END_DATE:   page.productionEndDate   ?? '',
		MODEL:                 page.model               ?? '',
		DRAWN_BY:              page.drawnBy             ?? '',
		CHECKED:               page.checked             ?? '',
		SCALE:                 page.scale               ?? 'NTS'
	  };

	  return text(s).replace(
		/\{([A-Z_]+)\}/g,
		(match, key) =>
		  Object.prototype.hasOwnProperty.call(values, key)
			? String(values[key])
			: match
	  );
	}
 

  // Groups contain page-local entities. Move/resize change all members together;
  // no second copy or raster preview is stored. Ungrouping is lossless.
  function makeGroup(entities,name='Group',extra={}) {
    if(!Array.isArray(entities)||!entities.length)throw Error('Select at least one object.');
    return entity('group',{name:text(name)||'Group',entities:clone(entities),...extra});
  }
  function walkEntities(entities) {
    return entities.flatMap(e=>e.type==='group'?walkEntities(e.entities):[e]);
  }
  function requiresUniform(e) {
    return e.type==='group'?e.entities.some(requiresUniform):!['line','rect','path','fill'].includes(e.type);
  }
  function copyEntity(e) {
    const copy=clone(e);copy.id=uid();
    if(copy.type==='group')copy.entities=copy.entities.map(copyEntity);
    return copy;
  }
  function validatePrimitive(e) {
    if(!e||!['line','rect','circle','arc','path','fill','text'].includes(e.type))throw Error('Unsupported primitive: '+(e&&e.type));
    const n=(v,min=-1e9,max=1e9)=>{v=Number(v);if(!Number.isFinite(v)||v<min||v>max)throw Error('Invalid drawing coordinate or size.');return v;};
    const cp=p=>({x:n(p.x),y:n(p.y)}),out=entity(e.type,{});
    if(e.type==='path') {
      if(!Array.isArray(e.points)||e.points.length<2||e.points.length>10000)throw Error('Polyline needs 2-10,000 vertices.');
      out.points=e.points.map(cp);out.closed=!!e.closed;
    }else if(e.type==='fill') {
      if(!Array.isArray(e.loops)||!e.loops.length||e.loops.length>1000)throw Error('Invalid filled shape.');
      out.loops=e.loops.map(l=>{if(!Array.isArray(l)||l.length<3||l.length>10000)throw Error('Invalid fill boundary.');return l.map(cp);});
    }else {
      const keys=['line','rect'].includes(e.type)?['x1','y1','x2','y2']:['circle','arc'].includes(e.type)?['x','y','r']:['x','y','h'];
      keys.forEach(k=>out[k]=n(e[k],k==='r'||k==='h'?0.000001:-1e9));
    }
    if(e.type==='arc'){out.start=n(e.start);out.end=n(e.end);}
    if(e.type==='text') {
      if(String(e.text||'').length>50000)throw Error('Text exceeds 50,000 characters.');
      // Imported text is literal: braces in a CAD label must not become template variables.
      out.text=String(e.text==null?'':e.text).replace(/[\r\n\t]/g,' ');
      if(e.angle)out.angle=n(e.angle);
      if(e.widthFactor!==undefined)out.widthFactor=n(e.widthFactor,.001,1000);
      if(e.halign)out.halign=n(e.halign,0,2);
      if(e.valign)out.valign=n(e.valign,0,3);
    }
    for(const k of ['layer','sourceType','sourceHandle','sourceLineType'])if(e[k]!==undefined)out[k]=String(e[k]).slice(0,255);
    if(e.literal)out.literal=true;
    if(e.sourceInvisible)out.sourceInvisible=true;
    if(Number.isInteger(e.colorIndex))out.colorIndex=e.colorIndex;
    if(Number.isInteger(e.trueColor)&&e.trueColor>=0&&e.trueColor<=0xffffff)out.trueColor=e.trueColor;
    return out;
  }

  function origin(p,index) { return {x:num(index*(p.paper.width+p.gap)),y:0}; }
  function moved(e,dx,dy) {
    const r=clone(e);
    if(e.type==='group')r.entities=e.entities.map(q=>moved(q,dx,dy));
    else if(e.type==='path')r.points=e.points.map(p=>({x:num(p.x+dx),y:num(p.y+dy)}));
    else if(e.type==='fill')r.loops=e.loops.map(l=>l.map(p=>({x:num(p.x+dx),y:num(p.y+dy)})));
    else if(e.type==='line'||e.type==='rect'){r.x1=num(e.x1+dx);r.y1=num(e.y1+dy);r.x2=num(e.x2+dx);r.y2=num(e.y2+dy);}
    else {r.x=num(e.x+dx);r.y=num(e.y+dy);}
    return r;
  }
  function scene(p) {
    const out=[];
    function add(e,dx,dy,layer,page,index) {
      const r=moved(e,dx,dy);r.layer=layer;r.page=index;
      if(r.type==='text'&&!r.literal) r.text=vars(r.text,page,index,p.pages.length);
      out.push(r);
    }
    p.pages.forEach((page,i)=>{
      const x=origin(p,i).x,W=p.paper.width,H=p.paper.height,m=p.margin;
      add(entity('rect',{x1:0,y1:0,x2:W,y2:H}),x,0,'PAGE-EDGE',page,i);
      if(page.frame!==false)add(entity('rect',{x1:m,y1:m,x2:W-m,y2:H-m}),x,0,'PAGE-FRAME',page,i);
      page.entities.forEach(e=>expandEntity(e,p,i).forEach(q=>add(q,x,0,q.layer||'SCHEMATIC',page,i)));
      if(p.titleBlock.enabled) p.titleBlock.entities.forEach(e=>expandEntity(e,p,i).forEach(q=>add(q.type==='text'?fitTemplateText(q,vars(q.text,page,i,p.pages.length),p.titleBlock):q,x+W-m-p.titleBlock.width,m,'PAGE-FRAME',page,i)));
    });
    return out;
  }
  function primitives(entities) {
    return entities.flatMap(e=>e.type!=='rect'?[e]:[
      {...e,type:'line',x1:e.x1,y1:e.y1,x2:e.x2,y2:e.y1},
      {...e,type:'line',x1:e.x2,y1:e.y1,x2:e.x2,y2:e.y2},
      {...e,type:'line',x1:e.x2,y1:e.y2,x2:e.x1,y2:e.y2},
      {...e,type:'line',x1:e.x1,y1:e.y2,x2:e.x1,y2:e.y1}
    ]);
  }
  function ascii(s) {
    // DXF text is kept on one physical line. Encode non-ASCII UTF-16 code units.
    return String(s==null?'':s).replace(/[\r\n\t]/g,' ').replace(/[^\x20-\x7e]/g,c=>'\\U+'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0'));
  }
  function xml(s) {return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
  function ink(e) {
    if(Number.isInteger(e.trueColor)&&e.trueColor>0&&e.trueColor<0xf0f0f0)return '#'+e.trueColor.toString(16).padStart(6,'0');
    return ({1:'#b51f2b',2:'#9a7400',3:'#087833',4:'#007b88',5:'#1b4da0',6:'#99359b'}[Math.abs(e.colorIndex)]||'#1a2430');
  }
  function shapePath(e,svgCoords=true) {
    const y=v=>svgCoords?-v:v;
    if(e.type==='arc') {
      const a=e.start*Math.PI/180,b=e.end*Math.PI/180,d=((e.end-e.start)%360+360)%360;
      return 'M '+(e.x+e.r*Math.cos(a))+' '+y(e.y+e.r*Math.sin(a))+' A '+e.r+' '+e.r+' 0 '+(d>180?1:0)+' '+(svgCoords?0:1)+' '+(e.x+e.r*Math.cos(b))+' '+y(e.y+e.r*Math.sin(b));
    }
    const loop=ps=>ps.map((p,i)=>(i?'L ':'M ')+p.x+' '+y(p.y)).join(' ');
    if(e.type==='path')return loop(e.points)+(e.closed?' Z':'');
    if(e.type==='fill')return e.loops.map(l=>loop(l)+' Z').join(' ');
    return '';
  }
  function textYOffset(e){return e.valign===3?e.h:e.valign===2?e.h/2:0;}
  function layerInfo(p,name){return (p.sourceLayers||[]).find(l=>l.name===name)||null;}
  function layerHidden(p,name){const l=layerInfo(p,name);return !!(l&&(l.off||l.frozen));}
  function entityHidden(p,e){return !!(e.sourceInvisible||layerHidden(p,e.layer));}
  function svg(p,options={}) {
    const W=p.pages.length*p.paper.width+(p.pages.length-1)*p.gap,H=p.paper.height;
    const lines=[`<svg xmlns="http://www.w3.org/2000/svg" width="${num(W)}mm" height="${num(H)}mm" viewBox="0 ${-H} ${num(W)} ${H}">`, '<title>Page Builder - model pages</title>'];
    p.pages.forEach((page,i)=>lines.push(`<rect x="${origin(p,i).x}" y="${-H}" width="${p.paper.width}" height="${H}" fill="white" stroke="none"/>`));
    for(const e of scene(p)) {
      if(entityHidden(p,e)&&!options.showHiddenLayers)continue;
      const stroke=e.layer==='PAGE-EDGE'?'#9ca3af':ink(e);
      if(e.type==='line')lines.push(`<line x1="${e.x1}" y1="${-e.y1}" x2="${e.x2}" y2="${-e.y2}" stroke="${stroke}" stroke-width="0.3"/>`);
      else if(e.type==='rect')lines.push(`<rect x="${Math.min(e.x1,e.x2)}" y="${-Math.max(e.y1,e.y2)}" width="${Math.abs(e.x2-e.x1)}" height="${Math.abs(e.y2-e.y1)}" fill="none" stroke="${stroke}" stroke-width="0.3"/>`);
      else if(e.type==='circle')lines.push(`<circle cx="${e.x}" cy="${-e.y}" r="${e.r}" fill="none" stroke="${stroke}" stroke-width="0.3"/>`);
      else if(['arc','path','fill'].includes(e.type))lines.push(`<path d="${shapePath(e)}" fill="${e.type==='fill'?stroke:'none'}" fill-rule="evenodd" stroke="${stroke}" stroke-width="${e.type==='fill'?0:0.3}"/>`);
      else lines.push(`<text transform="translate(${e.x} ${-e.y}) rotate(${-finite(e.angle,0)}) scale(${finite(e.widthFactor,1)} 1)" x="0" y="${textYOffset(e)}" text-anchor="${e.halign===1?'middle':e.halign===2?'end':'start'}" font-family="Arial, sans-serif" font-size="${num(e.h*TEXT_EM)}" fill="${stroke}">${xml(e.text)}</text>`);
    }
    lines.push('</svg>');return lines.join('\n');
  }
  function dxf(p,withSheets=true) {
    // R2000 ASCII: full ownership chain, per-layout block records, LAYOUT objects,
    // paper settings and locked 1:1 viewports. No binary data or runtime dependency.
    let next=0x100;
    const handle=()=> (next++).toString(16).toUpperCase();
    const rootH=handle(),layoutDict=handle(),groupDict=handle(),plotDict=handle();
    const tables={};['VPORT','LTYPE','LAYER','STYLE','VIEW','UCS','APPID','DIMSTYLE','BLOCK_RECORD'].forEach(n=>tables[n]=handle());
    const blocks=[{name:'*Model_Space',layout:'Model',index:0}];
    const paperCount=withSheets?p.pages.length:1;
    for(let i=0;i<paperCount;i++) blocks.push({name:i===0?'*Paper_Space':'*Paper_Space'+(i-1),layout:'Page-'+(i+1),index:i+1});
    blocks.forEach(b=>{b.record=handle();b.begin=handle();b.end=handle();b.object=handle();if(b.index){b.main=handle();if(withSheets)b.vp=handle();}});
    const model=blocks[0],W=p.paper.width,H=p.paper.height,totalW=p.pages.length*W+(p.pages.length-1)*p.gap;
    const pair=(code,val)=>String(code)+'\n'+(typeof val==='number'?num(val):val)+'\n';
    const tags=a=>a.map(t=>pair(t[0],t[1])).join('');
    const xyz=(code,x,y,z=0)=>[[code,x],[code+10,y],[code+20,z]];
    const sec=(name,body)=>tags([[0,'SECTION'],[2,name]])+body+tags([[0,'ENDSEC']]);
    function table(name,entries){return tags([[0,'TABLE'],[2,name],[5,tables[name]],[330,'0'],[100,'AcDbSymbolTable'],[70,entries.length]])+entries.join('')+tags([[0,'ENDTAB']]);}
    function entry(type,subclass,name,more=[]) {return tags([[0,type],[5,handle()],[330,tables[type]],[100,'AcDbSymbolTableRecord'],[100,subclass],[2,name],...more]);}
    const t=[];
    t.push(table('VPORT',[entry('VPORT','AcDbViewportTableRecord','*Active',[[70,0],[10,0],[20,0],[11,1],[21,1],[12,totalW/2],[22,H/2],[13,0],[23,0],[14,1],[24,1],[15,10],[25,10],...xyz(16,0,0,1),...xyz(17,0,0),[40,Math.max(H*1.15,totalW/1.6*1.05)],[41,1.6],[42,50],[43,0],[44,0],[50,0],[51,0],[71,0],[72,1000],[73,0],[74,3],[75,0],[76,0],[77,0],[78,0],[281,0],[65,0],[146,0]])]));
    t.push(table('LTYPE',['ByBlock','ByLayer','Continuous'].map(n=>entry('LTYPE','AcDbLinetypeTableRecord',n,[[70,0],[3,n==='Continuous'?'Solid line':''],[72,65],[73,0],[40,0]]))));
    const sourceLayerMap=new Map((p.sourceLayers||[]).map(l=>[l.name,l]));
    const usedLayers=new Set(['0','PAGE-EDGE','PAGE-FRAME','SCHEMATIC','VIEWPORTS']);
    for(const e of scene(p))if(e.layer)usedLayers.add(e.layer);
    const layerEntries=Array.from(usedLayers).map(n=>{
      const meta=sourceLayerMap.get(n),off=!!(meta&&meta.off),frozen=!!(meta&&meta.frozen),ci=meta?Math.max(1,Math.min(255,Math.abs(meta.colorIndex||7))):7;
      return entry('LAYER','AcDbLayerTableRecord',n,[[70,frozen?1:0],[62,off?-ci:ci],[6,'Continuous'],[290,n==='PAGE-EDGE'||n==='VIEWPORTS'?0:1],[370,-3]]);
    });
    t.push(table('LAYER',layerEntries));
    t.push(table('STYLE',[entry('STYLE','AcDbTextStyleTableRecord','Standard',[[70,0],[40,0],[41,1],[50,0],[71,0],[42,2.5],[3,'txt'],[4,'']])]));
    t.push(table('VIEW',[]),table('UCS',[]));
    t.push(table('APPID',[entry('APPID','AcDbRegAppTableRecord','ACAD',[[70,0]])]));
    t.push(table('DIMSTYLE',[]));
    t.push(table('BLOCK_RECORD',blocks.map(b=>tags([[0,'BLOCK_RECORD'],[5,b.record],[330,tables.BLOCK_RECORD],[100,'AcDbSymbolTableRecord'],[100,'AcDbBlockTableRecord'],[2,b.name],[340,b.object]]))));
    const base=(type,h,owner,layer,paper,entity)=>[[0,type],[5,h],[330,owner],[100,'AcDbEntity'],...(paper?[[67,1],[410,paper]]:[[67,0],[410,'Model']]),[8,layer],...(entity&&entity.sourceInvisible?[[60,1]]:[])];
    function viewport(b,main) {
      const cx=W/2,cy=H/2;
      return tags([...base('VIEWPORT',main?b.main:b.vp,b.record,'VIEWPORTS',b.layout),[100,'AcDbViewport'],
        ...xyz(10,cx,cy),[40,main?W*1.1:W],[41,main?H*1.1:H],[68,main?1:2],[69,main?1:2],
        [12,main?cx:origin(p,b.index-1).x+cx],[22,cy],[13,0],[23,0],[14,1],[24,1],[15,10],[25,10],
        ...xyz(16,0,0,1),...xyz(17,0,0),[42,50],[43,0],[44,0],[45,main?H*1.1:H],[50,0],[51,0],[72,100],
        [90,main?557088:16384],[1,''],[281,0],[71,0],[74,0],...xyz(110,0,0),...xyz(111,1,0),...xyz(112,0,1),[79,0],[146,0]]);
    }
    const paperEntities=b=>viewport(b,true)+(b.vp?viewport(b,false):'');
    const bs=[];
    blocks.forEach(b=>{
      bs.push(tags([[0,'BLOCK'],[5,b.begin],[330,b.record],[100,'AcDbEntity'],[8,'0'],[100,'AcDbBlockBegin'],[2,b.name],[70,0],...xyz(10,0,0),[3,b.name],[1,'']]));
      if(b.index>1) bs.push(paperEntities(b));
      bs.push(tags([[0,'ENDBLK'],[5,b.end],[330,b.record],[100,'AcDbEntity'],[8,'0'],[100,'AcDbBlockEnd']]));
    });
    const es=[];
    primitives(scene(p)).forEach(e=>{
      const type=e.type==='path'?'LWPOLYLINE':e.type==='fill'?'HATCH':e.type.toUpperCase();
      let data=base(type,handle(),model.record,e.layer,null,e);
      if(Number.isInteger(e.colorIndex)&&Math.abs(e.colorIndex)>0&&Math.abs(e.colorIndex)<256)data.push([62,Math.abs(e.colorIndex)]);
      if(e.type==='line')data.push([100,'AcDbLine'],...xyz(10,e.x1,e.y1),...xyz(11,e.x2,e.y2));
      else if(e.type==='circle'||e.type==='arc'){
        data.push([100,'AcDbCircle'],...xyz(10,e.x,e.y),[40,e.r]);
        if(e.type==='arc')data.push([100,'AcDbArc'],[50,((e.start%360)+360)%360],[51,((e.end%360)+360)%360]);
      } else if(e.type==='path') {
        data.push([100,'AcDbPolyline'],[90,e.points.length],[70,e.closed?1:0]);
        e.points.forEach(pt=>data.push([10,pt.x],[20,pt.y]));
      } else if(e.type==='fill') {
        data.push([100,'AcDbHatch'],...xyz(10,0,0),...xyz(210,0,0,1),[2,'SOLID'],[70,1],[71,0],[91,e.loops.length]);
        e.loops.forEach(l=>{data.push([92,2],[72,0],[73,1],[93,l.length]);l.forEach(pt=>data.push([10,pt.x],[20,pt.y]));data.push([97,0]);});
        data.push([75,0],[76,1],[98,0]);
      } else data.push([100,'AcDbText'],...xyz(10,e.x,e.y),[40,e.h],[1,ascii(e.text)],[50,finite(e.angle,0)],[41,finite(e.widthFactor,1)],[51,0],[7,'Standard'],[71,0],[72,e.halign||0],...xyz(11,e.x,e.y),[100,'AcDbText'],[73,e.valign||0]);
      es.push(tags(data));
    });
    es.push(paperEntities(blocks[1]));
    function dict(h,owner,entries) {return tags([[0,'DICTIONARY'],[5,h],[330,owner],[100,'AcDbDictionary'],[280,0],[281,1],...entries.flatMap(([name,ref])=>[[3,name],[350,ref]])]);}
    const os=[dict(rootH,'0',[['ACAD_GROUP',groupDict],['ACAD_LAYOUT',layoutDict],['ACAD_PLOTSETTINGS',plotDict]]),dict(groupDict,rootH,[]),dict(plotDict,rootH,[]),dict(layoutDict,rootH,blocks.map(b=>[b.layout,b.object]))];
    blocks.forEach(b=>{
      os.push(tags([[0,'LAYOUT'],[5,b.object],[330,layoutDict],[100,'AcDbPlotSettings'],[1,''],[2,''],[4,'PageBuilder_('+num(W)+'_x_'+num(H)+'_MM)'],[6,''],
        [40,0],[41,0],[42,0],[43,0],[44,W],[45,H],[46,0],[47,0],[48,0],[49,0],[140,0],[141,0],[142,1],[143,1],
        [70,b.index?672:1024],[72,1],[73,0],[74,5],[7,''],[75,16],[76,0],[77,2],[78,300],[147,1],[148,0],[149,0],
        [100,'AcDbLayout'],[1,b.layout],[70,1],[71,b.index],[10,0],[20,0],[11,b.index?W:totalW],[21,H],...xyz(12,0,0),
        ...xyz(14,0,0),...xyz(15,b.index?W:totalW,H),[146,0],...xyz(13,0,0),...xyz(16,1,0),...xyz(17,0,1),[76,1],[330,b.record],...(b.index?[[331,b.main]]:[])]));
    });
    const header=tags([[9,'$ACADVER'],[1,'AC1015'],[9,'$ACADMAINTVER'],[70,6],[9,'$DWGCODEPAGE'],[3,'ANSI_1252'],[9,'$HANDSEED'],[5,next.toString(16).toUpperCase()],
      [9,'$INSBASE'],...xyz(10,0,0),[9,'$EXTMIN'],...xyz(10,0,0),[9,'$EXTMAX'],...xyz(10,totalW,H),[9,'$LIMMIN'],[10,0],[20,0],[9,'$LIMMAX'],[10,totalW],[20,H],
      [9,'$TILEMODE'],[70,1],[9,'$CTAB'],[1,'Model'],[9,'$INSUNITS'],[70,4],[9,'$MEASUREMENT'],[70,1],[9,'$LUNITS'],[70,2],[9,'$LUPREC'],[70,3],[9,'$TEXTSTYLE'],[7,'Standard'],[9,'$CLAYER'],[8,'SCHEMATIC']]);
    return sec('HEADER',header)+sec('CLASSES','')+sec('TABLES',t.join(''))+sec('BLOCKS',bs.join(''))+sec('ENTITIES',es.join(''))+sec('OBJECTS',os.join(''))+tags([[0,'EOF']]);
  }
  function lisp(p) {
    if(scene(p).some(e=>['arc','path','fill'].includes(e.type)||e.type==='text'&&(e.halign||e.valign||(e.widthFactor&&e.widthFactor!==1))))throw Error('Use DXF for imported curves, fills and aligned text. The LISP fallback supports basic geometry.');
    const ls=s=>'"'+ascii(s).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
    const lines=[
      '; Page Builder '+VERSION+' - MODEL-ONLY fallback. The DXF export includes Sheets.',
      '; LoadApplication, select this file, then type BUILDWEBPAGES in an EMPTY drawing.',
      '; Loading only defines the command. This file does not execute automatically.',
      '(defun wpb2:make (data)',
      '  (if (not (entmake data)) (progn (princ "\\nCould not create an entity.") (exit))))',
      '(defun wpb2:layer (name plot)',
      '  (if (not (tblsearch "LAYER" name))',
      '    (wpb2:make (list \'(0 . "LAYER") \'(100 . "AcDbSymbolTableRecord")',
      '      \'(100 . "AcDbLayerTableRecord") (cons 2 name) \'(70 . 0)',
      '      \'(62 . 7) \'(6 . "Continuous") (cons 290 plot)))))',
      '(defun c:BUILDWEBPAGES (/ *error* oldtile oldtab)',
      '  (setq oldtile (getvar "TILEMODE") oldtab (getvar "CTAB"))',
      '  (defun *error* (msg)',
      '    (if (= oldtile 1) (setvar "TILEMODE" 1) (progn (setvar "TILEMODE" 0) (setvar "CTAB" oldtab)))',
      '    (princ (strcat "\\nBUILDWEBPAGES stopped: " msg "\\nPartial geometry may remain. This command does not delete it.")) (princ))',
      '  (if (ssget "_X" \'((410 . "Model")))',
      '    (princ "\\nUse an empty test drawing. Nothing was added.")',
      '    (progn',
      '      (setvar "TILEMODE" 1)',
      '      (wpb2:layer "PAGE-EDGE" 0) (wpb2:layer "PAGE-FRAME" 1) (wpb2:layer "SCHEMATIC" 1)'
    ];
    for(const e of primitives(scene(p))) {
      let body=`(0 . ${ls(e.type.toUpperCase())}) (8 . ${ls(e.layer)}) (67 . 0) (410 . "Model") `;
      if(e.type==='line')body+=`(10 ${num(e.x1)} ${num(e.y1)} 0.0) (11 ${num(e.x2)} ${num(e.y2)} 0.0)`;
      else if(e.type==='circle')body+=`(10 ${num(e.x)} ${num(e.y)} 0.0) (40 . ${num(e.r)})`;
      else body+=`(10 ${num(e.x)} ${num(e.y)} 0.0) (40 . ${num(e.h)}) (1 . ${ls(e.text)}) (50 . ${num((e.angle||0)*Math.PI/180)}) (7 . "Standard")`;
      lines.push("      (wpb2:make '("+body+'))');
    }
    lines.push('      (command "_ZoomFit")','      (princ "\\nModel pages created. For linked Sheet tabs, use the browser DXF export.")','    )','  )','  (princ)',' )',
      '(princ "\\nLoaded: BUILDWEBPAGES (empty drawing, Model-only fallback)")','(princ)');
    return lines.join('\n')+'\n';
  }
  // Composite objects stay editable in project JSON. CAD exports use ordinary primitives.
  const PAGE_FIELDS=['productionStartDate','productionEndDate','model','drawnBy','checked','scale'];
  // Default symbols are not hard-coded here. The source build loads parts-library.js,
  // which is generated from the human-editable parts-library.json. The portable HTML
  // embeds that same JSON at build time.
  function defaultLibrary() {
    const data=root.PageBuilderDefaultLibrary;
    if(!data||data.format!=='PageBuilderPartsLibrary'||data.version!==1||!Array.isArray(data.parts))return [];
    return validateLibrary(data.parts).map(d=>({...d,builtin:true}));
  }
  function mergedLibrary(p) {
    const map=new Map(defaultLibrary().map(d=>[d.id,d]));
    for(const d of (p&&p.customLibrary)||[])map.set(d.id,{...d,builtin:false});
    return Array.from(map.values());
  }
  // Kept as a compatibility alias for tests/extensions written against v0.4.
  function builtinParts(){return defaultLibrary();}
  function partLabel(s,e){return text(s).replace(/\[\[(REF|VALUE)\]\]/g,(_,k)=>text(k==='REF'?e.ref:e.value));}
  function rawBounds(e) {
    if(e.type==='group')return unionBounds(e.entities.map(rawBounds));
    if(e.type==='line'||e.type==='rect')return {x:Math.min(e.x1,e.x2),y:Math.min(e.y1,e.y2),w:Math.abs(e.x2-e.x1),h:Math.abs(e.y2-e.y1)};
    if(e.type==='circle')return {x:e.x-e.r,y:e.y-e.r,w:2*e.r,h:2*e.r};
    if(e.type==='arc') {
      const start=((e.start%360)+360)%360,span=((e.end-e.start)%360+360)%360||360;
      const aa=[e.start,e.end,...[0,90,180,270].filter(a=>(a-start+360)%360<=span)];
      return unionBounds(aa.map(a=>({x:e.x+e.r*Math.cos(a*Math.PI/180),y:e.y+e.r*Math.sin(a*Math.PI/180),w:0,h:0})));
    }
    if(e.type==='path'||e.type==='fill')return unionBounds((e.type==='path'?e.points:e.loops.flat()).map(p=>({...p,w:0,h:0})));
    const w=Math.max(e.h*.2,String(e.text||'').length*e.h*TEXT_EM*.58)*finite(e.widthFactor,1),h=e.h*1.2,a=(e.angle||0)*Math.PI/180;
    const left=e.halign===1?-w/2:e.halign===2?-w:0,low=-(textYOffset(e)||e.h*.25);
    const pts=[[left,low],[left+w,low],[left+w,low+h],[left,low+h]].map(([x,y])=>({x:e.x+x*Math.cos(a)-y*Math.sin(a),y:e.y+x*Math.sin(a)+y*Math.cos(a)}));
    return unionBounds(pts.map(p=>({x:p.x,y:p.y,w:0,h:0})));
  }
  function unionBounds(boxes) {
    if(!boxes.length)return {x:0,y:0,w:1,h:1};
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const b of boxes){minX=Math.min(minX,b.x);minY=Math.min(minY,b.y);maxX=Math.max(maxX,b.x+b.w);maxY=Math.max(maxY,b.y+b.h);}
    return {x:num(minX),y:num(minY),w:num(maxX-minX),h:num(maxY-minY)};
  }
  function rotatedPrimitive(e,angle=0,scale=1) {
    const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),r=clone(e),pt=(x,y)=>({x:num(scale*(x*c-y*s)),y:num(scale*(x*s+y*c))});
    if(e.type==='line'||e.type==='rect'){const p=pt(e.x1,e.y1),q=pt(e.x2,e.y2);r.x1=p.x;r.y1=p.y;r.x2=q.x;r.y2=q.y;}
    else if(e.type==='path')r.points=e.points.map(p=>pt(p.x,p.y));
    else if(e.type==='fill')r.loops=e.loops.map(l=>l.map(p=>pt(p.x,p.y)));
    else {Object.assign(r,pt(e.x,e.y));if(e.type==='circle'||e.type==='arc'){r.r=num(e.r*scale);if(e.type==='arc'){r.start=e.start+angle;r.end=e.end+angle;}}else{r.h=num(e.h*scale);r.angle=num(((e.angle||0)+angle)%360);}}
    return r;
  }
  function rotatedEntityAround(e,angle,ax=0,ay=0) {
    angle=((Number(angle)%360)+360)%360;if(!Number.isFinite(angle))throw Error('Rotation must be a number.');
    const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),pt=(x,y)=>({x:num(ax+(x-ax)*c-(y-ay)*s),y:num(ay+(x-ax)*s+(y-ay)*c)}),out=clone(e);
    if(e.type==='group'){out.entities=e.entities.map(q=>rotatedEntityAround(q,angle,ax,ay));return out;}
    if(e.type==='line'){const p=pt(e.x1,e.y1),q=pt(e.x2,e.y2);out.x1=p.x;out.y1=p.y;out.x2=q.x;out.y2=q.y;}
    else if(e.type==='rect'){const ps=[[e.x1,e.y1],[e.x2,e.y1],[e.x2,e.y2],[e.x1,e.y2]].map(q=>pt(q[0],q[1]));const b=unionBounds(ps.map(q=>({x:q.x,y:q.y,w:0,h:0})));out.x1=b.x;out.y1=b.y;out.x2=num(b.x+b.w);out.y2=num(b.y+b.h);}
    else if(e.type==='path')out.points=e.points.map(q=>pt(q.x,q.y));
    else if(e.type==='fill')out.loops=e.loops.map(l=>l.map(q=>pt(q.x,q.y)));
    else if(['circle','arc','text'].includes(e.type)){Object.assign(out,pt(e.x,e.y));if(e.type==='arc'){out.start=num(e.start+angle);out.end=num(e.end+angle);}if(e.type==='text')out.angle=num(((e.angle||0)+angle)%360);}
    else throw Error('Rotate this object after exploding it to shapes.');
    return out;
  }
  function symbolGeometry(e) {
    const list=e.geometry.map(p=>{const q=clone(p);if(q.type==='text')q.text=partLabel(q.text,e);return rotatedPrimitive(q,e.rotation||0,e.scale||1);});
    const b=unionBounds(list.map(rawBounds));
    return list.map(p=>moved(p,(e.x||0)-b.x,(e.y||0)-b.y));
  }
  function parseLegend(s) {
    const result=[],seen=new Map();
    for(const line of String(s).split(/\r?\n/)) {
      if(!line.trim())continue;
      const match=line.match(/^\s*(.*?)\s*(?:\t+|\s+-\s+|\s*=\s*)(.*?)\s*$/);
      if(!match||!match[1].trim()||!match[2].trim())throw Error('Use one abbreviation - translation per line. Example: NO - Normally open contact');
      const abbrev=text(match[1].trim()).slice(0,40),translation=text(match[2].trim());
      if(seen.has(abbrev)&&seen.get(abbrev)!==translation)throw Error('Two different translations for '+abbrev+'. Use one definition.');
      if(!seen.has(abbrev)){result.push({abbrev,translation});seen.set(abbrev,translation);}
    }
    if(result.length>200)throw Error('Maximum 200 legend entries.');return result;
  }
  function legendEntries(e,p,pageIndex=0) {
    const rows=new Map();
    if(e.source!=='manual'&&p) {
      const pages=e.source==='project'?p.pages:[p.pages[pageIndex]];
      for(const page of pages.filter(Boolean))for(const part of walkEntities(page.entities))if(part.type==='symbol'&&part.abbreviation){
        const key=part.abbreviation,meaning=part.description||part.name;
        const old=rows.get(key);if(!old)rows.set(key,meaning);else if(!old.split(' / ').includes(meaning))rows.set(key,old+' / '+meaning);
      }
    }
    for(const row of e.entries||[])rows.set(row.abbrev,row.translation);
    const out=Array.from(rows,([abbrev,translation])=>({abbrev,translation}));
    return e.source==='manual'?out:out.sort((a,b)=>a.abbrev.localeCompare(b.abbrev));
  }
  function wrapWords(s,width,h) {
    const max=Math.max(3,Math.floor(width/(h*TEXT_EM*.58))),lines=[];
    let cur='';
    for(let word of text(s).split(/\s+/)) {
      if(cur.length+word.length+1>max&&cur){lines.push(cur);cur='';}
      while(word.length>max){if(cur){lines.push(cur);cur='';}lines.push(word.slice(0,max));word=word.slice(max);}
      if(word)cur+=(cur?' ':'')+word;
    }
    if(cur||!lines.length)lines.push(cur);return lines;
  }
  function legendGeometry(e,p,pageIndex=0) {
    const rows=legendEntries(e,p,pageIndex),h=e.fontSize||2.5,w=e.w||110,pad=3,numberWidth=e.enumerate?Math.max(5,String(rows.length).length*h*.9+2):0;
    const abbrevWidth=Math.min(w*.3,Math.max(12,...rows.map(r=>r.abbrev.length*h*TEXT_EM*.58+2)));
    const tx=pad+numberWidth+abbrevWidth+4,available=Math.max(10,w-pad-tx),pitch=h*1.8;
    const wrapped=rows.map(r=>wrapWords(r.translation,available,h));
    const H=num(pad*2+h*3+wrapped.reduce((n,lines)=>n+Math.max(1,lines.length)*pitch+1.5,0)),out=[];
    if(e.border!==false)out.push(entity('rect',{x1:0,y1:0,x2:w,y2:H}));
    out.push(entity('text',{x:pad,y:H-pad-h*1.35,h:h*1.35,text:e.heading||'LEGEND'}));
    out.push(entity('line',{x1:pad,y1:H-pad-h*2.1,x2:w-pad,y2:H-pad-h*2.1}));
    let y=H-pad-h*3.2;
    rows.forEach((r,i)=>{
      if(e.enumerate)out.push(entity('text',{x:pad,y,h,text:String(i+1)+'.'}));
      out.push(entity('text',{x:pad+numberWidth,y,h,text:r.abbrev}));
      out.push(entity('text',{x:tx-3,y,h,text:'-'}));
      wrapped[i].forEach((s,j)=>out.push(entity('text',{x:tx,y:y-j*pitch,h,text:s})));
      y-=wrapped[i].length*pitch+1.5;
    });
    const scale=e.scale||1;
    return out.map(q=>moved(rotatedPrimitive(q,0,scale),e.x||0,e.y||0));
  }
  function expandEntity(e,p,pageIndex=0) {
    if(e.type==='group')return e.entities.flatMap(q=>expandEntity(q,p,pageIndex));
    return e.type==='symbol'?symbolGeometry(e):e.type==='legend'?legendGeometry(e,p,pageIndex):[clone(e)];
  }
  // --- Title block auto-fit -------------------------------------------------
  // A filled-in field such as {TITLE} shrinks its text height until it fits the
  // cell it sits in. The cell's right edge is the nearest vertical template line
  // (or rectangle side) to the right of the text that spans the text's baseline,
  // so this works for any user-designed title block with no extra settings.
  const FIT_PAD=1, FIT_MIN_H=1;
  let measureCtx=null;
  function textLength(s,h) {
    if(measureCtx===null){try{measureCtx=typeof document!=='undefined'?document.createElement('canvas').getContext('2d'):false;}catch(_){measureCtx=false;}}
    if(measureCtx){measureCtx.font='100px Arial';return measureCtx.measureText(String(s)).width*h*TEXT_EM/100;}
    return String(s).length*h*TEXT_EM*.62;
  }
  function cellEdges(template,e) {
    let left=0,right=template.width;
    const consider=(x,ya,yb)=>{
      if(e.y<Math.min(ya,yb)-1e-6||e.y>Math.max(ya,yb)+1e-6)return;
      if(x>e.x+FIT_PAD&&x<right)right=x;
      else if(x<=e.x&&x>left)left=x;
    };
    for(const q of template.entities) {
      if(q.type==='line'&&Math.abs(q.x1-q.x2)<1e-6)consider(q.x1,q.y1,q.y2);
      else if(q.type==='rect'){consider(q.x1,q.y1,q.y2);consider(q.x2,q.y1,q.y2);}
    }
    return {left,right};
  }
  // Too long: first slide left toward the cell's left edge, then shrink the height.
  function fitTemplateText(e,resolved,template) {
    if(!e||e.type!=='text'||e.literal||e.halign||e.angle||!/\{[A-Z_]+\}/.test(e.text))return e;
    const {left,right}=cellEdges(template,e),limit=right-FIT_PAD;
    const w=textLength(resolved,e.h)*finite(e.widthFactor,1);
    if(w<=limit-e.x)return e;
    const start=Math.min(e.x,left+FIT_PAD),room=limit-start;
    if(room<=0)return e;
    if(w<=room)return {...e,x:num(limit-w)};
    return {...e,x:num(start),h:num(Math.max(FIT_MIN_H,e.h*room/w))};
  }
  // --- Break: remove the stretch of a shape between two points -----------------------
  // Lines, arcs and open polylines lose the stretch between the points; clicking the same
  // point twice splits them. Circles lose the stretch going counterclockwise from the first
  // point to the second, leaving an arc. Rectangles and closed polylines lose the stretch
  // going in vertex order (counterclockwise for rectangles), leaving an open polyline.
  const BREAKABLE=['line','rect','circle','arc','path'],BREAK_EPS=1e-6;
  function arcSpan(e){return ((e.end-e.start)%360+360)%360||360;}
  function rectAsPath(e){
    const x1=Math.min(e.x1,e.x2),x2=Math.max(e.x1,e.x2),y1=Math.min(e.y1,e.y2),y2=Math.max(e.y1,e.y2);
    return {...e,type:'path',closed:true,points:[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]};
  }
  function pathSegs(e){const p=e.points,n=p.length,out=[];for(let i=0;i<n-(e.closed?0:1);i++)out.push([p[i],p[(i+1)%n]]);return out;}
  function projectOnSeg(a,b,q){const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/d)):0;return {t,dist:Math.hypot(q.x-a.x-t*dx,q.y-a.y-t*dy)};}
  // Position along a shape: line 0..1, arc degrees from its start, circle degrees 0..360,
  // polyline segment index + fraction.
  function breakParam(e,q) {
    if(e.type==='rect')e=rectAsPath(e);
    if(e.type==='line')return projectOnSeg({x:e.x1,y:e.y1},{x:e.x2,y:e.y2},q).t;
    if(e.type==='circle'||e.type==='arc') {
      const deg=(Math.atan2(q.y-e.y,q.x-e.x)*180/Math.PI+360)%360;
      if(e.type==='circle')return deg;
      const span=arcSpan(e),u=((deg-e.start)%360+360)%360;
      return u<=span?u:(u-span<360-u?span:0);
    }
    let best=null;pathSegs(e).forEach(([a,b],i)=>{const r=projectOnSeg(a,b,q);if(!best||r.dist<best.dist)best={dist:r.dist,s:i+r.t};});
    return best?best.s:0;
  }
  function breakPoint(e,s) {
    if(e.type==='rect')e=rectAsPath(e);
    if(e.type==='line')return {x:e.x1+(e.x2-e.x1)*s,y:e.y1+(e.y2-e.y1)*s};
    if(e.type==='circle'||e.type==='arc'){const a=((e.type==='arc'?e.start:0)+s)*Math.PI/180;return {x:e.x+e.r*Math.cos(a),y:e.y+e.r*Math.sin(a)};}
    const ss=pathSegs(e),n=ss.length;
    if(!e.closed&&s>=n)return {...e.points[e.points.length-1]};
    s=e.closed?((s%n)+n)%n:Math.max(0,s);
    const i=Math.min(n-1,Math.floor(s)),t=s-i,[a,b]=ss[i];return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
  }
  // Polyline points from param `from` to `to` (to may run past the end of a closed shape).
  function subPathPoints(e,from,to) {
    const N=e.points.length,pts=[breakPoint(e,from)];
    for(let k=Math.floor(from)+1;k<to-BREAK_EPS;k++)pts.push({...e.points[k%N]});
    pts.push(breakPoint(e,to));
    return pts.map(p=>({x:num(p.x),y:num(p.y)})).filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>BREAK_EPS);
  }
  // Returns {keep:[new entities], removed:[preview entities], p1, p2} or {error}.
  function breakShape(e,q1,q2) {
    if(!e||!BREAKABLE.includes(e.type))return {error:'Break works on lines, circles, arcs, rectangles and polylines. Use Explode to shapes on parts and groups first.'};
    const base=clone(e);for(const k of ['id','x1','y1','x2','y2','x','y','r','start','end','points','closed'])delete base[k];
    const make=(type,props)=>({...base,...props,type,id:uid()});
    const s1=breakParam(e,q1),s2=breakParam(e,q2),p1=breakPoint(e,s1),p2=breakPoint(e,s2);
    const same=Math.hypot(p1.x-p2.x,p1.y-p2.y)<BREAK_EPS,keep=[],removed=[];
    const deg=v=>num(((v%360)+360)%360);
    if(e.type==='line') {
      const a=Math.min(s1,s2),b=Math.max(s1,s2),P=s=>breakPoint(e,s),seg=(s,t)=>{const u=P(s),v=P(t);return make('line',{x1:num(u.x),y1:num(u.y),x2:num(v.x),y2:num(v.y)});};
      if(a>BREAK_EPS)keep.push(seg(0,a));if(b<1-BREAK_EPS)keep.push(seg(b,1));if(!same)removed.push(seg(a,b));
    } else if(e.type==='arc') {
      const span=arcSpan(e),a=Math.min(s1,s2),b=Math.max(s1,s2),arc=(s,t)=>make('arc',{x:e.x,y:e.y,r:e.r,start:deg(e.start+s),end:deg(e.start+t)});
      if(a>1e-4)keep.push(arc(0,a));if(b<span-1e-4)keep.push(arc(b,span));if(!same)removed.push(arc(a,b));
    } else if(e.type==='circle') {
      if(same)return {error:'Click two different points on a circle.'};
      keep.push(make('arc',{x:e.x,y:e.y,r:e.r,start:deg(s2),end:deg(s1)}));
      removed.push(make('arc',{x:e.x,y:e.y,r:e.r,start:deg(s1),end:deg(s2)}));
    } else {
      const shape=e.type==='rect'?rectAsPath(e):e,n=pathSegs(shape).length,piece=(f,t)=>{const pts=subPathPoints(shape,f,t);return pts.length>=2?make('path',{points:pts,closed:false}):null;};
      if(shape.closed) {
        const d=((s2-s1)%n+n)%n;
        if(same)keep.push(piece(s1,s1+n));else{keep.push(piece(s2,s2+(n-d)));removed.push(piece(s1,s1+d));}
      } else {
        const a=Math.min(s1,s2),b=Math.max(s1,s2);
        if(a>BREAK_EPS)keep.push(piece(0,a));if(b<n-BREAK_EPS)keep.push(piece(b,n));if(!same)removed.push(piece(a,b));
      }
    }
    return {keep:keep.filter(Boolean),removed:removed.filter(Boolean),p1,p2};
  }
  // Object-snap points of one primitive: end (ends, corners, vertices), mid, center, quadrant.
  function snapPoints(e) {
    const P=(x,y,kind)=>({x,y,kind}),mid=(a,b)=>P((a.x+b.x)/2,(a.y+b.y)/2,'mid');
    if(e.type==='line')return [P(e.x1,e.y1,'end'),P(e.x2,e.y2,'end'),mid({x:e.x1,y:e.y1},{x:e.x2,y:e.y2})];
    if(e.type==='rect'||e.type==='path') {
      const s=e.type==='rect'?rectAsPath(e):e,out=s.points.map(p=>P(p.x,p.y,'end'));
      for(const [a,b] of pathSegs(s))out.push(mid(a,b));
      return out;
    }
    if(e.type==='circle')return [P(e.x,e.y,'center'),P(e.x+e.r,e.y,'quadrant'),P(e.x,e.y+e.r,'quadrant'),P(e.x-e.r,e.y,'quadrant'),P(e.x,e.y-e.r,'quadrant')];
    if(e.type==='arc') {
      const span=arcSpan(e),at=s=>breakPoint(e,s);
      return [{...at(0),kind:'end'},{...at(span),kind:'end'},{...at(span/2),kind:'mid'},P(e.x,e.y,'center')];
    }
    return [];
  }
  function boundsOf(e,p,pageIndex=0) {return unionBounds(expandEntity(e,p,pageIndex).map(rawBounds));}
  function scaledEntity(e,sx,sy,ax=0,ay=0) {
    if(!Number.isFinite(sx)||!Number.isFinite(sy)||sx<=0||sy<=0)throw Error('Resize scale must be positive.');
    if(e.type==='group')return {...clone(e),entities:e.entities.map(q=>scaledEntity(q,sx,sy,ax,ay))};
    const out=clone(e),px=x=>num(ax+(x-ax)*sx),py=y=>num(ay+(y-ay)*sy);
    if(e.type==='path')out.points=e.points.map(p=>({x:px(p.x),y:py(p.y)}));
    else if(e.type==='fill')out.loops=e.loops.map(l=>l.map(p=>({x:px(p.x),y:py(p.y)})));
    else if(e.type==='line'||e.type==='rect'){out.x1=px(e.x1);out.x2=px(e.x2);out.y1=py(e.y1);out.y2=py(e.y2);}
    else {
      if(Math.abs(sx-sy)>1e-7)throw Error('Keep proportions for circles, text, parts, and legends.');
      out.x=px(e.x);out.y=py(e.y);
      if(e.type==='circle'||e.type==='arc')out.r=num(e.r*sx);else if(e.type==='text')out.h=num(e.h*sx);else out.scale=num((e.scale||1)*sx);
    }
    return out;
  }
  function nextReference(p,prefix='P') {
    prefix=text(prefix)||'P';const used=new Set(p.pages.flatMap(p=>walkEntities(p.entities).filter(e=>e.type==='symbol').map(e=>e.ref)));
    let n=1;while(used.has(prefix+n))n++;return prefix+n;
  }
  function instantiatePart(def,ref,x=0,y=0,value='') {
    return entity('symbol',{x,y,scale:1,rotation:0,name:def.name,libraryId:def.id,prefix:def.prefix,ref,value,abbreviation:def.abbreviation,description:def.description,geometry:clone(def.geometry)});
  }
  function validateLibrary(items) {
    if(!Array.isArray(items)||items.length>500)throw Error('Parts library must contain at most 500 parts.');
    const number=v=>{const n=Number(v);if(!Number.isFinite(n)||Math.abs(n)>1e7)throw Error('Invalid part coordinate.');return n;};
    return items.map(d=>{
      if(!d||!text(d.name).trim()||!Array.isArray(d.geometry)||!d.geometry.length||d.geometry.length>3000)throw Error('Each part needs a name and 1-3000 primitive objects.');
      const geometry=d.geometry.map(validatePrimitive);
      return {id:text(d.id)||uid(),name:text(d.name),prefix:text(d.prefix)||'P',abbreviation:text(d.abbreviation),description:text(d.description),geometry,builtin:!!d.builtin};
    });
  }

  const api={makeGroup,walkEntities,requiresUniform,copyEntity,validatePrimitive,ink,shapePath,textYOffset,layerInfo,layerHidden,entityHidden,defaultLibrary,mergedLibrary,builtinParts,PAGE_FIELDS,partLabel,rawBounds,unionBounds,rotatedPrimitive,rotatedEntityAround,symbolGeometry,parseLegend,legendEntries,legendGeometry,expandEntity,boundsOf,fitTemplateText,BREAKABLE,breakShape,breakParam,breakPoint,snapPoints,scaledEntity,nextReference,instantiatePart,validateLibrary,VERSION,TEXT_EM,clone,uid,num,finite,text,presets,entity,defaults,newPage,newProject,sampleProject,validateProject,vars,origin,moved,scene,primitives,ascii,svg,dxf,lisp};
  root.PageBuilderCore=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);

