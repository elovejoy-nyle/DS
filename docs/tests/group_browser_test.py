from pathlib import Path
import json, time, math
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'tests'/'outputs';OUT.mkdir(exist_ok=True)
checks=[]
def check(name,cond=True):
 assert cond,name
 checks.append(name);print('PASS',name,flush=True)
def strip_ids(o):
 if isinstance(o,list):return [strip_ids(x) for x in o]
 if isinstance(o,dict):return {k:strip_ids(v) for k,v in o.items() if k!='id'}
 return o
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':1540,'height':1060},accept_downloads=True)
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 # Browser policy blocks file:// navigation here; load the exact standalone HTML into Chromium.
 page.set_content((ROOT/'PageBuilder.html').read_text(),wait_until='load');page.wait_for_timeout(150)
 def proj():return page.evaluate('PageBuilder.getProject()')
 def ents():return proj()['pages'][0]['entities']
 def view():return page.evaluate('PageBuilder.getView()')
 def sel():return (view().get('selection') or {}).get('ids',[])
 def xy(x,y):return page.evaluate('''([x,y])=>{const s=document.getElementById('canvas'),p=s.createSVGPoint();p.x=x;p.y=-y;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y];}''',[x,y])
 def click(x,y):page.mouse.click(*xy(x,y))
 def drag(a,b):
  page.mouse.move(*xy(*a));page.mouse.down();page.mouse.move(*xy(*b),steps=8);page.mouse.up()
 def tool(name):page.locator('button[data-tool="'+name+'"]').click()
 def field(id,v):page.locator('#'+id).fill(str(v));page.locator('#'+id).press('Tab')
 def key(s):page.locator('#canvas').focus();page.keyboard.press(s)
 def new():page.locator('#newBtn').click()
 def download(id,filename):
  with page.expect_download(timeout=5000) as d:page.locator('#'+id).click()
  d.value.save_as(str(OUT/filename))
 def openproject(filename):page.locator('#loadInput').set_input_files(str(OUT/filename));page.wait_for_timeout(150)
 def grip_move(dx,dy):
  rect=page.locator('[data-move-handle]').bounding_box();assert rect
  a=(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
  zero=xy(0,0);delta=xy(dx,dy)
  page.mouse.move(*a);page.mouse.down();page.mouse.move(a[0]+delta[0]-zero[0],a[1]+delta[1]-zero[1],steps=8);page.mouse.up()
 def read_import(filename):
  page.locator('#importCadBtn').click();page.locator('#cadFile').set_input_files(str(OUT/filename));page.locator('#cadReadBtn').click()
  page.wait_for_function('!document.getElementById("cadUnitBox").hidden || document.getElementById("cadStatus").classList.contains("error")',timeout=10000)
  if page.locator('#cadUnitBox').is_visible():page.locator('#cadUnits').select_option('1')
  page.wait_for_function('!document.getElementById("cadSaveJsonBtn").disabled',timeout=10000)
 check('Standalone HTML boots in Chromium',not errors and page.locator('#bootError').is_hidden())
 check('All requested grouping tools are visible',all(page.locator('#'+x).is_visible() for x in ['groupBtn','ungroupBtn','selectAllBtn','fitSelectionBtn']) and page.locator('[data-tool=box]').is_visible())
 tool('line');click(20,180);click(40,180)
 tool('rect');drag((40,170),(70,190))
 tool('circle');click(110,180);click(118,180)
 tool('select');click(30,180);page.keyboard.down('Shift');click(70,180);page.keyboard.up('Shift')
 check('Shift-click selects multiple independent objects',len(sel())==2)
 key('Control+g');check('Ctrl+G makes one permanent group without affecting others',len(ents())==2 and ents()[0]['type']=='group' and len(ents()[0]['entities'])==2 and ents()[1]['type']=='circle')
 field('groupName','Contactor assembly');check('Group has an editable saved name',ents()[0]['name']=='Contactor assembly')
 key('Escape');click(30,180);check('Clicking a member selects its whole group',sel()==[ents()[0]['id']] and page.locator('#selectionName').text_content().startswith('Contactor assembly'))
 drag((30,180),(40,190));g=ents()[0]
 check('Dragging one member moves the complete group',g['entities'][0]['x1']==30 and g['entities'][0]['y1']==190 and g['entities'][1]['x1']==50 and g['entities'][1]['y1']==180 and ents()[1]['x']==110)
 grip_move(10,-5);g=ents()[0]
 check('Blue MOVE grip moves all group members with snapping',g['entities'][0]['x1']==40 and g['entities'][0]['y1']==185 and g['entities'][1]['y1']==175)
 field('selectionX',30);field('selectionY',160);g=ents()[0]
 check('Exact X and Y move the shared bounding box',g['entities'][0]['x1']==30 and g['entities'][0]['y1']==170 and g['entities'][1]['x1']==50 and g['entities'][1]['y1']==160)
 before=strip_ids(g);field('resizeWidth',100);g=ents()[0]
 check('Exact group width resizes the whole selection around lower-left',g['entities'][0]['x1']==30 and g['entities'][0]['x2']==70 and g['entities'][1]['x2']==130 and g['entities'][1]['y2']==200)
 page.locator('#undoBtn').click();check('One undo restores the complete resize',strip_ids(ents()[0])==before)
 page.locator('#redoBtn').click();check('Redo restores the grouped resize',ents()[0]['entities'][1]['x2']==130)
 # Undo leaves selection cleared: select a member, then ungroup from toolbar.
 click(50,180);g_before=ents()[0];page.locator('#ungroupBtn').click()
 check('Ungroup restores independent members at their current positions',ents()[0]['type']=='line' and ents()[1]['type']=='rect' and strip_ids(ents()[:2])==strip_ids(g_before['entities']) and len(sel())==2)
 # Temporary selection itself moves, without needing another permanent group.
 grip_move(5,5);check('Temporary multi-selection moves together',ents()[0]['x1']==35 and ents()[1]['x2']==135 and ents()[2]['x']==110)
 key('Control+g');key('Escape');click(45,185)
 page.keyboard.down('Shift');click(118,180);page.keyboard.up('Shift');key('Control+g')
 check('Groups can contain groups and individual shapes',ents()[0]['type']=='group' and len(ents())==1 and ents()[0]['entities'][0]['type']=='group')
 key('Control+Shift+g');check('Ungroup removes one level, preserving inner group',len(ents())==2 and ents()[0]['type']=='group' and ents()[1]['type']=='circle')
 key('Control+g');key('Control+d')
 def ids(e):return [e['id']]+[id for q in e.get('entities',[]) for id in ids(q)]
 check('Duplicating nested groups creates independent IDs',len(ents())==2 and not (set(ids(ents()[0])) & set(ids(ents()[1]))))
 page.locator('#deleteEntityBtn').click();check('Delete removes a group as one object',len(ents())==1)
 page.locator('#undoBtn').click();check('Undo restores nested group membership',len(ents())==2 and ents()[1]['entities'][0]['type']=='group')
 key('Control+a');check('Ctrl+A selects drawing objects, not the fixed page frame',len(sel())==2)
 # Save and reopen persistent grouping through actual file input/download.
 download('saveBtn','groups-roundtrip.json');saved=proj();new();openproject('groups-roundtrip.json')
 (OUT/'roundtrip-actual.json').write_text(json.dumps(proj(),indent=2))
 check('Save and reopen preserve group names and every nested member',strip_ids(proj()['pages'])==strip_ids(saved['pages']))
 check('Custom title template, portrait paper, library, and legend UI remain',proj()['paper']['orientation']=='portrait' and len(proj()['library'])==12 and page.locator('#legendSettings').count()==1 and any(e.get('text')=='PRODUCTION START DATE' for e in proj()['titleBlock']['entities']))
 # Dense drawings: force box selection even if drag starts on a long line.
 new();tool('line');click(10,180);click(180,180);tool('rect');click(40,130);click(60,150)
 tool('box');drag((20,180),(80,120));check('Explicit box selection starts on top of existing geometry',sel()==[ents()[1]['id']] and ents()[0]['x1']==10)
 tool('select');drag((-5,290),(200,100));check('A box can start outside the page',len(sel())==2)
 key('Control+g');check('Box-selected objects can be grouped immediately',len(ents())==1 and ents()[0]['type']=='group')
 # Nudge keys keep selection and apply consistent distances.
 x=ents()[0]['entities'][0]['x1'];key('ArrowRight');key('Shift+ArrowUp')
 check('Arrow keys nudge groups, Shift multiplies the step by ten',ents()[0]['entities'][0]['x1']==x+1 and ents()[0]['entities'][0]['y1']==190)
 # One-line group: degenerate height still permits meaningful handle resizing.
 new();tool('line');click(30,170);click(70,170);tool('select');click(50,170);key('Control+g')
 field('resizeWidth',80);check('Zero-height group resizes without NaN',ents()[0]['entities'][0]['x2']==110 and ents()[0]['entities'][0]['y1']==170)
 # Cancel a group drag: no modifications should leak into the project.
 before=proj();a=xy(60,170);b=xy(70,180);page.mouse.move(*a);page.mouse.down();page.mouse.move(*b,steps=5);page.keyboard.press('Escape');page.mouse.up()
 check('Escape cancels a group drag without committing movement',proj()==before)
 # Exercise the real worker-backed import UI with decoded CAD data (no network).
 before=proj();read_import('decoded-fixture.json')
 check('Reading/previewing an import does not replace the working drawing',proj()==before and page.locator('#cadGroup').is_checked())
 page.locator('#cadConfirmed').check();download('cadSaveJsonBtn','import-ui-project.json')
 imp=json.loads((OUT/'import-ui-project.json').read_text())
 check('Import JSON download already contains the persistent group',len(imp['pages'][0]['entities'])==1 and imp['pages'][0]['entities'][0]['type']=='group')
 page.locator('#cadInsertBtn').click();click(20,70)
 check('Insert on page adds the import without replacing existing objects/template',len(ents())==2 and ents()[1]['type']=='group' and proj()['titleBlock']==before['titleBlock'] and proj()['paper']==before['paper'])
 imported=ents()[1];field('resizePercent',50);page.locator('#applyScaleBtn').click()
 check('Imported group resize preserves nested CAD blocks',ents()[1]['entities'][0]['type']=='group' and abs(ents()[1]['entities'][0]['entities'][1]['r']-2)<1e-8)
 g_before=ents()[1];grip_move(5,5)
 check('Imported group move transforms all nested components',abs(ents()[1]['entities'][0]['entities'][0]['x1']-g_before['entities'][0]['entities'][0]['x1']-5)<1e-8)
 page.locator('#ungroupBtn').click();check('Ungrouping an import exposes blocks without breaking their members',len(ents())==4 and sum(e['type']=='group' for e in ents())==3)
 # Open-as-project path + actual ASCII DXF import and save/reload of curves.
 read_import('group-curves.dxf');page.locator('#cadConfirmed').check();page.locator('#cadAcceptBtn').click()
 check('ASCII DXF worker import creates a grouped editable drawing',len(ents())==1 and ents()[0]['type']=='group' and proj()['titleBlock']['enabled']==False)
 types=page.evaluate('PageBuilderCore.walkEntities(PageBuilder.getProject().pages[0].entities).map(e=>e.type)')
 check('Grouped import retains arcs, polylines, fills and text',set(['arc','path','fill','text']).issubset(set(types)))
 check('Import group is automatically selected and has shared handles',len(sel())==1 and page.locator('[data-resize-handle]').count()==4)
 page.locator('#fitSelectionBtn').click()
 bw=float(page.locator('#resizeWidth').input_value());field('resizeWidth',bw*1.5)
 check('Circle/arc/text-containing group forces uniform scaling',page.locator('#keepAspect').is_disabled() and page.locator('#keepAspect').is_checked())
 grip_move(10,10);download('saveBtn','import-group-edited.json');download('dxfBtn','import-group-edited.dxf');download('svgBtn','import-group-edited.svg')
 before=strip_ids(proj()['pages']);new();openproject('import-group-edited.json')
 check('Imported group survives edit-save-open cycle with all style metadata',strip_ids(proj()['pages'])==before)
 # Failed import must not clobber the project.
 (OUT/'invalid.dwg').write_bytes(b'not-a-dwg');before=proj()
 page.locator('#importCadBtn').click();page.locator('#cadFile').set_input_files(str(OUT/'invalid.dwg'));page.locator('#cadReadBtn').click();page.wait_for_timeout(150)
 check('Invalid import leaves the current drawing intact',proj()==before and 'header' in page.locator('#cadStatus').text_content())
 page.locator('#cadCloseBtn').click()
 # Grouped template variables must resolve per page, not against selected page only.
 new();page.locator('[data-mode=title]').click();key('Control+a');key('Control+g');page.locator('#addPageBtn').click();page.locator('[data-mode=model]').click()
 check('Grouped shared title block resolves each page number correctly','1 OF 2' in page.locator('#drawing-scene').text_content() and '2 OF 2' in page.locator('#drawing-scene').text_content())
 # Preserve symbols/automatic legends inside groups.
 new();page.locator('#partsSettings').evaluate('(e)=>e.open=true');page.locator('#partList').select_option('builtin-no');page.locator('#placePartBtn').click();click(30,170)
 key('Control+g');key('Control+d')
 check('Duplicated grouped parts receive independent reference labels',page.evaluate('PageBuilderCore.walkEntities(PageBuilder.getProject().pages[0].entities).map(e=>e.ref)')==['K1','K2'])
 # Final screenshot with simple grouped assembly and another part for a clear illustration.
 page.locator('#fitBtn').click();key('Escape');click(35,175);page.locator('#groupName').fill('Contactor group');page.locator('#groupName').press('Tab')
 page.screenshot(path=str(ROOT/'tests'/'group-controls.png'))
 check('No JavaScript exceptions in group and import workflows',not errors)
 browser.close()
report={'browser':'Chromium set_content of standalone HTML; file:// navigation blocked by test-environment policy; real pointer/keyboard/download interactions','passed':len(checks),'checks':checks,'javascript_errors':errors}
(ROOT/'tests'/'group-browser-report.json').write_text(json.dumps(report,indent=2))
print('TOTAL',len(checks),'passed',flush=True)
