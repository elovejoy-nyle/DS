from pathlib import Path
import json, time
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parent.parent;OUT=ROOT/'tests'/'outputs'
checks=[]
def check(n,c):
 assert c,n
 checks.append(n);print('PASS',n,flush=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 page.set_content((ROOT/'PageBuilder.html').read_text());page.wait_for_timeout(100)
 def proj():return page.evaluate('PageBuilder.getProject()')
 def es():return proj()['pages'][0]['entities']
 def xy(x,y):return page.evaluate('''([x,y])=>{const s=document.querySelector('#canvas'),p=s.createSVGPoint();p.x=x;p.y=-y;const q=p.matrixTransform(s.getScreenCTM());return [q.x,q.y]}''',[x,y])
 def click(x,y):page.mouse.click(*xy(x,y))
 def drag(a,z):
  page.mouse.move(*xy(*a));page.mouse.down();page.mouse.move(*xy(*z),steps=8);page.mouse.up()
 def tool(t):page.locator('button[data-tool='+t+']').click()
 def key(k):page.locator('#canvas').focus();page.keyboard.press(k)
 def field(id,v):page.locator('#'+id).fill(str(v));page.locator('#'+id).press('Tab')
 def new():page.locator('#newBtn').click()
 def pieces():
  tool('line');click(20,180);click(40,180);tool('rect');click(40,170);click(70,190);tool('select');key('Control+a')
 pieces();key('Control+g');drag((70,190),(120,210));g=es()[0]
 check('Real corner drag resizes a group about the opposite corner',g['entities'][0]['x1']==20 and g['entities'][0]['x2']==60 and g['entities'][1]['x2']==120 and g['entities'][1]['y2']==210)
 page.locator('#undoBtn').click();click(30,180);before=proj();page.mouse.move(*xy(70,190));page.mouse.down();page.mouse.move(*xy(100,200),steps=4);page.keyboard.press('Escape');page.mouse.up()
 check('Escape discards a group corner-resize preview',before==proj())
 new();pieces();page.locator('#keepAspect').uncheck();drag((70,190),(120,230))
 check('Real multi-selection corner drag resizes independent objects together',es()[0]['type']=='line' and es()[0]['x2']==60 and es()[1]['x2']==120 and es()[1]['y2']==230)
 # Move a grouped object partly outside paper; the selection must not become stranded.
 key('Control+g');field('selectionX',200);field('selectionY',270);page.locator('#fitBtn').click()
 check('Fit view includes off-page drawing content',page.evaluate('PageBuilder.getView().camera.x+PageBuilder.getView().camera.w')>300)
 drag((300,330),(350,360));check('Off-page group resize handles remain operable',es()[0]['entities'][1]['x2']==350 and es()[0]['entities'][1]['y2']==360)
 # Reopen curve group and create a reusable part from it.
 page.locator('#loadInput').set_input_files(str(OUT/'group-curves.json'));page.wait_for_timeout(100);key('Control+a')
 page.locator('#partsSettings').evaluate('(e)=>e.open=true');page.locator('#savePartBtn').click();page.locator('#customPartName').fill('Imported arc test part');page.locator('#savePartForm button[type=submit]').click()
 check('A grouped imported curve/fill object can be saved to parts library',proj()['library'][-1]['name']=='Imported arc test part' and any(e['type']=='arc' for e in proj()['library'][-1]['geometry']))
 # Template group resizing uses recursive geometry, never a bogus group X/Y property.
 new();page.locator('[data-mode=title]').click();key('Control+a');key('Control+g');page.locator('#tbSettings').evaluate('(e)=>e.open=true');field('tbWidth',150)
 check('Template width editing works after grouping its members',proj()['titleBlock']['entities'][0]['type']=='group' and proj()['titleBlock']['entities'][0]['entities'][0]['x2']>149.999 and 'x' not in proj()['titleBlock']['entities'][0])
 # Additional nested-group resize/snapshot exporter sanity with many members.
 fixture=page.evaluate('''()=>{const C=PageBuilderCore,p=C.newProject();p.titleBlock.enabled=false;p.pages[0].entities=[C.makeGroup(Array.from({length:2000},(_,i)=>C.entity('line',{x1:10+(i%100),y1:20+Math.floor(i/100)*5,x2:10+(i%100),y2:24+Math.floor(i/100)*5})),'Large group')];return p}''')
 (OUT/'large-group.json').write_text(json.dumps(fixture));page.locator('#loadInput').set_input_files(str(OUT/'large-group.json'));page.wait_for_timeout(100);key('Control+a');start=time.monotonic();field('selectionX',15)
 check('A 2,000-member imported-style group moves without dropping members',len(es()[0]['entities'])==2000 and es()[0]['entities'][0]['x1']==15)
 elapsed=time.monotonic()-start
 check('No JavaScript errors in edge cases',not errors)
 b.close()
(ROOT/'tests'/'group-edge-report.json').write_text(json.dumps({'passed':len(checks),'checks':checks,'javascript_errors':errors,'large_group_move_elapsed_seconds':round(elapsed,3)},indent=2))
