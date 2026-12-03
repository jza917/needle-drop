# The needle placement ring over the record, for a readability check. Usage: ring_shots.py name [vinyl colour]
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
from PIL import Image
import rangeserver
name = sys.argv[1]; cols = sys.argv[2:]
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1440, 900, path='/showcase/', ao=True); page.wait_for_timeout(1200)
        page.evaluate('window.__deck.manual(true); window.__deck.pick(0); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(2); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.view(1); window.__deck.advance(2.5)')
        pos = lambda what, arg=None: page.evaluate('([w,a]) => window.__deck.screen(w,a)', [what, arg])
        hd = pos('head'); sty = pos('stylus'); tgt = pos('groove', 0.45)
        page.mouse.move(hd['x'], hd['y']); page.mouse.down()
        for i in range(1, 17):
            page.mouse.move(hd['x'] + (tgt['x'] - sty['x']) * i / 16, hd['y'] + (tgt['y'] - sty['y']) * i / 16); page.evaluate('window.__deck.advance(0.05)')
        page.evaluate('window.__deck.advance(0.8)')
        s = st(page); print('arm', s['armState'], 'errors', s['errors'], errors)
        sp = pos('platter')
        for i, c in enumerate(cols or [None]):
            if c: page.evaluate('(c) => { window.__deck.theme({vinyl: c}); window.__deck.advance(0.2) }', c)
            page.screenshot(path=f'/tmp/ring_{name}_{i}.png')
            im = Image.open(f'/tmp/ring_{name}_{i}.png').convert('RGB')
            im.crop((int(sp['x']) - 330, int(sp['y']) - 230, int(sp['x']) + 330, int(sp['y']) + 230)).save(f'/tmp/ring_{name}_{i}.jpg', quality=90)
        page.mouse.up(); b.close()
finally:
    srv.shutdown()
