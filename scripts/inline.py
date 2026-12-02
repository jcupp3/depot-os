# Inline the Vite build into one HTML file for the private demo page.
import glob, sys
css = open(glob.glob('dist/assets/*.css')[0]).read()
js = open(glob.glob('dist/assets/*.js')[0]).read().replace('</script', '<\\/script')
seo = open('seo-head.html').read().strip()
head = f'''<title>Depot OS Demo</title>
<meta name="claude:viewport-fit-sides" content="cover">
{seo}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;800;900&family=Inter:wght@400;600;700&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet">
<style>{css}</style>
<div id="root"></div>
<script type="module">{js}</script>
'''
open(sys.argv[1], 'w').write(head)
