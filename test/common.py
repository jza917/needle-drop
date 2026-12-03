import os, subprocess, sys, time, json, socket
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(__file__), '..')
PORT = 8123
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox',
        '--autoplay-policy=no-user-gesture-required', '--ignore-certificate-errors']

def serve():
    p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1', '--directory', os.path.join(ROOT, 'dist')],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            socket.create_connection(('127.0.0.1', PORT), timeout=0.2).close(); break
        except OSError:
            time.sleep(0.1)
    return p

def launch(pw, proxy=True):
    kw = dict(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
    px = os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
    if proxy and px:
        kw['proxy'] = {'server': px, 'bypass': '127.0.0.1'}
    return pw.chromium.launch(**kw)

def open_page(browser, w=1440, h=900, path='/', scale=1, touch=False, ao=False):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, has_touch=touch, ignore_https_errors=True)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{PORT}{path}')
    page.wait_for_function('window.__deck && window.__deck.state().count > 0 && window.__deck.state().model', timeout=20000)
    if not ao:
        page.evaluate('window.__deck.ao(false)')
    return page, errors

def st(page):
    return page.evaluate('window.__deck.state()')

def shot(page, name):
    page.screenshot(path=os.path.join(ROOT, 'shots', name + '.png'))
