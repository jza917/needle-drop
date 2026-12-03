# Screenshots of the mobygratis look: black granite counter, light concrete wall, walnut shelves.
import sys, wave, struct, math, shutil, glob; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
SRC = os.path.join(ROOT, 'crates', 'mobygratis'); T = '/tmp/gratis-shots'; shutil.rmtree(T, ignore_errors=True); shutil.copytree(SRC, T)
cfg = json.load(open(os.path.join(T, 'crate.json')))
for i, t in enumerate(cfg['tracks']):
    w = wave.open(os.path.join(T, t['title'] + '.wav'), 'w'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
    w.writeframes(b''.join(struct.pack('<h', int(8000 * math.sin(i + j / (6 + i)))) for j in range(8000 * 6))); w.close()
FILES = sorted(glob.glob(os.path.join(T, '*')))
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1600, 900, path='/showcase/'); page.wait_for_timeout(600)
        shot(page, 'gratis_before')
        page.set_input_files('#crateInput', FILES)
        page.wait_for_function('window.__deck.state().mode === "local"', timeout=60000); page.wait_for_timeout(1500)
        page.evaluate('window.__deck.ao(true); window.__deck.manual(true); window.__deck.view(0); window.__deck.advance(3)'); shot(page, 'gratis_look_wall')
        page.evaluate('window.__deck.pick(4); window.__deck.advance(8)'); shot(page, 'gratis_look_deck')
        print('errors', errors, st(page)['errors'], st(page)['theme'])
        b.close()
finally:
    srv.shutdown()
