#!/bin/sh
set -e
cd "$(dirname "$0")"
npx esbuild src/main.js --bundle --minify --format=iife --target=es2020 --loader:.glb=binary --outfile=dist/game.js --log-level=warning "--define:__CLIENT_ID__=\"${NEEDLE_CLIENT_ID:-}\""
cp src/index.html dist/index.html
rm -rf dist/fonts && cp -r src/fonts dist/fonts
# artist showcase: the same page with a settings file and media beside it, self-contained in its own folder.
# The settings file is named on the <html> tag, not in an inline script: Discord's content policy blocks inline scripts.
rm -rf dist/showcase && mkdir -p dist/showcase && cp dist/game.js dist/showcase/ && cp -r dist/fonts dist/showcase/fonts && cp -r showcase/. dist/showcase/
sed 's|<html lang="en">|<html lang="en" data-showcase="showcase.json">|' src/index.html > dist/showcase/index.html
grep -q 'data-showcase="showcase.json"' dist/showcase/index.html
# single-file copy for running locally
python3 - <<'PY'
html=open('src/index.html').read(); js=open('dist/game.js').read().replace('</script','<\\/script')
out=html.replace('<script src="game.js"></script>','<script>\n'+js+'\n</script>')
import base64, re
out=re.sub(r"url\(fonts/([^)]+)\)", lambda m: 'url(data:font/woff2;base64,'+base64.b64encode(open('src/fonts/'+m.group(1),'rb').read()).decode()+')', out)
assert out!=html and '<script src="game.js">' not in out
open('dist/needle-drop.html','w').write(out)
PY
# hosted site build: Discord's proxy keeps scripts for four hours, so the script address carries the build's hash
if [ -n "${NEEDLE_CLIENT_ID:-}" ]; then
  V=$(sha256sum dist/game.js | cut -c1-10)
  for f in dist/index.html dist/showcase/index.html; do
    sed -i "s|<script src=\"game.js\"></script>|<script src=\"game.js?v=$V\"></script>|" "$f"
    grep -q "game.js?v=$V" "$f"
  done
fi
ls -la dist
