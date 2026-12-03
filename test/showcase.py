# Artist showcase: settings file, theme, the artist's own audio file and cover, Spotify bar button, design panel.
import sys, shutil, wave, struct, math, base64; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
D = os.path.join(ROOT, 'dist', 'showcase-test')
shutil.rmtree(D, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, 'dist', 'showcase'), D, ignore=shutil.ignore_patterns('media'))   # the page without the real media
os.makedirs(os.path.join(D, 'media'), exist_ok=True)
with wave.open(os.path.join(D, 'media', 'one.wav'), 'w') as w:      # 24 s test tone
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(22050)
    w.writeframes(b''.join(struct.pack('<h', int(9000 * math.sin(i * 2 * math.pi * (220 + 2 * (i // 22050)) / 22050))) for i in range(22050 * 24)))
open(os.path.join(D, 'media', 'one.png'), 'wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg=='))
json.dump({'title': 'Test Artist', 'subtitle': 'Side project', 'spotifyBarUrl': 'https://example.com/bar/',
           'theme': {'deck': '#7a1f2b', 'vinyl': '#1d4fd8', 'counter': 'marble'},
           'tracks': [{'title': 'First Song', 'artist': 'Test Artist', 'album': 'Debut', 'audio': 'media/one.wav', 'cover': 'media/one.png'},
                      {'title': 'No File Yet', 'album': 'Debut'}]}, open(os.path.join(D, 'showcase.json'), 'w'))
import rangeserver
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1440, 900, path='/showcase-test/?design', ao=True); page.wait_for_timeout(700)
        s = st(page)
        check('showcase loads its tracks', s['count'] == 2 and s['showcase'] == 'Test Artist' and s['board'] == 'Test Artist', str(s['count']))
        check('theme applied', s['theme'] == {'deck': '#7a1f2b', 'vinyl': '#1d4fd8', 'translucent': False, 'mat': 'stock', 'counter': 'marble', 'room': 'shelf', 'speakers': False, 'wall': 'plaster', 'shelf': 'stock'}, str(s['theme']))
        check('title and subtitle shown', page.inner_text('#brandTitle') == 'Test Artist' and page.inner_text('#brandSub').lower() == 'side project')
        check('Spotify bar button replaces the source button', page.is_visible('#barBtn') and page.is_hidden('#sourceBtn') and page.get_attribute('#barBtn', 'href') == 'https://example.com/bar/' and 'spotify listening bar' in page.inner_text('#barBtn').lower())
        check('design panel shows current settings', page.is_visible('#design') and '"counter":"marble"' in page.inner_text('#dOut'))
        page.select_option('#dCounter', 'oak'); check('design panel changes the counter live', st(page)['theme']['counter'] == 'oak' and '"counter":"oak"' in page.inner_text('#dOut'))
        page.select_option('#dCounter', 'blackgranite'); check('black granite counter', st(page)['theme']['counter'] == 'blackgranite' and '"counter":"blackgranite"' in page.inner_text('#dOut'))
        page.select_option('#dWall', 'concrete'); page.select_option('#dShelf', 'walnut'); lk = page.evaluate('window.__deck.look()')
        check('design panel: concrete wall and walnut shelves', st(page)['theme']['wall'] == 'concrete' and st(page)['theme']['shelf'] == 'walnut' and '"wall":"concrete"' in page.inner_text('#dOut') and '"shelf":"walnut"' in page.inner_text('#dOut') and lk['wall'] != lk['wall0'] and lk['shelf'] != lk['shelf0'], str(lk))
        page.select_option('#dWall', 'plaster'); page.select_option('#dShelf', 'stock'); lk = page.evaluate('window.__deck.look()')
        check('and back to the stock wall and shelves', lk['wall'] == lk['wall0'] and lk['shelf'] == lk['shelf0'])
        page.select_option('#dCounter', 'blackmarble'); check('black marble counter', st(page)['theme']['counter'] == 'blackmarble')
        page.check('#dClear'); check('translucent vinyl toggle', st(page)['theme']['translucent'] is True and '"translucent":true' in page.inner_text('#dOut'))
        page.uncheck('#dClear'); page.select_option('#dCounter', 'marble')
        shot(page, 'showcase_wall')
        page.evaluate('window.__deck.manual(true); window.__deck.pick(0); window.__deck.advance(3); window.__deck.place(); window.__deck.advance(1.8)')
        s = st(page); check('record with a file uses the file engine', s['engine'] == 'file' and s['recState'] == 'platter', s['engine'])
        page.wait_for_function('window.__deck.state().ready', timeout=15000)
        check('length read from the file', abs(st(page)['dur'] - 24) < 0.5, str(st(page)['dur']))
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(1.5)')
        # the file itself plays in real time; under software rendering the audio clock can take a few seconds to get going
        for _ in range(24):
            page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)'); s = st(page)
            if s['pos'] > 13.5: break
        check('needle drop seeks the file and it plays on', 13.5 < s['pos'] < 22 and s['needleDown'], f"pos={s['pos']} err={s['engineError']}")
        shot(page, 'showcase_deck')
        page.evaluate('window.__deck.setMotor(false); window.__deck.advance(3)'); p1 = st(page)['pos']
        page.wait_for_timeout(900); page.evaluate('window.__deck.advance(0.1)')
        check('stop button halts the file', abs(st(page)['pos'] - p1) < 0.01 and st(page)['speed'] == 0, f"{p1}->{st(page)['pos']}")
        page.evaluate('window.__deck.pick(1); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        s = st(page); check('record without a file falls back to the synth placeholder', s['engine'] == 'demo' and s['title'] == 'No File Yet' and s['recState'] == 'platter', s['engine'])
        errs = [e for e in errors if '404' not in e] + st(page)['errors']
        check('no page errors', not errs, str(errs))
        # a showcase with no tracks yet shows the demo crate under the showcase frame
        json.dump({'title': 'Artist Name', 'tracks': []}, open(os.path.join(D, 'showcase.json'), 'w'))
        page2, e2 = open_page(b, 1280, 800, path='/showcase-test/'); s = st(page2)
        check('empty showcase shows placeholder records', s['count'] == 14 and s['showcase'] == 'Artist Name' and page2.is_hidden('#design') and not e2, str(e2))
        b.close()
finally:
    srv.shutdown(); shutil.rmtree(D, ignore_errors=True)
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
