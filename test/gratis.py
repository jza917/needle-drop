# The mobygratis crate folder: covers and crate.json line up with downloaded files whatever the site names them.
import sys, wave, struct, math, shutil, glob; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
SRC = os.path.join(ROOT, 'crates', 'mobygratis'); T = '/tmp/gratis-test'; shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T)
cfg = json.load(open(os.path.join(T, 'crate.json')))
styles = [lambda t: t + '.wav', lambda t: t.replace(' ', '_') + '.wav', lambda t: 'mobygratis - ' + t + '.wav', lambda t: t.title().replace(' ', '') + '.wav', lambda t: t.replace(' ', '-') + ' (1).wav']
for i, t in enumerate(cfg['tracks']):
    w = wave.open(os.path.join(T, styles[i % len(styles)](t['title'])), 'w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
    w.writeframes(b''.join(struct.pack('<h', int(8000 * math.sin(i + j / (6 + i)))) for j in range(8000 * (5 + i)))); w.close()
FILES = sorted(glob.glob(os.path.join(T, '*')))
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1600, 900, path='/showcase/'); page.wait_for_timeout(600)
        page.set_input_files('#crateInput', FILES)
        try: page.wait_for_function('window.__deck.state().mode === "local"', timeout=30000)
        except Exception: print('DBG', page.inner_text('#toast'), st(page)['mode'], st(page)['errors'], errors)
        page.wait_for_timeout(1500)
        s = st(page)
        check('ten records, crate named mobygratis', s['count'] == 10 and s['crate']['title'] == 'mobygratis' and 'Not found' not in page.inner_text('#toast'), page.inner_text('#toast'))
        check('toggle reads BOOMTROPICS / mobygratis', page.inner_text('#crateA').lower() == 'boomtropics' and page.inner_text('#crateB').lower() == 'mobygratis')
        got = page.evaluate('(() => { const d = window.__deck, out = []; d.manual(true); for (let i = 0; i < 10; i++) { d.pick(i); d.advance(7); const s = d.state(); out.push([s.title, Math.round(s.dur)]); } d.putAway && d.putAway(); d.advance(6); d.manual(false); return out })()')
        check('records in genre order with the right files', [g[0] for g in got] == [t['title'] for t in cfg['tracks']] and [g[1] for g in got] == [5 + i for i in range(10)], str(got))
        covers = page.evaluate('performance.getEntriesByType("resource").filter(r => r.name.startsWith("blob:")).length')
        page.evaluate('window.__deck.ao(true); window.__deck.manual(true); window.__deck.view(0); window.__deck.advance(3)'); shot(page, 'gratis_wall')
        check('no errors', not errors and not st(page)['errors'], str(errors + st(page)['errors']))
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
