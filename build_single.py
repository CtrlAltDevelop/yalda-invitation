"""Builds yalda.html: ONE self-contained file (fonts, images, three.js, scripts, music all inlined).
Run:  python build_single.py      (edit index.html / CONFIG as usual, then rebuild)"""
import base64, mimetypes, os, re

ROOT = os.path.dirname(os.path.abspath(__file__))
rd = lambda p: open(os.path.join(ROOT, p), encoding='utf-8').read()
raw = lambda p: open(os.path.join(ROOT, p), 'rb').read()
MIME = {'.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.js': 'text/javascript',
        '.jpg': 'image/jpeg', '.png': 'image/png'}

def uri(path):
    ext = os.path.splitext(path)[1].lower()
    return f"data:{MIME.get(ext, 'application/octet-stream')};base64,{base64.b64encode(raw(path)).decode()}"

def inline_assets(text):
    """replace every  img/....webp  path in text with a data URI (debug overlay image is dropped)"""
    def sub(m):
        p = m.group(0)
        if p.endswith('ref.webp'): return 'data:,'
        return uri(p) if os.path.exists(os.path.join(ROOT, p)) else p   # e.g. a path mentioned in a comment
    return re.sub(r'img/[\w./-]+\.(?:webp|jpg|png)', sub, text)

html = rd('index.html')

# fonts: inline fonts.css with data-URI fonts
css = re.sub(r'url\(([\w.-]+\.woff2)\)', lambda m: f'url({uri("fonts/" + m.group(1))})', rd('fonts/fonts.css'))
html = html.replace('<link rel="stylesheet" href="fonts/fonts.css">', f'<style>{css}</style>')
# preloads are pointless once everything is inline
html = re.sub(r'<link rel="(?:preload|modulepreload)"[^>]*>\n?', '', html)
html = html.replace('<meta property="og:image" content="img/main-bg.webp">\n', '')
# three.js: no import map / data: modules (not supported everywhere, e.g. older iOS and in-app browsers).
# The module's single trailing `export{a as X,...}` becomes `window.__THREE_NS = {X: a, ...}` inside a function.
three = rd('js/three.module.min.js')
m = re.search(r'export\{([^}]*)\};?\s*$', three)
pairs = [x.split(' as ') for x in m.group(1).split(',')]
ns = ','.join(f'{(b[0] if b else a).strip()}:{a.strip()}' for a, *b in pairs)
three = three[:m.start()] + f'window.__THREE_NS={{{ns}}};'
html = re.sub(r'<script type="importmap">.*?</script>\n?', '', html)
html = html.replace('<script src="lux.js"></script>', '<script>(function(){' + three + '})();</script>\n<script src="lux.js"></script>')
# scripts
html = html.replace('<script src="lux.js"></script>', '<script>' + rd('lux.js') + '</script>')
for name in ('envelope.js', 'scene.js'):
    html = html.replace(f'<script type="module" src="{name}"></script>',
                        '<script type="module">' + inline_assets(rd(name)).replace("import * as THREE from 'three';", 'const THREE = window.__THREE_NS;') + '</script>')
# music: embed, and play through a blob URL (seeking to musicStart needs a seekable source on iOS)
html = html.replace("music:   'music.mp3',", "music:   '%s'," % uri('music.mp3'))
html = html.replace("audio.src = CONFIG.music;",
                    "try { const bin = atob(CONFIG.music.split(',')[1]), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); audio.src = URL.createObjectURL(new Blob([u8], { type: 'audio/mpeg' })); } catch (e) { audio.src = CONFIG.music; }")
html = inline_assets(html)

out = os.path.join(ROOT, 'yalda.html')
open(out, 'w', encoding='utf-8').write(html)
print(out, round(len(html.encode('utf-8')) / 1e6, 2), 'MB')
