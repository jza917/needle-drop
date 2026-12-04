# A mobygratis record held in the hand shows its own vinyl colour, also while another record sits on the platter.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1440, 900, path='/showcase/', ao=True); page.wait_for_timeout(800)
        page.evaluate('window.__deck.manual(true); window.__deck.inspect(0); window.__deck.advance(2.5)'); shot(page, 'hand_boom'); print('boom', page.evaluate('window.__deck.vinylNow()'))
        page.evaluate('window.__deck.putBack(); window.__deck.advance(2); window.__deck.manual(false)')
        page.click('#crateB'); page.wait_for_function('window.__deck.state().count === 10', timeout=30000); page.wait_for_timeout(2500)
        page.evaluate('window.__deck.manual(true); window.__deck.inspect(8); window.__deck.advance(2.5)'); shot(page, 'hand_teal'); print('teal', page.evaluate('window.__deck.vinylNow()'))
        page.evaluate('window.__deck.putBack(); window.__deck.advance(2); window.__deck.pick(4); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(2); window.__deck.view(0); window.__deck.advance(2); window.__deck.inspect(0); window.__deck.advance(2.5)')
        shot(page, 'hand_blue_over_yellow'); print('blue over yellow', page.evaluate('window.__deck.vinylNow()'))
        print('errors', errors, st(page)['errors'])
        b.close()
finally:
    srv.shutdown()
