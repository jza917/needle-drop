import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra)
    ok = ok and bool(cond)

def adv(page, sec): page.evaluate(f'window.__deck.advance({sec})')
def adv_watch(page, sec):
    # advance in small steps and report whether anything ever passed through the stand's board
    return page.evaluate(f'window.__deck.watchClips({sec})')
def pos(page, what, arg=None):
    return page.evaluate('([w,a]) => window.__deck.screen(w,a)', [what, arg])
def click(page, p):
    page.mouse.move(p['x'], p['y']); page.mouse.down(); page.mouse.up()
def dragto(page, a, b, steps=12, settle=0.05):
    page.mouse.move(a['x'], a['y']); page.mouse.down()
    for i in range(1, steps + 1):
        page.mouse.move(a['x'] + (b['x'] - a['x']) * i / steps, a['y'] + (b['y'] - a['y']) * i / steps)
        adv(page, settle)
    adv(page, 0.3)

def run(w, h, tag, scale=1):
    with sync_playwright() as pw:
        b = launch(pw)
        page, errors = open_page(b, w, h, scale=scale)
        page.wait_for_timeout(1200)
        page.evaluate('window.__deck.manual(true)')
        adv(page, 0.5)
        s = st(page)
        check(tag + ' boot', s['count'] == 14 and s['out'] == -1)
        page.evaluate('window.__deck.watch(true)')

        # 1 pick with a real click
        click(page, pos(page, 'sleeve', 4)); adv(page, 1.2)
        s = st(page)
        check(tag + ' sleeve comes to hand', s['inHand'] == 4 and s['out'] == -1 and not s['busy'] and page.is_visible('#toStandBtn'))
        shot(page, f'{tag}_01a_in_hand')
        click(page, pos(page, 'hand')); adv(page, 1.0)
        check(tag + ' flip to the back', st(page)['flipped'] and 'front' in st(page)['hint'], st(page)['hint'])
        shot(page, f'{tag}_01b_back_cover')
        page.click('#toStandBtn')
        clipped = adv_watch(page, 2.5)
        s = st(page)
        check(tag + ' nothing passes through the stand board on the way in', not clipped)
        check(tag + ' to the stand', s['out'] == 4 and s['inHand'] == -1 and s['recState'] == 'sleeve' and not s['busy'], s['title'])
        check(tag + ' stand shows the playlist name', s['board'] == 'Demo crate')
        check(tag + ' audio context running', s['audio'] == 'running', s['audio'])
        adv(page, 2.0); shot(page, f'{tag}_02_on_stand')

        # 2 drag the record to the platter
        dragto(page, pos(page, 'record'), pos(page, 'platter'))
        shot(page, f'{tag}_03_dragging')
        page.mouse.up(); adv(page, 1.8)
        s = st(page)
        check(tag + ' place by drag', s['recState'] == 'platter' and not s['busy'], s['recState'])
        shot(page, f'{tag}_04_on_platter')

        # 3 start lever
        click(page, pos(page, 'lever')); adv(page, 1.6)
        s = st(page)
        check(tag + ' motor up to speed', s['motorOn'] and s['speed'] == 1)

        # wait for the demo record to finish rendering
        page.wait_for_function('window.__deck.state().ready', timeout=30000)

        # 4 drag the tonearm to 30% and let go
        hd = pos(page, 'head'); sty = pos(page, 'stylus'); tgt = pos(page, 'groove', 0.3)
        vx, vy = tgt['x'] - sty['x'], tgt['y'] - sty['y']
        dragto(page, hd, {'x': hd['x'] + vx, 'y': hd['y'] + vy}, steps=16)
        # then correct by eye, the way a person watches the landing ring
        t = 1.0
        for _ in range(10):
            s = st(page); f = (s['armPhi'] - s['PHI_OUT']) / (s['PHI_IN'] - s['PHI_OUT'])
            if abs(f - 0.3) < 0.015: break
            t -= (f - 0.3) * 0.25
            page.mouse.move(hd['x'] + vx * t, hd['y'] + vy * t); adv(page, 0.1)
        s = st(page); hint = s['hint']
        shot(page, f'{tag}_05_arm_over')
        page.mouse.up(); adv(page, 0.6)
        s = st(page)
        f = (s['armPhi'] - s['PHI_OUT']) / (s['PHI_IN'] - s['PHI_OUT'])
        check(tag + ' needle down', s['needleDown'] and s['armState'] == 'down', f'frac={f:.2f} hint="{hint}"')
        check(tag + ' drop position near 30%', abs(s['pos'] / s['dur'] - 0.3) < 0.03, f"pos={s['pos']} dur={s['dur']}")
        p0 = s['pos']
        adv(page, 5.0)
        s = st(page)
        check(tag + ' playing advances', abs((s['pos'] - p0) - 5.0) < 0.2 and s['source'], f"{p0}->{s['pos']}")
        shot(page, f'{tag}_06_playing')
        click(page, pos(page, 'lamp')); adv(page, 2.5)
        s = st(page)
        check(tag + ' lounge on from the lamp', s['lounge'] and s['loungeAmt'] > 0.95 and page.get_attribute('#loungeBtn', 'aria-pressed') == 'true')
        shot(page, f'{tag}_06b_lounge')
        page.click('#loungeBtn'); adv(page, 2.5)
        check(tag + ' lounge off from the button', not st(page)['lounge'] and st(page)['loungeAmt'] < 0.05)

        # stop lever: spins down, audio source released, position holds
        click(page, pos(page, 'lever')); adv(page, 3.0)
        s = st(page); p1 = s['pos']
        check(tag + ' stop lever', s['speed'] == 0 and not s['source'] and s['needleDown'])
        adv(page, 1.0)
        check(tag + ' position holds while stopped', st(page)['pos'] == p1)
        click(page, pos(page, 'lever')); adv(page, 2.0)
        s = st(page)
        check(tag + ' restart resumes', s['source'] and s['pos'] > p1)

        # lift the arm back to rest by dragging
        dragto(page, pos(page, 'head'), pos(page, 'groove', -1.6), steps=16)
        page.mouse.up(); adv(page, 2.0)
        s = st(page)
        check(tag + ' arm back to rest', s['armState'] == 'rest' and not s['needleDown'] and not s['source'], s['armState'])

        # run to the end of the side
        page.evaluate('window.__deck.dropAt(0.97)'); adv(page, 1.5)
        s = st(page)
        check(tag + ' dropAt', s['needleDown'], f"pos={s['pos']}")
        adv(page, s['dur'] * 0.03 + 1.0)
        s = st(page)
        check(tag + ' side ends', s['ended'] and s['hint'] == 'Side finished', s['hint'])
        adv(page, 7.0)
        s = st(page)
        check(tag + ' auto return', s['armState'] == 'rest' and not s['needleDown'])

        # pick another record while one is on the platter
        page.evaluate('window.__deck.view(0)'); adv(page, 2.5)
        click(page, pos(page, 'sleeve', 1)); adv(page, 1.2)
        page.click('#toStandBtn'); clipped = adv_watch(page, 6.0)
        s = st(page)
        check(tag + ' swap: nothing passes through the board', not clipped)
        check(tag + ' swap records', s['out'] == 1 and s['recState'] == 'sleeve' and not s['busy'], s['title'])
        home = page.evaluate('(() => { const p = window.__deck.screen("sleeve", 4); return p; })()')
        check(tag + ' old sleeve back on wall', home is not None)

        # click the record (no drag) to place, then click it again to take it off
        click(page, pos(page, 'record')); adv(page, 1.8)
        check(tag + ' click to place', st(page)['recState'] == 'platter')
        # carry the disc off the platter toward its sleeve: it should stand up and snap to the mouth of the sleeve
        dragto(page, pos(page, 'record'), pos(page, 'peek'), steps=18); adv(page, 1.2)
        s = st(page)
        check(tag + ' disc snaps to the sleeve', s['snap'] > 0.95 and s['recHome'] < 0.2 and 'sleeve' in s['hint'], f"snap={s['snap']} dist={s['recHome']}")
        shot(page, f'{tag}_06c_snap')
        check(tag + ' snapped disc is clear of the board', not page.evaluate('window.__deck.clips()'))
        page.mouse.up(); adv(page, 1.0)
        check(tag + ' released into the sleeve', st(page)['recState'] == 'sleeve' and not st(page)['busy'])
        click(page, pos(page, 'record')); adv(page, 1.8)
        click(page, pos(page, 'record')); adv(page, 1.8)
        check(tag + ' click to place and take off', st(page)['recState'] == 'sleeve')

        # put away by clicking the sleeve on the stand
        click(page, pos(page, 'held')); clipped = adv_watch(page, 4.0)
        check(tag + ' put away: nothing passes through the board', not clipped)
        s = st(page)
        check(tag + ' put away', s['out'] == -1 and s['recState'] == 'none' and s['focus'] < 0.05, f"focus={s['focus']}")
        shot(page, f'{tag}_07_back_to_wall')
        click(page, pos(page, 'sleeve', 2)); adv(page, 1.2)
        page.click('#putBackBtn'); adv(page, 1.2)
        s = st(page)
        check(tag + ' back on the shelf from the hand', s['inHand'] == -1 and s['out'] == -1 and not s['busy'])

        # scroll the wall by dragging and with the keyboard
        sc0 = st(page)['scroll']
        a = pos(page, 'wall', 0); bq = {'x': a['x'] - w * 0.4, 'y': a['y']}
        dragto(page, a, bq); page.mouse.up(); adv(page, 1.5)
        sc1 = st(page)['scroll']
        check(tag + ' drag scroll', sc1 > sc0 + 1 or st(page)['rows'] > 2 and sc1 >= sc0, f'{sc0}->{sc1}')
        check(tag + ' drag did not pick', st(page)['out'] == -1)
        page.keyboard.press('ArrowLeft'); adv(page, 1.0)
        shot(page, f'{tag}_08_scrolled')

        check(tag + ' whole run: disc never cut through its cover, nothing through the board', not page.evaluate('window.__deck.watch()'))
        s = st(page)
        errs = [e for e in errors if '404' not in e] + s['errors']
        check(tag + ' no page errors', not errs, str(errs))
        b.close()

srv = serve()
try:
    run(1440, 900, 'desk')
    run(390, 844, 'phone', scale=2)
finally:
    srv.terminate()
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
