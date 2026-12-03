# Screenshots of the hosted mobygratis crate: black granite counter, light concrete wall, walnut shelves.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1600, 900, path='/showcase/'); page.wait_for_timeout(600)
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=30000); page.wait_for_timeout(3000)
        page.evaluate('window.__deck.ao(true); window.__deck.manual(true); window.__deck.view(0); window.__deck.advance(3)'); shot(page, 'gratis_look_wall')
        page.evaluate('window.__deck.pick(4); window.__deck.advance(8)'); shot(page, 'gratis_look_deck')
        print('errors', errors, st(page)['errors'], st(page)['side'])
        b.close()
finally:
    srv.shutdown()
