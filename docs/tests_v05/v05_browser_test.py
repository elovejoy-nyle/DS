from pathlib import Path
import json
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'tests'/'outputs';OUT.mkdir(exist_ok=True)
checks=[]
def check(name,cond):
    assert cond,name;checks.append(name);print('PASS',name,flush=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1500,'height':1000},accept_downloads=True)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
    page.set_content((ROOT/'PageBuilder.html').read_text(),wait_until='load');page.wait_for_timeout(200)
    check('standalone app starts with no page errors',not errors and page.locator('#bootError').is_hidden())
    p=page.evaluate('PageBuilder.getProject()')
    check('new project is version 5 with custom-only library field',p['version']==5 and p.get('customLibrary')==[] and 'library' not in p)
    check('parts UI shows 12 effective defaults',page.locator('#partList option').count()==12 and '12 parts' in page.locator('#partsCount').inner_text())
    check('master source is explicit in UI','parts-library.json' in page.locator('#partsSourceInfo').inner_text())
    # Place Ethernet symbol and ensure no automatic ref/value appears.
    page.locator('#partList').select_option('std-ethernet');page.locator('#placePartBtn').click();
    # Click a known point in page coordinates via SVG transform.
    pos=page.evaluate('''()=>{const s=document.getElementById('canvas'),p=s.createSVGPoint();p.x=60;p.y=-170;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y]}''')
    page.mouse.click(*pos);page.wait_for_timeout(80)
    p=page.evaluate('PageBuilder.getProject()');e=p['pages'][0]['entities'][0]
    check('placed default part has no automatic K1/J1-style reference',e['type']=='symbol' and e.get('ref','')=='' and e.get('value','')=='')
    # Merge same-ID override; must replace by ID, not create a duplicate effective part.
    master=json.loads((ROOT/'parts-library.json').read_text())
    ov=next(x for x in master['parts'] if x['id']=='std-no').copy();ov['name']='NO CONTACT OVERRIDE'
    f=OUT/'override.json';f.write_text(json.dumps({'format':'PageBuilderPartsLibrary','version':1,'parts':[ov]}))
    page.locator('#libraryInput').set_input_files(str(f));page.wait_for_timeout(100)
    p=page.evaluate('PageBuilder.getProject()')
    check('library merge stores one project override',len(p['customLibrary'])==1 and p['customLibrary'][0]['id']=='std-no')
    merged=page.evaluate('PageBuilderCore.mergedLibrary(PageBuilder.getProject())')
    check('same-ID override replaces without duplicate',len(merged)==12 and len([x for x in merged if x['id']=='std-no'])==1 and next(x for x in merged if x['id']=='std-no')['name']=='NO CONTACT OVERRIDE')
    # Save project and verify no master library copy is embedded.
    with page.expect_download() as di: page.locator('#saveBtn').click()
    saved=OUT/'v05-project.json';di.value.save_as(str(saved));data=json.loads(saved.read_text())
    check('saved project contains customLibrary only',len(data.get('customLibrary',[]))==1 and 'library' not in data)
    # Revert override from UI.
    page.locator('#partSearch').fill('NO CONTACT OVERRIDE');page.wait_for_timeout(50);page.locator('#partList').select_option('std-no');page.locator('#removeCustomPartBtn').click();page.wait_for_timeout(80)
    p=page.evaluate('PageBuilder.getProject()')
    check('revert removes override and restores master default',p['customLibrary']==[] and next(x for x in page.evaluate('PageBuilderCore.mergedLibrary(PageBuilder.getProject())') if x['id']=='std-no')['name']=='Normally open contact')
    browser.close()
(ROOT/'tests'/'v05-browser-test-report.json').write_text(json.dumps({'checks':checks,'count':len(checks)},indent=2))
print('TOTAL',len(checks))
