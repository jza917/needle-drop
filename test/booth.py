# Speakers: on the counter in the shelf room (the showcase) and on stands in the booth room. Cones follow the music,
# the view sits back while a record plays on a wide screen, and the Spotify bar has no speakers.
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
def fresh(b, w, h, path):
    for c in b.contexts: c.close()
    page, errors = open_page(b, w, h, path=path); page.wait_for_timeout(800)
    return page, errors
try:
    with sync_playwright() as pw:
        b = launch(pw, proxy=False)
        # 16:9: the showcase is the shelf room with speakers on the counter
        page, errors = fresh(b, 1600, 900, '/showcase/')
        s = st(page)
        check('showcase: shelf room, speakers on the counter', s['theme']['room'] == 'shelf' and s['theme']['speakers'] is True and s['count'] == 7, str(s['theme']))
        check('quiet before a record plays', s['levels']['l'] == 0 and s['levels']['bass'] == 0 and s['listen'] == 0, str(s['levels']))
        page.mouse.click(800, 120)                      # a real press, as a visitor would make, starts the audio graph
        page.evaluate('window.__deck.manual(true); window.__deck.pick(1); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=20000)
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(1.5)')
        page.wait_for_timeout(2500); page.evaluate('window.__deck.advance(0.3)'); a = st(page)
        page.wait_for_timeout(700); page.evaluate('window.__deck.advance(0.3)'); c = st(page)
        check('file runs through the audio graph and still plays', a['tapped'] and a['levels']['real'] and 0.4 < c['pos'] - a['pos'] < 2.5 and not c['engineError'], f"tapped={a['tapped']} pos {a['pos']}->{c['pos']} err={c['engineError']}")
        check('meters and cones follow the music', a['levels']['l'] > 0.05 and a['levels']['r'] > 0.05 and (a['levels']['bass'] > 0.02 or c['levels']['bass'] > 0.02), str(a['levels']) + str(c['levels']))
        page.evaluate('window.__deck.advance(6)'); s = st(page)
        check('view sits back while the record plays', s['listen'] > 0.95 and s['focus'] > 0.9, str(s['listen']))
        shot(page, 'booth_listen')
        page.mouse.move(800, 500); page.mouse.down(); page.mouse.up(); page.evaluate('window.__deck.advance(1.0)'); s = st(page)
        check('a press brings the view back in', s['listen'] < 0.1, str(s['listen']))
        page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(4)'); page.wait_for_timeout(300); page.evaluate('window.__deck.advance(1.5)'); s = st(page)
        check('needle up: meters fall silent, view stays close', s['levels']['l'] < 0.03 and s['listen'] < 0.05, str(s['levels']))
        check('no errors with speakers on the counter', not errors and not st(page)['errors'], str(errors + st(page)['errors']))
        # 4:3: same room, no sit-back view
        page, errors = fresh(b, 1024, 768, '/showcase/')
        page.evaluate('window.__deck.manual(true); window.__deck.pick(1); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=20000)
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(8)'); s = st(page)
        check('narrower window keeps the close view', s['listen'] == 0 and s['needleDown'], str(s['listen']))
        # the Spotify bar keeps the shelf room, and the design panel can switch rooms
        page, errors = fresh(b, 1280, 800, '/')
        check('listening bar: shelf room, no speakers', st(page)['theme']['room'] == 'shelf' and st(page)['theme']['speakers'] is False)
        page, errors = fresh(b, 1600, 900, '/showcase/?design')
        page.uncheck('#dSpk'); page.wait_for_timeout(300); s = st(page)
        check('design panel turns the speakers off', s['theme']['speakers'] is False and '"speakers":false' in page.inner_text('#dOut'))
        page.evaluate('window.__deck.manual(true); window.__deck.pick(1); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
        page.wait_for_function('window.__deck.state().ready', timeout=20000)
        page.evaluate('window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt(0.5); window.__deck.advance(8)')
        check('no speakers: the view stays close', st(page)['listen'] == 0 and st(page)['needleDown'])
        page.select_option('#dRoom', 'booth'); page.evaluate('window.__deck.advance(8)'); s = st(page)
        check('booth room still works from the design panel', s['theme']['room'] == 'booth' and s['listen'] > 0.95 and '"room":"booth"' in page.inner_text('#dOut') and not s['errors'] and not errors, str(s['listen']) + str(errors))
        shot(page, 'booth_room')
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
