#!/usr/bin/env python3
"""Keeps a frozen, openable copy of every deployed iteration under versions/ on the site.

  archive.py backfill SITE            snapshot every past commit on the site branch
  archive.py add SITE "Title"         snapshot the files now in SITE as the next iteration
  archive.py index SITE               rebuild versions/index.html from versions/versions.json

A snapshot holds the page, its script and fonts, and (when the build had one) the showcase page with its
settings. Audio and covers are not copied: the settings point back at the live showcase/media folder.
"""
import sys, os, json, re, shutil, subprocess, html, datetime

def git(site, *a, binary=False):
    r = subprocess.run(['git', '-C', site, *a], capture_output=True)
    if r.returncode: raise SystemExit(r.stderr.decode())
    return r.stdout if binary else r.stdout.decode()

def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:48]
def manifest(site):
    p = os.path.join(site, 'versions', 'versions.json')
    return json.load(open(p)) if os.path.exists(p) else []
def save(site, m):
    os.makedirs(os.path.join(site, 'versions'), exist_ok=True)
    json.dump(m, open(os.path.join(site, 'versions', 'versions.json'), 'w'), indent=1)

def repoint(settings_bytes):
    """Showcase settings inside a snapshot: media stays in the live folder, three levels up."""
    cfg = json.loads(settings_bytes)
    for t in cfg.get('tracks', []) + ((cfg.get('guest') or {}).get('tracks') or []):
        for k in ('audio', 'cover', 'image'):
            if isinstance(t.get(k), str) and not re.match(r'^(https?:)?/', t[k]) and not t[k].startswith('../'):
                t[k] = '../../../showcase/' + t[k]
    return json.dumps(cfg, indent=2).encode()

def write_snapshot(site, entry, read, listing):
    """read(path) -> bytes or None, listing(prefix) -> [paths]; both relative to the site root at that iteration."""
    dst = os.path.join(site, 'versions', entry['id'])
    shutil.rmtree(dst, ignore_errors=True); os.makedirs(dst)
    def put(rel, data):
        p = os.path.join(dst, rel); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'wb').write(data)
    for f in ['index.html', 'game.js']:
        put(f, read(f))
    for f in listing('fonts/'):
        put(f, read(f))
    sc = read('showcase/showcase.json')
    entry['showcase'] = bool(sc and json.loads(sc).get('tracks'))
    if sc:
        put('showcase/index.html', read('showcase/index.html'))
        put('showcase/game.js', read('showcase/game.js') or read('game.js'))
        put('showcase/showcase.json', repoint(sc))
        for f in listing('showcase/fonts/'):
            put(f, read(f))

def backfill(site):
    m = []
    log = git(site, 'log', '--reverse', '--format=%h|%aI|%s').strip().splitlines()
    for i, line in enumerate(log, 1):
        h, when, title = line.split('|', 2)
        entry = {'n': i, 'id': f'{i:02d}-{slug(title)}', 'title': title, 'when': when, 'build': h}
        files = git(site, 'ls-tree', '-r', '--name-only', h).splitlines()
        read = lambda p, h=h, files=files: git(site, 'show', f'{h}:{p}', binary=True) if p in files else None
        listing = lambda pre, files=files: [f for f in files if f.startswith(pre)]
        write_snapshot(site, entry, read, listing)
        m.append(entry); print('snapshot', entry['id'])
    save(site, m)

def add(site, title):
    m = manifest(site); n = (m[-1]['n'] + 1) if m else 1
    entry = {'n': n, 'id': f'{n:02d}-{slug(title)}', 'title': title,
             'when': datetime.datetime.now(datetime.timezone.utc).astimezone().isoformat(timespec='seconds'), 'build': ''}
    def read(p):
        f = os.path.join(site, p); return open(f, 'rb').read() if os.path.isfile(f) else None
    def listing(pre):
        d = os.path.join(site, pre); return [pre + x for x in sorted(os.listdir(d))] if os.path.isdir(d) else []
    write_snapshot(site, entry, read, listing)
    m.append(entry); save(site, m); print(entry['id'])

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Needle Drop: every iteration</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0f1513; color: #ece4d2; font: 14px/1.5 ui-monospace, 'DM Mono', Menlo, monospace; }
  main { max-width: 860px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font: italic 400 40px/1.1 'Instrument Serif', Georgia, serif; margin: 0 0 6px; }
  p.lede { color: #9aa39c; margin: 0 0 32px; max-width: 60ch; }
  ol { list-style: none; margin: 0; padding: 0; }
  li { display: grid; grid-template-columns: 44px 1fr auto; gap: 14px; align-items: baseline; padding: 14px 0; border-top: 1px solid #26302c; }
  .n { color: #ff7a3c; }
  .t { font: 400 20px/1.25 'Instrument Serif', Georgia, serif; }
  .d { color: #9aa39c; font-size: 12px; display: block; margin-top: 2px; }
  .links { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
  a { color: #ece4d2; text-decoration: none; border: 1px solid #3a4640; border-radius: 999px; padding: 5px 12px; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; white-space: nowrap; }
  a:hover, a:focus-visible { border-color: #ff7a3c; color: #fff; outline: none; }
  a.live { background: #ff5a1f; border-color: #ff5a1f; color: #1a0d06; }
  @media (max-width: 560px) { li { grid-template-columns: 32px 1fr; } .links { grid-column: 2; justify-content: flex-start; } }
</style></head><body><main>
<h1>Needle Drop, every iteration</h1>
<p class="lede">Each entry is a frozen copy of the experience as it was published. Newest first. Audio and covers are shared with the live showcase, and Spotify sign-in only completes on the live page.</p>
<p class="links" style="justify-content:flex-start;margin:0 0 28px"><a class="live" href="../">Live listening bar</a><a class="live" href="../showcase/">Live showcase</a></p>
<ol>
%s
</ol>
</main></body></html>
"""
def index(site):
    rows = []
    for e in reversed(manifest(site)):
        d = datetime.datetime.fromisoformat(e['when'])
        when = d.strftime('%b %-d, %Y, %-I:%M %p')
        links = f'<a href="{e["id"]}/">Listening bar</a>' + (f'<a href="{e["id"]}/showcase/">Showcase</a>' if e.get('showcase') else '')
        rows.append(f'<li><span class="n">{e["n"]:02d}</span><span><span class="t">{html.escape(e["title"])}</span><span class="d">{when}</span></span><span class="links">{links}</span></li>')
    open(os.path.join(site, 'versions', 'index.html'), 'w', encoding='utf-8').write(PAGE % '\n'.join(rows))

if __name__ == '__main__':
    cmd, site = sys.argv[1], sys.argv[2]
    if cmd == 'backfill': backfill(site)
    elif cmd == 'add': add(site, sys.argv[3])
    index(site)
