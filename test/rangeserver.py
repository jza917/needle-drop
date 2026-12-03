# Static file server with HTTP Range support (media seeking needs it; GitHub Pages has it, python's http.server does not).
import os, re, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

EXTRA = {}   # extra response headers, for example a content security policy

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        for k, v in EXTRA.items(): self.send_header(k, v)
        super().end_headers()
    def handle(self):
        try: super().handle()
        except (ConnectionResetError, BrokenPipeError): pass
    def do_GET(self):
        path = self.translate_path(self.path.split('?')[0])
        if os.path.isdir(path): path = os.path.join(path, 'index.html')
        rng = self.headers.get('Range')
        if not rng or not os.path.isfile(path): return super().do_GET()
        size = os.path.getsize(path); m = re.match(r'bytes=(\d*)-(\d*)', rng)
        start = int(m.group(1) or 0); end = min(int(m.group(2) or size - 1), size - 1)
        self.send_response(206); self.send_header('Content-Type', self.guess_type(path)); self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Range', f'bytes {start}-{end}/{size}'); self.send_header('Content-Length', str(end - start + 1)); self.end_headers()
        try:                                   # the browser drops a range request as soon as it has enough
            with open(path, 'rb') as f:
                f.seek(start); left = end - start + 1
                while left > 0:
                    chunk = f.read(min(left, 1 << 18))
                    if not chunk: break
                    self.wfile.write(chunk); left -= len(chunk)
        except (ConnectionResetError, BrokenPipeError):
            pass

def start(directory, port):
    srv = ThreadingHTTPServer(('127.0.0.1', port), lambda *a, **k: Handler(*a, directory=directory, **k))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv
