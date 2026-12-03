// Spotify mode: Authorization Code with PKCE, playlist reads, and the Web Playback SDK as the "amp".
// Needs to be served from an address registered as a Redirect URI on the Spotify app
// (https://..., or http://127.0.0.1:PORT for local work). Listeners need Spotify Premium.

const AUTH = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SDK = 'https://sdk.scdn.co/spotify-player.js';
const SCOPES = [
  'streaming', 'user-read-email', 'user-read-private',
  'playlist-read-private', 'playlist-read-collaborative',
  'user-modify-playback-state', 'user-read-playback-state',
].join(' ');

const mem = {};
export const store = {
  get(k) { try { const v = localStorage.getItem('nd_' + k); return v === null ? (mem[k] ?? null) : v; } catch (e) { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem('nd_' + k, v); } catch (e) { /* memory only */ } },
  del(k) { delete mem[k]; try { localStorage.removeItem('nd_' + k); } catch (e) { /* memory only */ } },
};

export const redirectUri = () => location.origin + location.pathname;

export function framed() {
  try { return window.self !== window.top; } catch (e) { return true; }
}

function randomString(n) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const a = crypto.getRandomValues(new Uint8Array(n));
  let s = '';
  for (let i = 0; i < n; i++) s += chars[a[i] % chars.length];
  return s;
}

async function challengeFor(verifier) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  let bin = '';
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function loginUrl(clientId) {
  const verifier = randomString(64), state = randomString(16);
  store.set('verifier', verifier);
  store.set('state', state);
  store.set('client', clientId);
  const q = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeFor(verifier),
    state,
    scope: SCOPES,
  });
  return AUTH + '?' + q.toString();
}

function saveTokens(j) {
  store.set('access', j.access_token);
  if (j.refresh_token) store.set('refresh', j.refresh_token);
  store.set('expires', String(Date.now() + (j.expires_in || 3600) * 1000));
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error_description || j.error || 'Spotify sign-in failed (' + res.status + ')');
  saveTokens(j);
  return j.access_token;
}

// Call on load. Returns true if we just came back from Spotify with a code and now hold tokens.
export async function completeLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return false;
  const clean = () => { try { history.replaceState({}, '', location.pathname); } catch (e) { /* ignore */ } };
  if (q.get('error')) { clean(); throw new Error('Spotify sign-in was cancelled (' + q.get('error') + ')'); }
  if (q.get('state') !== store.get('state')) { clean(); throw new Error('Sign-in state did not match. Try connecting again.'); }
  const code = q.get('code');
  clean();
  await tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    client_id: store.get('client'),
    code_verifier: store.get('verifier'),
  });
  store.del('verifier');
  store.del('state');
  return true;
}

export function signedIn() { return !!store.get('access'); }

export function signOut() {
  for (const k of ['access', 'refresh', 'expires', 'playlist']) store.del(k);
}

let refreshing = null;
export async function accessToken(force = false) {
  const exp = Number(store.get('expires') || 0);
  if (!force && store.get('access') && Date.now() < exp - 60000) return store.get('access');
  const refresh = store.get('refresh');
  if (!refresh) {
    if (store.get('access') && !force) return store.get('access');
    throw new Error('Spotify session expired. Connect again.');
  }
  if (!refreshing) {
    refreshing = tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh, client_id: store.get('client') })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api(path, opts = {}, retry = true) {
  const t = await accessToken();
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...opts,
    headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (res.status === 401 && retry) {
    await accessToken(true);
    return api(path, opts, false);
  }
  if (res.status === 204 || res.status === 202) return null;
  const text = await res.text();
  let j = null;
  try { j = text ? JSON.parse(text) : null; } catch (e) { /* non-JSON body */ }
  if (!res.ok) {
    const err = new Error((j && j.error && (j.error.message || j.error)) || 'Spotify request failed (' + res.status + ')');
    err.status = res.status;
    throw err;
  }
  return j;
}

export async function playlists(max = 200) {
  const out = [];
  let url = '/me/playlists?limit=50';
  while (url && out.length < max) {
    const j = await api(url);
    for (const p of j.items || []) {
      if (!p) continue;
      const box = p.items || p.tracks || {};
      out.push({ id: p.id, name: p.name, total: box.total ?? null, owner: p.owner && p.owner.display_name });
    }
    url = j.next;
  }
  return out;
}

function toRecord(entry) {
  const t = entry && (entry.item || entry.track);
  if (!t || t.type !== 'track' || t.is_local || !t.uri) return null;
  const imgs = (t.album && t.album.images) || [];
  const sorted = imgs.slice().sort((a, b) => (a.width || 0) - (b.width || 0));
  const mid = sorted.find((i) => (i.width || 0) >= 280) || sorted[sorted.length - 1];
  return {
    id: t.id,
    uri: t.uri,
    title: t.name,
    artist: (t.artists || []).map((a) => a.name).join(', '),
    album: t.album && t.album.name,
    dur: (t.duration_ms || 0) / 1000,
    image: mid ? mid.url : null,
    link: t.external_urls && t.external_urls.spotify,
  };
}

// As of the February 2026 API changes the path is /items and each entry holds `item`.
// The older /tracks path and `track` key are handled too.
export async function playlistRecords(id, max = 150) {
  const out = [];
  let url = `/playlists/${id}/items?limit=50`;
  let triedOld = false;
  while (url && out.length < max) {
    let j;
    try {
      j = await api(url);
    } catch (e) {
      if (e.status === 404 && !triedOld && out.length === 0) {
        triedOld = true;
        url = `/playlists/${id}/tracks?limit=50`;
        continue;
      }
      throw e;
    }
    for (const entry of j.items || []) {
      const rec = toRecord(entry);
      if (rec && out.length < max) out.push(rec);
    }
    url = j.next;
  }
  return out;
}

function loadSdk() {
  return new Promise((resolve, reject) => {
    if (window.Spotify && window.Spotify.Player) return resolve();
    window.onSpotifyWebPlaybackSDKReady = () => resolve();
    const s = document.createElement('script');
    s.src = SDK;
    s.async = true;
    s.onerror = () => reject(new Error('The Spotify player script did not load.'));
    document.head.appendChild(s);
  });
}

// Same contract as MockEngine: prepare(rec), setPos(sec), update(dt, needleDown, speed), pos, dur, ended, ready.
export class SpotifyEngine {
  constructor(onMessage) {
    this.name = 'spotify';
    this.onMessage = onMessage || (() => {});
    this.player = null;
    this.deviceId = null;
    this.rec = null;
    this.pos = 0;
    this.dur = 0;
    this.ended = false;
    this.playing = false;
    this.pending = false;
    this.needsStart = true;
    this.last = null;
    this.retryAt = 0;
    this.error = null;
  }

  get ready() { return !!this.deviceId; }

  async connect() {
    await loadSdk();
    const player = new window.Spotify.Player({
      name: 'Needle Drop turntable',
      getOAuthToken: (cb) => { accessToken().then(cb).catch(() => {}); },
      volume: 0.85,
    });
    this.player = player;
    const fail = (label) => ({ message }) => { this.error = label + ': ' + message; this.onMessage(this.error); };
    player.addListener('initialization_error', fail('Player could not start'));
    player.addListener('authentication_error', fail('Spotify sign-in problem'));
    player.addListener('account_error', fail('Spotify Premium is required'));
    player.addListener('playback_error', fail('Playback problem'));
    player.addListener('autoplay_failed', () => this.onMessage('The browser blocked audio. Click the page and drop the needle again.'));
    player.addListener('not_ready', () => { this.deviceId = null; });
    player.addListener('player_state_changed', (s) => this._state(s));
    await new Promise((resolve, reject) => {
      player.addListener('ready', ({ device_id }) => { this.deviceId = device_id; resolve(); });
      player.connect().then((ok) => { if (!ok) reject(new Error('The Spotify player would not connect.')); });
      setTimeout(() => reject(new Error('The Spotify player timed out while connecting.')), 20000);
    });
  }

  // Browsers want a gesture before audio. Call from a click.
  activate() {
    if (this.player && this.player.activateElement) this.player.activateElement().catch(() => {});
  }

  _state(s) {
    if (!s || this.needsStart) return;
    this.last = { position: s.position, at: performance.now(), paused: s.paused };
  }

  prepare(rec) {
    if (this.playing) this._pause();
    this.rec = rec;
    this.pos = 0;
    this.dur = rec.dur;
    this.ended = false;
    this.needsStart = true;
    this.last = null;
  }

  setPos(sec) {
    this.pos = Math.max(0, Math.min(sec, this.dur));
    this.ended = false;
    this.needsStart = true;
    this.last = null;
  }

  update(dt, needleDown, speed) {
    if (!this.rec) return;
    const want = needleDown && speed > 0.85 && !this.ended && !!this.deviceId;
    if (this.playing && this.last && !this.last.paused) {
      this.pos = Math.min(this.dur, (this.last.position + (performance.now() - this.last.at)) / 1000);
    }
    if (this.playing && this.pos >= this.dur - 0.35) {
      this.ended = true;
      this._pause();
      return;
    }
    if (this.pending || performance.now() < this.retryAt) return;
    if (want && !this.playing) this._start();
    else if (!want && this.playing) this._pause();
  }

  async _start() {
    this.pending = true;
    try {
      if (this.needsStart) {
        const rec = this.rec, at = this.pos;
        await api('/me/player/play?device_id=' + encodeURIComponent(this.deviceId), {
          method: 'PUT',
          body: JSON.stringify({ uris: [rec.uri], position_ms: Math.floor(at * 1000) }),
        });
        this.needsStart = false;
        this.last = { position: at * 1000, at: performance.now(), paused: false };
      } else {
        await this.player.resume();
        this.last = { position: this.pos * 1000, at: performance.now(), paused: false };
      }
      this.playing = true;
      this.error = null;
    } catch (e) {
      this.error = e.message;
      this.retryAt = performance.now() + 4000;
      this.onMessage('Spotify: ' + e.message);
    } finally {
      this.pending = false;
    }
  }

  async _pause() {
    this.playing = false;
    this.pending = true;
    try { await this.player.pause(); } catch (e) { /* nothing playing */ }
    if (this.last) this.last = { position: this.pos * 1000, at: performance.now(), paused: true };
    this.pending = false;
  }

  halt() { if (this.playing) this._pause(); }
}
