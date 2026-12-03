import sys; sys.path.insert(0, __file__.rsplit('/',1)[0])
from common import *
srv = serve()
try:
    with sync_playwright() as pw:
        b = launch(pw)
        page, errors = open_page(b)
        page.wait_for_timeout(1500)
        print(json.dumps(st(page)))
        shot(page, '01_browse')
        fonts = page.evaluate("[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)")
        print('fonts', sorted(set(fonts)))
        page2, e2 = open_page(b, 390, 844, scale=2, touch=True)
        page2.wait_for_timeout(1500)
        shot(page2, '01_browse_phone')
        print('errors', errors, e2)
        b.close()
finally:
    srv.terminate()
