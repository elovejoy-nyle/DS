const fs=require('fs'),assert=require('assert');
globalThis.PageBuilderDefaultLibrary=JSON.parse(fs.readFileSync(__dirname+'/../parts-library.json','utf8'));
const C=require('../core.js');
const I=require('../cad-import.js');
const OUT=__dirname+'/outputs';fs.mkdirSync(OUT,{recursive:true});
let pass=0;
function test(name,fn){fn();console.log('PASS',name);pass++;}
function near(a,b,e=1e-6){assert.ok(Math.abs(a-b)<=e,`${a} !~= ${b}`);}

test('new project is v6 with source-layer visibility state',()=>{
  const p=C.newProject();assert.equal(p.version,6);assert.deepEqual(p.sourceLayers,[]);assert.equal(p.editor.showHiddenLayers,false);
});

test('source layer and sourceInvisible survive project validation',()=>{
  const p=C.newProject();p.sourceLayers=[{name:'Hubble',off:true,frozen:false,colorIndex:3,lineType:'Continuous'}];
  p.pages[0].entities.push(C.entity('line',{x1:1,y1:2,x2:3,y2:4,layer:'Hubble',sourceInvisible:true}));
  const q=C.validateProject(JSON.parse(JSON.stringify(p))),e=q.pages[0].entities[0];
  assert.equal(q.sourceLayers[0].name,'Hubble');assert.equal(q.sourceLayers[0].off,true);assert.equal(e.layer,'Hubble');assert.equal(e.sourceInvisible,true);
  assert.equal(C.entityHidden(q,e),true);
});

test('scene preserves imported layer names',()=>{
  const p=C.newProject();p.titleBlock.enabled=false;p.pages[0].frame=false;
  p.pages[0].entities.push(C.entity('line',{x1:1,y1:2,x2:3,y2:4,layer:'WIRE'}));
  const e=C.scene(p).find(x=>x.layer==='WIRE');assert.ok(e);near(e.x1,1);near(e.y2,4);
});

test('DXF preserves hidden layer and hidden entity instead of deleting it',()=>{
  const p=C.newProject();p.titleBlock.enabled=false;p.pages[0].frame=false;
  p.sourceLayers=[{name:'Hubble',off:true,frozen:false,colorIndex:3,lineType:'Continuous'}];
  p.pages[0].entities.push(C.entity('line',{x1:10,y1:10,x2:20,y2:20,layer:'Hubble',sourceInvisible:true}));
  const d=C.dxf(p);fs.writeFileSync(OUT+'/v06-hidden-layer.dxf',d);assert.ok(/\nHubble\n/.test(d));assert.ok(/\n62\n-3\n/.test(d));assert.ok(/\n60\n1\n/.test(d));
});

test('90 degree rotation works for primitives and nested groups',()=>{
  const line=C.entity('line',{x1:1,y1:0,x2:3,y2:0});
  const r=C.rotatedEntityAround(line,90,0,0);near(r.x1,0);near(r.y1,1);near(r.x2,0);near(r.y2,3);
  const g=C.makeGroup([line],'g'),gr=C.rotatedEntityAround(g,90,0,0);near(gr.entities[0].y2,3);
});

test('our own three Sheet viewports round-trip into three reconstructed pages',()=>{
  const p=C.newProject();p.pages=[C.newPage(1),C.newPage(2),C.newPage(3)];p.titleBlock.enabled=false;
  p.pages.forEach((pg,i)=>pg.entities.push(C.entity('line',{x1:20,y1:50+i*10,x2:150,y2:50+i*10,layer:'SCHEMATIC'})));
  const d=C.dxf(p);fs.writeFileSync(OUT+'/v06-three-page.dxf',d);
  const db=I.parseDXF(d),decoded=I.decodeDatabase(db,{name:'v06-three-page.dxf'}),q=I.makeProject(decoded,C.newProject(),1,true,{pageMode:'auto'});
  assert.equal(decoded.pageWindows.length,3);assert.equal(q.pages.length,3);assert.equal(q.importInfo.pageDetection,'sheet viewports');assert.equal(q.paper.preset,'letter');assert.equal(q.paper.orientation,'portrait');near(q.gap,10);
});

test('repeated large Model borders reconstruct arbitrary-scale schematic pages',()=>{
  const entities=[],W=10000,H=13000,G=500;
  for(let i=0;i<3;i++){
    const x=i*(W+G),id='p'+i;
    entities.push(
      {id:id+'a',type:'line',x1:x,y1:0,x2:x+W,y2:0,layer:'FRAME'},
      {id:id+'b',type:'line',x1:x+W,y1:0,x2:x+W,y2:H,layer:'FRAME'},
      {id:id+'c',type:'line',x1:x+W,y1:H,x2:x,y2:H,layer:'FRAME'},
      {id:id+'d',type:'line',x1:x,y1:H,x2:x,y2:0,layer:'FRAME'},
      {id:id+'e',type:'line',x1:x+1000,y1:7000,x2:x+9000,y2:7000,layer:'WIRE'}
    );
  }
  // Hidden garbage must remain in the decoded model but must not become a page-frame candidate.
  entities.push({id:'junk',type:'line',x1:-50000,y1:-50000,x2:50000,y2:-50000,layer:'Hubble',sourceInvisible:true});
  const decoded={entities,layers:[{name:'FRAME',off:false,frozen:false,colorIndex:7,lineType:'Continuous'},{name:'WIRE',off:false,frozen:false,colorIndex:7,lineType:'Continuous'},{name:'Hubble',off:true,frozen:false,colorIndex:3,lineType:'Continuous'}],pageWindows:[],report:{sourceName:'synthetic.dxf'}};
  const q=I.makeProject(decoded,C.newProject(),1,true,{pageMode:'auto'});
  assert.equal(q.pages.length,3);assert.equal(q.importInfo.pageDetection,'repeated page borders');assert.equal(q.paper.preset,'letter');assert.equal(q.paper.orientation,'portrait');assert.ok(q.sourceLayers.some(l=>l.name==='Hubble'&&l.off));
});

console.log('TOTAL',pass);
fs.writeFileSync(__dirname+'/v06-core-test-report.json',JSON.stringify({checks:pass,status:'pass'},null,2));
