#!/usr/bin/env python3
"""Covers and crate.json for a ten-record mobygratis crate (two tracks from each of five genres).
The audio is not here: download the tracks from mobygratis.com into the same folder, then drop the folder on the page."""
import os, json, re
from PIL import Image, ImageDraw, ImageFont
OUT = os.path.join(os.path.dirname(__file__), '..', 'crates', 'mobygratis'); F = '/tmp/fonts'
ANTON = os.path.join(F, 'anton-latin-400-normal.ttf'); SERIF = os.path.join(F, 'instrument-serif-latin-400-italic.ttf'); MONO = os.path.join(F, 'dm-mono-latin-500-normal.ttf')
GENRES = [   # name, background, ink, ring tint
    ('techno',    '#2140e8', '#f4efe2', '#1731c4'),
    ('rock',      '#d6301f', '#f4efe2', '#b32416'),
    ('dub',       '#e6b319', '#17130a', '#cf9f10'),
    ('lofi',      '#b7a5dc', '#1a1526', '#a391cc'),
    ('breakbeat', '#109c96', '#f4efe2', '#0c847f'),
]
TRACKS = {'techno': ['friday heretic', 'obviously'], 'rock': ['drive home now', 'char an g'], 'dub': ['all simple things', 'bears'],
          'lofi': ['buster', 'justices inst'], 'breakbeat': ['long nights audio', 'all cold']}
S = 1200
def fit(path, text, width, start):
    size = start
    while size > 20:
        f = ImageFont.truetype(path, size)
        if f.getlength(text) <= width: return f
        size -= 4
    return ImageFont.truetype(path, 20)
def cover(genre, bg, ink, ring, title, side, n):
    im = Image.new('RGB', (S, S), bg); d = ImageDraw.Draw(im)
    cx, cy = (int(S * 0.80), int(S * 0.84)) if side == 0 else (int(S * 0.20), int(S * 0.84))
    for r in range(int(S * 0.62), 60, -26):                       # a record's grooves, mostly off the edge
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ring, width=9 if r % 104 < 26 else 4)
    d.ellipse([cx - 120, cy - 120, cx + 120, cy + 120], fill=ink); d.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=bg)
    g = fit(ANTON, genre.upper(), S - 150, 330)
    d.text((72, 40), genre.upper(), font=g, fill=ink)
    top = 40 + g.getbbox(genre.upper())[3] + 34
    t = fit(SERIF, title, S - 150, 120)
    d.text((76, top), title, font=t, fill=ink)
    m = ImageFont.truetype(MONO, 30)
    x = 76 if side == 0 else S - 76
    for i, line in enumerate([f'{n:02d} / 10', 'MUSIC: MOBYGRATIS']):
        w = m.getlength(line)
        d.text((x if side == 0 else x - w, S - 132 + i * 44), line, font=m, fill=ink)
    return im
os.makedirs(OUT, exist_ok=True)
tracks, n = [], 0
for genre, bg, ink, ring in GENRES:
    for side, title in enumerate(TRACKS[genre]):
        n += 1
        slug = re.sub(r'[^a-z0-9]+', '-', title).strip('-')
        cover(genre, bg, ink, ring, title, side, n).save(os.path.join(OUT, slug + '.png'), optimize=True)
        tracks.append({'file': title, 'title': title, 'artist': 'mobygratis', 'album': genre, 'cover': slug + '.png'})
json.dump({'title': 'mobygratis', 'subtitle': 'Ten instrumentals, two from each of five genres', 'tracks': tracks}, open(os.path.join(OUT, 'crate.json'), 'w'), indent=2)
open(os.path.join(OUT, 'README.txt'), 'w').write(
    'mobygratis crate for Needle Drop\n\n'
    '1. Download these ten tracks as MP3 from mobygratis.com into this folder (keep the file names):\n'
    + ''.join(f'   {t["album"]}: {t["title"]}\n' for t in tracks) +
    '2. Drag this whole folder onto the Needle Drop page.\n\n'
    'The audio stays on your computer. Credit: music from mobygratis. Free for non-commercial use under the mobygratis licence.\n')
print(len(tracks), 'covers in', os.path.abspath(OUT))
