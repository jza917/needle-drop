# Screenshots of the booth room for a visual check. Usage: booth_shots.py [width height]
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
from PIL import Image
W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (1600, 900)
tag = f'{W}x{H}'
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
def grab(page, name):
    p = os.path.join(ROOT, 'shots', f'booth_{name}_{tag}.png'); page.screenshot(path=p)
    Image.open(p).convert('RGB').resize((W * 1200 // max(W, H), H * 1200 // max(W, H))).save(f'/tmp/booth_{name}_{tag}.jpg', quality=86)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, W, H, path='/showcase/', ao=True); page.wait_for_timeout(1200)
        page.evaluate('window.__deck.manual(true); window.__deck.advance(0.5)')
        grab(page, 'wall')
        if len(sys.argv) > 3: page.evaluate('(t) => { window.__deck.theme(JSON.parse(t)); window.__deck.advance(0.3) }', sys.argv[3]); grab(page, 'wall')
        page.evaluate('window.__deck.pick(4); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(2); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.3); window.__deck.advance(0.6)')
        grab(page, 'close')
        page.evaluate('window.__deck.advance(6)'); grab(page, 'listen')
        s = st(page); print(tag, s['theme'], s['levels'], s['errors'], errors)
        b.close()
finally:
    srv.shutdown()
