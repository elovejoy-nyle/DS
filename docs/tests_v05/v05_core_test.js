const fs=require('fs'), assert=require('assert');
globalThis.PageBuilderDefaultLibrary=JSON.parse(fs.readFileSync(__dirname+'/../parts-library.json','utf8'));
const C=require('../core.js');
let pass=0;
function test(name,fn){fn();console.log('PASS',name);pass++;}
test('new project is v5 and stores only custom library',()=>{const p=C.newProject();assert.equal(p.version,5);assert.deepEqual(p.customLibrary,[]);assert.ok(!('library' in p));});
test('master default library has 12 generic symbols',()=>{const a=C.defaultLibrary();assert.equal(a.length,12);for(const d of a){for(const e of d.geometry){if(e.type==='text')assert.ok(!/\[\[(REF|VALUE)\]\]/.test(e.text));}}});
test('ethernet is face symbol with no pin-number text',()=>{const d=C.defaultLibrary().find(x=>x.id==='std-ethernet');assert.ok(d);const rect=d.geometry.find(e=>e.type==='rect');assert.equal(Math.abs(rect.x2-rect.x1),33);assert.equal(Math.abs(rect.y2-rect.y1),22);assert.equal(d.geometry.filter(e=>e.type==='text').length,0);const lines=d.geometry.filter(e=>e.type==='line');assert.ok(lines.length>=11);});
test('custom part with same id overrides instead of duplicating',()=>{const p=C.newProject();const base=C.defaultLibrary().find(d=>d.id==='std-no');p.customLibrary=[{...base,name:'My NO',builtin:false}];const a=C.mergedLibrary(p);assert.equal(a.filter(d=>d.id==='std-no').length,1);assert.equal(a.find(d=>d.id==='std-no').name,'My NO');});
test('v4 embedded starter duplicates migrate away',()=>{const d=C.defaultLibrary()[0];const old=C.newProject();old.version=4;delete old.customLibrary;old.library=[{...d,id:'builtin-no',builtin:true},{...d,id:'sens-generic-unlabelled-v1-no',builtin:false},{...d,id:'my-custom',name:'My custom',builtin:false}];const q=C.validateProject(old);assert.equal(q.customLibrary.length,1);assert.equal(q.customLibrary[0].id,'my-custom');assert.ok(q.migrationInfo);});
test('v5 roundtrip keeps custom only',()=>{const p=C.newProject();const base=C.defaultLibrary()[0];p.customLibrary=[{...base,id:'my-part',name:'Custom',builtin:false}];const q=C.validateProject(JSON.parse(JSON.stringify(p)));assert.equal(q.customLibrary.length,1);assert.ok(!('library' in q));assert.equal(C.mergedLibrary(q).length,13);});
console.log('TOTAL',pass);
