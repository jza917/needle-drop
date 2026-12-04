# The showcase in WebKit, the engine under Safari: records play one after another on the long-lived player, on both crates.
# (This test build of WebKit does not enforce Safari's tap-to-start rule; test/safari.py covers that rule.)
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
cfg = json.load(open(os.path.join(os.environ.get('DIST') or os.path.join(ROOT, 'dist'), 'showcase', 'showcase.json')))
DIST = os.environ.get('DIST') or os.path.join(ROOT, 'dist')
srv = rangeserver.start(DIST, PORT)
def spin(page, i, t, at=0.4):
    # This Linux test build of WebKit sometimes misreads an MP3 as a fraction of a second long (its media
    # library, not Safari's). The player keeps asking for the right spot; give a record up to three goes.
    tries = []
    for n in range(3):
        page.evaluate(f'window.__deck.manual(true); window.__deck.pick({i}); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=30000); page.wait_for_timeout(600)
        page.evaluate(f'window.__deck.advance(0.05); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt({at}); window.__deck.advance(1.5)')
        a = st(page)
        for _ in range(12):
            page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)'); a = st(page)
            if a['pos'] > at * t['length'] + 1: break
        page.wait_for_timeout(1500); page.evaluate('window.__deck.advance(0.1)'); c = st(page)
        good = c['title'] == t['title'] and abs(c['dur'] - t['length']) < 1.5 and at * t['length'] - 1 < a['pos'] < at * t['length'] + 9 and c['pos'] - a['pos'] > 0.7 and not c['engineError'] and not c.get('blocked')
        tries.append(f"dur={c['dur']} pos={a['pos']}->{c['pos']} err={c['engineError']}")
        page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3); window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6)')
        if good: break
    check(f"{t['title']}: plays from the needle drop" + (f' (attempt {n + 1})' if n else ''), good, ' | '.join(tries))
try:
    with sync_playwright() as pw:
        b = pw.webkit.launch(headless=True)
        page = b.new_context(viewport={'width': 1100, 'height': 700}).new_page(); errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e))); page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{PORT}/showcase/')
        page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=40000)
        page.evaluate('window.__deck.ao(false)')
        for i in (3, 5, 6): spin(page, i, cfg['tracks'][i])
        page.evaluate('window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6); window.__deck.manual(false)')
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(1500)
        for i in (3, 1): spin(page, i, cfg['guest']['tracks'][i])
        check('held record shows its colour here too', page.evaluate('(() => { const d = window.__deck; d.inspect(8); d.advance(2.5); return d.vinylNow().hand })()') == cfg['guest']['tracks'][8]['vinyl'])
        check('no page errors', not errors and not st(page)['errors'], str(errors[:4]))
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
