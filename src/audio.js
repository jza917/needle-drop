// Sound: turntable effects (shared by both modes) and the demo crate's synthesised records.
import { rng } from './textures.js';

const SR = 24000;

export class Fx {
  constructor() {
    this.ctx = null;
    this.crackleGain = null;
    this.musicBus = null;
  }

  // Must be called from a user gesture the first time.
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      const ctx = this.ctx;
      this.out = ctx.createGain();
      this.out.gain.value = 0.9;
      this.out.connect(ctx.destination);
      // level taps for the mixer meters and the speaker cones: left, right, and the low end on its own
      this.meterIn = ctx.createGain();
      this.meterIn.channelCount = 2;
      this.meterIn.channelCountMode = 'explicit';
      this.meterIn.channelInterpretation = 'speakers';
      const split = ctx.createChannelSplitter(2), low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 140;
      const an = () => { const a = ctx.createAnalyser(); a.fftSize = 1024; a.smoothingTimeConstant = 0; return a; };
      this.anL = an(); this.anR = an(); this.anB = an();
      this.meterIn.connect(split);
      split.connect(this.anL, 0);
      split.connect(this.anR, 1);
      this.meterIn.connect(low);
      low.connect(this.anB);
      this.out.connect(this.meterIn);
      this._buf = new Float32Array(1024);
      this.musicBus = ctx.createBiquadFilter();
      this.musicBus.type = 'lowpass';
      this.musicBus.frequency.value = 9500;
      this.musicBus.connect(this.out);
      this.noise = this._noiseBuffer(1.5);
      this._startCrackle();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // Current loudness, or null when no audio graph is running. l and r are about 0..1, bass about 0..1.
  levels() {
    if (!this.ctx || this.ctx.state !== 'running' || !this.anL) return null;
    const rms = (a) => {
      a.getFloatTimeDomainData(this._buf);
      let s = 0;
      for (let i = 0; i < this._buf.length; i++) s += this._buf[i] * this._buf[i];
      return Math.sqrt(s / this._buf.length);
    };
    return { l: Math.min(1.4, rms(this.anL) * 3.2), r: Math.min(1.4, rms(this.anR) * 3.2), bass: Math.min(1.2, rms(this.anB) * 4.2) };
  }

  _noiseBuffer(sec) {
    const ctx = this.ctx, b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  _startCrackle() {
    const ctx = this.ctx, sec = 5.4, n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), r = rng(4242);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      lp += (r() * 2 - 1 - lp) * 0.35;
      d[i] = lp * 0.035; // surface hiss
    }
    for (let p = 0; p < 70; p++) {
      const at = Math.floor(r() * (n - 400)), amp = 0.15 + r() * r() * 0.85, len = 20 + Math.floor(r() * 90);
      const sign = r() < 0.5 ? -1 : 1;
      for (let i = 0; i < len; i++) d[at + i] += sign * amp * Math.exp(-i / (len * 0.22)) * (i % 2 ? -0.6 : 1);
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 700;
    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0;
    src.connect(hp);
    hp.connect(this.crackleGain);
    this.crackleGain.connect(this.out);
    src.start();
  }

  setCrackle(level) {
    if (!this.ctx) return;
    this.crackleGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.06);
  }

  _burst({ type = 'bandpass', f0 = 1500, f1 = 1500, q = 1, dur = 0.15, peak = 0.2, attack = 0.005 }) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  _thud(f0, f1, dur, peak) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  paper() { this._burst({ f0: 900, f1: 3200, q: 0.7, dur: 0.2, peak: 0.1, attack: 0.03 }); }
  slide() { this._burst({ f0: 2600, f1: 1200, q: 0.9, dur: 0.26, peak: 0.07, attack: 0.05 }); }
  thunk() { this._thud(120, 55, 0.12, 0.3); this._burst({ f0: 500, f1: 300, dur: 0.06, peak: 0.08 }); }
  click() { this._burst({ type: 'highpass', f0: 2200, f1: 1800, dur: 0.03, peak: 0.22, attack: 0.001 }); this._thud(320, 180, 0.04, 0.12); }
  needle() { this._thud(75, 38, 0.2, 0.5); this._burst({ type: 'highpass', f0: 1800, f1: 900, dur: 0.05, peak: 0.25, attack: 0.001 }); }
  pop() { this._burst({ type: 'highpass', f0: 1200, f1: 800, dur: 0.03, peak: 0.12, attack: 0.001 }); this._thud(60, 40, 0.08, 0.12); }
}

// ---------- demo records ----------

const SCALES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  mixo: [0, 2, 4, 5, 7, 9, 10],
};
const PROGS = [[0, 5, 3, 4], [0, 3, 4, 3], [5, 3, 0, 4], [0, 2, 5, 4], [0, 4, 5, 3], [3, 0, 4, 5]];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function renderTrack(rec) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const r = rng(rec.seed * 7919 + 13);
  const beat = 60 / rec.bpm, bar = beat * 4;
  const bars = Math.max(8, Math.round(rec.dur / bar));
  const total = bars * bar + 1.5;
  const oc = new OAC(2, Math.ceil(total * SR), SR);
  const scale = SCALES[rec.scale] || SCALES.dorian;
  const prog = PROGS[Math.floor(r() * PROGS.length)];
  const root = 45 + Math.floor(r() * 10);
  const deg = (d, oct = 0) => root + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);

  const master = oc.createGain();
  master.gain.setValueAtTime(0.85, 0);
  master.gain.setValueAtTime(0.85, Math.max(0, total - 5));
  master.gain.linearRampToValueAtTime(0.0001, total - 0.3);
  const comp = oc.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 3;
  master.connect(comp);
  comp.connect(oc.destination);

  const delay = oc.createDelay(1.5), fb = oc.createGain(), wet = oc.createGain();
  delay.delayTime.value = beat * 0.75;
  fb.gain.value = 0.34;
  wet.gain.value = 0.32;
  delay.connect(fb);
  fb.connect(delay);
  delay.connect(wet);
  wet.connect(master);

  const padLp = oc.createBiquadFilter();
  padLp.type = 'lowpass';
  padLp.frequency.value = 900 + r() * 900;
  padLp.connect(master);
  const bassLp = oc.createBiquadFilter();
  bassLp.type = 'lowpass';
  bassLp.frequency.value = 420;
  bassLp.connect(master);
  const arpLp = oc.createBiquadFilter();
  arpLp.type = 'lowpass';
  arpLp.frequency.value = 2600;
  arpLp.Q.value = 2;
  const panL = oc.createStereoPanner ? oc.createStereoPanner() : oc.createGain();
  const panR = oc.createStereoPanner ? oc.createStereoPanner() : oc.createGain();
  if (panL.pan) { panL.pan.value = -0.45; panR.pan.value = 0.45; }
  panL.connect(arpLp);
  panR.connect(arpLp);
  arpLp.connect(master);
  arpLp.connect(delay);

  const nb = oc.createBuffer(1, SR, SR), nd = nb.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;

  const tone = (type, f, t, a, d, peak, dest, detune = 0) => {
    const o = oc.createOscillator(), g = oc.createGain();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + a + d + 0.05);
  };
  const noise = (t, d, peak, type, f) => {
    const s = oc.createBufferSource(), fl = oc.createBiquadFilter(), g = oc.createGain();
    s.buffer = nb;
    fl.type = type;
    fl.frequency.value = f;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl);
    fl.connect(g);
    g.connect(master);
    s.start(t, r() * 0.5);
    s.stop(t + d + 0.02);
  };
  const kick = (t, v = 1) => {
    const o = oc.createOscillator(), g = oc.createGain();
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
    g.gain.setValueAtTime(0.7 * v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.3);
  };

  const feel = rec.feel; // lofi | disco | ambient | pop
  const steps = feel === 'disco' ? 16 : 8;
  const arpPat = Array.from({ length: 8 }, () => Math.floor(r() * 6));
  const arpOn = Array.from({ length: steps }, (_, i) => i % 2 === 0 || r() < 0.6);
  const bassOn = Array.from({ length: 8 }, (_, i) => i === 0 || r() < 0.45);
  const arpType = feel === 'disco' ? 'sawtooth' : feel === 'pop' ? 'square' : 'triangle';
  const swing = feel === 'lofi' ? 0.035 : 0;

  for (let b = 0; b < bars; b++) {
    const t0 = b * bar + 0.05;
    const d = prog[b % 4];
    const intro = b < 4, outro = b >= bars - 2;
    const brk = !intro && !outro && b >= Math.floor(bars * 0.55) && b < Math.floor(bars * 0.55) + 4;
    const late = b >= Math.floor(bars * 0.55) + 4;
    const drums = !intro && !brk && !outro && feel !== 'ambient';

    // pad
    for (const cd of [d, d + 2, d + 4, d + 7]) {
      const f = hz(deg(cd, 1));
      tone('sawtooth', f, t0, 0.35, bar * 1.05, 0.03, padLp, -7);
      tone('sawtooth', f, t0, 0.35, bar * 1.05, 0.03, padLp, 7);
    }
    // bass
    if (!intro && !outro) {
      for (let i = 0; i < 8; i++) {
        if (!bassOn[i] || (brk && i > 0)) continue;
        const t = t0 + i * beat * 0.5 + (i % 2 ? swing : 0);
        tone('triangle', hz(deg(d, -1)), t, 0.01, feel === 'ambient' ? beat * 1.6 : beat * 0.55, 0.3, bassLp);
        tone('sine', hz(deg(d, -1)), t, 0.01, beat * 0.5, 0.18, master);
      }
    }
    // arpeggio
    if (b >= 2 && !outro) {
      const stepLen = bar / steps;
      for (let i = 0; i < steps; i++) {
        if (!arpOn[i] || (intro && i % 2)) continue;
        const t = t0 + i * stepLen + (i % 2 ? swing : 0);
        const n = [d, d + 2, d + 4, d + 6, d + 7, d + 9][arpPat[(i + b) % 8]];
        tone(arpType, hz(deg(n, late ? 3 : 2)), t, 0.004, stepLen * 1.6, arpType === 'triangle' ? 0.11 : 0.05, i % 2 ? panL : panR);
      }
    }
    // drums
    if (drums) {
      for (let q = 0; q < 4; q++) {
        const t = t0 + q * beat;
        if (feel === 'disco' || q === 0 || (q === 2 && feel === 'pop')) kick(t);
        if (feel === 'lofi' && q === 2) kick(t + beat * 0.5 + swing, 0.8);
        if (q === 1 || q === 3) {
          noise(t, 0.15, 0.2, 'bandpass', 1900);
          tone('triangle', 190, t, 0.002, 0.08, 0.12, master);
        }
        for (let h = 0; h < 2; h++) {
          const off = feel === 'disco' && h === 0 ? 0.4 : 1;
          noise(t + h * beat * 0.5 + (h ? swing : 0), 0.035, 0.07 * off * (0.6 + r() * 0.5), 'highpass', 7200);
        }
      }
    } else if (feel === 'ambient' && !intro && !outro) {
      for (let q = 0; q < 4; q++) noise(t0 + q * beat, 0.03, 0.03, 'highpass', 8000);
    }
  }

  const p = oc.startRendering();
  if (p && p.then) return p;
  return new Promise((res) => { oc.oncomplete = (e) => res(e.renderedBuffer); });
}

// Plays rendered buffers with the platter's speed as the playback rate, so spin-up and spin-down bend the pitch.
export class MockEngine {
  constructor(fx) {
    this.fx = fx;
    this.name = 'demo';
    this.cache = new Map();
    this.rec = null;
    this.buffer = null;
    this.src = null;
    this.gain = null;
    this.pos = 0;
    this.dur = 0;
    this.ended = false;
    this.clock = 0;
    this.error = null;
  }

  prepare(rec) {
    this._stop();
    this.rec = rec;
    this.buffer = null;
    this.pos = 0;
    this.dur = rec.dur;
    this.ended = false;
    if (this.cache.has(rec.id)) {
      this.buffer = this.cache.get(rec.id);
      this.dur = this.buffer.duration - 1;
      return;
    }
    renderTrack(rec).then((buf) => {
      this.cache.set(rec.id, buf);
      if (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value);
      if (this.rec === rec) {
        this.buffer = buf;
        this.dur = buf.duration - 1;
      }
    }).catch((e) => { this.error = String(e); });
  }

  get ready() { return !!this.buffer; }

  setPos(sec) {
    this._stop();
    this.pos = Math.max(0, Math.min(sec, this.dur));
    this.ended = false;
  }

  _stop() {
    if (this.src) {
      try { this.src.stop(); } catch (e) { /* already stopped */ }
      this.src.disconnect();
      this.src = null;
    }
  }

  update(dt, needleDown, speed) {
    const ctx = this.fx.ctx;
    this.clock += dt;
    const audible = needleDown && speed > 0.02 && this.buffer && !this.ended && ctx;
    if (audible && !this.src) {
      this.src = ctx.createBufferSource();
      this.src.buffer = this.buffer;
      this.src.playbackRate.value = Math.max(0.001, speed);
      this.src.connect(this.fx.musicBus);
      this.src.start(0, Math.min(this.pos, this.buffer.duration - 0.05));
    }
    if (!audible && this.src) this._stop();
    if (this.src) {
      const wow = 1 + 0.0016 * Math.sin(this.clock * 3.46);
      this.src.playbackRate.value = Math.max(0.001, speed * wow);
      this.pos += speed * dt;
      if (this.pos >= this.dur) {
        this.pos = this.dur;
        this.ended = true;
        this._stop();
      }
    }
  }

  halt() { this._stop(); }
}


// Plays an artist's own audio file. Same contract as MockEngine; the platter speed bends the pitch.
// iPhone and iPad: sound from an <audio> element stays on the element. Routing it through the audio graph there
// has a history of coming out silent, and the speakers can follow a simulated pulse instead.
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
let silentSrc = null;
function silence() {      // a twentieth of a second of nothing, for starting a player inside a tap
  if (silentSrc) return silentSrc;
  const n = 400, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  silentSrc = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silentSrc;
}

// Plays the artist's own audio files. Safari and every iPhone browser only let a page start sound from inside a
// click, tap or key press, and remember that per player. So there are two long-lived players (one for files from
// this site, which can also feed the meters, one for files from elsewhere), each started once on silence inside
// the visitor's first gesture. After that the needle can start them on its own. If a browser still refuses, the
// engine reports `blocked` and the next gesture starts the music directly.
export class FileEngine {
  constructor(fx = null) {
    this.fx = fx;
    this.name = 'file';
    this.el = null;
    this.pool = {};
    this.rec = null;
    this.pos = 0;
    this.dur = 0;
    this.ended = false;
    this.error = null;
    this.blocked = false;
    this._ready = false;
    this._audible = false;
    this._starting = false;
  }

  get ready() { return this._ready; }
  get tapped() { return !!(this.el && this.el._tap); }
  get unlocked() { return !!(this.el ? this.el._blessed : (this.pool.same && this.pool.same._blessed)); }

  _player(kind) {
    if (this.pool[kind]) return this.pool[kind];
    const el = new Audio();
    el.preload = 'auto';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    for (const k of ['preservesPitch', 'mozPreservesPitch', 'webkitPreservesPitch']) if (k in el) el[k] = false;
    el._tap = kind === 'same' && !IOS ? undefined : null;     // undefined: may still be routed through the graph
    el._real = false;        // holds a record's file, not the silence used to start it
    el._blessed = false;     // has been started from inside a user gesture
    el._blessing = false;
    const mine = () => this.el === el && el._real;
    el.addEventListener('loadedmetadata', () => {
      if (!mine()) return;
      this._length();
      this._ready = true;      // iPhones do not buffer ahead of the first play, so "can play" may never come
    });
    el.addEventListener('durationchange', () => { if (mine()) this._length(); });
    el.addEventListener('canplay', () => { if (mine()) { this._length(); this._ready = true; } });
    el.addEventListener('error', () => { if (mine()) this.error = 'Could not load ' + (this.rec ? this.rec.audio : 'the file'); });
    this.pool[kind] = el;
    return el;
  }

  // The file's real length. Some browsers report 0 or nothing at first and the real figure a moment later.
  _length() {
    const d = this.el ? this.el.duration : NaN;
    if (!isFinite(d) || d <= 0 || (this.known > 0 && d < this.known * 0.9)) return;    // a part-loaded file can report a fraction of its length
    if (Math.abs(d - this.dur) > 0.01) { this.dur = d; if (this.rec) this.rec.dur = d; }
  }

  // Call from inside a click, tap or key press.
  gesture() {
    if (this.blocked && this.el && this._audible) {          // the browser refused earlier: start the music here
      const el = this.el;
      el.muted = false;
      el.play().then(() => { el._blessed = true; this.blocked = false; this.error = null; }).catch(() => {});
      return;
    }
    for (const kind of ['same', 'plain']) {
      const el = this._player(kind);
      if (el._blessed || el._blessing || !el.paused) continue;
      if (el._real) el.muted = true;                         // a record is loaded: start it unheard, stop at once
      else el.src = silence();
      el._blessing = true;
      let p;
      try { p = el.play(); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(() => { el._blessed = true; }).catch(() => {}).then(() => {
        el._blessing = false;
        if (!(this.el === el && this._audible)) el.pause();
        el.muted = false;
      });
    }
  }

  // Route the file through the audio graph so the meters and cones can follow it. Left alone until the graph
  // is running, so sound never depends on it.
  _tap() {
    const el = this.el, fx = this.fx;
    if (!el || el._tap !== undefined || !fx || !fx.ctx || fx.ctx.state !== 'running' || !fx.meterIn) return;
    try {
      const src = fx.ctx.createMediaElementSource(el);
      src.connect(fx.ctx.destination);
      src.connect(fx.meterIn);
      el._tap = src;
    } catch (e) { el._tap = null; }
  }

  prepare(rec) {
    this.halt();
    let same = false;
    try { same = new URL(rec.audio, location.href).origin === location.origin; } catch (e) { /* treat as elsewhere */ }
    const el = this._player(same ? 'same' : 'plain');
    this.el = el;
    this.rec = rec;
    this.pos = 0;
    this.dur = this.known = rec.dur || 0;      // the length the settings gave, or an earlier measurement
    this.ended = false;
    this.error = null;
    this.blocked = false;
    this._ready = false;
    this._audible = false;
    this._starting = false;
    this._seek = null;
    el._real = true;
    el.muted = false;
    el.src = rec.audio;
    el.load();
  }

  setPos(sec) {
    this.pos = Math.max(0, Math.min(sec, this.dur || sec));
    this.ended = false;
    // A player that has not loaded far enough drops or clamps a seek (iPhones do before the first play).
    // Remember where the needle went, and keep asking in update() until the player is really there.
    this._seek = this.pos;
    this._seekWait = 0.3;
    this._seekLeft = 6;
    if (this.el) { try { this.el.currentTime = this.pos; } catch (e) { /* not seekable yet */ } }
  }

  _settle(dt) {
    const el = this.el;
    if (this._seek == null) return false;
    if (Math.abs(el.currentTime - this._seek) < 1.5 || (this._seekLeft -= dt) <= 0) { this._seek = null; return false; }
    if ((this._seekWait -= dt) <= 0 && el.readyState >= 1) {
      this._seekWait = 0.3;
      try { el.currentTime = this._seek; } catch (e) { /* still not seekable */ }
    }
    return true;
  }

  update(dt, needleDown, speed) {
    const el = this.el;
    if (!el) return;
    if (el._real) this._length();
    const audible = needleDown && speed > 0.07 && this._ready && !this.ended;
    this._audible = audible;
    if (audible) {
      const rate = Math.max(0.0625, Math.min(4, speed));
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;
      el.volume = Math.min(1, speed * 1.2) * 0.9;
      this._tap();
      if (el._tap && this.fx.ctx.state !== 'running') this.fx.ctx.resume().catch(() => {});   // a tapped player is only heard through the graph
      const settling = this._settle(dt);           // not yet where the needle is: stay quiet rather than play the wrong part
      if (!el._blessing && el.muted !== settling) el.muted = settling;
      if (el.paused && !this._starting && !this.blocked) {
        this._starting = true;
        el.play().then(() => { el._blessed = true; }).catch((e) => {
          if (e && e.name === 'NotAllowedError') this.blocked = true;
          else if (!e || e.name !== 'AbortError') this.error = 'The browser could not play this file: ' + (e && e.message);
        }).then(() => { this._starting = false; });
      }
      if (!settling) {
        this.pos = el.currentTime;
        if (el.ended || (this.dur > 0 && this.pos >= this.dur - 0.05)) { this.ended = true; el.pause(); }
      }
    } else {
      this.blocked = false;      // the next needle drop gets a fresh try
      if (!el.paused && !el._blessing) el.pause();
    }
  }

  halt() { if (this.el && !this.el.paused && !this.el._blessing) this.el.pause(); this._audible = false; }
}
