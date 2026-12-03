import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra)
    ok = ok and bool(cond)
srv = serve()
try:
    with sync_playwright() as pw:
        b = launch(pw)
        # sandboxed frame, like the hosted preview: storage throws, Spotify sign-in is off, the demo still plays
        ctx = b.new_context(viewport={'width': 1280, 'height': 800})
        page = ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{PORT}/frame_test.html')
        fr = page.frames[1]
        fr.wait_for_function('window.__deck && window.__deck.state().count > 0', timeout=20000)
        fr.evaluate('window.__deck.manual(true); window.__deck.advance(0.5)')
        fr.click('#sourceBtn')
        check('framed: sign-in disabled with a note', fr.is_visible('#framedNote') and not fr.is_enabled('#connectBtn'))
        fr.click('#sourceBtn')
        p = fr.evaluate('window.__deck.screen("sleeve", 2)')
        page.mouse.click(p['x'], p['y']); fr.evaluate('window.__deck.advance(1.2)')
        fr.click('#toStandBtn'); fr.evaluate('window.__deck.advance(2.5)')
        s = fr.evaluate('window.__deck.state()')
        check('framed: pick works and audio starts', s['out'] == 2 and s['audio'] == 'running', s['audio'])
        fr.evaluate('window.__deck.place(); window.__deck.advance(1.5); window.__deck.setMotor(true); window.__deck.advance(1.5); window.__deck.dropAt(0.1); window.__deck.advance(1.5)')
        fr.wait_for_function('window.__deck.state().ready', timeout=30000)
        fr.evaluate('window.__deck.advance(3)')
        s = fr.evaluate('window.__deck.state()')
        check('framed: plays', s['source'] and s['pos'] > s['dur'] * 0.1 + 2, str(s['pos']))
        # the plain test server sends no CORS header, so a sandboxed frame cannot load the font files from it (GitHub Pages does send one)
        errors = [e for e in errors if 'Access to font' not in e and 'ERR_FAILED' not in e]
        check('framed: no errors', not errors and not s['errors'], str(errors + s['errors']))
        ctx.close()

        # layouts at other sizes
        for w, h, tag in [(1920, 800, 'wide'), (820, 1180, 'tablet'), (1280, 620, 'short')]:
            page, errors = open_page(b, w, h)
            page.wait_for_timeout(1000)
            page.evaluate('window.__deck.manual(true); window.__deck.advance(0.5)')
            shot(page, f'{tag}_browse')
            page.evaluate('window.__deck.pick(3); window.__deck.advance(4)')
            pts = page.evaluate('["held","record","platter","lever","head"].map(k => window.__deck.screen(k))')
            inside = all(0 < q['x'] < w and 0 < q['y'] < h for q in pts)
            check(f'{tag}: deck controls on screen', inside, str([(round(q['x']), round(q['y'])) for q in pts]))
            shot(page, f'{tag}_deck')
            check(f'{tag}: no errors', not errors, str(errors))
            page.context.close()
        b.close()
finally:
    srv.terminate()
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
