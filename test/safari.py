# Safari and iPhone browsers only start sound from inside a tap, click or key press. Chrome is made to behave
# that way here (play() refused unless a gesture is in progress or that player was started by one before).
# Usage: safari.py [base url]   (default: the local build)
import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
import rangeserver
BASE = sys.argv[1] if len(sys.argv) > 1 else f'http://127.0.0.1:{PORT}/showcase/'
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
RULE = '''(() => { const P = HTMLMediaElement.prototype, play = P.play; let inGesture = false;
  // a gesture is a real (trusted) input event, and only for as long as its handlers are running
  for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown']) {
    window.addEventListener(ev, (e) => { if (e.isTrusted) { inGesture = true; setTimeout(() => { inGesture = false; }, 0); } }, true);
  }
  P.play = function () {
    if (inGesture) this.__ok = true;
    if (!this.__ok && !this.muted) return Promise.reject(new DOMException('play() can only be initiated by a user gesture.', 'NotAllowedError'));
    return play.call(this);
  }; })();'''
ARGS2 = [a for a in ARGS if 'autoplay' not in a]
def fresh(b):
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, ignore_https_errors=True); ctx.add_init_script(RULE); page = ctx.new_page(); errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e))); page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(BASE); page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=40000)
    page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(800)
    return ctx, page, errors
def spin(page, i, at=0.3):
    page.evaluate(f'window.__deck.manual(true); window.__deck.pick({i}); window.__deck.advance(7); window.__deck.place(); window.__deck.advance(1.8)')
    page.wait_for_function('window.__deck.state().ready', timeout=30000)
    page.evaluate(f'window.__deck.setMotor(true); window.__deck.advance(1.6); window.__deck.dropAt({at}); window.__deck.advance(1.5)')
def moved(page, sec=3.0):
    a = st(page)['pos']
    for _ in range(int(sec * 2)):
        page.wait_for_timeout(500); page.evaluate('window.__deck.advance(0.1)')
    return st(page)['pos'] - a
def stop(page): page.evaluate('window.__deck.lift(); window.__deck.setMotor(false); window.__deck.advance(3)')
srv = rangeserver.start(os.path.join(ROOT, 'dist'), PORT)
try:
    with sync_playwright() as pw:
        kw = dict(executable_path='/usr/bin/google-chrome', args=ARGS2, headless=True)
        px = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
        if px and not BASE.startswith('http://127.'): kw['proxy'] = {'server': px}
        b = pw.chromium.launch(**kw)
        # 1. a visitor who has clicked something, as every visitor has before a record can reach the platter
        ctx, page, errors = fresh(b)
        page.mouse.click(420, 22); page.wait_for_timeout(1500)      # one click, long over by the time the needle drops
        spin(page, 3); d = moved(page); s = st(page)
        check('after one click, the needle starts the music on its own', d > 1.5 and not s.get('blocked') and not s['engineError'], f"moved={d:.2f} blocked={s.get('blocked')} unlocked={s.get('unlocked')} err={s['engineError']}")
        stop(page); spin(page, 1); d = moved(page); s = st(page)
        check('the next record plays too, no new click needed', d > 1.5 and not s.get('blocked') and not s['engineError'], f"moved={d:.2f} err={s['engineError']}")
        stop(page)
        if page.is_visible('#crateB') and st(page).get('guest'):
            page.evaluate('window.__deck.putAway && window.__deck.putAway(); window.__deck.advance(6); window.__deck.manual(false); document.getElementById("crateB").click()')
            page.wait_for_function('window.__deck.state().count === 10', timeout=20000); page.wait_for_timeout(1500)
            spin(page, 3); d = moved(page); s = st(page)
            check('a mobygratis record plays as well', d > 1.5 and s['title'] == 'char an g' and not s.get('blocked') and not s['engineError'], f"moved={d:.2f} err={s['engineError']}")
        check('no page errors', not [e for e in errors if 'NotAllowed' not in e] and not st(page)['errors'], str(errors[:4]))
        ctx.close()
        # 2. the worst case: sound asked for with no gesture at all. The page must say so, and one tap must fix it.
        ctx, page, errors = fresh(b)
        spin(page, 3); d = moved(page, 2); s = st(page)
        check('with no gesture the browser refuses, and the page says what to do', d < 0.2 and s.get('blocked') is True and 'tap or click anywhere' in page.inner_text('#hint').lower(), f"moved={d:.2f} blocked={s.get('blocked')} hint={page.inner_text('#hint')!r} err={s['engineError']}")
        page.mouse.click(420, 22); d = moved(page); s = st(page)
        check('one click anywhere starts the music', d > 1.5 and not s.get('blocked') and 'holding the sound' not in page.inner_text('#hint').lower(), f"moved={d:.2f} blocked={s.get('blocked')} hint={page.inner_text('#hint')!r}")
        b.close()
finally:
    srv.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
