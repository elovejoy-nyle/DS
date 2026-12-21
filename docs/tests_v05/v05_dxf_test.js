const fs=require('fs');
globalThis.PageBuilderDefaultLibrary=JSON.parse(fs.readFileSync(__dirname+'/../parts-library.json','utf8'));
const C=require('../core.js');
const p=C.newProject();p.pages=[C.newPage(1),C.newPage(2)];p.pages[0].title='V05 TEST';p.pages[1].title='PAGE 2';
const lib=C.mergedLibrary(p),eth=lib.find(d=>d.id==='std-ethernet'),no=lib.find(d=>d.id==='std-no');
p.pages[0].entities.push(C.instantiatePart(eth,'',30,100),C.instantiatePart(no,'',80,100),C.entity('line',{x1:20,y1:150,x2:120,y2:150}));
fs.writeFileSync(__dirname+'/outputs/v05-test.dxf',C.dxf(p));
console.log('wrote DXF');
