# The tester sign-in prompt on a hosted copy: the checklist, an account that is not on the tester list, and an account without Premium.
import sys, urllib.parse; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS'}
CLIENT = 'a' * 32
SDK = r"""
window.__sp = { listeners: {} };
window.Spotify = { Player: class {
  constructor(o){ o.getOAuthToken(() => {}); }
  addListener(n, f){ window.__sp.listeners[n] = f; return true; }
  connect(){ setTimeout(() => { window.__sp.listeners.ready({ device_id: 'DEV1' }); if (%s) window.__sp.listeners.account_error({ message: 'This functionality is restricted to premium users only' }); }, 30); return Promise.resolve(true); }
  disconnect(){} activateElement(){ return Promise.resolve(); } pause(){ return Promise.resolve(); } resume(){ return Promise.resolve(); } seek(){ return Promise.resolve(); }
}};
window.onSpotifyWebPlaybackSDKReady();
"""
def make(listed, premium, hosted=True):
    seen = {'auth': None}
    def handler(route, req):
        pu = urllib.parse.urlparse(req.url)
        if req.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
        if pu.netloc == 'sdk.scdn.co': return route.fulfill(status=200, content_type='application/javascript', body=SDK % ('false' if premium else 'true'))
        if pu.netloc == 'accounts.spotify.com' and pu.path == '/authorize':
            q = urllib.parse.parse_qs(pu.query); seen['auth'] = q
            return route.fulfill(status=302, headers={'Location': q['redirect_uri'][0] + '?code=TESTCODE&state=' + q['state'][0]})
        if pu.netloc == 'accounts.spotify.com':
            return route.fulfill(status=200, headers=CORS, content_type='application/json', body=json.dumps({'access_token': 'A', 'refresh_token': 'R', 'expires_in': 3600, 'token_type': 'Bearer'}))
        if pu.netloc == 'api.spotify.com':
            if not listed:   # what Spotify answers for an account that is not on a development-mode app's list
                return route.fulfill(status=403, headers=CORS, content_type='text/plain', body='Check settings on developer.spotify.com/dashboard, the user may not be registered.')
            return route.fulfill(status=200, headers=CORS, content_type='application/json', body=json.dumps({'items': [{'id': 'pl1', 'name': 'Sunday Sides', 'items': {'total': 5}}], 'next': None}))
        return route.continue_()
    return handler, seen
def open_with(b, handler, w=1280, h=800, port=PORT):
    for c in b.contexts: c.close()   # software rendering: one live page at a time
    ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.route('**/*', handler); page = ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{port}/'); page.wait_for_function('window.__deck && window.__deck.state().count > 0', timeout=20000)
    page.evaluate('window.__deck.ao(false)'); page.wait_for_timeout(400)
    return page, errs

# a hosted copy: the same build with a Client ID on the page (the site build bakes it into the script instead)
import shutil, rangeserver
HOSTED = '/tmp/gate-hosted'; shutil.rmtree(HOSTED, ignore_errors=True)
shutil.copytree(os.path.join(ROOT, 'dist'), HOSTED, ignore=shutil.ignore_patterns('showcase', 'needle-drop.html'))
html = open(os.path.join(HOSTED, 'index.html'), encoding='utf-8').read(); assert '<html lang="en">' in html
open(os.path.join(HOSTED, 'index.html'), 'w', encoding='utf-8').write(html.replace('<html lang="en">', f'<html lang="en" data-client="{CLIENT}">'))
srv = rangeserver.start(HOSTED, PORT); plain = rangeserver.start(os.path.join(ROOT, 'dist'), PORT + 1)
try:
    with sync_playwright() as pw:
        b = launch(pw)
        # 1. a hosted copy opens on the checklist
        h, seen = make(listed=False, premium=True); page, errs = open_with(b, h)
        check('hosted copy opens the prompt', page.is_visible('#panel') and page.is_visible('#gate') and page.is_visible('#gateConnect'))
        items = page.locator('#gate ul.need li').all_inner_texts()
        check('four requirements, Premium first', len(items) == 4 and items[0].startswith('Spotify Premium') and 'tester list' in items[1] and 'five' in items[1] and 'desktop' in items[2].lower() and 'own or collaborate' in items[3], str(items))
        check('build-your-own steps folded away', not page.is_visible('#clientId') and page.is_hidden('#gateNote'))
        check('no em dashes in the prompt', '—' not in page.inner_text('#panel'))
        shot(page, 'gate_prompt')
        # 2. signed in but not on the tester list
        page.click('#gateConnect'); page.wait_for_function('!document.getElementById("gateNote").hidden', timeout=15000)
        check('sign-in used the built-in Client ID', seen['auth'] and seen['auth']['client_id'] == [CLIENT] and seen['auth']['code_challenge_method'] == ['S256'])
        note = page.inner_text('#gateNote')
        check('not on the list: says so and what to do', 'tester list' in note and 'email on your Spotify account' in note and page.is_visible('#gate') and page.is_visible('#panel'), note)
        check('demo crate still on the wall', st(page)['mode'] == 'demo' and st(page)['count'] == 14)
        shot(page, 'gate_not_listed')
        check('no page errors (not listed)', not errs and not st(page)['errors'], str(errs + st(page)['errors']))
        page.click('#gateDemo'); check('demo button closes the prompt', not page.is_visible('#panel'))
        # 3. on the list, no Premium
        h, seen = make(listed=True, premium=False); page, errs = open_with(b, h)
        page.click('#gateConnect'); page.wait_for_function('!document.getElementById("listsNote").hidden', timeout=15000)
        note = page.inner_text('#listsNote')
        check('no Premium: says so, playlists still listed', 'Premium' in note and 'mobile-only' in note and page.is_visible('#panelLists') and 'Sunday Sides' in page.inner_text('#lists'), note)
        shot(page, 'gate_no_premium')
        check('no page errors (no Premium)', not errs and not st(page)['errors'], str(errs + st(page)['errors']))
        # 4. on the list with Premium: no warnings
        h, seen = make(listed=True, premium=True); page, errs = open_with(b, h)
        page.click('#gateConnect'); page.wait_for_selector('#panelLists', state='visible', timeout=15000); page.wait_for_timeout(500)
        check('listed with Premium: playlists, no warnings', page.is_hidden('#listsNote') and 'Sunday Sides' in page.inner_text('#lists') and not errs)
        # 5. a copy without a built-in Client ID shows the build-your-own steps and no tester checklist
        h, seen = make(listed=True, premium=True, hosted=False); page, errs = open_with(b, h, port=PORT + 1)
        page.click('#sourceBtn')
        check('no built-in Client ID: setup steps open, no checklist', page.is_hidden('#gate') and page.is_visible('#clientId') and page.is_visible('#connectBtn'))
        h, seen = make(listed=False, premium=True, hosted=False); page, errs = open_with(b, h, port=PORT + 1)
        page.click('#sourceBtn'); page.fill('#clientId', CLIENT); page.click('#connectBtn'); page.wait_for_function('document.getElementById("panelStatus").textContent.length > 20', timeout=15000)
        check('own app, account not added: points at User Management', 'User Management' in page.inner_text('#panelStatus') and page.is_visible('#clientId'), page.inner_text('#panelStatus'))
        # 6. the prompt on a phone
        h, seen = make(listed=False, premium=True); p2, e2 = open_with(b, h, 390, 844)
        box = p2.locator('#panel').bounding_box(); btn = p2.locator('#gateConnect').bounding_box()
        check('phone: prompt fits the width and the button is reachable', box['x'] >= 0 and box['x'] + box['width'] <= 390 and btn is not None, str(box))
        shot(p2, 'gate_phone')
        b.close()
finally:
    srv.shutdown(); plain.shutdown()
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
