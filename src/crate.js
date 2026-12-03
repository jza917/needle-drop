// Drop-in crate: audio files from the visitor's own computer become records. Nothing is uploaded: the files are
// read in the browser and played from memory. A copy is kept in the browser's own storage so the crate is still
// there after a reload.
//
// What a dropped set can hold:
//   audio files            .mp3 .wav .m4a .aac .ogg .flac (whatever the browser can play)
//   cover images           same file name as the track (song.mp3 + song.jpg), or art embedded in the file's tags
//   crate.json (optional)  { "title", "subtitle", "theme", "tracks": [{ "file", "title", "artist", "album", "cover" }] }

const AUDIO = /\.(mp3|wav|m4a|aac|ogg|oga|flac|opus)$/i;
const IMAGE = /\.(jpe?g|png|webp|gif|avif)$/i;
const stem = (name) => name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
const norm = (s) => String(s || '').toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]+/g, '');
const pretty = (s) => stem(s).replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// ---- reading a drop (files, or folders walked to any depth) ----
function entryFiles(entry, path, out) {
  return new Promise((resolve) => {
    if (entry.isFile) {
      entry.file((f) => { f.relPath = path + f.name; out.push(f); resolve(); }, () => resolve());
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const all = [];
      const more = () => reader.readEntries((batch) => {
        if (!batch.length) { Promise.all(all.map((e) => entryFiles(e, path + entry.name + '/', out))).then(() => resolve()); return; }
        all.push(...batch);
        more();
      }, () => resolve());
      more();
    } else resolve();
  });
}
export async function filesFromDrop(dt) {
  const out = [];
  const entries = [...(dt.items || [])].filter((i) => i.kind === 'file').map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
  if (entries.length && entries.every(Boolean)) {
    await Promise.all(entries.map((e) => entryFiles(e, '', out)));
    return out;
  }
  for (const f of dt.files || []) { f.relPath = f.name; out.push(f); }
  return out;
}
export const hasFiles = (dt) => !!dt && [...(dt.types || [])].includes('Files');

// ---- tags: just enough ID3v2 for a title, artist, album and embedded cover ----
function text(bytes) {
  if (!bytes.length) return '';
  const enc = bytes[0], body = bytes.subarray(1);
  let s;
  try {
    if (enc === 1 || enc === 2) {
      let le = enc === 1, start = 0;
      if (body[0] === 0xff && body[1] === 0xfe) { le = true; start = 2; } else if (body[0] === 0xfe && body[1] === 0xff) { le = false; start = 2; }
      s = new TextDecoder(le ? 'utf-16le' : 'utf-16be').decode(body.subarray(start));
    } else s = new TextDecoder(enc === 3 ? 'utf-8' : 'iso-8859-1').decode(body);
  } catch (e) { s = ''; }
  return s.replace(/\0+$/, '').split('\0')[0].trim();
}
export async function readTags(file) {
  const tags = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return tags;
    const ver = head[3], size = ((head[6] & 127) << 21) | ((head[7] & 127) << 14) | ((head[8] & 127) << 7) | (head[9] & 127);
    const buf = new Uint8Array(await file.slice(10, 10 + Math.min(size, 6e6)).arrayBuffer());
    const idLen = ver === 2 ? 3 : 4, hdr = ver === 2 ? 6 : 10;
    let p = 0;
    while (p + hdr <= buf.length) {
      const id = String.fromCharCode(...buf.subarray(p, p + idLen));
      if (!/^[A-Z0-9]+$/.test(id)) break;
      let len;
      if (ver === 2) len = (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5];
      else if (ver === 4) len = ((buf[p + 4] & 127) << 21) | ((buf[p + 5] & 127) << 14) | ((buf[p + 6] & 127) << 7) | (buf[p + 7] & 127);
      else len = ((buf[p + 4] << 24) | (buf[p + 5] << 16) | (buf[p + 6] << 8) | buf[p + 7]) >>> 0;
      const body = buf.subarray(p + hdr, p + hdr + len);
      p += hdr + len;
      if (len <= 0 || body.length < len) break;
      if (id === 'TIT2' || id === 'TT2') tags.title = text(body);
      else if (id === 'TPE1' || id === 'TP1') tags.artist = text(body);
      else if (id === 'TALB' || id === 'TAL') tags.album = text(body);
      else if ((id === 'APIC' || id === 'PIC') && !tags.cover) {
        const enc = body[0];
        let q = 1, mime = 'image/jpeg';
        if (id === 'PIC') { mime = String.fromCharCode(...body.subarray(1, 4)).toLowerCase() === 'png' ? 'image/png' : 'image/jpeg'; q = 4; }
        else { const z = body.indexOf(0, 1); mime = String.fromCharCode(...body.subarray(1, z)) || mime; q = z + 1; }
        q += 1;                                            // picture type
        if (enc === 1 || enc === 2) { while (q + 1 < body.length && (body[q] || body[q + 1])) q += 2; q += 2; }
        else { while (q < body.length && body[q]) q++; q += 1; }
        if (q < body.length) tags.cover = new Blob([body.slice(q)], { type: mime.includes('/') ? mime : 'image/' + mime });
      }
    }
  } catch (e) { /* unreadable tags: fall back to the file name */ }
  return tags;
}

// ---- files -> crate ----
export async function buildCrate(files) {
  const audio = files.filter((f) => AUDIO.test(f.name) || (f.type || '').startsWith('audio/'));
  const images = files.filter((f) => IMAGE.test(f.name));
  let cfg = {};
  const jf = files.find((f) => /^crate\.json$/i.test(f.name));
  if (jf) { try { cfg = JSON.parse(await jf.text()); } catch (e) { cfg = {}; } }
  if (!audio.length) return null;
  const byNorm = (list, name) => {
    const n = norm(name);
    if (!n) return null;
    return list.find((f) => norm(f.name) === n) || list.find((f) => { const m = norm(f.name); return m.length > 3 && (m.includes(n) || n.includes(m)); }) || null;
  };
  const shared = images.find((f) => /^(cover|folder|front)\./i.test(f.name)) || null;
  const used = new Set(), tracks = [];
  const add = async (file, meta = {}) => {
    if (!file || used.has(file)) return;
    used.add(file);
    const tags = await readTags(file);
    const cover = (meta.cover && byNorm(images, meta.cover)) || images.find((f) => norm(f.name) === norm(file.name)) || tags.cover || shared || null;
    tracks.push({
      name: file.name, audio: file, cover,
      title: meta.title || tags.title || pretty(file.name), artist: meta.artist || tags.artist || '', album: meta.album || tags.album || '',
    });
  };
  for (const t of Array.isArray(cfg.tracks) ? cfg.tracks : []) await add(byNorm(audio, t.file || t.audio || t.title), t);
  for (const f of [...audio].sort((a, b) => natural.compare(a.relPath || a.name, b.relPath || b.name))) await add(f);
  const folder = ((audio[0].relPath || '').split('/').length > 1) ? audio[0].relPath.split('/')[0] : '';
  return {
    title: String(cfg.title || pretty(folder) || 'Your crate').slice(0, 40), subtitle: String(cfg.subtitle || '').slice(0, 80),
    theme: cfg.theme && typeof cfg.theme === 'object' ? cfg.theme : null, tracks,
    missing: (Array.isArray(cfg.tracks) ? cfg.tracks : []).filter((t) => !byNorm(audio, t.file || t.audio || t.title)).map((t) => t.file || t.title),
  };
}

// ---- keeping the crate in this browser ----
const DB = 'needle-drop', STORE = 'crate', KEY = 'local';
function db() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => { d.close(); resolve(req && req.result); };
    t.onerror = t.onabort = () => { d.close(); reject(t.error); };
  });
}
export async function saveCrate(crate) {
  try { await tx('readwrite', (s) => s.put({ title: crate.title, subtitle: crate.subtitle, theme: crate.theme, tracks: crate.tracks }, KEY)); return true; } catch (e) { return false; }
}
export async function savedCrate() {
  try { const c = await tx('readonly', (s) => s.get(KEY)); return c && c.tracks && c.tracks.length ? c : null; } catch (e) { return null; }
}
export async function forgetCrate() {
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch (e) { /* nothing stored */ }
}

// How long a local file runs, without loading all of it. -1 means the browser cannot play it.
export function durationOf(url) {
  return new Promise((resolve) => {
    const a = new Audio();
    let done = false;
    const end = (v) => { if (done) return; done = true; a.removeAttribute('src'); try { a.load(); } catch (e) { /* fine */ } resolve(v); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => end(-1);              // the browser cannot play this file
    setTimeout(() => end(0), 6000);         // slow to answer: keep it, the length arrives when it is played
    a.src = url;
  });
}
