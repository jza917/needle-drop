# Exercises Spotify mode end to end against stubbed Spotify endpoints and a fake Web Playback SDK.
import sys, base64, urllib.parse; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
ok = True
def check(name, cond, extra=''):
    global ok
    print(('PASS ' if cond else 'FAIL ') + name, extra)
    ok = ok and bool(cond)

PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==')
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS'}
FAKE_SDK = r"""
window.__sp = { calls: [], listeners: {} };
window.Spotify = { Player: class {
  constructor(o){ this.o = o; window.__sp.player = this; window.__sp.name = o.name; o.getOAuthToken(t => { window.__sp.token = t; }); }
  addListener(n, f){ window.__sp.listeners[n] = f; return true; }
  connect(){ setTimeout(() => window.__sp.listeners.ready({ device_id: 'DEV1' }), 30); return Promise.resolve(true); }
  disconnect(){ window.__sp.calls.push(['disconnect']); }
  activateElement(){ window.__sp.calls.push(['activate']); return Promise.resolve(); }
  pause(){ window.__sp.calls.push(['pause']); return Promise.resolve(); }
  resume(){ window.__sp.calls.push(['resume']); return Promise.resolve(); }
  seek(ms){ window.__sp.calls.push(['seek', ms]); return Promise.resolve(); }
}};
window.onSpotifyWebPlaybackSDKReady();
"""
def track(i, dur=200000, key='item'):
    return {key: {'type': 'track', 'id': f't{i}', 'uri': f'spotify:track:t{i}', 'name': f'Track {i}', 'artists': [{'name': 'Artist A'}, {'name': 'B'}],
            'album': {'name': 'Album', 'images': [{'url': f'https://i.scdn.co/image/a{i}_640', 'width': 640}, {'url': f'https://i.scdn.co/image/a{i}_300', 'width': 300}, {'url': f'https://i.scdn.co/image/a{i}_64', 'width': 64}]},
            'duration_ms': dur, 'external_urls': {'spotify': f'https://open.spotify.com/track/t{i}'}}}

log = {'token': [], 'api': [], 'auth': None, 'img': []}
def handler(route, req):
    u = req.url; pu = urllib.parse.urlparse(u)
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=CORS)
    if pu.netloc == 'sdk.scdn.co':
        return route.fulfill(status=200, content_type='application/javascript', body=FAKE_SDK)
    if pu.netloc == 'accounts.spotify.com' and pu.path == '/authorize':
        q = urllib.parse.parse_qs(pu.query); log['auth'] = q
        back = q['redirect_uri'][0] + '?code=TESTCODE&state=' + q['state'][0]
        return route.fulfill(status=302, headers={'Location': back})
    if pu.netloc == 'accounts.spotify.com' and pu.path == '/api/token':
        log['token'].append(urllib.parse.parse_qs(req.post_data or ''))
        return route.fulfill(status=200, headers=CORS, content_type='application/json', body=json.dumps({'access_token': 'ACCESS1', 'refresh_token': 'REFRESH1', 'expires_in': 3600, 'token_type': 'Bearer'}))
    if pu.netloc == 'i.scdn.co':
        log['img'].append(pu.path)
        return route.fulfill(status=200, headers=CORS, content_type='image/png', body=PNG)
    if pu.netloc == 'api.spotify.com':
        log['api'].append((req.method, pu.path + ('?' + pu.query if pu.query else ''), req.post_data, req.headers.get('authorization')))
        def js(obj, status=200): return route.fulfill(status=status, headers=CORS, content_type='application/json', body=json.dumps(obj))
        if pu.path == '/v1/me/playlists':
            return js({'items': [{'id': 'pl1', 'name': 'Sunday Sides', 'items': {'total': 5}, 'owner': {'display_name': 'J'}},
                                 {'id': 'pl2', 'name': 'Older shape', 'tracks': {'total': 2}}], 'next': None})
        if pu.path == '/v1/playlists/pl1/items':
            items = [track(1), track(2, 3000), track(3), {'item': None}, {'item': {'type': 'episode', 'id': 'e', 'uri': 'spotify:episode:e'}}, track(4), track(5)]
            return js({'items': items, 'next': None})
        if pu.path == '/v1/playlists/pl2/items':
            return js({'error': {'status': 404, 'message': 'Not found'}}, 404)
        if pu.path == '/v1/playlists/pl2/tracks':
            return js({'items': [track(8, key='track'), track(9, key='track')], 'next': None})
        if pu.path == '/v1/me/player/play':
            return route.fulfill(status=204, headers=CORS)
        return js({'error': {'status': 404, 'message': 'unhandled in stub'}}, 404)
    return route.continue_()

def adv(page, sec): page.evaluate(f'window.__deck.advance({sec})')

srv = serve()
try:
    with sync_playwright() as pw:
        b = launch(pw)
        ctx = b.new_context(viewport={'width': 1440, 'height': 900}, ignore_https_errors=True)
        ctx.route('**/*', handler)
        page = ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
        page.goto(f'http://127.0.0.1:{PORT}/')
        page.wait_for_function('window.__deck && window.__deck.state().count > 0')

        page.click('#sourceBtn')
        redirect = page.inner_text('#redirect')
        check('redirect URI shown', redirect == f'http://127.0.0.1:{PORT}/', redirect)
        check('connect enabled outside a frame', page.is_enabled('#connectBtn') and page.is_hidden('#framedNote'))
        page.fill('#clientId', 'nope'); page.click('#connectBtn')
        check('rejects a bad client id', 'Client ID' in page.inner_text('#panelStatus'))
        page.fill('#clientId', 'abcdef0123456789abcdef0123456789')
        page.click('#connectBtn')
        page.wait_for_function("window.__deck && window.__deck.state().mode === 'demo' && document.querySelectorAll('#lists button').length > 0", timeout=20000)
        a = log['auth']
        check('authorize request', a and a['response_type'] == ['code'] and a['code_challenge_method'] == ['S256'] and len(a['code_challenge'][0]) == 43
              and a['client_id'] == ['abcdef0123456789abcdef0123456789'] and 'streaming' in a['scope'][0] and 'playlist-read-private' in a['scope'][0], str({k: v for k, v in (a or {}).items() if k != 'code_challenge'}))
        t = log['token'][0] if log['token'] else {}
        check('token exchange uses PKCE', t.get('grant_type') == ['authorization_code'] and t.get('code') == ['TESTCODE'] and len(t.get('code_verifier', [''])[0]) == 64 and t.get('redirect_uri') == [redirect])
        check('code removed from the address bar', page.url == f'http://127.0.0.1:{PORT}/', page.url)
        names = page.eval_on_selector_all('#lists button', 'els => els.map(e => e.innerText.replace(/\\n/g, " | "))')
        check('playlists listed', len(names) == 2 and 'Sunday Sides' in names[0] and '5 tracks' in names[0], str(names))
        check('panel opened after sign-in', page.is_visible('#panelLists'))

        page.click('#lists button >> nth=0')
        page.wait_for_function("window.__deck.state().mode === 'spotify'")
        s = st(page)
        check('tracks become sleeves, non-tracks skipped', s['count'] == 5, str(s['count']))
        page.wait_for_timeout(800)
        check('artwork requested at mid size with CORS', len(log['img']) == 5 and all(p.endswith('_300') for p in log['img']), str(log['img']))
        check('engine ready with device', st(page)['ready'])
        check('bearer token sent', all(x[3] == 'Bearer ACCESS1' for x in log['api']))
        shot(page, 'spotify_01_wall')

        page.evaluate('window.__deck.manual(true)')
        # real click so the SDK gets its activation gesture
        p0 = page.evaluate('window.__deck.screen("sleeve", 0)')
        page.mouse.click(p0['x'], p0['y']); adv(page, 1.2)
        check('stand shows the playlist name', st(page)['board'] == 'Sunday Sides', st(page)['board'])
        page.mouse.click(*[page.evaluate('window.__deck.screen("hand")')[k] for k in ('x', 'y')]); adv(page, 1.0)
        shot(page, 'spotify_01b_back')
        page.click('#toStandBtn'); adv(page, 2.5)
        calls = page.evaluate('window.__sp.calls')
        check('activateElement on gesture', ['activate'] in calls)
        page.evaluate('window.__deck.place()'); adv(page, 1.5)
        page.evaluate('window.__deck.setMotor(true)'); adv(page, 1.6)
        page.evaluate('window.__deck.dropAt(0.5)'); adv(page, 1.5)
        page.wait_for_timeout(300); adv(page, 0.2)
        plays = [x for x in log['api'] if x[1].startswith('/v1/me/player/play')]
        body = json.loads(plays[0][2]) if plays else {}
        check('play call on needle drop', len(plays) == 1 and plays[0][0] == 'PUT' and 'device_id=DEV1' in plays[0][1] and body.get('uris') == ['spotify:track:t1'] and abs(body.get('position_ms', 0) - 100000) < 3000, str(plays[:1]))
        page.evaluate('window.__sp.listeners.player_state_changed({position: 100000, paused: false})')
        page.wait_for_timeout(1000); adv(page, 0.1)
        s = st(page)
        check('position follows the player clock', 100.5 < s['pos'] < 103, str(s['pos']))
        check('link to the track on Spotify', page.get_attribute('#nowLink', 'href') == 'https://open.spotify.com/track/t1' and page.is_visible('#nowLink'))
        shot(page, 'spotify_02_playing')

        page.evaluate('window.__deck.setMotor(false)'); adv(page, 1.0); page.wait_for_timeout(100); adv(page, 2.0)
        calls = page.evaluate('window.__sp.calls')
        check('stop lever pauses', ['pause'] in calls, str(calls))
        page.evaluate('window.__deck.setMotor(true)'); adv(page, 1.6); page.wait_for_timeout(100); adv(page, 0.1)
        calls = page.evaluate('window.__sp.calls')
        check('start lever resumes without a new play call', ['resume'] in calls and len([x for x in log['api'] if x[1].startswith('/v1/me/player/play')]) == 1, str(calls))

        # short track runs out: pause before Spotify can autoplay anything else
        page.evaluate('window.__deck.pick(1)'); adv(page, 6.0)
        s = st(page); check('swap to track 2', s['title'] == 'Track 2' and s['recState'] == 'sleeve', str(s['title']))
        page.evaluate('window.__deck.place()'); adv(page, 1.5)
        page.evaluate('window.__deck.dropAt(0)'); adv(page, 1.5); page.wait_for_timeout(200)
        page.evaluate('window.__deck.manual(false)')
        page.wait_for_timeout(4200)
        s = st(page)
        plays = [x for x in log['api'] if x[1].startswith('/v1/me/player/play')]
        calls = page.evaluate('window.__sp.calls')
        check('second play call for the new record', len(plays) == 2 and json.loads(plays[1][2])['uris'] == ['spotify:track:t2'])
        check('side ends and pauses', s['ended'] and calls[-1] == ['pause'], f"ended={s['ended']} last={calls[-1]}")

        # older response shape through the /tracks fallback
        page.click('#sourceBtn'); page.click('#lists button >> nth=1')
        page.wait_for_function("window.__deck.state().count === 2")
        check('falls back to /tracks and the track key', st(page)['count'] == 2)

        # reload keeps the session and reopens the last playlist
        page.reload(); page.wait_for_function("window.__deck && window.__deck.state().mode === 'spotify'", timeout=20000)
        check('session survives reload', st(page)['count'] == 2 and len(log['token']) == 1)

        page.click('#sourceBtn'); page.click('#signOutBtn')
        s = st(page)
        check('sign out returns to the demo crate', s['mode'] == 'demo' and s['count'] == 14 and page.is_visible('#panelSetup'))
        errs = [e for e in errors if '404' not in e] + s['errors']
        check('no page errors', not errs, str(errs))
        b.close()
finally:
    srv.terminate()
print('ALL PASS' if ok else 'SOME FAILED')
sys.exit(0 if ok else 1)
