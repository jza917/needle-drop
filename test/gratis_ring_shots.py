# Each mobygratis genre's vinyl on the platter with the needle placement ring showing, as one contact sheet.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
from PIL import Image
import rangeserver
name = sys.argv[1] if len(sys.argv) > 1 else 'a'
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1440, 900, path='/showcase/', ao=True); page.wait_for_timeout(800)
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=30000); page.wait_for_timeout(2500)
        pos = lambda what, arg=None: page.evaluate('([w,a]) => window.__deck.screen(w,a)', [what, arg])
        crops = []
        page.evaluate('window.__deck.manual(true)')
        for i in (0, 2, 4, 6, 8):
            page.evaluate(f'window.__deck.view(0); window.__deck.advance(2); window.__deck.pick({i}); window.__deck.advance(7)')
            if i == 4: page.screenshot(path=os.path.join(ROOT, 'shots', 'gratis_vinyl_stand.png'))
            page.evaluate('window.__deck.place(); window.__deck.advance(2); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.view(1); window.__deck.advance(2.5)')
            hd = pos('head'); sty = pos('stylus'); tgt = pos('groove', 0.45)
            page.mouse.move(hd['x'], hd['y']); page.mouse.down()
            for k in range(1, 17):
                page.mouse.move(hd['x'] + (tgt['x'] - sty['x']) * k / 16, hd['y'] + (tgt['y'] - sty['y']) * k / 16); page.evaluate('window.__deck.advance(0.05)')
            page.evaluate('window.__deck.advance(0.8)')
            sp = pos('platter'); f = f'/tmp/gv_{i}.png'; page.screenshot(path=f)
            crops.append(Image.open(f).convert('RGB').crop((int(sp['x']) - 330, int(sp['y']) - 230, int(sp['x']) + 330, int(sp['y']) + 230)))
            print(i, st(page)['title'], page.evaluate('window.__deck.vinylNow()'), st(page)['armState'])
            hr = pos('head'); page.mouse.move(hd['x'], hd['y'], steps=6); page.mouse.up()
            page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3)')
        sheet = Image.new('RGB', (660 * 3, 460 * 2), (20, 20, 20))
        for n, c in enumerate(crops): sheet.paste(c, ((n % 3) * 660, (n // 3) * 460))
        sheet.save(os.path.join(ROOT, 'shots', f'gratis_vinyl_{name}.jpg'), quality=88)
        print('errors', errors, st(page)['errors'])
        b.close()
finally:
    srv.shutdown()
