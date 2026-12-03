# Drop-in crate: the visitor's own files become records, play locally, survive a reload, and toggle against the showcase.
import sys, wave, struct, math, subprocess, shutil; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
from PIL import Image
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
T = '/tmp/crate-test'; shutil.rmtree(T, ignore_errors=True); os.makedirs(T)
def wav(name, sec, hz):
    w = wave.open(os.path.join(T, name), 'w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050)
    w.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(2 * math.pi * hz * i / 22050) * (0.5 + 0.5 * math.sin(2 * math.pi * 2 * i / 22050)))) for i in range(int(sec * 22050)))); w.close()
wav('a_side.wav', 20, 110); wav('c.wav', 14, 80)
Image.new('RGB', (300, 300), (200, 60, 40)).save(os.path.join(T, 'a_side.png')); Image.new('RGB', (300, 300), (40, 90, 200)).save(os.path.join(T, 'art.jpg'))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=95:duration=16', '-i', os.path.join(T, 'art.jpg'), '-map', '0', '-map', '1', '-c:v', 'copy',
                '-id3v2_version', '3', '-metadata', 'title=Tagged Tune', '-metadata', 'artist=Tag Artist', '-metadata', 'album=Tag Album', '-disposition:v', 'attached_pic', os.path.join(T, 'b.mp3')], check=True)
json.dump({'title': 'Test Crate', 'subtitle': 'three of mine', 'tracks': [{'file': 'c.wav', 'title': 'See', 'artist': 'Me', 'album': 'Genre One'}, {'file': 'gone.mp3', 'title': 'Gone'}]}, open(os.path.join(T, 'crate.json'), 'w'))
open(os.path.join(T, 'notes.txt'), 'w').write('not audio')
FILES = [os.path.join(T, f) for f in ['a_side.wav', 'a_side.png', 'b.mp3', 'c.wav', 'crate.json', 'notes.txt']]
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
def play_check(page, label, title):
    page.evaluate('window.__deck.manual(true); window.__deck.pick(0); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
    page.wait_for_function('window.__deck.state().ready', timeout=20000)
    page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.3); window.__deck.advance(1.5)')
    for _ in range(24):
        page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)'); s = st(page)
        if s['pos'] > 0.3 * s['dur'] + 1: break
    check(label, s['engine'] == 'file' and s['title'] == title and s['pos'] > 0.3 * s['dur'] + 1 and not s['engineError'], f"title={s['title']} dur={s['dur']} pos={s['pos']} err={s['engineError']}")
    page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3); window.__deck.manual(false)')
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}); page = ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e))); page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        # this suite covers a showcase whose second slot is the visitor's own files: serve the settings without the hosted guest tracks
        def bare(route):
            c = json.load(open(os.path.join(ROOT, 'dist', 'showcase', 'showcase.json'))); c['guest'].pop('tracks', None); c['guest'].pop('subtitle', None)
            route.fulfill(status=200, content_type='application/json', body=json.dumps(c))
        ctx.route('**/showcase/showcase.json', bare)
        def go(path):
            page.goto(f'http://127.0.0.1:{PORT}{path}'); page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000)
            page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(600)
        # ---- showcase page: the toggle ----
        go('/showcase/'); s = st(page); base = dict(s['theme'])
        check('toggle shows the showcase and an empty slot', page.is_visible('#crates') and page.inner_text('#crateA').lower() == 'boomtropics' and page.inner_text('#crateB').lower() == 'mobygratis'
              and page.get_attribute('#crateA', 'aria-pressed') == 'true' and page.is_hidden('#crateX'))
        page.set_input_files('#crateInput', FILES); page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000); page.wait_for_timeout(500); s = st(page)
        check('files become a crate', s['count'] == 3 and s['crate']['title'] == 'Test Crate' and s['board'] == 'Test Crate' and page.inner_text('#brandTitle') == 'Test Crate', str(s['crate']))
        check('toast says where the files are and what was missing', 'stay on this computer' in page.inner_text('#toast') and 'gone.mp3' in page.inner_text('#toast'), page.inner_text('#toast'))
        check('toggle now on the crate', page.get_attribute('#crateB', 'aria-pressed') == 'true' and page.inner_text('#crateB').lower() == 'test crate' and page.is_visible('#crateX'))
        check('speakers on for real audio, deck and vinyl kept, guest room applied', s['theme']['speakers'] is True and s['theme']['vinyl'] == base['vinyl'] and s['theme']['deck'] == base['deck'] and s['theme']['counter'] == 'blackgranite' and s['theme']['wall'] == 'concrete' and s['theme']['shelf'] == 'walnut', str(s['theme']))
        shot(page, 'crate_showcase')
        play_check(page, 'settings order and names: first record is the one crate.json lists', 'See')
        info = page.evaluate('(() => { const d = window.__deck; const out = []; for (let i = 0; i < 3; i++) { d.inspect(i); out.push(d.state().hint); d.putBack(); } return out })()')
        # ---- back and forth ----
        page.click('#crateA'); page.wait_for_function('window.__deck.state().mode === "showcase"', timeout=8000); s = st(page)
        check('back to the showcase crate with its look', s['count'] == 7 and s['theme'] == base and page.inner_text('#brandTitle') == 'BOOMTROPICS' and page.get_attribute('#crateA', 'aria-pressed') == 'true', str(s['theme']))
        page.click('#crateB'); page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000)
        check('and to the dropped crate again, no file picker', st(page)['count'] == 3)
        # ---- survives a reload ----
        page.wait_for_function('window.__deck.state().crate && window.__deck.state().crate.saved', timeout=8000)
        go('/showcase/'); s = st(page)
        check('reload: opens on the showcase, crate remembered', s['mode'] == 'showcase' and s['stash'] == 'Test Crate' and page.inner_text('#crateB').lower() == 'test crate')
        page.click('#crateB'); page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000)
        play_check(page, 'remembered crate plays after a reload', 'See')
        titles = page.evaluate('(() => { const d = window.__deck, out = []; for (let i = 0; i < 3; i++) { d.manual(true); d.pick(i); d.advance(7); out.push(d.state().title); } d.manual(false); return out })()')
        check('names from crate.json, the file name, and tags', titles == ['See', 'a side', 'Tagged Tune'], str(titles))
        # ---- forget ----
        page.click('#crateX'); page.wait_for_function('window.__deck.state().mode === "showcase"', timeout=8000); page.wait_for_timeout(400)
        go('/showcase/'); check('forgotten crate is gone after a reload', st(page)['stash'] is None and page.inner_text('#crateB').lower() == 'mobygratis')
        # ---- dropping onto the page ----
        page.evaluate('''() => {
          const sr = 8000, n = sr * 6, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
          w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
          for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, 8000 * Math.sin(i / 9), true);
          const dt = new DataTransfer(); dt.items.add(new File([buf], 'Dropped_One.wav', { type: 'audio/wav' })); dt.items.add(new File([buf], 'dropped two.wav', { type: 'audio/wav' }));
          window.__dt = dt; window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }''')
        check('dragging files over the page shows the drop target', page.is_visible('#dropzone') and 'stay on this computer' in page.inner_text('#dropzone').lower())
        page.evaluate('() => window.dispatchEvent(new DragEvent("drop", { dataTransfer: window.__dt, bubbles: true, cancelable: true }))')
        page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000); s = st(page)
        check('dropped files become a crate named Your crate', s['count'] == 2 and s['crate']['title'] == 'Your crate' and page.is_hidden('#dropzone'), str(s['crate']))
        page.click('#crateX'); page.wait_for_timeout(400)
        # ---- nothing playable ----
        page.set_input_files('#crateInput', [os.path.join(T, 'a_side.png'), os.path.join(T, 'notes.txt')]); page.wait_for_timeout(800)
        check('no audio: says so and changes nothing', st(page)['mode'] == 'showcase' and 'No audio files' in page.inner_text('#toast'))
        # ---- the listening bar ----
        go('/'); page.click('#sourceBtn')
        check('listening bar offers your own files, no toggle', page.is_visible('#ownFilesBtn') and page.is_hidden('#crates'))
        page.set_input_files('#crateInput', FILES); page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000); page.wait_for_timeout(400); s = st(page)
        check('listening bar plays the crate', s['count'] == 3 and page.inner_text('#sourceName').lower() == 'test crate' and s['theme']['speakers'] is True and not page.is_visible('#panel'))
        page.wait_for_function('window.__deck.state().crate.saved', timeout=8000)
        go('/'); page.wait_for_function('window.__deck.state().mode === "local"', timeout=15000)
        check('listening bar reopens on the crate', st(page)['count'] == 3)
        page.click('#sourceBtn'); page.click('#ownFiles ~ * , #demoBtn') if False else None
        page.evaluate('document.getElementById("demoBtn").click()'); page.wait_for_function('window.__deck.state().mode === "demo"', timeout=8000); s = st(page)
        check('demo crate brings back the plain room and title', s['count'] == 14 and s['theme']['speakers'] is False and page.inner_text('#brandTitle') == 'Needle Drop', page.inner_text('#brandTitle'))
        go('/'); check('and stays on the demo after a reload', st(page)['mode'] == 'demo' and st(page)['stash'] == 'Test Crate')
        errs = [e for e in errors if 'favicon' not in e]
        check('no page errors', not errs and not st(page)['errors'], str(errs + st(page)['errors']))
        check('no em dashes in the new text', '—' not in page.content())
        # ---- phone: the toggle fits ----
        for c in b.contexts: c.close()
        p2, e2 = open_page(b, 390, 844, path='/showcase/', scale=2, touch=True); p2.wait_for_timeout(500)
        box = p2.locator('#crates').bounding_box(); vb = p2.locator('#view').bounding_box()
        bb = p2.locator('#barBtn').bounding_box(); clear = lambda a, c: (not a or not c) or a['y'] + a['height'] <= c['y'] or c['y'] + c['height'] <= a['y'] or a['x'] + a['width'] <= c['x'] or c['x'] + c['width'] <= a['x']
        check('phone: toggle inside the screen, nothing overlapping the view button', box and box['x'] >= 0 and box['x'] + box['width'] <= 390 and clear(box, vb) and clear(bb, vb) and clear(box, bb), f'{box} {vb} {bb}')
        shot(p2, 'crate_phone')
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
