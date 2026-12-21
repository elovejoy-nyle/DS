"""Audit both legacy and new grouped-import exports with ezdxf (no CAD runtime)."""
from pathlib import Path
import json, math
import ezdxf
ROOT=Path(__file__).resolve().parent
report=[]
for name in ['features.dxf','core-fixture.dxf','group-curves.dxf','group-import.dxf','import-group-edited.dxf']:
 doc=ezdxf.readfile(ROOT/'outputs'/name);audit=doc.audit()
 assert not audit.errors and not audit.fixes,(name,audit.errors,audit.fixes)
 assert doc.header['$INSUNITS']==4
 layouts=[l for l in doc.layouts if l.name!='Model']
 for layout in layouts:
  vps=[v for v in layout.query('VIEWPORT') if v.dxf.id!=1]
  assert len(vps)==1
  v=vps[0];assert v.dxf.flags&16384
  assert math.isclose(v.dxf.height,v.dxf.view_height,rel_tol=1e-7)
 types={e.dxftype() for e in doc.modelspace()}
 if name in ['group-curves.dxf','import-group-edited.dxf']:
  assert {'ARC','LWPOLYLINE','HATCH','TEXT'}.issubset(types)
  assert '{TITLE}' in [e.dxf.text for e in doc.modelspace().query('TEXT')]
 if name=='features.dxf':
  assert len(layouts)==2
  assert {'1 OF 2','2 OF 2'}.issubset({e.dxf.text for e in doc.modelspace().query('TEXT')})
  assert any(math.isclose((e.dxf.end-e.dxf.start).magnitude,100) for e in doc.modelspace().query('LINE'))
 report.append({'file':name,'audit_errors':len(audit.errors),'audit_fixes':len(audit.fixes),'sheet_count':len(layouts),'entity_types':sorted(types),'model_entities':len(doc.modelspace()),'locked_1_to_1_viewports':True})
 print('PASS',name)
(ROOT/'group-dxf-report.json').write_text(json.dumps(report,indent=2))
