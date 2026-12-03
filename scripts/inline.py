# Build one HTML file for the private demo without changing the site in dist/.
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
assets = json.loads(subprocess.check_output(
    ['node', 'scripts/inline-build.mjs'], cwd=root, encoding='utf-8',
))
css = re.sub(r'</style', lambda _: r'<\/style', assets['css'], flags=re.IGNORECASE)
js = re.sub(r'</script', lambda _: r'<\/script', assets['js'], flags=re.IGNORECASE)
seo = (root / 'seo-head.html').read_text(encoding='utf-8').strip()
head = f'''<title>Depot OS Demo</title>
<meta name="claude:viewport-fit-sides" content="cover">
{seo}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<style>{css}</style>
<div id="root"></div>
<script type="module">{js}</script>
'''
Path(sys.argv[1]).write_text(head, encoding='utf-8')
