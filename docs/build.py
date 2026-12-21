from pathlib import Path
import json
import re

p=Path(__file__).resolve().parent
library=json.loads((p/'parts-library.json').read_text(encoding='utf-8'))
if library.get('format')!='PageBuilderPartsLibrary' or library.get('version')!=1 or not isinstance(library.get('parts'),list):
    raise SystemExit('parts-library.json is not a valid PageBuilderPartsLibrary v1 file')

# Browser-friendly wrapper generated from the human-editable JSON master.
lib_js='/* GENERATED from parts-library.json by build.py. Edit the JSON, not this file. */\nwindow.PageBuilderDefaultLibrary='+json.dumps(library,separators=(',',':'))+';\n'
(p/'parts-library.js').write_text(lib_js,encoding='utf-8')

# Keep the source index's inline Worker adapter synchronized with cad-import.js.
source=(p/'index.html').read_text(encoding='utf-8')
a=source.index('<script id="cad-import-adapter">');b=source.index('</script>',a)
source=source[:a]+'<script id="cad-import-adapter">\n'+(p/'cad-import.js').read_text(encoding='utf-8')+'\n'+source[b:]
(p/'index.html').write_text(source,encoding='utf-8')

# Build the portable, single-file HTML from the synchronized source index.
css_tag=re.compile(r'<link rel="stylesheet" href="styles\.css(\?v=[^"]*)?">')
if not css_tag.search(source):
    raise SystemExit('index.html has no styles.css <link> to inline')
css=(p/'styles.css').read_text(encoding='utf-8')
s=css_tag.sub(lambda _:'<style>\n'+css+'\n</style>',source,count=1)
for f in ['parts-library.js','core.js','app.js','import-ui.js']:
    # index.html tags may carry a cache-busting ?v=... suffix; match with or without it.
    tag=re.compile(r'<script src="'+re.escape(f)+r'(\?v=[^"]*)?"></script>')
    if not tag.search(s):
        raise SystemExit('index.html has no <script src="'+f+'"> tag to inline')
    body=(p/f).read_text(encoding='utf-8')
    s=tag.sub(lambda _:'<script>\n'+body+'\n</script>',s,count=1)
(p/'PageBuilder.html').write_text(s,encoding='utf-8')
print('Built',p/'parts-library.js')
print('Built',p/'PageBuilder.html')
