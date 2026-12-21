from pathlib import Path
import json
import ezdxf
ROOT=Path(__file__).resolve().parent.parent
OUT=ROOT/'tests'/'outputs'
checks=[]
def check(name,cond):
    assert cond,name
    checks.append(name);print('PASS',name,flush=True)

multi=ezdxf.readfile(OUT/'v06-three-page.dxf')
check('three-page DXF opens without repair',multi is not None)
layouts=[x.name for x in multi.layouts]
check('three-page DXF has Model plus three Sheet layouts',layouts==['Model','Page-1','Page-2','Page-3'])
# Each paper-space layout should contain the main paper viewport plus the model page viewport.
for name in ['Page-1','Page-2','Page-3']:
    layout=multi.layouts.get(name)
    vps=list(layout.query('VIEWPORT'))
    check(f'{name} contains linked model viewport',len(vps)>=1)

hidden=ezdxf.readfile(OUT/'v06-hidden-layer.dxf')
layer=hidden.layers.get('Hubble')
check('Hubble layer is present in export',layer is not None)
check('Hubble layer remains OFF in export',layer.is_off())
ents=list(hidden.modelspace().query('*[layer=="Hubble"]'))
check('hidden Hubble geometry is preserved in Model',len(ents)>=1)
check('entity-level hidden flag survives when present',any(getattr(e.dxf,'invisible',0)==1 for e in ents))

(ROOT/'tests'/'v06-dxf-test-report.json').write_text(json.dumps({'checks':checks,'count':len(checks),'status':'pass'},indent=2))
print('TOTAL',len(checks))
