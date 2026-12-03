# Screenshots of the BOOMTROPICS showcase for a visual check.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        page, errors = open_page(b, 1440, 900, path='/showcase/', ao=True); page.wait_for_timeout(1500)
        page.evaluate('window.__deck.manual(true); window.__deck.advance(0.5)')
        shot(page, 'boom_wall')
        page.evaluate('window.__deck.view(1); window.__deck.advance(2.5)'); shot(page, 'boom_empty'); page.evaluate('window.__deck.view(0); window.__deck.advance(2.5)')
        page.evaluate('window.__deck.inspect(4); window.__deck.advance(2.5)'); shot(page, 'boom_hand')
        page.evaluate('window.__deck.flip(); window.__deck.advance(1.5)'); shot(page, 'boom_back')
        page.evaluate('window.__deck.toStand(); window.__deck.advance(3)'); shot(page, 'boom_stand')
        page.evaluate('window.__deck.place(); window.__deck.advance(0.75)'); shot(page, 'boom_air')
        page.evaluate('window.__deck.advance(2); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.3); window.__deck.advance(1.5)')
        shot(page, 'boom_play')
        page.evaluate('window.__deck.view(1); window.__deck.advance(2)'); shot(page, 'boom_deck')
        page.evaluate('window.__deck.setLounge(true); window.__deck.advance(3)'); shot(page, 'boom_lounge')
        print(st(page)['theme'], st(page)['title'], st(page)['errors'], errors)
        p2, e2 = open_page(b, 390, 844, path='/showcase/', scale=2, touch=True, ao=True); p2.wait_for_timeout(1200)
        p2.evaluate('window.__deck.manual(true); window.__deck.advance(0.5)'); shot(p2, 'boom_phone')
        p2.evaluate('window.__deck.pick(2); window.__deck.advance(3); window.__deck.place(); window.__deck.advance(2); window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.1); window.__deck.advance(1.5)'); shot(p2, 'boom_phone_play')
        print(e2, st(p2)['errors'])
        b.close()
finally:
    srv.shutdown()
