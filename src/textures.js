// Procedural textures: wood, wall, vinyl grooves, sheen, labels and demo sleeve art.
import * as THREE from 'three';

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function tex(c, { srgb = true, repeat = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function grain(ctx, w, h, r, amount, count) {
  for (let i = 0; i < count; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${r() * amount})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

export function woodTexture(seed, base = '#5b3a23', dark = '#2f1c10', light = '#8a5f3b', repeat = [2, 1]) {
  const w = 1024, h = 512, c = canvas(w, h), ctx = c.getContext('2d'), r = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // broad tonal bands, drawn so the texture tiles along x
  for (let i = 0; i < 26; i++) {
    const y = r() * h, t = 8 + r() * 46;
    ctx.fillStyle = r() < 0.5 ? dark : light;
    ctx.globalAlpha = 0.05 + r() * 0.1;
    ctx.fillRect(0, y, w, t);
  }
  // grain lines
  for (let i = 0; i < 420; i++) {
    const y0 = r() * h, amp = 1 + r() * 5, k = 1 + Math.floor(r() * 3), ph = r() * 6.28;
    ctx.strokeStyle = r() < 0.65 ? dark : light;
    ctx.globalAlpha = 0.05 + r() * 0.15;
    ctx.lineWidth = 0.6 + r() * 1.4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const y = y0 + Math.sin((x / w) * Math.PI * 2 * k + ph) * amp;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  grain(ctx, w, h, r, 0.05, 5000);
  return tex(c, { repeat });
}

export function wallTexture(seed, base = '#263a33') {
  const s = 512, c = canvas(s, s), ctx = c.getContext('2d'), r = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 900; i++) {
    const v = r() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${r() * 0.014})`;
    const d = 4 + r() * 26;
    ctx.beginPath();
    ctx.ellipse(r() * s, r() * s, d, d * (0.4 + r() * 0.6), r() * 3.14, 0, 6.283);
    ctx.fill();
  }
  grain(ctx, s, s, r, 0.05, 7000);
  return tex(c, { repeat: [10, 5] });
}

// Light cast concrete for the back wall: soft mottling, faint pour lines, and formwork seams at the tile edges.
export function concreteWallTexture() {
  const w = 1024, h = 512, c = canvas(w, h), ctx = c.getContext('2d'), r = rng(404);
  ctx.fillStyle = '#b3b0a8';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const v = r() < 0.5 ? 20 : 245, x = r() * w, y = r() * h, d = 20 + r() * 110;
    ctx.fillStyle = `rgba(${v},${v},${v - 6},${r() * 0.035})`;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, d, d * (0.3 + r() * 0.5), 0, 0, 6.2832);
      ctx.fill();
    }
  }
  for (let i = 0; i < 9; i++) {                      // pour lines
    ctx.fillStyle = `rgba(60,58,52,${0.02 + r() * 0.035})`;
    ctx.fillRect(0, r() * h, w, 1 + r() * 2);
  }
  for (let i = 0; i < 1500; i++) {                   // pinholes
    ctx.fillStyle = `rgba(40,38,34,${0.08 + r() * 0.2})`;
    ctx.beginPath();
    ctx.arc(r() * w, r() * h, 0.4 + r() * 1.1, 0, 6.2832);
    ctx.fill();
  }
  grain(ctx, w, h, r, 0.05, 9000);
  ctx.fillStyle = 'rgba(40,38,34,0.32)';             // seams: the tile edges become panel joints
  ctx.fillRect(0, 0, w, 2); ctx.fillRect(0, 0, 2, h);
  ctx.fillStyle = 'rgba(255,255,250,0.10)';
  ctx.fillRect(0, 2, w, 1); ctx.fillRect(2, 0, 1, h);
  for (const [x, y] of [[70, 60], [w - 70, 60], [70, h - 60], [w - 70, h - 60]]) {   // tie holes
    ctx.fillStyle = 'rgba(30,28,25,0.4)';
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,250,0.12)';
    ctx.beginPath(); ctx.arc(x + 1, y + 1, 4.5, 0.2, 2.2); ctx.fill();
  }
  return tex(c, { repeat: [10, 5] });
}

// Vinyl surface. Disc radius 1.5 maps to 512 px.
export function grooveTextures(base = '#070707') {
  const s = 1024, c = canvas(s, s), ctx = c.getContext('2d'), r = rng(77);
  const px = (u) => (u / 1.5) * 512;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, s, s);
  ctx.translate(512, 512);
  // grooved band
  let dens = 0.5;
  for (let rad = px(0.62); rad < px(1.44); rad += 1.25) {
    if (r() < 0.04) dens = 0.25 + r() * 0.75; // louder and quieter passages
    const a = (0.05 + r() * 0.2) * dens;
    ctx.strokeStyle = `rgba(255,255,255,${a})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, 6.2832);
    ctx.stroke();
  }
  // run-out and lead-in are smooth with a couple of stray rings
  for (const u of [0.535, 0.575, 0.6, 1.462]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(0, 0, px(u), 0, 6.2832);
    ctx.stroke();
  }
  // bevelled rim
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, px(1.492), 0, 6.2832);
  ctx.stroke();
  const map = tex(c);
  const bump = tex(c, { srgb: false });
  return { map, bump };
}

// Two soft wedges of light that stay put while the record turns under them.
export function sheenTexture() {
  const s = 512, c = canvas(s, s), ctx = c.getContext('2d');
  const a0 = -0.62; // wedge direction
  if (ctx.createConicGradient) {
    const g = ctx.createConicGradient(a0, s / 2, s / 2);
    const stop = (t, a) => g.addColorStop(((t % 1) + 1) % 1, `rgba(255,244,225,${a})`);
    stop(0, 0.5); stop(0.035, 0.2); stop(0.085, 0); stop(0.2, 0); stop(0.25, 0.1); stop(0.3, 0);
    stop(0.415, 0); stop(0.465, 0.2); stop(0.5, 0.42); stop(0.535, 0.2); stop(0.585, 0);
    stop(0.7, 0); stop(0.75, 0.08); stop(0.8, 0); stop(0.915, 0); stop(0.965, 0.2); stop(0.9999, 0.5);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const m = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  m.addColorStop(0, 'rgba(0,0,0,0)');
  m.addColorStop(0.4, 'rgba(0,0,0,0)');
  m.addColorStop(0.44, 'rgba(0,0,0,1)');
  m.addColorStop(0.95, 'rgba(0,0,0,1)');
  m.addColorStop(0.985, 'rgba(0,0,0,0)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = m;
  ctx.fillRect(0, 0, s, s);
  return tex(c);
}

function fitText(ctx, text, maxW, size, font, min = 9) {
  let px = size;
  do {
    ctx.font = font.replace('%', px);
    if (ctx.measureText(text).width <= maxW) break;
    px -= 1;
  } while (px > min);
  return px;
}

function luminance(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

export function labelTexture(rec, color = '#d9482b') {
  const s = 256, c = canvas(s, s), ctx = c.getContext('2d');
  const ink = luminance(color) > 0.28 ? '#17130f' : '#f3ead9';
  ctx.fillStyle = '#070707';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, 6.2832);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, 6.2832);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitText(ctx, rec.title, 176, 24, "% 'Instrument Serif', Georgia, serif".replace('%', '%px'), 12);
  ctx.fillText(rec.title, 128, 72);
  ctx.font = "500 11px 'DM Mono', ui-monospace, monospace";
  const artist = rec.artist.toUpperCase();
  fitText(ctx, artist, 150, 11, "500 %px 'DM Mono', ui-monospace, monospace", 7);
  ctx.fillText(artist, 128, 182);
  ctx.font = "500 9px 'DM Mono', ui-monospace, monospace";
  ctx.fillText('SIDE A', 62, 128);
  ctx.fillText('33⅓', 196, 128);
  ctx.fillText('STEREO', 128, 206);
  // spindle hole
  ctx.fillStyle = '#8e8e8a';
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, 6.2832);
  ctx.fill();
  return tex(c);
}

export const PALETTES = [
  ['#f2e8d5', '#e2572b', '#1f3a5f', '#f0b429', '#141414'],
  ['#101820', '#f2aa4c', '#e94f37', '#f6f7eb', '#3f88c5'],
  ['#e9d8a6', '#005f73', '#ae2012', '#ee9b00', '#001219'],
  ['#fdf0d5', '#c1121f', '#003049', '#669bbc', '#780000'],
  ['#1b1b3a', '#f72585', '#4cc9f0', '#fee440', '#f1faee'],
  ['#f4f1de', '#3d405b', '#81b29a', '#e07a5f', '#f2cc8f'],
  ['#0b132b', '#5bc0be', '#ffd166', '#ef476f', '#fdfffc'],
  ['#ece4db', '#2a9d8f', '#264653', '#e76f51', '#e9c46a'],
];

const STYLES = ['sun', 'grid', 'stripes', 'rings', 'type', 'hills', 'dots'];

// Original generative sleeve art for the demo crate.
export function coverCanvas(rec, size = 512) {
  const s = size, c = canvas(s, s), ctx = c.getContext('2d'), r = rng(rec.seed);
  const pal = PALETTES[rec.palette % PALETTES.length];
  const [bg, a, b, d, e] = pal;
  const style = STYLES[rec.style % STYLES.length];
  const pick = () => pal[1 + Math.floor(r() * 4)];
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, s, s);

  if (style === 'sun') {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, b);
    g.addColorStop(0.62, a);
    g.addColorStop(1, d);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(s * 0.5, s * 0.6, s * 0.27, 0, 6.2832);
    ctx.fill();
    ctx.fillStyle = e;
    for (let i = 0; i < 7; i++) {
      const y = s * (0.62 + i * 0.055), t = 3 + i * 2.6;
      ctx.fillRect(0, y, s, t);
    }
  } else if (style === 'grid') {
    const n = 4, q = s / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        ctx.fillStyle = pick();
        ctx.fillRect(x * q, y * q, q, q);
        ctx.fillStyle = pick();
        const k = Math.floor(r() * 5);
        ctx.beginPath();
        if (k === 0) ctx.arc(x * q, y * q, q, 0, Math.PI / 2);
        else if (k === 1) ctx.arc(x * q + q, y * q, q, Math.PI / 2, Math.PI);
        else if (k === 2) ctx.arc(x * q + q, y * q + q, q, Math.PI, Math.PI * 1.5);
        else if (k === 3) ctx.arc(x * q + q / 2, y * q + q / 2, q * 0.36, 0, 6.2832);
        else ctx.rect(x * q + q * 0.25, y * q + q * 0.25, q * 0.5, q * 0.5);
        if (k === 0) ctx.lineTo(x * q, y * q);
        if (k === 1) ctx.lineTo(x * q + q, y * q);
        if (k === 2) ctx.lineTo(x * q + q, y * q + q);
        ctx.fill();
      }
    }
  } else if (style === 'stripes') {
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-0.6 + r() * 1.2);
    const bw = s / (5 + Math.floor(r() * 5));
    for (let x = -s; x < s; x += bw) {
      ctx.fillStyle = pick();
      ctx.fillRect(x, -s, bw + 1, s * 2);
    }
    ctx.restore();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(s * (0.35 + r() * 0.3), s * (0.4 + r() * 0.2), s * 0.2, 0, 6.2832);
    ctx.fill();
  } else if (style === 'rings') {
    const cx = s * (0.3 + r() * 0.4), cy = s * (0.3 + r() * 0.4);
    for (let i = 9; i > 0; i--) {
      ctx.fillStyle = i % 2 ? pick() : bg;
      ctx.beginPath();
      ctx.arc(cx + (9 - i) * 6, cy + (9 - i) * 4, i * s * 0.075, 0, 6.2832);
      ctx.fill();
    }
  } else if (style === 'type') {
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = bg;
    ctx.textBaseline = 'alphabetic';
    const words = rec.title.toUpperCase().split(' ');
    let y = s * 0.1;
    for (const wd of words) {
      let px = 260;
      do {
        ctx.font = `${px}px 'Anton', Impact, 'Arial Narrow', sans-serif`;
        px -= 4;
      } while (ctx.measureText(wd).width > s * 0.9 && px > 30);
      const m = ctx.measureText(wd);
      const hgt = (m.actualBoundingBoxAscent || px * 0.8);
      y += hgt;
      ctx.fillText(wd, s * 0.05, y);
      y += s * 0.035;
    }
    ctx.fillStyle = e;
    ctx.fillRect(s * 0.05, s * 0.91, s * 0.9, 5);
  } else if (style === 'hills') {
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, bg);
    g.addColorStop(1, d);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = a;
    ctx.beginPath();
    ctx.arc(s * (0.25 + r() * 0.5), s * 0.3, s * 0.11, 0, 6.2832);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const y0 = s * (0.42 + i * 0.1), ph = r() * 6.28, k = 1 + r() * 2.2, amp = s * (0.03 + r() * 0.05);
      ctx.fillStyle = pal[1 + ((i + rec.seed) % 4)];
      ctx.beginPath();
      ctx.moveTo(0, s);
      for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y0 + Math.sin((x / s) * 6.28 * k + ph) * amp);
      ctx.lineTo(s, s);
      ctx.fill();
    }
  } else {
    const n = 7, q = s / n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dd = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n * 0.7);
        ctx.fillStyle = (x + y) % 3 === 0 ? a : (x * y) % 4 === 1 ? d : b;
        ctx.beginPath();
        ctx.arc(x * q + q / 2, y * q + q / 2, q * (0.46 - dd * 0.34), 0, 6.2832);
        ctx.fill();
      }
    }
  }

  // credit strip
  if (style !== 'type') {
    const dark = luminance(bg) < 0.25;
    ctx.fillStyle = dark ? 'rgba(10,10,10,0.82)' : 'rgba(250,246,236,0.9)';
    ctx.fillRect(s * 0.06, s * 0.06, s * 0.5, s * 0.115);
    ctx.fillStyle = dark ? '#f3ead9' : '#17130f';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    fitText(ctx, rec.title, s * 0.45, 26, "%px 'Instrument Serif', Georgia, serif", 12);
    ctx.fillText(rec.title, s * 0.08, s * 0.118);
    fitText(ctx, rec.artist.toUpperCase(), s * 0.45, 11, "500 %px 'DM Mono', ui-monospace, monospace", 7);
    ctx.fillText(rec.artist.toUpperCase(), s * 0.08, s * 0.155);
  } else {
    ctx.fillStyle = e;
    ctx.textAlign = 'left';
    ctx.font = "500 12px 'DM Mono', ui-monospace, monospace";
    ctx.fillText(rec.artist.toUpperCase(), s * 0.05, s * 0.965);
  }

  // paper tooth and a faint ring of wear from the disc inside
  const rr = rng(rec.seed ^ 0x9e37);
  grain(ctx, s, s, rr, 0.05, 2600);
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * 0.455, 0, 6.2832);
  ctx.stroke();
  return c;
}

export function coverTexture(rec) {
  return tex(coverCanvas(rec));
}

// Plain typographic sleeve, used when real artwork is missing or will not load.
export function fallbackCover(rec) {
  const s = 512, c = canvas(s, s), ctx = c.getContext('2d');
  const pal = PALETTES[hash(rec.title) % PALETTES.length];
  ctx.fillStyle = pal[2];
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = pal[0];
  ctx.textBaseline = 'alphabetic';
  fitText(ctx, rec.title, s * 0.84, 54, "%px 'Instrument Serif', Georgia, serif", 18);
  ctx.fillText(rec.title, s * 0.08, s * 0.82);
  ctx.font = "500 15px 'DM Mono', ui-monospace, monospace";
  ctx.fillText(rec.artist.toUpperCase().slice(0, 40), s * 0.08, s * 0.89);
  return tex(c);
}

// Average colour of a loaded image, for tinting the centre label. Returns null if the pixels are not readable.
export function averageColor(image) {
  try {
    const c = canvas(8, 8), ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    const n = d.length / 4;
    const col = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    const hsl = {};
    col.getHSL(hsl, THREE.SRGBColorSpace);
    col.setHSL(hsl.h, Math.min(0.75, hsl.s * 1.25 + 0.08), Math.min(0.62, Math.max(0.28, hsl.l)), THREE.SRGBColorSpace);
    return '#' + col.getHexString(THREE.SRGBColorSpace);
  } catch (e) {
    return null;
  }
}

function wrapLines(ctx, text, maxW, maxLines) {
  const words = String(text || '').split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width <= maxW || !line) line = t;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
    lines[maxLines - 1] = last + '…';
  }
  return lines;
}

// Back of a sleeve: the song, who made it, and the album it comes from.
export function backCoverTexture(rec, playlist, tint) {
  const s = 512, c = canvas(s, s), ctx = c.getContext('2d');
  const accent = tint || PALETTES[(rec.palette ?? hash(rec.title)) % PALETTES.length][1];
  const ink = '#17130f', dim = 'rgba(23,19,15,0.72)';
  const mono = (px, w = 500) => `${w} ${px}px 'DM Mono', ui-monospace, monospace`;
  const serif = (px) => `${px}px 'Instrument Serif', Georgia, serif`;
  const spaced = (v) => { if ('letterSpacing' in ctx) ctx.letterSpacing = v; };
  ctx.fillStyle = '#ece4d3';
  ctx.fillRect(0, 0, s, s);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, s, 16);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dim;
  ctx.font = mono(12);
  spaced('2px');
  ctx.textAlign = 'left';
  ctx.fillText('SIDE A', 40, 62);
  ctx.textAlign = 'right';
  const secs = Math.max(0, Math.round(rec.dur || 0));
  ctx.fillText(Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + '  ·  33⅓ RPM', s - 40, 62);
  // song
  ctx.textAlign = 'left';
  spaced('0px');
  ctx.fillStyle = ink;
  let px = 64, lines;
  do {
    ctx.font = serif(px);
    lines = wrapLines(ctx, rec.title, s - 80, 3);
    px -= 4;
  } while (px > 30 && (lines.length > 2 || lines.some((l) => ctx.measureText(l).width > s - 80)));
  px += 4;
  let y = 96 + px;
  for (const l of lines) { ctx.fillText(l, 40, y); y += px * 1.02; }
  y += 6;
  ctx.fillStyle = accent;
  ctx.fillRect(40, y - px * 0.6, 56, 4);
  // credits
  const row = (label, value) => {
    if (!value) return;
    y += 30;
    ctx.fillStyle = dim;
    ctx.font = mono(11);
    spaced('2px');
    ctx.fillText(label, 40, y);
    spaced('0px');
    ctx.fillStyle = ink;
    ctx.font = serif(27);
    for (const l of wrapLines(ctx, value, s - 80, 2)) { y += 29; ctx.fillText(l, 40, y); }
  };
  row('ARTIST', rec.artist);
  row('ALBUM', rec.album);
  // foot: playlist and a made-up catalogue strip
  ctx.fillStyle = dim;
  ctx.font = mono(11);
  spaced('2px');
  if (playlist) ctx.fillText(('FROM ' + playlist).toUpperCase().slice(0, 44), 40, s - 40);
  const r = rng(hash(rec.title + rec.artist));
  let x = s - 40;
  ctx.fillStyle = ink;
  while (x > s - 150) {
    const w = 1 + Math.floor(r() * 3);
    ctx.fillRect(x - w, s - 66, w, 30);
    x -= w + 1 + Math.floor(r() * 3);
  }
  grain(ctx, s, s, rng(rec.seed || 7), 0.045, 2400);
  return tex(c);
}


// Counter tops for the showcase theme. Each returns a map plus the surface finish that suits it.
export function counterTexture(kind = 'walnut') {
  if (kind === 'blackmarble') {
    const w = 1024, h = 512, c = canvas(w, h), ctx = c.getContext('2d'), r = rng(131);
    ctx.fillStyle = '#0c0c0e';
    ctx.fillRect(0, 0, w, h);
    // faint smoky clouds, wrapped so the texture tiles along x
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, d = 40 + r() * 160;
      ctx.fillStyle = `rgba(150,152,160,${r() * 0.035})`;
      for (const ox of [-w, 0, w]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y, d, d * (0.25 + r() * 0.5), r() * 3.14, 0, 6.2832);
        ctx.fill();
      }
    }
    // veins: a few strong white ones that fork, many hairlines, a little gold
    const vein = (x, y, a, steps, width, col, fork) => {
      const pts = [[x, y]];
      for (let s = 0; s < steps; s++) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * 14; y += Math.sin(a) * 8;
        pts.push([x, y]);
        if (fork && r() < 0.07) vein(x, y, a + (r() < 0.5 ? 0.7 : -0.7), 6 + (r() * 14 | 0), width * 0.5, col, false);
      }
      ctx.strokeStyle = col;
      ctx.lineCap = 'round';
      for (const ox of [-w, 0, w]) {
        for (let k = 1; k < pts.length; k++) {
          ctx.lineWidth = Math.max(0.35, width * (0.45 + 0.55 * Math.sin((k / pts.length) * 3.1416)) * (0.6 + r() * 0.8));
          ctx.beginPath();
          ctx.moveTo(pts[k - 1][0] + ox, pts[k - 1][1]);
          ctx.lineTo(pts[k][0] + ox, pts[k][1]);
          ctx.stroke();
        }
      }
    };
    for (let i = 0; i < 9; i++) vein(r() * w, r() * h, r() * 6.28, 30 + (r() * 30 | 0), 1.6 + r() * 2.4, `rgba(236,233,226,${0.3 + r() * 0.4})`, true);
    for (let i = 0; i < 34; i++) vein(r() * w, r() * h, r() * 6.28, 10 + (r() * 22 | 0), 0.7, `rgba(225,225,230,${0.08 + r() * 0.16})`, false);
    for (let i = 0; i < 5; i++) vein(r() * w, r() * h, r() * 6.28, 16 + (r() * 20 | 0), 1.1, `rgba(214,170,96,${0.22 + r() * 0.25})`, false);
    grain(ctx, w, h, r, 0.03, 3000);
    return { map: tex(c, { repeat: [6, 1.4] }), roughness: 0.16, metalness: 0 };
  }
  if (kind === 'blackgranite') {
    const w = 2048, h = 1024, c = canvas(w, h), ctx = c.getContext('2d'), r = rng(613);
    ctx.fillStyle = '#0d0e10';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {                    // slow tonal drift under the speckle
      const x = r() * w, y = r() * h, d = 30 + r() * 120;
      ctx.fillStyle = `rgba(90,94,104,${r() * 0.03})`;
      for (const ox of [-w, 0, w]) { ctx.beginPath(); ctx.ellipse(x + ox, y, d, d * (0.4 + r() * 0.5), r() * 3.14, 0, 6.2832); ctx.fill(); }
    }
    const fleck = (n, col, a0, a1, s0, s1) => {
      for (let i = 0; i < n; i++) {
        const x = r() * w, y = r() * h, d = s0 + r() * (s1 - s0);
        ctx.fillStyle = `rgba(${col},${a0 + r() * (a1 - a0)})`;
        for (const ox of [-w, 0, w]) { ctx.beginPath(); ctx.ellipse(x + ox, y, d, d * (0.45 + r() * 0.55), r() * 3.14, 0, 6.2832); ctx.fill(); }
      }
    };
    fleck(30000, '78,82,90', 0.14, 0.42, 0.7, 2.4);    // grey grains, the body of the stone
    fleck(9000, '34,36,42', 0.3, 0.7, 1.4, 4.2);       // darker crystals
    fleck(9000, '150,154,162', 0.14, 0.45, 0.5, 1.5);  // pale quartz
    fleck(1400, '128,108,84', 0.16, 0.4, 0.8, 2.2);    // a little warm feldspar
    fleck(700, '226,230,238', 0.45, 0.85, 0.45, 1.0);  // mica glints
    return { map: tex(c, { repeat: [7, 1.65] }), roughness: 0.14, metalness: 0 };
  }
  if (kind === 'oak') return { map: woodTexture(23, '#b48d5c', '#8d6c42', '#d8b888', [7, 2]), roughness: 0.6, metalness: 0 };
  if (kind === 'marble' || kind === 'concrete') {
    const w = 1024, h = 512, c = canvas(w, h), ctx = c.getContext('2d'), r = rng(kind === 'marble' ? 91 : 57);
    const marble = kind === 'marble';
    ctx.fillStyle = marble ? '#e7e3db' : '#6d6c68';
    ctx.fillRect(0, 0, w, h);
    // soft clouds, wrapped so the texture tiles along x
    for (let i = 0; i < (marble ? 60 : 160); i++) {
      const x = r() * w, y = r() * h, d = 30 + r() * 140, v = r() < 0.5 ? 0 : 255;
      ctx.fillStyle = `rgba(${v},${v},${v},${r() * (marble ? 0.03 : 0.045)})`;
      for (const ox of [-w, 0, w]) {
        ctx.beginPath();
        ctx.ellipse(x + ox, y, d, d * (0.3 + r() * 0.5), r() * 3.14, 0, 6.2832);
        ctx.fill();
      }
    }
    if (marble) {
      for (let i = 0; i < 16; i++) {
        let x = r() * w, y = r() * h, a = r() * 6.28;
        const pts = [[x, y]];
        for (let s = 0; s < 40; s++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * 16; y += Math.sin(a) * 9; pts.push([x, y]); }
        ctx.strokeStyle = `rgba(70,74,84,${0.08 + r() * 0.2})`;
        ctx.lineWidth = 0.6 + r() * 2.2;
        for (const ox of [-w, 0, w]) {
          ctx.beginPath();
          pts.forEach(([px, py], k) => (k ? ctx.lineTo(px + ox, py) : ctx.moveTo(px + ox, py)));
          ctx.stroke();
        }
      }
    }
    grain(ctx, w, h, r, marble ? 0.03 : 0.09, marble ? 4000 : 14000);
    return { map: tex(c, { repeat: [6, 1.4] }), roughness: marble ? 0.22 : 0.85, metalness: 0 };
  }
  return { map: woodTexture(11, '#4d301c', '#24140a', '#7a5231', [7, 2]), roughness: 0.5, metalness: 0 };
}
