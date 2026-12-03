#!/usr/bin/env bash
# One iteration, saved three ways: the live site, a frozen copy under versions/, and the source on the "source" branch.
#   NEEDLE_CLIENT_ID=... ./deploy.sh "What changed in this iteration"
set -euo pipefail
cd "$(dirname "$0")"
TITLE="${1:?give the iteration a title}"
: "${NEEDLE_CLIENT_ID:?set NEEDLE_CLIENT_ID to the Spotify Client ID for the hosted build}"
SITE="${NEEDLE_SITE:-/home/claude/needle-drop-site}"
TRAILER=$'\n\nCo-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01W8fiaMPnfMkNCJfJkTNki1'

./build.sh >/dev/null
node --check dist/game.js
git -C "$SITE" pull -q --ff-only
cp dist/index.html dist/game.js "$SITE/"
cp -r dist/fonts/. "$SITE/fonts/"
mkdir -p "$SITE/showcase"
cp -r dist/showcase/. "$SITE/showcase/"          # page, script, settings, fonts, and any new media
ID=$(python3 tools/archive.py add "$SITE" "$TITLE" | tail -1)
git -C "$SITE" add -A
git -C "$SITE" commit -q -m "$TITLE$TRAILER"
git -C "$SITE" -c push.negotiate=true push -q origin gh-pages
echo "site: $(git -C "$SITE" log --oneline | head -1)   snapshot: versions/$ID/"

git add -A
git commit -q -m "$TITLE$TRAILER" || echo "source unchanged"
git tag -f "v${ID%%-*}" >/dev/null
git push -q origin HEAD:source
git push -q -f origin "v${ID%%-*}"
echo "source: $(git log --oneline | head -1)   tag: v${ID%%-*}"

env -u NEEDLE_CLIENT_ID ./build.sh >/dev/null     # leave dist as the public build the tests and the artifact use
