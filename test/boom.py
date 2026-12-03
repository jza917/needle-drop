# The BOOMTROPICS showcase as shipped: every record loads its cover, plays its own MP3, and seeks on a needle drop.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
cfg = json.load(open(os.path.join(ROOT, 'dist', 'showcase', 'showcase.json')))
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}); page = ctx.new_page()
        errors, bad, got = [], [], []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
        page.on('response', lambda r: (got.append(r.url), bad.append((r.status, r.url)) if r.status >= 400 else None))
        page.goto(f'http://127.0.0.1:{PORT}/showcase/')
        page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000)
        page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(1500)
        s = st(page)
        check('seven records under the artist name', s['count'] == 7 and s['showcase'] == 'BOOMTROPICS' and s['board'] == 'BOOMTROPICS', str(s['count']))
        check('theme', s['theme'] == {'deck': cfg['theme']['deck'], 'vinyl': cfg['theme']['vinyl'], 'translucent': True, 'mat': cfg['theme']['mat'], 'counter': 'blackmarble', 'room': 'shelf', 'speakers': True, 'wall': 'plaster', 'shelf': 'stock'}, str(s['theme']))
        covers = [t['cover'].split('/')[-1] for t in cfg['tracks']]
        check('all seven covers fetched', all(any(u.endswith(c) for u in got) for c in covers) and not bad, str(bad))
        page.evaluate('window.__deck.manual(true)')
        for i, t in enumerate(cfg['tracks']):
            page.evaluate(f'window.__deck.pick({i}); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
            s = st(page)
            page.wait_for_function('window.__deck.state().ready', timeout=20000)
            page.evaluate('window.__deck.advance(0.05)'); s = st(page)
            good = s['engine'] == 'file' and s['title'] == t['title'] and s['recState'] == 'platter' and abs(s['dur'] - t['length']) < 1.5
            page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.6); window.__deck.advance(1.5)')
            page.wait_for_timeout(2200); page.evaluate('window.__deck.advance(0.1)'); a = st(page)
            page.wait_for_timeout(1000); page.evaluate('window.__deck.advance(0.1)'); c = st(page)
            want = 0.6 * t['length']
            moving = 0.6 < c["pos"] - a["pos"] < 2.4
            check(f"{t['title']}: plays its file from the needle drop", good and want - 1 < a['pos'] < want + 6 and moving and not c['engineError'],
                  f"dur={s['dur']} want~{want:.0f} pos={a['pos']}->{c['pos']} err={c['engineError']}")
            page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3)')
        errs = errors + st(page)['errors']
        check('no page errors, nothing missing', not errs and not bad, str(errs) + str(bad))
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
