"""UI tests use real mouse/keyboard events in Chromium. No CAD runtime is claimed."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'tests'/'outputs';OUT.mkdir(exist_ok=True)
checks=[]
def check(name,condition=True):
 assert condition,name
 checks.append(name);print('PASS',name,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1440,'height':1000},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept())
 page.set_content((ROOT/'PageBuilder.html').read_text(),wait_until='load');page.wait_for_timeout(100)
 def proj():return page.evaluate('PageBuilder.getProject()')
 def ents(i=0):return proj()['pages'][i]['entities']
 def view():return page.evaluate('PageBuilder.getView()')
 def xy(x,y):return page.evaluate('''([x,y])=>{const s=document.getElementById('canvas'),p=s.createSVGPoint();p.x=x;p.y=-y;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y];}''',[x,y])
 def click(x,y):page.mouse.click(*xy(x,y))
 def drag(a,b):
  page.mouse.move(*xy(*a));page.mouse.down();page.mouse.move(*xy(*b),steps=8);page.mouse.up()
 def tool(name):page.locator('button[data-tool="'+name+'"]').click()
 def field(id,v):page.locator('#'+id).fill(str(v));page.locator('#'+id).press('Tab')
 def new():page.locator('#newBtn').click()
 def expand(id):page.locator('#'+id).evaluate('(e)=>e.open=true')
 def download(id,file):
  with page.expect_download(timeout=5000) as ev:page.locator('#'+id).click()
  ev.value.save_as(str(OUT/file))
 def selected_ids():return (view()['selection'] or {}).get('ids',[])
 def selected():
  ss=view()['selection'];return next(e for e in ents() if e['id']==ss['entityId']) if ss else None
 def part(id,x,y,ref=''):
  expand('partsSettings');page.locator('#partSearch').fill('');page.locator('#partList').select_option(id)
  page.locator('#partRef').fill(ref);page.locator('#placePartBtn').click();click(x,y)
 def bounds(e):return page.evaluate('(e)=>PageBuilderCore.boundsOf(e,PageBuilder.getProject(),0)',e)
 check('Boots with preserved portrait and custom title block',not errors and page.locator('#bootError').is_hidden() and proj()['paper']['orientation']=='portrait' and any(e.get('text')=='PRODUCTION START DATE' for e in proj()['titleBlock']['entities']))
 check('Twelve selectable starter definitions and visible thumbnail',len(proj()['library'])==12 and page.locator('#partPreview line').count()>0)
 tool('line');click(30,140);page.mouse.move(*xy(130,140));check('Line preview does not add geometry',len(ents())==0 and page.locator('#drawing-overlay line').count()==1)
 click(130,140);check('Click-click line has exact mm coordinates',ents()[0]['x1']==30 and ents()[0]['x2']==130)
 tool('rect');drag((30,180),(80,220));check('Drag rectangle',ents()[-1]['type']=='rect')
 tool('circle');click(155,185);click(165,185);check('Circle placement',ents()[-1]['r']==10)
 tool('text');page.locator('#newText').fill('NOTE');click(25,250);check('Text placement',ents()[-1]['type']=='text')
 tool('line');click(10,270);page.keyboard.press('Escape');check('Escape cancels',len(ents())==4 and view()['tool']=='select')
 # Grid / snap remain independent, and editor grid must never affect exports.
 before=page.evaluate('PageBuilder.exportDXF()');page.locator('#gridEnabled').uncheck()
 check('Grid toggle removes background only',page.locator('[data-grid]').count()==0 and page.evaluate('PageBuilder.exportDXF()')==before and page.locator('#snapEnabled').is_checked())
 page.locator('#canvas').focus();page.keyboard.press('g');check('G toggles grid back',page.locator('[data-grid]').count()==2)
 page.locator('#gridStyle').select_option('dots');check('Dots option',page.locator('[data-grid]').count()==1)
 field('snapStep',2);check('Grid settings persist in JSON',proj()['editor']=={'grid':True,'snap':True,'step':2,'gridStyle':'dots'})
 field('snapStep',1);page.locator('#gridStyle').select_option('lines')
 # Single selection and numeric / handle resizing.
 tool('select');click(55,220);check('Rectangle selected',selected()['type']=='rect' and page.locator('[data-resize-handle]').count()==4)
 field('resizeWidth',100);e=ents()[1];check('Numeric width keeps proportions',abs(e['x2']-e['x1'])==100 and abs(e['y2']-e['y1'])==80)
 page.locator('#undoBtn').click();check('Undo numeric resize',ents()[1]['x2']==80)
 tool('select');click(55,220);page.locator('#keepAspect').uncheck();field('resizeWidth',70);check('Independent rectangle width',ents()[1]['x2']==100 and ents()[1]['y2']==220)
 # Corner resize exact, ratio unlocked.
 drag((100,220),(110,230));check('Dragging blue handle resizes',ents()[1]['x2']==110 and ents()[1]['y2']==230)
 page.locator('#undoBtn').click();page.locator('#undoBtn').click()
 tool('select');click(80,140);drag((130,140),(140,150));check('Line endpoint handle',ents()[0]['x2']==140 and ents()[0]['y2']==150)
 page.locator('#undoBtn').click()
 # Resizing should not replace normal move behavior.
 tool('select');drag((80,140),(90,150));check('Line midpoint drags whole line',ents()[0]['x1']==40 and ents()[0]['x2']==140 and ents()[0]['y1']==150)
 page.locator('#undoBtn').click();tool('select');click(165,185);check('Circle aspect forced',page.locator('#keepAspect').is_checked() and page.locator('#keepAspect').is_disabled())
 field('resizeWidth',40);check('Circle width updates radius',ents()[2]['r']==20)
 field('resizePercent',50);page.locator('#applyScaleBtn').click();check('Scale percent',ents()[2]['r']==10)
 # Clear canvas for independent part tests.
 new();part('builtin-no',25,195);check('One-click part insertion is one structured object',len(ents())==1 and ents()[0]['type']=='symbol' and ents()[0]['ref']=='K1')
 part('builtin-no',75,195);check('Reference auto-increments','K2'==ents()[1]['ref'])
 part('builtin-ntc',130,195);check('Separate reference prefix','TH1'==ents()[2]['ref'])
 tool('select');click(28,200);check('Can select existing part by its area',selected()['ref']=='K1')
 original=ents()[0];drag((28,200),(38,210));check('Moving part retains grouping and geometry',ents()[0]['x']==35 and ents()[0]['y']==205 and ents()[0]['geometry']==original['geometry'])
 bw=float(page.locator('#resizeWidth').input_value());field('resizeWidth',bw*2);check('Part resizes uniformly',abs(ents()[0]['scale']-2)<1e-5)
 page.locator('#rotatePartBtn').click();check('Part rotates 90 degrees',ents()[0]['rotation']==90)
 page.locator('#selectedRef').fill('K77');page.locator('#selectedValue').fill('CUSTOM');check('Editable reference and value',ents()[0]['ref']=='K77' and ents()[0]['value']=='CUSTOM')
 # Legend object, manual and live data.
 expand('legendSettings');page.locator('#legendEntries').fill('NO - Normally open contact\nNTC - Temperature sensor\nETH - Ethernet port')
 page.locator('#placeLegendBtn').click();page.mouse.move(*xy(25,65));check('Legend preview',view()['pending'] and page.locator('#drawing-overlay text').count()>1)
 click(25,65);check('Legend is one object',ents()[-1]['type']=='legend' and len(ents()[-1]['entries'])==3)
 text_before=page.locator('#drawing-scene').text_content();check('Legend enumeration visible','LEGEND' in text_before and '1.' in text_before and '3.' in text_before)
 page.locator('#editLegendBtn').click();page.locator('#legendEnumerate').uncheck();page.locator('#updateLegendBtn').click();check('Legend remains editable without explode',ents()[-1]['enumerate'] is False)
 page.locator('#legendSource').select_option('page');page.locator('#legendEntries').fill('');page.locator('#updateLegendBtn').click()
 rows=page.evaluate('''()=>{let p=PageBuilder.getProject();return PageBuilderCore.legendEntries(p.pages[0].entities.find(e=>e.type==='legend'),p,0)}''')
 check('Live legend deduplicates parts',len(rows)==2 and set(r['abbrev'] for r in rows)=={'NO','NTC'})
 part('builtin-ethernet',160,120)
 check('Adding a part updates live legend','Ethernet port (generic connector, verify' in page.locator('#drawing-scene').text_content())
 page.locator('#deleteEntityBtn').click();check('Deleting part updates live legend','Ethernet port (generic connector, verify' not in page.locator('#drawing-scene').text_content())
 # Cancel placement without adding.
 expand('partsSettings');page.locator('#placePartBtn').click();n=len(ents());page.keyboard.press('Escape');check('Part placement cancels cleanly',len(ents())==n and view()['tool']=='select' and not view()['pending'])
 # Save selection as custom library part from multiple editable primitives.
 new();tool('rect');click(30,170);click(60,190);tool('line');click(20,180);click(30,180);tool('line');click(60,180);click(70,180)
 tool('text');page.locator('#newText').fill('[[REF]]');click(37,196)
 tool('select');drag((15,165),(78,204));check('Drag-box selects all pieces',len(selected_ids())==4)
 expand('partsSettings');page.locator('#savePartBtn').click();page.locator('#customPartName').fill('Custom sensor');page.locator('#customPrefix').fill('S');page.locator('#customAbbrev').fill('SEN');page.locator('#customDescription').fill('Custom sensor');page.locator('#savePartForm button[type=submit]').click()
 check('Selected geometry saved as definition',len(proj()['library'])==13 and proj()['library'][-1]['name']=='Custom sensor')
 custom=proj()['library'][-1]['id'];part(custom,100,180);check('Custom definition instantiates with label',ents()[-1]['ref']=='S1' and 'S1' in page.locator('#drawing-scene').text_content())
 page.locator('#explodeBtn').click();check('Can explode a part for geometry edits',all(e['type']!='symbol' for e in ents()) and len(ents())==8)
 page.locator('#undoBtn').click();check('Undo restores part object',ents()[-1]['type']=='symbol')
 # Multi selection duplicates / moves / resizes without losing components.
 tool('select');click(45,190);page.keyboard.down('Shift');click(25,180);page.keyboard.up('Shift');check('Shift-click multi-selection',len(selected_ids())==2)
 count=len(ents());page.locator('#duplicateEntityBtn').click();check('Duplicate selection',len(ents())==count+2)
 page.locator('#deleteEntityBtn').click();check('Delete multi-selection',len(ents())==count)
 # Sidebar fields roundtrip.
 expand('titleValues');page.locator('#modelField').fill('e180');page.locator('#drawnBy').fill('TJ');page.locator('#productionStartDate').fill('2026-10-15')
 download('saveBtn','roundtrip.json');download('exportLibraryBtn','library.json');before=proj()
 new();page.locator('#loadInput').set_input_files(str(OUT/'roundtrip.json'));page.wait_for_timeout(100)
 check('JSON preserves custom library and title fields',len(proj()['library'])==13 and proj()['pages'][0]['model']=='e180' and proj()['pages'][0]['productionStartDate']=='2026-10-15')
 check('JSON preserves symbol type',ents()[-1]['type']=='symbol')
 expand('partsSettings');page.locator('#libraryInput').set_input_files(str(OUT/'library.json'));page.wait_for_timeout(100);check('Library merge does not duplicate IDs',len(proj()['library'])==13)
 new();expand('partsSettings');page.locator('#libraryInput').set_input_files(str(OUT/'library.json'));page.wait_for_timeout(100);check('Portable library loads into new project',len(proj()['library'])==13)
 # Export active sample through actual browser buttons and verify project persistence.
 page.locator('#sampleBtn').click();page.locator('#gridEnabled').uncheck()
 download('dxfBtn','features.dxf');download('svgBtn','features.svg');download('lispBtn','features.lsp');download('saveBtn','features.json')
 check('All exports downloaded',all((OUT/f).stat().st_size>100 for f in ['features.dxf','features.svg','features.lsp','features.json']))
 page.locator('#gridEnabled').check();page.locator('[data-mode=sheet]').click();page.wait_for_timeout(100)
 page.screenshot(path=str(ROOT/'tests'/'features-selected-page.png'))
 # Switch pages, title designer, and existing sample metadata.
 page.locator('#addPageBtn').click();check('Page add retains 10mm spacing and updates count',len(proj()['pages'])==3 and proj()['gap']==10 and 'OF 3' in page.locator('#drawing-scene').text_content())
 page.locator('[data-mode=title]').click();tool('line');click(2,1);click(10,1);check('Original title designer remains editable',proj()['titleBlock']['entities'][-1]['type']=='line')
 # Old working editor JSON is accepted and gets default library.
 old=page.evaluate('''()=>{const p=PageBuilderCore.newProject();p.version=2;delete p.library;delete p.editor;return p}''');(OUT/'v2-project.json').write_text(json.dumps(old))
 page.locator('#loadInput').set_input_files(str(OUT/'v2-project.json'));page.wait_for_timeout(100)
 check('Loads v2 projects without losing their template',len(proj()['library'])==12 and len(proj()['titleBlock']['entities'])==len(old['titleBlock']['entities']))
 (OUT/'bad.json').write_text('{"version":3,"pages":[]}');before=proj();page.locator('#loadInput').set_input_files(str(OUT/'bad.json'));page.wait_for_timeout(100)
 check('Invalid project cannot erase working drawing',proj()==before)
 # Touch regression.
 mobile=browser.new_page(viewport={'width':900,'height':960},has_touch=True)
 mobile.on('pageerror',lambda e:errors.append(str(e)))
 mobile.set_content((ROOT/'PageBuilder.html').read_text(),wait_until='load')
 mobile.locator('button[data-tool=line]').click()
 def touch_xy(x,y):return mobile.evaluate('''([x,y])=>{const s=document.getElementById('canvas'),p=s.createSVGPoint();p.x=x;p.y=-y;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y]}''',[x,y])
 mobile.touchscreen.tap(*touch_xy(30,140));mobile.touchscreen.tap(*touch_xy(130,140))
 check('Touch drawing still works',mobile.evaluate('PageBuilder.getProject().pages[0].entities.length')==1)
 mobile.set_viewport_size({'width':390,'height':844});mobile.wait_for_timeout(100);mobile.screenshot(path=str(ROOT/'tests'/'mobile.png'),full_page=True)
 check('No JavaScript exceptions throughout tests',not errors)
 browser.close()
report={'browser':'Chromium, Playwright set_content (file URL navigation is restricted in test environment)','checks_passed':len(checks),'checks':checks,'javascript_errors':errors}
(ROOT/'tests'/'browser-test-report.json').write_text(json.dumps(report,indent=2))
print('TOTAL',len(checks),'passed',flush=True)
