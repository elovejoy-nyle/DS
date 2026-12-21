"""Run after browser_test.py and core_test.js. Requires ezdxf."""
from pathlib import Path
import json,math,ezdxf
ROOT=Path(__file__).resolve().parent
report=[]
for name in ['features.dxf','core-fixture.dxf']:
    doc=ezdxf.readfile(ROOT/'outputs'/name)
    audit=doc.audit()
    assert not audit.errors and not audit.fixes, (name,audit.errors,audit.fixes)
    assert doc.header['$INSUNITS']==4
    layouts=[l for l in doc.layouts if l.name!='Model']
    assert len(layouts)==2
    assert doc.layers.get('PAGE-EDGE').dxf.plot==0
    for i,layout in enumerate(layouts):
        vps=[v for v in layout.query('VIEWPORT') if v.dxf.id!=1]
        assert len(vps)==1
        v=vps[0]
        assert v.dxf.flags&16384
        assert math.isclose(v.dxf.width,215.9)
        assert math.isclose(v.dxf.view_height,279.4)
        assert math.isclose(v.dxf.view_center_point[0],i*225.9+215.9/2)
    texts=[e.dxf.text for e in doc.modelspace().query('TEXT')]
    assert '1 OF 2' in texts and '2 OF 2' in texts
    if name=='features.dxf':
        assert any(math.isclose((e.dxf.end-e.dxf.start).magnitude,100) for e in doc.modelspace().query('LINE'))
    else:
        assert any(e.dxf.rotation==90 for e in doc.modelspace().query('TEXT'))
    report.append({'file':name,'errors':len(audit.errors),'fixes':len(audit.fixes),'model_entity_count':len(doc.modelspace()),'sheet_count':len(layouts),'units':'mm','viewport_scale':'1:1','viewport_gap_checked_mm':10,'locked_viewports':True})
    print('PASS',name)
(ROOT/'dxf-test-report.json').write_text(json.dumps(report,indent=2))
