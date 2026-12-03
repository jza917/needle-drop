# Inside a Discord Activity (a *.discordsays.com host) the main page opens the artist showcase beside it, media included.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
HOST = '1577768015725072414.discordsays.com'
# the policy Discord's proxy puts on every response (inline scripts are blocked: no 'unsafe-inline' in script-src)
rangeserver.EXTRA['Content-Security-Policy'] = ("default-src 'self'; script-src 'self' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline' blob:; "
    "img-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' data: blob:; media-src 'self' blob: data:; worker-src blob:")
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=ARGS + [f'--host-resolver-rules=MAP {HOST} 127.0.0.1'])
        page = b.new_context(viewport={'width': 1280, 'height': 800}).new_page()
        bad = []; page.on('response', lambda r: bad.append((r.status, r.url)) if r.status >= 400 else None)
        page.goto(f'http://{HOST}:{PORT}/')
        page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000)
        page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(1500)
        s = st(page)
        check('main page inside Discord shows the showcase', s['showcase'] == 'BOOMTROPICS' and s['count'] == 7 and s['theme']['counter'] == 'blackmarble', f"{s['showcase']} {s['count']} discord={s['discord']}")
        check('Spotify bar button shown, source button hidden', page.is_visible('#barBtn') and page.is_hidden('#sourceBtn'))
        page.evaluate('window.__deck.manual(true); window.__deck.pick(1); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=20000)
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(1.5)')
        page.wait_for_timeout(2200); page.evaluate('window.__deck.advance(0.1)'); s = st(page)
        check('record plays its file from the showcase folder', s['engine'] == 'file' and 100 < s['pos'] < 108 and not s['engineError'], f"pos={s['pos']} err={s['engineError']}")
        check('covers and audio found', not bad, str(bad))
        page.screenshot(path=os.path.join(ROOT, 'shots', 'discord_showcase.png'))
        page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3); window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6); window.__deck.manual(false)')
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(2500)
        page.evaluate('window.__deck.manual(true); window.__deck.pick(3); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=20000)
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(1.5)')
        for _ in range(16):
            page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)'); s = st(page)
            if s['pos'] > 44: break
        check('inside Discord the toggle opens mobygratis and its files play', s['side'] == 'guest' and s['title'] == 'char an g' and s['engine'] == 'file' and 44 < s['pos'] < 56 and not s['engineError'] and not bad, f"pos={s['pos']} err={s['engineError']} {bad}")
        page.screenshot(path=os.path.join(ROOT, 'shots', 'discord_gratis.png'))
        # the app's Root Mapping pointed straight at the showcase folder
        p3 = b.new_context(viewport={'width': 1280, 'height': 800}).new_page(); e3 = []
        p3.on('console', lambda m: e3.append(m.text) if m.type == 'error' else None); p3.on('pageerror', lambda e: e3.append(str(e)))
        p3.goto(f'http://{HOST}:{PORT}/showcase/')
        p3.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000); p3.wait_for_timeout(1200)
        s = st(p3); e3 = [e for e in e3 if 'frame' not in e.lower() and 'discord' not in e.lower()]
        check('showcase page under Discord policy shows the showcase', s['showcase'] == 'BOOMTROPICS' and s['count'] == 7 and p3.title() == 'BOOMTROPICS', f"{s['showcase']} {s['count']}")
        check('no policy violations on the showcase page', not e3 and not s['errors'], str(e3 + s['errors']))
        p3.close(); page.close()   # software rendering: three live pages starve each other
        # outside Discord the main page is unchanged
        p2 = b.new_context(viewport={'width': 1280, 'height': 800}).new_page(); p2.goto(f'http://127.0.0.1:{PORT}/')
        p2.wait_for_function('window.__deck && window.__deck.state().count > 0', timeout=20000)
        check('outside Discord the main page is still the listening bar', st(p2)['showcase'] is None and st(p2)['count'] == 14)
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
