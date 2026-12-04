# The mobygratis crate as shipped: hosted beside BOOMTROPICS, switched with the toggle, no file picking, vinyl in each cover's colour.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
cfg = json.load(open(os.path.join(ROOT, 'dist', 'showcase', 'showcase.json'))); G = cfg['guest']
COVER = {'techno': '#2140e8', 'rock': '#d6301f', 'dub': '#e6b319', 'lofi': '#b7a5dc', 'breakbeat': '#109c96'}   # the cover backgrounds, from tools/make_gratis_crate.py
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}); page = ctx.new_page()
        errors, bad, got, choosers = [], [], [], []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
        page.on('response', lambda r: (got.append(r.url), bad.append((r.status, r.url)) if r.status >= 400 else None))
        page.on('filechooser', lambda f: choosers.append(1))
        page.goto(f'http://127.0.0.1:{PORT}/showcase/')
        page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000)
        page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(1200)
        s = st(page); base = dict(s['theme'])
        check('opens on BOOMTROPICS with a mobygratis slot', s['count'] == 7 and s['side'] == 'home' and s['guest'] == 10 and page.inner_text('#crateA').lower() == 'boomtropics' and page.inner_text('#crateB').lower() == 'mobygratis'
              and page.get_attribute('#crateA', 'aria-pressed') == 'true' and page.get_attribute('#crateB', 'aria-pressed') == 'false' and page.is_hidden('#crateX'))
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(2500)
        s = st(page); th = s['theme']
        check('one click: ten mobygratis records, no file picker', s['side'] == 'guest' and s['board'] == 'mobygratis' and not choosers and page.inner_text('#brandTitle') == 'mobygratis' and page.title() == 'mobygratis'
              and page.inner_text('#brandSub').lower() == G['subtitle'].lower() and page.get_attribute('#crateB', 'aria-pressed') == 'true' and page.get_attribute('#crateA', 'aria-pressed') == 'false' and page.is_hidden('#crateX'), f"{s['side']} {s['board']} {choosers}")
        check('mobygratis look: black granite, light concrete, walnut; deck and vinyl kept', th['counter'] == 'blackgranite' and th['wall'] == 'concrete' and th['shelf'] == 'walnut' and th['speakers'] is True and th['deck'] == base['deck'] and th['vinyl'] == base['vinyl'], str(th))
        covers = [t['cover'].split('/')[-1] for t in G['tracks']]
        check('all ten covers fetched from the showcase folder', all(any(u.endswith('/showcase/media/gratis/' + c) for u in got) for c in covers) and not bad, str(bad))
        page.evaluate('window.__deck.manual(true)')
        # held up off the shelf, before it ever reaches the stand, the record already shows its own colour
        held = []
        for i in (0, 4, 8):
            page.evaluate(f'window.__deck.inspect({i}); window.__deck.advance(2.5)'); held.append(page.evaluate('window.__deck.vinylNow()')); page.evaluate('window.__deck.putBack(); window.__deck.advance(2)')
        check('a record held in the hand shows its cover colour', [h['hand'] for h in held] == [G['tracks'][i]['vinyl'] for i in (0, 4, 8)] and all(h['handShown'] and h['handMap'] for h in held), str(held))
        page.evaluate('window.__deck.pick(4); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(2); window.__deck.inspect(0); window.__deck.advance(2.5)'); both = page.evaluate('window.__deck.vinylNow()')
        check('one record on the platter and another in the hand keep their own colours', both['col'] == COVER['dub'] and both['hand'] == COVER['techno'] and both['handShown'], str(both))
        page.evaluate('window.__deck.putBack(); window.__deck.advance(2)')
        for i, t in enumerate(G['tracks']):
            page.evaluate(f'window.__deck.pick({i}); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
            page.wait_for_function('window.__deck.state().ready', timeout=20000)
            page.evaluate('window.__deck.advance(0.05)'); s = st(page)
            vn = page.evaluate('window.__deck.vinylNow()'); lightv = t['album'] in ('dub', 'lofi')
            good = s['engine'] == 'file' and s['title'] == t['title'] and s['recState'] == 'platter' and abs(s['dur'] - t['length']) < 1.5 and vn['col'] == t['vinyl'] == COVER[t['album']] and vn['ring'] == ('#1b1b1d' if lightv else '#fff3df')
            page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.6); window.__deck.advance(1.5)')
            a = c = st(page)
            for _ in range(16):
                page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)'); a = st(page)
                if a['pos'] > 0.6 * t['length'] - 1: break
            page.wait_for_timeout(1000); page.evaluate('window.__deck.advance(0.1)'); c = st(page)
            want = 0.6 * t['length']
            check(f"{t['title']}: plays its own file from the needle drop", good and want - 1 < a['pos'] < want + 8 and 0.5 < c['pos'] - a['pos'] < 2.6 and not c['engineError'],
                  f"title={s['title']} dur={s['dur']} want~{want:.0f} pos={a['pos']}->{c['pos']} err={c['engineError']}")
            page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3)')
        page.evaluate('window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6); window.__deck.manual(false)')
        page.click('#crateA'); page.wait_for_function('window.__deck.state().count === 7', timeout=20000); page.wait_for_timeout(800); s = st(page)
        page.evaluate('window.__deck.manual(true); window.__deck.pick(0); window.__deck.advance(7)'); vn = page.evaluate('window.__deck.vinylNow()')
        check('BOOMTROPICS records are back on the orange vinyl', vn['col'] == cfg['theme']['vinyl'] and vn['rec'] is None and vn['hand'] == cfg['theme']['vinyl'] and vn['ring'] == '#fff3df', str(vn))
        page.evaluate('window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6); window.__deck.manual(false)')
        check('back to BOOMTROPICS with its own room and title', s['side'] == 'home' and s['theme'] == base and page.inner_text('#brandTitle') == 'BOOMTROPICS' and page.title() == 'BOOMTROPICS' and s['board'] == 'BOOMTROPICS', str(s['theme']))
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(600)
        # a visitor can still drop files of their own on top; both hosted crates stay one click away
        page.evaluate('''() => {
          const sr = 8000, n = sr * 4, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
          w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
          for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, 8000 * Math.sin(i / 9), true);
          const dt = new DataTransfer(); dt.items.add(new File([buf], 'mine.wav', { type: 'audio/wav' }));
          window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }''')
        page.wait_for_function('window.__deck.state().mode === "local"', timeout=20000); page.wait_for_timeout(600); s = st(page)
        check('dropped files open over the guest crate in the home room', s['side'] == 'local' and s['count'] == 1 and s['theme']['counter'] == base['counter'] and s['theme']['wall'] == 'plaster'
              and page.get_attribute('#crateA', 'aria-pressed') == 'false' and page.get_attribute('#crateB', 'aria-pressed') == 'false' and page.is_visible('#crateX'), str(s['theme']))
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(600); s = st(page)
        check('from dropped files straight to mobygratis', s['side'] == 'guest' and s['theme']['wall'] == 'concrete' and page.inner_text('#brandTitle') == 'mobygratis')
        page.click('#crateA'); page.wait_for_function('window.__deck.state().count === 7', timeout=20000); page.wait_for_timeout(600); s = st(page)
        check('and home again, untouched', s['side'] == 'home' and s['theme'] == base and page.inner_text('#brandTitle') == 'BOOMTROPICS')
        page.reload(); page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000); page.wait_for_timeout(800)
        check('a reload opens on BOOMTROPICS', st(page)['count'] == 7 and st(page)['side'] == 'home')
        errs = errors + st(page)['errors']
        check('no page errors, nothing missing, never a file picker', not errs and not bad and not choosers, str(errs) + str(bad))
        ctx.close()
        # phone
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True); page = ctx.new_page()
        page.goto(f'http://127.0.0.1:{PORT}/showcase/'); page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=30000)
        page.evaluate('window.__deck.ao(false)'); page.tap('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(1500)
        bx = page.locator('#crates').bounding_box()
        check('phone: tap switches crates, toggle inside the screen', st(page)['side'] == 'guest' and bx['x'] >= 0 and bx['x'] + bx['width'] <= 390, str(bx))
        shot(page, 'gratis_phone')
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
