# Needle Drop (source)

A three.js listening bar: records on a wall, played by hand on a turntable.

- `src/` page, scene, audio engines, Spotify sign-in, textures, deck model
- `showcase/showcase.json` the artist showcase settings (media is on the `gh-pages` branch under `showcase/media`)
- `blender/` the deck model source and its build script
- `test/` headless browser suites (interaction, Spotify stubs, showcase, Discord policy, tester prompt)
- `tools/archive.py` keeps a frozen copy of every deployed iteration under `versions/` on the site
- `build.sh` builds `dist/`; `deploy.sh "title"` publishes an iteration and saves it

Live: https://jza917.github.io/needle-drop/ · Showcase: https://jza917.github.io/needle-drop/showcase/ · Every iteration: https://jza917.github.io/needle-drop/versions/

Each commit on this branch whose message starts with `NN:` matches snapshot `NN` on the site. Iterations 01 to 13 were published before the source was tracked, so only their built copies exist.
