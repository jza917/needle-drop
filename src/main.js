// Needle Drop: a wall of records and a turntable you operate by hand.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import deckGlb from './deck.glb';
import {
  hash, woodTexture, wallTexture, grooveTextures, sheenTexture, labelTexture,
  coverTexture, fallbackCover, backCoverTexture, counterTexture, concreteWallTexture, averageColor, PALETTES,
} from './textures.js';
import { Fx, MockEngine, FileEngine } from './audio.js';
import { createBooth, BOOTH, COUNTER_SPK } from './booth.js';
import { filesFromDrop, hasFiles, buildCrate, saveCrate, savedCrate, forgetCrate, durationOf } from './crate.js';
import * as sp from './spotify.js';
import { DiscordSDK } from '@discord/embedded-app-sdk';

// Inside Discord the page is served from <application id>.discordsays.com as an Activity.
// Building the SDK object starts Discord's handshake; nothing else here depends on it.
const inDiscord = /\.discordsays\.com$/.test(location.hostname);
let discordState = inDiscord ? 'connecting' : 'off';
let discordSdk = null;
if (inDiscord) {
  try {
    discordSdk = new DiscordSDK(location.hostname.split('.')[0]);
    discordSdk.ready().then(() => { discordState = 'ready'; }, () => { discordState = 'failed'; });
  } catch (e) {
    discordState = 'failed';
  }
}

// ---------- small helpers ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const fmt = (s) => { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const $ = (id) => document.getElementById(id);

// ---------- demo crate ----------
const DEMO = [
  ['Low Tide Motel', 'Marigold Static', 'lofi', 78, 'dorian', 84, 'Vacancy'],
  ['Paper Lanterns', 'The Quiet Engines', 'ambient', 80, 'lydian', 96, 'Small Hours'],
  ['Night Bus to Nowhere', 'Oda Vale', 'pop', 104, 'aeolian', 88, 'Last Stop'],
  ['Cassette Summer', 'Hollow Pines Radio', 'disco', 116, 'major', 92, 'Tape Hiss Forever'],
  ['Glass Elevator', 'Minor Planets Club', 'pop', 108, 'mixo', 76, 'Up and Up'],
  ['Salt & Neon', 'Yuki Arrow', 'disco', 122, 'dorian', 90, 'Boardwalk Chemistry'],
  ['Backyard Satellites', 'Fern & the Ferns', 'lofi', 84, 'major', 80, 'Dish on the Roof'],
  ['Slow Machines', 'Tessellate', 'ambient', 72, 'aeolian', 100, 'Idle'],
  ['Honey on the Wire', 'Lou Castellane', 'lofi', 88, 'mixo', 72, 'Telephone Pole Sermons'],
  ['Kaiju Lullaby', 'Moth Parade', 'ambient', 76, 'lydian', 94, 'Sleep, Big One'],
  ['Third Shift Bloom', 'Porchlight Union', 'pop', 98, 'dorian', 86, 'Graveyard Greenhouse'],
  ['Static Bouquet', 'Avenue Ghosts', 'disco', 118, 'aeolian', 82, 'Florist of Noise'],
  ['Orbit for Beginners', 'Camphor', 'pop', 112, 'major', 78, 'Step One'],
  ['Velvet Arithmetic', 'Dial Tone Choir', 'lofi', 82, 'lydian', 90, 'Plush Math'],
].map((d, i) => ({
  id: 'demo' + i, title: d[0], artist: d[1], feel: d[2], bpm: d[3], scale: d[4], dur: d[5], album: d[6],
  seed: hash(d[0]) % 100000, style: i % 7, palette: (i * 5 + 2) % 8,
}));

// ---------- scene constants (1 unit = 10 cm) ----------
const S = 3.15;            // sleeve edge
const R = 1.5;             // record radius
const WALL_Z = -2.6;
const PITCH = 3.45;        // shelf column spacing
const ROW_H = 3.45;        // shelf row spacing
const LEAN = 0.13;         // shelf sleeves lean back
const TT = { x: 1.5, z: 1.45 };
const PLINTH = { w: 4.6, h: 0.62, d: 3.7 };   // h is the top plate height; matches H in blender/build_deck.py
const SPINDLE = V(TT.x - 0.55, 0, TT.z);
const REC_Y = PLINTH.h + 0.13 + 0.02 + 0.011;
const REC_TOP = REC_Y + 0.011;
const PIVOT = V(TT.x + 1.75, PLINTH.h, TT.z - 1.15);
const ARM_L = 2.45;
const ARM_PIVOT_H = 0.42;   // tilt axis above the plinth; the tube rides about 0.24 above the record
const LEVER = V(TT.x - 1.95, PLINTH.h, TT.z + 1.5);
const RPM33 = (33.333 / 60) * Math.PI * 2;
const H_REST = 0.17, H_UP = 0.3;
const LAMP = V(TT.x - 1.95, PLINTH.h, TT.z - 1.5);   // pop-up lamp, back left of the top plate
const SLIDE = 1.55;        // how far the disc peeks out of its sleeve

const stylusAt = (phi) => V(PIVOT.x - Math.sin(phi) * ARM_L, REC_TOP, PIVOT.z + Math.cos(phi) * ARM_L);
const radiusAt = (phi) => { const p = stylusAt(phi); return Math.hypot(p.x - SPINDLE.x, p.z - SPINDLE.z); };
function solvePhi(target) {
  let prev = radiusAt(0);
  for (let phi = 0.002; phi < 1.3; phi += 0.002) {
    const r = radiusAt(phi);
    if (prev > target && r <= target) return phi;
    prev = r;
  }
  return 1;
}
const PHI_OUT = solvePhi(1.44);
const PHI_IN = solvePhi(0.62);

// ---------- renderer ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // honours shadow.radius for soft edges

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0f0e);
const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 120);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

// Soft room light: a broad warm key with gentle shadows, plenty of bounce. Lounge mode dims all of it.
const K_KEY = 2.1, K_HEMI = 1.0, K_FILL = 0.45, K_ENV = 0.45;
const hemi = new THREE.HemisphereLight(0xfff1dd, 0x2b221a, K_HEMI);
scene.add(hemi);
const key = new THREE.SpotLight(0xffe3c2, K_KEY, 0, 1.0, 1.0, 0);
key.position.set(-5, 16, 13);
key.target.position.set(0, 3, -1);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.radius = 5;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.03;
key.shadow.camera.near = 4;
key.shadow.camera.far = 45;
if ('intensity' in key.shadow) key.shadow.intensity = 0.72;
scene.add(key, key.target);
const fill = new THREE.DirectionalLight(0xa9c0ff, K_FILL);
fill.position.set(8, 6, 6);
scene.add(fill);
scene.environmentIntensity = K_ENV;

// Post chain: scene to a float target, ambient occlusion over it, then the film pass.
// Film pass: one full-screen shader adds halation, a soft
// vignette, a touch of colour fringing, a lifted and slightly warm print curve, and grain.
const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType });
rt.texture.generateMipmaps = true;                       // blurred copies of the frame feed the halation
rt.texture.minFilter = THREE.LinearMipmapLinearFilter;
const film = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: {
    tScene: { value: null }, uRes: { value: new THREE.Vector2(4, 4) }, uTime: { value: 0 },
    uGrain: { value: 0.05 }, uVig: { value: 0.7 }, uHal: { value: 0.5 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tScene; uniform vec2 uRes; uniform float uTime, uGrain, uVig, uHal; varying vec2 vUv;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 fr = c * r2 * 0.004;
      vec3 col = vec3(texture2D(tScene, vUv + fr).r, texture2D(tScene, vUv).g, texture2D(tScene, vUv - fr).b);
      // halation: only what is brighter than paper white bleeds, warm, from blurred mip levels
      vec2 px = 28.0 / uRes;
      vec3 wide = (textureLod(tScene, vUv + px * vec2(1.0, 1.0), 5.0).rgb + textureLod(tScene, vUv + px * vec2(-1.0, 1.0), 5.0).rgb
                 + textureLod(tScene, vUv + px * vec2(1.0, -1.0), 5.0).rgb + textureLod(tScene, vUv + px * vec2(-1.0, -1.0), 5.0).rgb) * 0.25;
      vec3 tight = textureLod(tScene, vUv, 3.0).rgb;
      vec3 glow = max(tight - 3.2, 0.0) * 0.5 + max(wide - 2.2, 0.0) * 1.4; // lamps and lit icons only, not white paper
      col += glow * vec3(1.0, 0.46, 0.26) * uHal;
      col *= mix(1.0, smoothstep(0.92, 0.2, length(c * vec2(1.0, 0.86))), uVig);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      vec3 o = clamp(gl_FragColor.rgb, 0.0, 1.0);
      o = mix(o, o * o * (3.0 - 2.0 * o), 0.14);
      o = o * 0.935 + vec3(0.034, 0.029, 0.026);
      float l = dot(o, vec3(0.299, 0.587, 0.114));
      o = mix(vec3(l), o, 0.92) * vec3(1.02, 1.0, 0.965);
      float g = hash(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(17.0, 29.0)) - 0.5;
      o += g * uGrain * (1.0 - l * 0.55);
      gl_FragColor = vec4(o, 1.0);
    }`,
});
const composer = new EffectComposer(renderer, rt);
for (const t of [composer.renderTarget1, composer.renderTarget2]) {
  t.texture.generateMipmaps = true;
  t.texture.minFilter = THREE.LinearMipmapLinearFilter;
}
composer.addPass(new RenderPass(scene, camera));
// ambient occlusion: contact shading where sleeves meet ledges, the deck meets the console, the record meets the mat
const aoPass = new GTAOPass(scene, camera, 4, 4);
aoPass.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.3, thickness: 1.2, scale: 1.2, samples: 12, screenSpaceRadius: false });
aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
aoPass.blendIntensity = 0.95;
composer.addPass(aoPass);
composer.addPass(new ShaderPass(film, 'tScene'));

// ---------- materials ----------
const wood = woodTexture(11);
const mConsole = new THREE.MeshStandardMaterial({ map: woodTexture(11, '#4d301c', '#24140a', '#7a5231', [7, 2]), roughness: 0.5 });
const mWood = new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 });
const mWall = new THREE.MeshStandardMaterial({ map: wallTexture(5), roughness: 0.96 });
const mPlinth = new THREE.MeshPhysicalMaterial({ color: 0xe9e1d0, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4 });
const mMetal = new THREE.MeshStandardMaterial({ color: 0xcfcfca, metalness: 1, roughness: 0.3 });
const mDark = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.55, metalness: 0.2 });
const mRubber = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.92 });
const mAccent = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.42 });
const mPaper = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.85 });
const mGold = new THREE.MeshStandardMaterial({ color: 0xe6b450, metalness: 1, roughness: 0.24, envMapIntensity: 2.6 });
const mHit = new THREE.MeshBasicMaterial({ visible: false });
const grooves = grooveTextures();
const mVinyl = new THREE.MeshStandardMaterial({ color: 0xffffff, map: grooves.map, bumpMap: grooves.bump, bumpScale: 0.6, roughness: 0.28, metalness: 0.1, envMapIntensity: 1.6 });
const mVinylSide = new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.3 });
const mHandVinyl = mVinyl.clone(), mHandSide = mVinylSide.clone();     // the record peeking from a sleeve held in the hand

function mesh(geo, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}
const box = (w, h, d, mat) => mesh(new THREE.BoxGeometry(w, h, d), mat);
const cyl = (r, h, mat, seg = 48) => mesh(new THREE.CylinderGeometry(r, r, h, seg), mat);

function textPlane(text, w, h, color = '#3a352c', px = 30) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = Math.round((512 * h) / w);
  const ctx = c.getContext('2d');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.userData.setText = (txt) => {
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
    let size = px;
    do { ctx.font = `500 ${size}px 'DM Mono', ui-monospace, monospace`; size -= 2; } while (size > 10 && ctx.measureText(txt).width > c.width - 24);
    ctx.fillText(txt, c.width / 2, c.height / 2);
    t.needsUpdate = true;
  };
  m.userData.setText(text);
  return m;
}

// ---------- room ----------
const wall = mesh(new THREE.PlaneGeometry(120, 40), mWall, false, true);
wall.position.set(0, 14, WALL_Z);
scene.add(wall);
const consoleTop = box(120, 0.6, 14, mConsole);
consoleTop.position.set(0, -0.3, WALL_Z + 7);
consoleTop.castShadow = false;
scene.add(consoleTop);

const ledges = [];
for (let i = 0; i < 5; i++) {   // a tall phone screen shows four rows; the booth display adds a top rail
  const l = box(120, 0.09, 0.62, mWood);
  l.position.set(0, 0, WALL_Z + 0.31);
  scene.add(l);
  ledges.push(l);
}

// ---------- shelf ----------
const shelfGroup = new THREE.Group();
scene.add(shelfGroup);
const sleeveGeo = new THREE.BoxGeometry(S, S, 0.05);
// the listening-bar room (theme.room = 'booth'): back-lit display, booth block, speakers on stands, mixer
const booth = createBooth({ WALL_Z, PITCH, ROW_H, S, LEAN, mConsole, mixerAt: { x: 5.85, z: 1.5 }, glow: 1.55, spill: 0.18 });
booth.room.visible = booth.grid.visible = booth.counter.visible = false;
scene.add(booth.room, booth.counter);
shelfGroup.add(booth.grid);
let sleeves = [];   // { rec, mesh, mat, hov, slot:{pos,quat} }
let records = [];
let mode = 'demo';

// ---------- turntable ----------
const deck = new THREE.Group();
scene.add(deck);
const platterGroup = new THREE.Group();
platterGroup.position.set(SPINDLE.x, PLINTH.h, SPINDLE.z);
deck.add(platterGroup);
const matMark = textPlane('NEEDLE DROP', 0.9, 0.12, '#ffffff', 34);   // white ink, tinted to suit the mat
matMark.material.color.set('#4a1505');
matMark.position.set(0, 0.1514, 0.78);
platterGroup.add(matMark);
// tonearm
const armYaw = new THREE.Group();
armYaw.position.copy(PIVOT);
deck.add(armYaw);
const armTilt = new THREE.Group();
armTilt.position.y = ARM_PIVOT_H;
armYaw.add(armTilt);
const armHit = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 1.5), mHit);
armHit.position.set(0, -0.08, 2.0);
armTilt.add(armHit);
const armHit2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.16, 1.3), mHit);
armHit2.position.set(0, 0, 0.75);
armTilt.add(armHit2);
// start lever
const leverGroup = new THREE.Group();
leverGroup.position.copy(LEVER);
deck.add(leverGroup);
const leverHit = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.2, 0.8), mHit);
leverHit.position.y = 0.08;
leverGroup.add(leverHit);
// pop-up lamp: rises from the top plate and lights the record
const lampGroup = new THREE.Group();
lampGroup.position.copy(LAMP);
deck.add(lampGroup);
const lampHit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), mHit);
lampHit.position.set(LAMP.x, LAMP.y + 0.18, LAMP.z);
deck.add(lampHit);
const lampLight = new THREE.SpotLight(0xffb36b, 0, 0, 0.66, 0.9, 0);
lampLight.position.set(LAMP.x - 0.3, LAMP.y + 1.3, LAMP.z - 0.3);
lampLight.target.position.set(SPINDLE.x + 0.3, REC_TOP, SPINDLE.z + 0.3);
lampLight.castShadow = true;
lampLight.shadow.mapSize.set(1024, 1024);
lampLight.shadow.radius = 4;
lampLight.shadow.bias = -0.001;
lampLight.shadow.normalBias = 0.03;
lampLight.shadow.camera.near = 0.3;
lampLight.shadow.camera.far = 14;
lampLight.visible = false;
scene.add(lampLight, lampLight.target);
// where the lamp lands: a warm wash over the platter, strongest on the lamp's side
const lampPool = new THREE.Mesh(new THREE.CircleGeometry(1.57, 64), new THREE.MeshBasicMaterial({
  map: (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const dx = LAMP.x - SPINDLE.x, dz = LAMP.z - SPINDLE.z, n = Math.hypot(dx, dz);
    const gx = 128 + (dx / n) * 96, gy = 128 + (dz / n) * 96;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 230);
    g.addColorStop(0, 'rgba(255,186,110,0.8)');
    g.addColorStop(0.4, 'rgba(255,150,70,0.2)');
    g.addColorStop(1, 'rgba(255,130,50,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(128, 128, 127, 0, 6.2832);
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })(),
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0,
}));
lampPool.rotation.x = -Math.PI / 2;
lampPool.position.set(SPINDLE.x, REC_TOP + 0.008, SPINDLE.z);
lampPool.visible = false;
scene.add(lampPool);
// a small light that travels with a sleeve held in the hand, so it reads in any room light
const handLight = new THREE.SpotLight(0xfff0dc, 0, 0, 0.3, 0.6, 0);
scene.add(handLight, handLight.target);

// The deck is modelled in Blender (blender/build_deck.py) at real scale in metres. Each named node has its
// origin on its pivot, so it drops straight into the matching rig group here at ten times scale.
// ---- showcase theme: deck colour, vinyl colour, counter material ----
const theme = { deck: '#1b1c1f', vinyl: '#070707', translucent: false, mat: 'stock', counter: 'walnut', room: 'shelf', speakers: false, wall: 'plaster', shelf: 'stock' };
let plateMat = null, baseMat = null, feltMat = null, feltStock = null;
const _deckCol = new THREE.Color();
// Dark colours read as painted metal. Light colours read as moulded plastic: no metal, a base close to the top.
function paintDeck() {
  _deckCol.set(theme.deck);
  const lum = 0.2126 * _deckCol.r + 0.7152 * _deckCol.g + 0.0722 * _deckCol.b;
  const k = THREE.MathUtils.smoothstep(lum, 0.12, 0.4);
  if (plateMat) {
    plateMat.color.copy(_deckCol);
    plateMat.metalness = THREE.MathUtils.lerp(0.55, 0.02, k);
    plateMat.roughness = THREE.MathUtils.lerp(0.5, 0.58, k);
    plateMat.envMapIntensity = THREE.MathUtils.lerp(2.2, 0.6, k);
  }
  if (baseMat) {
    baseMat.color.copy(_deckCol).multiplyScalar(THREE.MathUtils.lerp(0.45, 0.8, k));
    baseMat.envMapIntensity = THREE.MathUtils.lerp(2.2, 0.6, k);
  }
  // slip mat: the model's own colour unless the theme names one
  if (feltMat) {
    if (theme.mat && theme.mat !== 'stock') feltMat.color.set(theme.mat); else feltMat.color.copy(feltStock);
    feltMat.envMapIntensity = (!theme.mat || theme.mat === 'stock') ? 2.2 : 0.5;   // a chosen felt stays matte
    const c = feltMat.color, fl = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    if (!theme.mat || theme.mat === 'stock') matMark.material.color.set('#4a1505');
    else if (fl < 0.12) matMark.material.color.set('#85878c');   // pale print on a dark mat
    else matMark.material.color.copy(c).multiplyScalar(0.3);
  }
}
// Two records can be out at once: one on the stand or platter, one held up for a look. Each is pressed in
// its own colour when its settings give one, else the theme's.
let vinylCol = '#070707', recVinyl = null;      // on the stand or platter
let handCol = '#070707', handVinyl = null;      // peeking from the sleeve in the hand
const GROOVES = new Map([[vinylCol, grooves]]);
function groovesFor(col) {
  let g = GROOVES.get(col);
  if (!g) {
    if (GROOVES.size >= 16) {       // the design panel's colour picker can ask for many: keep the cache small
      for (const [k, old] of GROOVES) { if (k !== vinylCol && k !== handCol) { old.map.dispose(); old.bump.dispose(); GROOVES.delete(k); break; } }
    }
    g = grooveTextures(col);
    GROOVES.set(col, g);
  }
  return g;
}
// Translucent vinyl: you see a little of what is under it, and it carries its own colour when lit.
function dressVinyl(face, side, col) {
  const clear = !!theme.translucent, g = groovesFor(col);
  face.map = g.map;
  face.bumpMap = g.bump;
  side.color.set(col).multiplyScalar(0.8);
  for (const m of [face, side]) {
    m.transparent = clear;
    m.opacity = clear ? (m === face ? 0.74 : 0.62) : 1;
    m.needsUpdate = true;
  }
  face.emissive.set(clear ? col : '#000000');
  face.emissiveMap = clear ? face.map : null;
  face.roughness = clear ? 0.16 : 0.28;
  face.metalness = clear ? 0 : 0.1;
  side.emissive.set(clear ? col : '#000000');
  side.emissiveIntensity = clear ? 0.5 : 0;
}
function setVinyl(col = recVinyl) {
  recVinyl = col || null;
  vinylCol = recVinyl || theme.vinyl;
  dressVinyl(mVinyl, mVinylSide, vinylCol);
  // the needle placement ring has to stand off the record: orange on black vinyl, pale on coloured, dark on very light
  const c = _deckCol.set(vinylCol), lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  landing.material.color.set(lum < 0.03 ? 0xff7a3c : lum > 0.3 ? 0x1b1b1d : 0xfff3df);
}
function setHandVinyl(col = handVinyl) {
  handVinyl = col || null;
  handCol = handVinyl || theme.vinyl;
  dressVinyl(mHandVinyl, mHandSide, handCol);
}
const WALLS = { plaster: mWall.map }, SHELVES = { stock: mWood.map };
function applyTheme(t) {
  const before = { ...theme };
  Object.assign(theme, t || {});
  theme.counter = String(theme.counter || 'walnut').toLowerCase().replace(/[^a-z]/g, '');
  if (theme.counter !== before.counter || !applyTheme.done) {
    const c = counterTexture(theme.counter);
    if (mConsole.map) mConsole.map.dispose();
    mConsole.map = c.map;
    mConsole.roughness = c.roughness;
    mConsole.metalness = c.metalness;
    mConsole.needsUpdate = true;
  }
  setVinyl();
  setHandVinyl();
  // back wall and shelves (shelf room)
  theme.wall = theme.wall === 'concrete' ? 'concrete' : 'plaster';
  theme.shelf = ['walnut', 'oak'].includes(theme.shelf) ? theme.shelf : 'stock';
  if (theme.wall !== before.wall) {
    WALLS[theme.wall] = WALLS[theme.wall] || concreteWallTexture();
    mWall.map = WALLS[theme.wall];
    mWall.roughness = theme.wall === 'concrete' ? 0.9 : 0.96;
    mWall.needsUpdate = true;
    document.body.classList.toggle('lightwall', theme.wall === 'concrete');
  }
  if (theme.shelf !== before.shelf) {
    SHELVES[theme.shelf] = SHELVES[theme.shelf] || (theme.shelf === 'walnut' ? woodTexture(31, '#4a3020', '#22140b', '#6e4a2e') : woodTexture(23, '#b48d5c', '#8d6c42', '#d8b888'));
    mWood.map = SHELVES[theme.shelf];
    mWood.needsUpdate = true;
  }
  theme.room = theme.room === 'booth' ? 'booth' : 'shelf';
  theme.speakers = !!theme.speakers;
  if (theme.room !== before.room || theme.speakers !== before.speakers || !applyTheme.done) setRoom();
  applyTheme.done = true;
  paintDeck();
}
// What the meters and cones follow. Real loudness when the sound runs through the page's own audio graph
// (demo records, and showcase files once tapped). Spotify's player gives the page no audio, so there it is a stand-in pulse.
let boothT = 0, simPhase = 0;
const lvOut = { l: 0, r: 0, bass: 0, real: false };
function readLevels(dt) {
  const playing = engine.name === 'spotify' ? !!engine.playing : (needleDown && speed > 0.3 && engine.ready && !engine.ended);
  const real = (engine === mock || (engine === fileEngine && fileEngine.tapped)) ? fx.levels() : null;
  if (real) { lvOut.l = real.l; lvOut.r = real.r; lvOut.bass = real.bass; lvOut.real = true; return lvOut; }
  lvOut.real = false;
  if (!playing) { lvOut.l = lvOut.r = lvOut.bass = 0; return lvOut; }
  simPhase += dt * 2.05 * Math.max(0.2, speed);
  const kick = Math.exp(-(simPhase % 1) * 7), hat = Math.exp(-((simPhase * 2 + 0.5) % 1) * 9) * 0.3, k = Math.min(1, speed);
  lvOut.bass = kick * 0.95 * k;
  lvOut.l = (0.3 + 0.32 * kick + hat * 0.25 + Math.random() * 0.06) * k;
  lvOut.r = (0.3 + 0.32 * kick + hat * 0.25 + Math.random() * 0.06) * k;
  return lvOut;
}
// Room: the wood shelves on a green wall, or the listening-bar booth.
const ROOM_LIGHT = { shelf: { key: 1, hemi: 1, fill: 1, env: 1 }, booth: { key: 0.62, hemi: 0.42, fill: 0.45, env: 0.8 } };
function setRoom() {
  const on = theme.room === 'booth';
  booth.room.visible = booth.grid.visible = on;
  booth.counter.visible = !on && theme.speakers;   // shelf room: speakers stand on the counter (the booth has its own on stands)
  consoleTop.visible = !on;
  wall.material = on ? booth.wallMat : mWall;
  for (const l of ledges) l.material = on ? booth.frameMat : mWood;
  scene.background.set(on ? 0x090807 : 0x0b0f0e);
  if (L) computeLayout();
}

let glowMat = null, startCap = null, modelReady = false;
let iconPlay = null, iconStop = null, lampGlowMat = null, lampCapMat = null;
function mountDeck(gltf) {
  const root = gltf.scene;
  const take = (name) => {
    const o = root.getObjectByName(name);
    o.removeFromParent();
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    const w = new THREE.Group();
    w.scale.setScalar(10);
    w.add(o);
    return w;
  };
  const tilt = take('ArmTilt'); // before ArmYaw, which is its parent in the file
  const bodyWrap = take('Body');
  bodyWrap.position.set(TT.x, 0, TT.z);
  deck.add(bodyWrap);
  platterGroup.add(take('Platter'));
  armYaw.add(take('ArmYaw'));
  armTilt.add(tilt);
  startCap = take('Start');
  leverGroup.add(startCap);
  iconPlay = startCap.getObjectByName('IconPlay');
  iconStop = startCap.getObjectByName('IconStop');
  lampGroup.add(take('Lamp'));
  deck.traverse((o) => {
    if (!o.isMesh || o.material === mHit || o.material.transparent) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.material.envMapIntensity = 2.2;
    if (o.material.name === 'StartGlow') glowMat = o.material;
    if (o.material.name === 'LampGlow') lampGlowMat = o.material;
    if (o.material.name === 'LampCap') lampCapMat = o.material;
    if (o.material.name === 'Plate') plateMat = o.material;
    if (o.material.name === 'Base') baseMat = o.material;
    if (o.material.name === 'Felt') { feltMat = o.material; feltStock = o.material.color.clone(); }
    // // takes room and lamp light
  });
  paintDeck();
  modelReady = true;
}

// ---------- now-playing stand ----------
const stand = new THREE.Group();
scene.add(stand);
let boardName = null, boardBack = null;
{
  const base = box(3.45, 0.14, 0.9, mGold);
  base.position.set(0, 0.07, -0.18);
  stand.add(base);
  const board = new THREE.Group(); // leans back with the sleeve; its lettering shows when the stand is empty
  board.position.set(0, 0.14, 0.08 - 0.07);
  board.rotation.x = -0.2;
  stand.add(board);
  const back = box(3.3, 2.3, 0.07, new THREE.MeshStandardMaterial({ color: 0x2c2d30, roughness: 0.82 })); // dark grey card, white type
  back.position.set(0, 1.15, 0);
  board.add(back);
  boardBack = back;
  const tag = textPlane('NOW PLAYING', 2.4, 0.3, '#ffffff', 40);
  tag.rotation.x = 0;
  tag.position.set(0, 1.45, 0.037);
  board.add(tag);
  boardName = textPlane('DEMO CRATE', 2.8, 0.24, '#ffffff', 30); // the playlist the wall is showing
  boardName.rotation.x = 0;
  boardName.position.set(0, 1.08, 0.037);
  board.add(boardName);
}
const standAnchor = new THREE.Object3D(); // where a sleeve sits on the stand
stand.add(standAnchor);

// ---------- the record (one disc, re-labelled per sleeve) ----------
const record = new THREE.Group();
record.visible = false;
scene.add(record);
const recSpin = new THREE.Group();
record.add(recSpin);
const disc = mesh(new THREE.CylinderGeometry(R, R, 0.022, 96), [mVinylSide, mVinyl, mVinyl]);
disc.renderOrder = 1;
recSpin.add(disc);
const labelMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
const label = new THREE.Mesh(new THREE.CircleGeometry(0.5, 48), labelMat);
label.rotation.x = -Math.PI / 2;
label.position.y = 0.0118;
recSpin.add(label);
const sheen = new THREE.Mesh(new THREE.CircleGeometry(R, 64),
  new THREE.MeshBasicMaterial({ map: sheenTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6, toneMapped: false }));
sheen.rotation.x = -Math.PI / 2;
sheen.position.y = 0.0125;
sheen.renderOrder = 2;
record.add(sheen);
const landing = new THREE.Mesh(new THREE.RingGeometry(0.988, 1, 96),
  new THREE.MeshBasicMaterial({ color: 0xff7a3c, transparent: true, opacity: 0, depthWrite: false }));
landing.rotation.x = -Math.PI / 2;
landing.renderOrder = 6;        // after the record, so translucent vinyl cannot wash the ring out
landing.position.set(SPINDLE.x, REC_TOP + 0.004, SPINDLE.z);
scene.add(landing);
// a second disc that only ever peeks from the open edge of a sleeve held in the hand
const handDisc = mesh(new THREE.CylinderGeometry(R, R, 0.02, 64), [mHandSide, mHandVinyl, mHandVinyl]);
handDisc.visible = false;
scene.add(handDisc);
const Q_FLAT = new THREE.Quaternion();
const Q_X90 = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2);

// ---------- state ----------
const fx = new Fx();
const mock = new MockEngine(fx);
const fileEngine = new FileEngine(fx);
// Safari and iPhone browsers only start sound from inside a tap, click or key press: give the players every one.
for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'touchend', 'click', 'keydown']) {
  window.addEventListener(ev, () => fileEngine.gesture(), { capture: true, passive: true });
}
let showcase = null;          // the artist showcase settings, when this page is one
let spEngine = null;
let engine = mock;

let L = null;                 // layout
let focus = 0, focusTarget = 0;
let clockT = 0, lastPress = -10, listenAmt = 0;   // booth: the sit-back view while a record plays
const _dp = new THREE.Vector3(), _dl = new THREE.Vector3();
let scroll = 0, scrollTarget = 0, scrollVel = 0;
let out = -1;                 // index of the sleeve that is off the shelf
let recState = 'none';        // none | sleeve | drag | fly | platter
let recSlide = 0;
let spinOffset = 0;
let busy = false;
let motorOn = false, speed = 0, platterAngle = 0;
let armState = 'rest';        // rest | drag | lowering | down | returning
let armPhi = 0, armH = H_REST;
let needleDown = false;
let runout = 0, popAt = 0;
let hovered = -1;
let inHand = -1;              // index of the sleeve held up for a look, or -1
let handFollow = false, flipAngle = 0, flipped = false, handAmt = 0;
let loungeOn = false, lounge = 0, lampUp = 0;
let handMesh = null, peekAmt = 0;   // the sleeve last held, and how far its disc peeks out
let ptrX = 0, ptrY = 0;       // mouse position over the canvas, -1 to 1
let tiltYaw = 0.2, tiltPitch = -0.07;
let snapAmt = 0;
let watching = false, clipSeen = false;   // test aid: note any frame where something cuts through the board or a cover
let collectionName = 'Demo crate';
let time = 0;
let manual = false;
const pageErrors = [];
// set at build time for a hosted copy, or on the page as <html data-client="...">
const DEFAULT_CLIENT = (typeof __CLIENT_ID__ === 'string' && __CLIENT_ID__) || document.documentElement.dataset.client || '';
const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); // camera cuts instead of gliding

// ---------- tweens (driven by step(), so tests can fast-forward) ----------
let tweens = [];
function tw(dur, fn, done, e = ease) { tweens.push({ t: 0, dur, fn, done, e }); }
function updateTweens(dt) {
  for (let i = 0; i < tweens.length; i++) {
    const w = tweens[i];
    w.t += dt;
    const k = Math.min(1, w.t / w.dur);
    w.fn(w.e(k));
    if (k >= 1) {
      tweens.splice(i--, 1);
      if (w.done) w.done();
    }
  }
}
function tweenPose(obj, getTo, dur, done, arc = 0, via = null) {
  const p0 = obj.position.clone(), q0 = obj.quaternion.clone();
  tw(dur, (k) => {
    const to = getTo();
    if (via) {
      // curve through a control point, so the path can come in over or in front of something
      const c = via(), a = (1 - k) * (1 - k), b = 2 * (1 - k) * k, d = k * k;
      obj.position.set(p0.x * a + c.x * b + to.pos.x * d, p0.y * a + c.y * b + to.pos.y * d, p0.z * a + c.z * b + to.pos.z * d);
    } else {
      obj.position.lerpVectors(p0, to.pos, k);
      obj.position.y += arc * Math.sin(Math.PI * k);
    }
    obj.quaternion.slerpQuaternions(q0, to.quat, k);
  }, done);
}

// ---------- layout and camera ----------
function fitPose(points, pitch, margin = 1.1) {
  const t = Math.tan((camera.fov * Math.PI) / 360);
  const up = V(0, Math.cos(pitch), -Math.sin(pitch)), fwd = V(0, -Math.sin(pitch), -Math.cos(pitch));
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, ws = 0;
  for (const p of points) {
    const u = p.x, v = p.dot(up);
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    ws += p.dot(fwd);
  }
  const halfW = ((u1 - u0) / 2) * margin, halfH = ((v1 - v0) / 2) * margin;
  const dist = Math.max(halfH / t, halfW / (t * camera.aspect));
  const look = V((u0 + u1) / 2, 0, 0).addScaledVector(up, (v0 + v1) / 2).addScaledVector(fwd, ws / points.length);
  return { pos: look.clone().addScaledVector(fwd, -dist), look, fwd };
}

function computeLayout() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  const pr = renderer.getPixelRatio();
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  film.uniforms.uRes.value.set(w * pr, h * pr);
  const portrait = camera.aspect < 0.9;
  const rows = portrait ? (camera.aspect < 0.62 ? 4 : 3) : 2;
  const baseY = 0.95;
  const top = baseY + (rows - 1) * ROW_H + S + 0.2;
  const boothOn = theme.room === 'booth' && !portrait;
  const cx = portrait ? 1.5 : boothOn ? BOOTH.cx : -0.9;
  const standCfg = portrait ? { pos: V(0.6, 0, -1.15), yaw: 0, lean: 0.2 } : { pos: V(-4.0, 0, 0.9), yaw: 0.12, lean: 0.2 };
  const span = portrait ? 5.3 : 6.4;
  let browse = fitPose([V(cx - span, top + 0.55, WALL_Z), V(cx + span, top + 0.55, WALL_Z), V(cx, 0, portrait ? 6.2 : 5.4)], portrait ? 0.42 : 0.5, 1.04);
  let deckPose = portrait
    ? fitPose([V(-1.0, 0.4, 3.4), V(4.0, 0.4, 3.4), V(1.5, 0, 4.3), V(0.6, 3.5, -1.8)], 0.86, 1.08)
    : fitPose([V(-6.45, 3.3, 0.4), V(-4.0, 4.3, 0.2), V(boothOn ? 7.35 : 4.05, 0.4, 3.3), V(1.5, 0, 4.1), V(1.5, 1.0, -0.9)], 0.92, boothOn ? 1.04 : 1.07);
  const spkOn = theme.room === 'shelf' && theme.speakers && !portrait;
  // Speakers on a wide screen: both views open up to take them in either side. Narrower windows stay close.
  const wide = (boothOn || spkOn) ? THREE.MathUtils.smoothstep(camera.aspect, 1.45, 1.75) : 0;
  let deckWide = null;
  if (wide > 0) {
    const sx = boothOn ? BOOTH.reach : COUNTER_SPK.reach, sz = boothOn ? 0.1 : COUNTER_SPK.z, sTop = boothOn ? 6.9 : COUNTER_SPK.top;
    const mix = (a, b) => ({ pos: a.pos.clone().lerp(b.pos, wide), look: a.look.clone().lerp(b.look, wide), fwd: a.fwd.clone().lerp(b.fwd, wide).normalize() });
    browse = mix(browse, fitPose([V(cx - span, top + 0.55, WALL_Z), V(cx + span, top + 0.55, WALL_Z), V(cx, 0, 5.4), V(cx - sx, 3, sz), V(cx + sx, 3, sz)], 0.5, 1.03));
    deckWide = fitPose([V(cx - sx, sTop, sz), V(cx + sx, sTop, sz), V(cx - sx, 0.3, sz), V(1.5, 0, 4.4), V(cx, 0.4, 3.3)], 0.72, 1.03);
    if (wide < 1) deckWide = mix(deckPose, deckWide);
  }
  // how much of the wall the browse view shows, for scroll limits and drag scale
  const wallPoint = V(cx, baseY + (top - baseY) / 2, WALL_Z);
  const depth = wallPoint.clone().sub(browse.pos).dot(browse.fwd);
  const halfVis = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * depth;
  L = { portrait, rows, baseY, cx, browse, deck: deckPose, deckWide, halfVis, standCfg };

  stand.position.copy(standCfg.pos);
  stand.rotation.y = standCfg.yaw;
  // the sleeve rests clear of the base and a finger's width in front of the board, so nothing intersects
  standAnchor.position.set(0, 0.15 + (S / 2) * Math.cos(standCfg.lean), -(S / 2) * Math.sin(standCfg.lean) + 0.12);
  standAnchor.rotation.x = -standCfg.lean;
  stand.updateMatrixWorld(true);

  ledges.forEach((l, i) => {
    l.visible = i < rows + (theme.room === 'booth' ? 1 : 0);
    l.position.y = baseY + i * ROW_H - 0.045;
  });
  layoutShelf();
  if (out >= 0 && recState !== 'none' && !busy) {
    const p = standPose();
    sleeves[out].mesh.position.copy(p.pos);
    sleeves[out].mesh.quaternion.copy(p.quat);
  }
}

function layoutShelf() {
  if (!L) return;
  const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -LEAN);
  sleeves.forEach((s, i) => {
    const col = Math.floor(i / L.rows), row = i % L.rows;
    const y0 = L.baseY + (L.rows - 1 - row) * ROW_H;
    s.slot = {
      pos: V(col * PITCH, y0 + (S / 2) * Math.cos(LEAN), WALL_Z + 0.44 - (S / 2) * Math.sin(LEAN)),
      quat: q,
    };
    if (i !== out && i !== inHand) {
      s.mesh.position.copy(s.slot.pos);
      s.mesh.quaternion.copy(q);
    }
  });
  const lim = scrollLimits();
  scrollTarget = clamp(scrollTarget, lim[0], lim[1]);
  const key = [L.rows, Math.ceil(sleeves.length / L.rows), L.baseY, sleeves.length].join();
  if (key !== layoutShelf.key) {
    layoutShelf.key = key;
    booth.layout({ rows: L.rows, cols: Math.ceil(sleeves.length / L.rows), baseY: L.baseY, count: sleeves.length });
  }
}

function scrollLimits() {
  const cols = Math.max(1, Math.ceil(sleeves.length / L.rows));
  const contentW = (cols - 1) * PITCH, mid = contentW / 2;
  const edge = L.halfVis - S / 2 - 0.7;
  return [Math.min(mid, edge), Math.max(mid, contentW - edge)];
}

function standPose() {
  stand.updateMatrixWorld(true);
  return { pos: standAnchor.getWorldPosition(V(0, 0, 0)), quat: standAnchor.getWorldQuaternion(new THREE.Quaternion()) };
}
function slotPose(i) {
  shelfGroup.updateMatrixWorld(true);
  const s = sleeves[i].slot;
  return { pos: shelfGroup.localToWorld(s.pos.clone()), quat: s.quat };
}
function recPoseInSleeve(sleeveMesh, slide) {
  const q = sleeveMesh.getWorldQuaternion(new THREE.Quaternion());
  const p = sleeveMesh.getWorldPosition(V(0, 0, 0)).add(V(slide, 0, 0).applyQuaternion(q));
  return { pos: p, quat: q.multiply(Q_X90) };
}
const platterPose = () => ({ pos: V(SPINDLE.x, REC_Y, SPINDLE.z), quat: Q_FLAT });
// ---- the disc's path between lying flat and peeking out of its sleeve ----
// It never turns while it overlaps the cover: it travels flat to a spot beside and above the sleeve's open
// edge, stands up there, then slides in within the sleeve's own plane.
const PRE_SLIDE = 3.45, PRE_LIFT = 1.15, DRAG_Y = REC_Y + 0.85;
const hoverPlatter = () => V(SPINDLE.x, REC_Y + 0.6, SPINDLE.z);
function insertPose(u, flatPos, sleeveMesh) {
  const sq = sleeveMesh.getWorldQuaternion(new THREE.Quaternion());
  const sc = sleeveMesh.getWorldPosition(V(0, 0, 0));
  const ax = V(1, 0, 0).applyQuaternion(sq), ay = V(0, 1, 0).applyQuaternion(sq), az = V(0, 0, 1).applyQuaternion(sq);
  const home = sc.clone().addScaledVector(ax, SLIDE);
  const pre = sc.clone().addScaledVector(ax, PRE_SLIDE).addScaledVector(ay, PRE_LIFT);
  let pos;
  if (u >= 0.66) pos = pre.lerp(home, smooth(0.66, 1, u));
  else {
    pos = flatPos.clone().lerp(pre, smooth(0, 0.38, u));
    // while flat, stay a disc's radius clear of the standing sleeve and the board behind it
    const axh = V(ax.x, 0, ax.z).normalize(), nh = V(az.x, 0, az.z).normalize();
    const dx = pos.x - sc.x, dz = pos.z - sc.z;
    const px = dx * axh.x + dz * axh.z, pz = dx * nh.x + dz * nh.z;
    const qx = clamp(px, -1.7, 1.7), qz = clamp(pz, -0.6, 0.1);   // the board is a little wider than the sleeve
    let ex = px - qx, ez = pz - qz;
    const d = Math.hypot(ex, ez), need = R + 0.15;
    if (d < need) {
      if (d < 1e-4) { ex = 1; ez = 0; } else { ex /= d; ez /= d; }
      const nx = qx + ex * need, nz = qz + ez * need;
      pos.x = sc.x + axh.x * nx + nh.x * nz;
      pos.z = sc.z + axh.z * nx + nh.z * nz;
    }
  }
  const quat = new THREE.Quaternion().slerpQuaternions(Q_FLAT, sq.multiply(Q_X90), smooth(0.38, 0.66, u));
  return { pos, quat };
}
function flyRecord(u0, u1, flatPos, dur, done) {
  const sl = sleeves[out].mesh;
  tw(Math.max(0.05, dur), (k) => {
    const p = insertPose(u0 + (u1 - u0) * k, flatPos, sl);
    record.position.copy(p.pos);
    record.quaternion.copy(p.quat);
  }, done);
}
// lift the disc off the platter (after the arm has swung clear), then carry it to its sleeve
function recordToSleeve(done) {
  const wait = armState === 'rest' ? 0.01 : 0.95;
  liftArmHome();
  engine.halt();
  recState = 'fly';
  recSlide = SLIDE;
  tw(wait, () => {}, () => {
    tweenPose(record, () => ({ pos: hoverPlatter(), quat: Q_FLAT }), 0.2, () => flyRecord(0, 1, hoverPlatter(), 1.0, done));
  });
}

// control point above and in front of the stand: sleeves arrive and leave over its front, never through the board
function standVia() {
  const yaw = L.standCfg.yaw;
  return standPose().pos.add(V(Math.sin(yaw) * 2.6, 2.6, Math.cos(yaw) * 2.6));
}
// Held up in front of the camera at a resting angle, so its edge and thickness show. It leans toward the
// mouse and drifts a little; flipAngle turns it over.
const Y_AXIS = V(0, 1, 0), qFlip = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), eTilt = new THREE.Euler();
const HAND_YAW = 0.2, HAND_PITCH = -0.07, HAND_ROLL = -0.025;
function inspectPose() {
  const t = Math.tan((camera.fov * Math.PI) / 360);
  const d = Math.max(S / (2 * t * 0.56), S / (2 * t * camera.aspect * 0.8));
  const q = camera.quaternion.clone();
  const bob = REDUCED ? 0 : Math.sin(time * 1.1) * 0.035;
  const pos = camera.position.clone().add(V(0, d * t * 0.1 + bob, -d).applyQuaternion(q));
  qTilt.setFromEuler(eTilt.set(tiltPitch, tiltYaw, HAND_ROLL, 'YXZ'));
  return { pos, quat: q.multiply(qTilt).multiply(qFlip.setFromAxisAngle(Y_AXIS, flipAngle)) };
}

// ---------- collection ----------
function makeSleeve(rec) {
  const map = !rec.image && rec.seed !== undefined ? coverTexture(rec) : fallbackCover(rec);
  const front = new THREE.MeshStandardMaterial({ map, roughness: 0.72 });
  const m = mesh(sleeveGeo, [mPaper, mPaper, mPaper, mPaper, front, mPaper]);
  shelfGroup.add(m);
  const s = { rec, mesh: m, mat: front, back: null, hov: 0, slot: null, tint: null };
  if (rec.image) {
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(rec.image, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      front.map.dispose();
      front.map = t;
      front.needsUpdate = true;
      s.tint = averageColor(t.image);
      if (sleeves[out] === s) setLabel(s);
    }, undefined, () => { /* keep the typographic fallback */ });
  }
  return s;
}

function ensureBack(s) {
  if (s.back) return;
  s.back = new THREE.MeshStandardMaterial({ map: backCoverTexture(s.rec, collectionName, s.tint), roughness: 0.8 });
  s.mesh.material = [mPaper, mPaper, mPaper, mPaper, s.mat, s.back];
}

function setLabel(s) {
  const color = s.tint || PALETTES[(s.rec.palette ?? hash(s.rec.title)) % PALETTES.length][1];
  if (labelMat.map) labelMat.map.dispose();
  labelMat.map = labelTexture(s.rec, color);
  labelMat.needsUpdate = true;
}

function hardReset() {
  tweens = [];
  busy = false;
  if (engine) engine.halt();
  needleDown = false;
  armState = 'rest';
  armPhi = 0;
  armH = H_REST;
  recState = 'none';
  record.visible = false;
  out = -1;
  hovered = -1;
  inHand = -1;
  handFollow = false;
  handMesh = null;
  peekAmt = 0;
  handDisc.visible = false;
  flipAngle = 0;
  flipped = false;
  focusTarget = 0;
  drag = null;
}

function loadCollection(list, newMode, newEngine, name) {
  hardReset();
  if (mode === 'local' && newMode !== 'local') restoreHome();
  for (const s of sleeves) {
    s.mesh.removeFromParent();
    if (s.mat.map) s.mat.map.dispose();
    s.mat.dispose();
    if (s.back) { s.back.map.dispose(); s.back.dispose(); }
  }
  mode = newMode;
  engine = newEngine;
  collectionName = name || (newMode === 'demo' ? 'Demo crate' : 'Spotify');
  boardName.userData.setText(collectionName.toUpperCase());
  records = list;
  setVinyl(null);
  setHandVinyl(null);
  sleeves = list.map(makeSleeve);
  layoutShelf();
  scroll = scrollTarget = scrollLimits()[0];
  $('sourceName').textContent = mode === 'spotify' ? 'Spotify' : mode === 'local' ? collectionName : 'Demo crate';
  $('sourceDot').className = 'dot' + (mode === 'spotify' || mode === 'local' ? ' live' : '');
  syncCrateUi();
}

// ---------- drop-in crate: the visitor's own audio files as records ----------
// The files never leave this computer. They play from memory, and a copy is kept in this browser's storage.
let local = null, stash = null, localUrls = [], showcaseList = null, baseTheme = null, homeBrand = null;
// A showcase page can host a second crate of its own (settings: guest.tracks). `side` says which one is on the wall.
let guestList = null, side = 'home';
const away = () => mode === 'local' || side === 'guest';
function rememberHome() {
  if (away()) return;
  baseTheme = { ...theme };
  homeBrand = { title: $('brandTitle').textContent, sub: $('brandSub').textContent, doc: document.title };
}
function openGuest() {
  const g = showcase && showcase.guest;
  if (!g || !guestList || (side === 'guest' && mode !== 'local')) return;
  rememberHome();
  side = 'guest';
  loadCollection(guestList, 'showcase', mock, g.title || 'Guest crate');     // coming from a dropped-in crate, this also restores the home look first
  applyTheme({ ...baseTheme, speakers: true, ...(g.theme || {}) });
  $('brandTitle').textContent = g.title || 'Guest crate';
  $('brandSub').textContent = g.subtitle || 'Records you play by hand';
  document.title = g.title || document.title;
  syncCrateUi();
}
function restoreHome() {
  if (baseTheme) applyTheme(baseTheme);
  if (homeBrand) { $('brandTitle').textContent = homeBrand.title; $('brandSub').textContent = homeBrand.sub; document.title = homeBrand.doc; }
  sp.store.del('source');
}
async function openCrate(crate, { save = true } = {}) {
  const urls = [], mk = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };
  const list = crate.tracks.map((t, i) => {
    const d = DEMO[i % DEMO.length];
    return {
      id: 'local' + i, title: t.title || 'Untitled', artist: t.artist || crate.title, album: t.album || '', dur: 0,
      audio: mk(t.audio), image: t.cover ? mk(t.cover) : null,
      seed: hash((t.title || 'x') + i) % 100000, style: i % 7, palette: (i * 5 + 2) % 8, feel: d.feel, bpm: d.bpm, scale: d.scale,
    };
  });
  const durs = await Promise.all(list.map((r) => durationOf(r.audio)));
  const playable = list.filter((r, i) => durs[i] >= 0);
  list.forEach((r, i) => { r.dur = Math.max(0, durs[i]); });
  if (!playable.length) { urls.forEach((u) => URL.revokeObjectURL(u)); toast('None of those files could be played in this browser.'); return false; }
  if (side === 'guest' && mode !== 'local') { side = 'home'; restoreHome(); } else rememberHome();
  side = 'home';
  loadCollection(playable, 'local', mock, crate.title);     // also drops the previous crate's records
  localUrls.forEach((u) => URL.revokeObjectURL(u));
  localUrls = urls;
  local = stash = crate;
  local.count = playable.length;
  // real audio, so the speakers have something to follow; a showcase page can give its guest crate a look of its own
  applyTheme({ ...baseTheme, speakers: true, ...((showcase && showcase.guest && !guestList && showcase.guest.theme) || {}), ...(crate.theme || {}) });
  $('brandTitle').textContent = crate.title;
  $('brandSub').textContent = crate.subtitle || 'Your files, played from this computer';
  sp.store.set('source', 'local');
  if (save) saveCrate(crate).then((ok) => { crate.saved = ok; });
  syncCrateUi();
  togglePanel(false);
  return true;
}
async function takeFiles(files) {
  const crate = await buildCrate(files);
  if (!crate) { toast('No audio files there. Drop MP3, WAV or similar files, or a folder of them.'); return false; }
  const ok = await openCrate(crate);
  if (ok) {
    const skipped = crate.tracks.length - crate.count;
    toast(`${crate.count} record${crate.count === 1 ? '' : 's'} from your files. They stay on this computer.` + (skipped ? ` ${skipped} could not be played.` : '') + (crate.missing.length ? ` Not found: ${crate.missing.slice(0, 3).join(', ')}.` : ''));
  }
  return ok;
}
function leaveCrate() {
  if (!away()) return;
  const fromGuest = mode !== 'local';
  side = 'home';
  if (showcase) loadCollection(showcaseList && showcaseList.length ? showcaseList : DEMO, 'showcase', mock, showcase.title || 'Showcase');
  else loadCollection(DEMO, 'demo', mock);
  if (fromGuest) restoreHome();       // a dropped-in crate is restored inside loadCollection
}
// On a showcase page the top bar carries a two-way switch: the page's own crate, and the visitor's.
function syncCrateUi() {
  const sw = $('crates');
  if (!sw) return;
  sw.hidden = !showcase;
  $('crateA').textContent = showcase ? (showcase.title || 'Showcase') : '';
  const guest = (showcase && showcase.guest) || {};
  if (guestList) {      // two hosted crates: the switch just switches
    $('crateB').textContent = guest.title || 'Guest crate';
    $('crateB').title = '';
    $('crateA').setAttribute('aria-pressed', String(!away()));
    $('crateB').setAttribute('aria-pressed', String(side === 'guest' && mode !== 'local'));
    $('crateX').hidden = mode !== 'local';
    return;
  }
  $('crateB').textContent = stash ? stash.title : (guest.title || 'Your crate');
  $('crateB').title = stash ? 'Play the crate you dropped in' : 'Choose audio files, or drop a folder anywhere on the page';
  $('crateA').setAttribute('aria-pressed', String(mode !== 'local'));
  $('crateB').setAttribute('aria-pressed', String(mode === 'local'));
  $('crateX').hidden = !stash;
}
$('crateA').addEventListener('click', leaveCrate);
$('crateB').addEventListener('click', () => {
  if (guestList) { openGuest(); return; }
  if (mode === 'local') return;
  if (stash) { openCrate(stash, { save: false }); return; }
  const g = showcase && showcase.guest && showcase.guest.title;
  toast(g ? `Choose the files in your ${g} crate folder, or drop the folder anywhere on the page. They stay on this computer.` : 'Choose audio files, or drop a folder anywhere on the page. They stay on this computer.');
  $('crateInput').click();
});
$('crateX').addEventListener('click', () => { leaveCrate(); forgetCrate(); localUrls.forEach((u) => URL.revokeObjectURL(u)); localUrls = []; local = stash = null; syncCrateUi(); toast('Crate forgotten. Your files are untouched.'); });
$('ownFilesBtn').addEventListener('click', () => $('crateInput').click());
$('crateInput').addEventListener('change', (e) => { const f = [...e.target.files]; f.forEach((x) => { x.relPath = x.webkitRelativePath || x.name; }); e.target.value = ''; if (f.length) takeFiles(f); });
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { if (!hasFiles(e.dataTransfer)) return; e.preventDefault(); dragDepth++; $('dropzone').hidden = false; });
window.addEventListener('dragover', (e) => { if (hasFiles(e.dataTransfer)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
window.addEventListener('dragleave', (e) => { if (!hasFiles(e.dataTransfer)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('dropzone').hidden = true; });
window.addEventListener('drop', async (e) => {
  if (!hasFiles(e.dataTransfer)) return;
  e.preventDefault();
  dragDepth = 0;
  $('dropzone').hidden = true;
  fx.ensure();
  takeFiles(await filesFromDrop(e.dataTransfer));
});

// ---------- actions ----------
// Pull a sleeve off the wall and hold it up for a look.
function inspect(i) {
  if (busy || i < 0 || i >= sleeves.length || i === out || i === inHand) return false;
  if (inHand >= 0) return putBack(() => inspect(i));
  busy = true;
  inHand = i;
  handFollow = false;
  flipAngle = 0;
  flipped = false;
  const s = sleeves[i];
  setHandVinyl(s.rec.vinyl);
  s.hov = 0;
  setHover(-1, 'none');
  ensureBack(s);
  scene.attach(s.mesh);
  handMesh = s.mesh;
  peekAmt = 0;
  fx.paper();
  tweenPose(s.mesh, inspectPose, 0.55, () => { handFollow = true; busy = false; });
  return true;
}

function flipHand() {
  if (busy || inHand < 0) return false;
  busy = true;
  flipped = !flipped;
  const a0 = flipAngle, a1 = flipped ? Math.PI : 0;
  fx.slide();
  tw(0.55, (k) => { flipAngle = a0 + (a1 - a0) * k; }, () => { busy = false; });
  return true;
}

function putBack(then) {
  if (busy || inHand < 0) return false;
  busy = true;
  const i = inHand, s = sleeves[i];
  inHand = -1;
  handFollow = false;
  fx.paper();
  tweenPose(s.mesh, () => slotPose(i), 0.55, () => {
    shelfGroup.attach(s.mesh);
    s.mesh.position.copy(s.slot.pos);
    s.mesh.quaternion.copy(s.slot.quat);
    s.mesh.castShadow = true;
    flipAngle = 0;
    flipped = false;
    busy = false;
    if (then) then();
  });
  return true;
}

// Set a sleeve on the now-playing stand, from the hand or straight from the wall.
function toStand(i = inHand) {
  if (busy || i < 0 || i >= sleeves.length || i === out) return false;
  if (out >= 0) { putAway(() => toStand(i)); return true; }
  busy = true;
  const s = sleeves[i];
  if (inHand === i) {
    inHand = -1;
    handFollow = false;
  } else {
    s.hov = 0;
    setHover(-1, 'none');
    scene.attach(s.mesh);
  }
  out = i;
  s.mesh.castShadow = true;
  setLabel(s);
  setVinyl(s.rec.vinyl);
  if (s.rec.audio) engine = fileEngine;          // the artist's own file
  else if (engine === fileEngine) engine = mock;  // a placeholder record with no file yet
  engine.prepare(s.rec);
  recState = 'sleeve';
  recSlide = 0;
  record.visible = true;
  focusTarget = 1;
  fx.paper();
  tweenPose(s.mesh, standPose, 0.9, () => {
    flipAngle = 0;
    flipped = false;
    fx.slide();
    tw(0.42, (k) => { recSlide = SLIDE * k; }, () => { busy = false; }, easeOut);
  }, 0, standVia);
  return true;
}

function setLounge(on) {
  if (loungeOn === on) return;
  loungeOn = on;
  fx.click();
  $('loungeBtn').setAttribute('aria-pressed', String(on));
}

function putAway(then) {
  if (out < 0) { if (then) then(); return; }
  if (busy) return;
  busy = true;
  const i = out, s = sleeves[i];
  const home = () => {
    fx.paper();
    tweenPose(s.mesh, () => slotPose(i), 0.8, () => {
      shelfGroup.attach(s.mesh);
      s.mesh.position.copy(s.slot.pos);
      s.mesh.quaternion.copy(s.slot.quat);
      recState = 'none';
      record.visible = false;
      out = -1;
      busy = false;
      if (then) then();
      else focusTarget = 0;
    }, 0, standVia);
  };
  const slideIn = () => {
    recState = 'sleeve';
    fx.slide();
    const from = recSlide;
    tw(0.3, (k) => { recSlide = from * (1 - k); }, home);
  };
  if (recState === 'platter') {
    recordToSleeve(slideIn);
  } else {
    slideIn();
  }
}

function place() {
  if (busy || recState !== 'sleeve') return false;
  busy = true;
  recState = 'fly';
  flyRecord(1, 0, hoverPlatter(), 1.0, () => tweenPose(record, platterPose, 0.2, settle));
  return true;
}

function settle() {
  recState = 'platter';
  spinOffset = -platterAngle;
  recSpin.rotation.y = 0;
  busy = false;
  fx.thunk();
}

function unplace() {
  if (busy || recState !== 'platter' || out < 0) return false;
  busy = true;
  recordToSleeve(() => { recState = 'sleeve'; busy = false; });
  return true;
}

function setMotor(on) {
  if (motorOn === on) return;
  motorOn = on;
  fx.click();
  if (startCap) {
    tw(0.08, (k) => { startCap.position.y = -0.04 * k; }, () => tw(0.16, (k) => { startCap.position.y = -0.04 * (1 - k); }), easeOut);
  }
}

function lowerNeedle() {
  armPhi = clamp(armPhi, PHI_OUT, PHI_IN);
  armState = 'lowering';
  const h0 = armH;
  tw(0.38, (k) => { armH = h0 * (1 - k); }, () => {
    armState = 'down';
    needleDown = true;
    runout = 0;
    const f = (armPhi - PHI_OUT) / (PHI_IN - PHI_OUT);
    engine.setPos(f * engine.dur);
    fx.needle();
  }, (k) => k * k);
}

function liftArmHome() {
  if (armState === 'rest' || armState === 'returning') return;
  needleDown = false;
  armState = 'returning';
  const h0 = armH, p0 = armPhi;
  tw(0.3, (k) => { armH = h0 + (H_UP - h0) * k; }, () => {
    tw(0.75, (k) => { armPhi = p0 * (1 - k); }, () => {
      tw(0.25, (k) => { armH = H_UP + (H_REST - H_UP) * k; }, () => { armState = 'rest'; });
    });
  }, easeOut);
}

// Programmatic needle drop at a fraction of the side (keyboard path and tests).
function dropAt(f) {
  if (recState !== 'platter' || armState === 'lowering' || armState === 'returning') return false;
  needleDown = false;
  armState = 'drag';
  const p0 = armPhi, h0 = armH, p1 = PHI_OUT + clamp(f, 0, 1) * (PHI_IN - PHI_OUT);
  tw(0.25, (k) => { armH = h0 + (H_UP - h0) * k; }, () => {
    tw(0.6, (k) => { armPhi = p0 + (p1 - p0) * k; }, lowerNeedle);
  }, easeOut);
  return true;
}

// ---------- pointer input ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let drag = null;
const plane = new THREE.Plane();
const hitPoint = V(0, 0, 0);

function setRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
}
function rayOnY(y) {
  plane.set(V(0, 1, 0), -y);
  return raycaster.ray.intersectPlane(plane, hitPoint) ? hitPoint.clone() : null;
}
function hitTest() {
  const list = [armHit, armHit2, leverHit, lampHit];
  if (record.visible) list.push(disc);
  for (const s of sleeves) list.push(s.mesh);
  const hits = raycaster.intersectObjects(list, false);
  if (!hits.length) return { kind: 'none' };
  const o = hits[0].object;
  if (o === armHit || o === armHit2) return { kind: 'arm', point: hits[0].point };
  if (o === leverHit) return { kind: 'lever' };
  if (o === lampHit) return { kind: 'lamp' };
  if (o === disc) return { kind: 'record' };
  const i = sleeves.findIndex((s) => s.mesh === o);
  return i === out ? { kind: 'held' } : i === inHand ? { kind: 'hand' } : { kind: 'sleeve', i };
}
const armAngleAt = (p) => Math.atan2(-(p.x - PIVOT.x), p.z - PIVOT.z);

canvas.addEventListener('pointerdown', () => { lastPress = clockT; });
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button > 0) return;
  fx.ensure();
  if (spEngine) spEngine.activate();
  canvas.focus({ preventScroll: true });
  setRay(e);
  const h = hitTest();
  drag = { kind: h.kind, i: h.i, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
  if (h.kind === 'arm') {
    if (armState === 'lowering' || armState === 'returning' || busy) { drag = null; return; }
    // drag on a plane through the grabbed point, so that point stays under the pointer
    drag.planeY = h.point.y;
    drag.a0 = armAngleAt(h.point);
    drag.phi0 = armPhi;
    needleDown = false;
    armState = 'drag';
  } else if (h.kind === 'record') {
    if (busy || (recState !== 'sleeve' && recState !== 'platter')) { drag = null; return; }
    drag.from = recState;
    drag.p0 = record.position.clone();
    drag.q0 = record.quaternion.clone();
    // out of the sleeve the disc keeps where it was grabbed; off the platter it centres under the pointer
    const h0 = rayOnY(DRAG_Y);
    drag.off = h0 && recState === 'sleeve' ? V(record.position.x - h0.x, 0, record.position.z - h0.z) : V(0, 0, 0);
    drag.u = recState === 'sleeve' ? 1 : 0;   // 1 = in the sleeve's mouth, 0 = lying flat
    drag.flat = 1 - drag.u;
  } else if (h.kind === 'sleeve' || h.kind === 'none') {
    drag.scroll0 = scrollTarget;
    scrollVel = 0;
  }
});

canvas.addEventListener('pointermove', (e) => {
  setRay(e);
  if (e.pointerType === 'mouse') { ptrX = ndc.x; ptrY = ndc.y; }
  if (!drag) {
    if (e.pointerType === 'mouse') updateHover();
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > (e.pointerType === 'touch' ? 12 : 6)) drag.moved = true;
  if (drag.kind === 'arm') {
    const p = rayOnY(drag.planeY);
    if (p) armPhi = clamp(drag.phi0 + (armAngleAt(p) - drag.a0), -0.03, PHI_IN + 0.05);
  } else if (drag.kind === 'record' && drag.moved) {
    if (recState !== 'drag') {
      recState = 'drag';
      if (drag.from === 'platter') { liftArmHome(); engine.halt(); }
      canvas.style.cursor = 'grabbing';
    }
    // the disc keeps its grab offset while upright and centres under the pointer as it lies flat
    const p = rayOnY(DRAG_Y);
    if (p) drag.target = V(p.x + drag.off.x * (1 - drag.flat), 0, p.z + drag.off.z * (1 - drag.flat));
    const q = rayOnY(REC_TOP);
    drag.over = !!q && Math.hypot(q.x - SPINDLE.x, q.z - SPINDLE.z) < 1.5;
  } else if ((drag.kind === 'sleeve' || drag.kind === 'none') && drag.moved) {
    const perPx = (2 * L.halfVis) / window.innerWidth;
    const prev = scrollTarget;
    scrollTarget = drag.scroll0 - dx * perPx;
    scrollVel = (scrollTarget - prev) * 60;
    drag.scrolled = true;
  }
});

function endPointer(e) {
  if (!drag) return;
  const d = drag;
  drag = null;
  canvas.style.cursor = '';
  if (d.kind === 'arm') {
    if (recState === 'platter' && armPhi >= PHI_OUT - 0.04) lowerNeedle();
    else { armState = 'drag'; liftArmHome(); }
  } else if (d.kind === 'record') {
    if (!d.moved) {
      if (d.from === 'sleeve') place(); else unplace();
    } else if (recState === 'drag') {
      busy = true;
      recState = 'fly';
      const flat = d.target ? V(d.target.x, DRAG_Y, d.target.z) : hoverPlatter();
      const toPlatter = () => tweenPose(record, platterPose, 0.22, settle);
      if (d.over) {
        if (d.u > 0.02) flyRecord(d.u, 0, flat, 0.05 + 0.75 * d.u, toPlatter);
        else toPlatter();
      } else {
        recSlide = SLIDE;
        flyRecord(d.u, 1, flat, 0.05 + 0.8 * (1 - d.u), () => { recState = 'sleeve'; busy = false; });
      }
    }
  } else if (d.kind === 'lever' && !d.moved) {
    setMotor(!motorOn);
  } else if (d.kind === 'lamp' && !d.moved) {
    setLounge(!loungeOn);
  } else if (d.kind === 'held' && !d.moved) {
    putAway();
  } else if (d.kind === 'hand' && !d.moved) {
    flipHand();
  } else if (d.kind === 'sleeve' && !d.scrolled) {
    inspect(d.i);
  } else if (d.kind === 'none' && !d.moved && inHand >= 0) {
    putBack();
  }
}
canvas.addEventListener('pointerup', () => { lastPress = clockT; });
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', () => {
  if (drag && drag.kind === 'arm') { armState = 'drag'; liftArmHome(); }
  if (drag && drag.kind === 'record' && recState === 'drag') {
    busy = true;
    recState = 'fly';
    recSlide = SLIDE;
    const flat = drag.target ? V(drag.target.x, DRAG_Y, drag.target.z) : hoverPlatter();
    flyRecord(drag.u, 1, flat, 0.05 + 0.8 * (1 - drag.u), () => { recState = 'sleeve'; busy = false; });
  }
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  scrollTarget += d * 0.012;
}, { passive: false });
canvas.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; if (!drag) setHover(-1, 'none'); });

function setHover(i, kind) {
  hovered = i;
  const peek = $('peek');
  if (i >= 0) {
    const r = sleeves[i].rec;
    peek.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = r.title;
    peek.append(b, document.createTextNode(r.artist));
    peek.classList.add('on');
  } else peek.classList.remove('on');
  canvas.style.cursor = kind === 'none' ? '' : kind === 'arm' || kind === 'record' ? 'grab' : 'pointer';
}
function updateHover() {
  const h = hitTest();
  setHover(h.kind === 'sleeve' && inHand < 0 ? h.i : -1, busy ? 'none' : h.kind);
}

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON')) return;
  if (e.key === 'ArrowRight') scrollTarget += PITCH;
  else if (e.key === 'ArrowLeft') scrollTarget -= PITCH;
  else if (e.key === ' ') { e.preventDefault(); fx.ensure(); setMotor(!motorOn); }
  else if (e.key === 'Enter') {
    fx.ensure();
    if (inHand >= 0) toStand();
    else if (recState === 'sleeve') place();
    else if (recState === 'platter' && armState === 'rest') dropAt(0);
    else if (armState === 'down') liftArmHome();
  } else if (e.key === 'Escape') {
    if ($('panel').classList.contains('on')) togglePanel(false);
    else if (inHand >= 0) putBack();
    else if (out >= 0) putAway();
  } else if (e.key === 'f' || e.key === 'F') flipHand();
  else if (e.key === 'l' || e.key === 'L') { fx.ensure(); setLounge(!loungeOn); }
  else if (e.key === 'v' || e.key === 'V') focusTarget = focusTarget > 0.5 ? 0 : 1;
  else return;
});

// ---------- frame ----------
const tmpQ = new THREE.Quaternion();
function step(dt) {
  time += dt;
  updateTweens(dt);

  // shelf scroll with a soft clamp
  const lim = scrollLimits();
  if (!drag || !drag.scrolled) {
    scrollTarget += scrollVel * dt;
    scrollVel *= Math.exp(-dt * 4);
    if (scrollTarget < lim[0]) { scrollTarget += (lim[0] - scrollTarget) * (1 - Math.exp(-dt * 12)); scrollVel = 0; }
    if (scrollTarget > lim[1]) { scrollTarget += (lim[1] - scrollTarget) * (1 - Math.exp(-dt * 12)); scrollVel = 0; }
  }
  scroll += (scrollTarget - scroll) * (1 - Math.exp(-dt * 14));
  shelfGroup.position.x = L.cx - scroll;

  // sleeves lift under the cursor
  for (let i = 0; i < sleeves.length; i++) {
    const s = sleeves[i];
    if (i === out || i === inHand) continue;
    const want = i === hovered && !drag ? 1 : 0;
    if (s.hov === want) continue;
    s.hov += (want - s.hov) * (1 - Math.exp(-dt * 16));
    if (Math.abs(want - s.hov) < 0.002) s.hov = want;
    s.mesh.position.set(s.slot.pos.x, s.slot.pos.y + s.hov * 0.14, s.slot.pos.z + s.hov * 0.2);
  }

  // platter
  const target = motorOn ? 1 : 0;
  const rate = motorOn ? 1 / 1.15 : 1 / 2.4;
  speed = speed < target ? Math.min(target, speed + rate * dt) : Math.max(target, speed - rate * dt);
  platterAngle -= speed * RPM33 * dt;
  platterGroup.rotation.y = platterAngle;
  if (glowMat) glowMat.emissiveIntensity = motorOn ? 4.5 : 0.9;
  if (iconPlay) { iconPlay.visible = !motorOn; iconStop.visible = motorOn; }

  // lounge: the lamp pops up, the room falls away, a warm pool lands on the record
  lampUp += ((loungeOn ? 1 : 0) - lampUp) * (1 - Math.exp(-dt * 11));
  lounge += ((loungeOn ? 1 : 0) - lounge) * (1 - Math.exp(-dt * 2.6));
  const le = lounge < 0.001 ? 0 : lounge > 0.999 ? 1 : lounge;
  lampGroup.position.y = LAMP.y + 0.3 * lampUp;
  const rl = ROOM_LIGHT[theme.room];
  key.intensity = K_KEY * rl.key * (1 - 0.8 * le);
  hemi.intensity = K_HEMI * rl.hemi * (1 - 0.82 * le);
  fill.intensity = K_FILL * rl.fill * (1 - 0.35 * le);
  scene.environmentIntensity = K_ENV * rl.env * (1 - 0.6 * le);
  if (theme.room === 'booth' || theme.speakers) { boothT += dt; booth.update(dt, boothT, readLevels(dt), 1 - 0.5 * le); }
  lampLight.visible = le > 0;
  lampLight.intensity = 8 * le * lampUp;
  lampPool.visible = le > 0;
  lampPool.material.opacity = 0.36 * le * lampUp;
  lampPool.position.y = (recState === 'platter' ? REC_TOP : PLINTH.h + 0.15) + 0.008;
  if (lampGlowMat) lampGlowMat.emissiveIntensity = 0.02 + 7 * le * lampUp;
  if (lampCapMat) lampCapMat.emissiveIntensity = 0.5 + 1.6 * le;
  film.uniforms.uGrain.value = 0.05 + 0.02 * le;
  film.uniforms.uVig.value = 0.7 + 0.2 * le;
  film.uniforms.uHal.value = 0.5 + 0.5 * le;
  film.uniforms.uTime.value = time;

  // sound
  engine.update(dt, needleDown && recState === 'platter', speed);
  fx.setCrackle(needleDown ? 0.32 * Math.min(1, speed * 1.4) : 0);

  // the arm rides the groove inward as the side plays
  if (armState === 'down') {
    const f = engine.dur > 0 ? clamp(engine.pos / engine.dur, 0, 1) : 0;
    const want = PHI_OUT + f * (PHI_IN - PHI_OUT);
    armPhi += (want - armPhi) * (1 - Math.exp(-dt * 10));
    if (engine.ended) {
      runout += speed * dt;
      if (speed > 0.5 && runout > popAt) { fx.pop(); popAt = runout + 1.8; }
      if (runout > 4.2) { popAt = 0; liftArmHome(); }
    } else popAt = 0;
  }
  if (armState === 'drag' && drag) armH += (H_UP - armH) * (1 - Math.exp(-dt * 14));
  const warp = recState === 'platter' ? Math.sin(platterAngle + 1) * 0.004 * speed : 0;
  armYaw.rotation.y = -armPhi;
  armTilt.rotation.x = -Math.asin(clamp((armH + (needleDown ? warp : 0)) / ARM_L, -0.5, 0.5));

  // the record
  if (recState === 'sleeve' && out >= 0) {
    const p = recPoseInSleeve(sleeves[out].mesh, recSlide);
    record.position.copy(p.pos);
    record.quaternion.copy(p.quat);
  } else if (recState === 'drag' && drag && drag.target) {
    const sl = sleeves[out].mesh;
    const home = recPoseInSleeve(sl, SLIDE);
    const away = Math.hypot(drag.target.x - home.pos.x, drag.target.z - home.pos.z);
    // near its sleeve the disc heads for the mouth of the sleeve; the path plays at a set pace so a fast drag cannot cut through the cover
    const want = drag.over ? 0 : smooth(0.25, 0.8, 1 - smooth(0.4, 2.0, away));
    const du = 1.7 * dt;
    drag.u = drag.u < want ? Math.min(want, drag.u + du) : Math.max(want, drag.u - du);
    drag.flat = 1 - smooth(0.66, 1, drag.u);
    snapAmt = drag.u;
    const pose = insertPose(drag.u, V(drag.target.x, REC_Y + (drag.over ? 0.4 : 0.85), drag.target.z), sl);
    const k = 1 - Math.exp(-dt * 40);
    record.position.lerp(pose.pos, k);
    record.quaternion.slerp(pose.quat, k);
  } else if (recState === 'platter') {
    record.position.set(SPINDLE.x, REC_Y + warp * 0.5, SPINDLE.z);
    record.quaternion.copy(Q_FLAT);
    recSpin.rotation.y = platterAngle + spinOffset;
  }
  // while the arm is carried over the record, a ring marks the groove the needle will land in
  const aiming = armState === 'drag' && recState === 'platter' && armPhi >= PHI_OUT - 0.04;
  landing.material.opacity += ((aiming ? 0.9 : 0) - landing.material.opacity) * (1 - Math.exp(-dt * 12));
  landing.visible = landing.material.opacity > 0.01;
  if (aiming) landing.scale.setScalar(radiusAt(clamp(armPhi, PHI_OUT, PHI_IN)));
  sheen.material.opacity = (0.5 + 0.1 * Math.sin(platterAngle * 2)) * (1 + 0.7 * le);
  mVinyl.emissiveIntensity = mHandVinyl.emissiveIntensity = theme.translucent ? 0.05 * (1 - 0.55 * le) : 0;
  sheen.rotation.z = Math.sin(platterAngle) * 0.02 * speed;

  // camera
  if (REDUCED) focus = focusTarget;
  else focus += (focusTarget - focus) * (1 - Math.exp(-dt * 3.2));
  const f = ease(clamp(focus, 0, 1));
  // Booth on a wide screen: once the needle is down and hands are off, the deck view eases back to take in the
  // speakers. Any press brings it in close again for handling.
  clockT += dt;
  const sitBack = !!L.deckWide && needleDown && motorOn && !drag && armState !== 'drag' && clockT - lastPress > 1.3;
  listenAmt += ((sitBack ? 1 : 0) - listenAmt) * (1 - Math.exp(-dt * (sitBack ? 1.5 : 4.5)));
  if (listenAmt < 0.0005) listenAmt = 0;
  const le2 = listenAmt * listenAmt * (3 - 2 * listenAmt);
  const dPos = L.deckWide ? _dp.lerpVectors(L.deck.pos, L.deckWide.pos, le2) : L.deck.pos;
  const dLook = L.deckWide ? _dl.lerpVectors(L.deck.look, L.deckWide.look, le2) : L.deck.look;
  camera.position.lerpVectors(L.browse.pos, dPos, f);
  camera.lookAt(V(0, 0, 0).lerpVectors(L.browse.look, dLook, f));

  // the held sleeve turns its face toward the mouse, eased, with a slow idle sway
  const follow = inHand >= 0 && !drag ? 1 : 0;
  const sway = REDUCED ? 0 : 1;
  const wantYaw = HAND_YAW + follow * ptrX * 0.26 + sway * Math.sin(time * 0.8) * 0.03;
  const wantPitch = HAND_PITCH - follow * ptrY * 0.18 + sway * Math.sin(time * 1.25 + 1) * 0.018;
  tiltYaw += (wantYaw - tiltYaw) * (1 - Math.exp(-dt * 7));
  tiltPitch += (wantPitch - tiltPitch) * (1 - Math.exp(-dt * 7));
  // a sleeve in the hand stays in front of the camera, with its own small light
  if (inHand >= 0 && handFollow) {
    const p = inspectPose();
    sleeves[inHand].mesh.position.copy(p.pos);
    sleeves[inHand].mesh.quaternion.copy(p.quat);
  }
  // the disc inside shows at the sleeve's open edge while it is held, and slips back in as it leaves the hand
  peekAmt += ((inHand >= 0 && handFollow ? 0.44 : 0) - peekAmt) * (1 - Math.exp(-dt * (inHand >= 0 ? 6 : 16)));
  handDisc.visible = peekAmt > 0.01 && !!handMesh && handMesh.parent === scene;
  if (handDisc.visible) {
    const pp = recPoseInSleeve(handMesh, peekAmt);
    handDisc.position.copy(pp.pos);
    handDisc.quaternion.copy(pp.quat);
  }
  handAmt += ((inHand >= 0 ? 1 : 0) - handAmt) * (1 - Math.exp(-dt * 7));
  handLight.intensity = (0.1 + 1.5 * le) * handAmt;
  handLight.visible = handAmt > 0.01;
  if (handLight.visible) {
    handLight.position.copy(camera.position);
    handLight.target.position.copy(inHand >= 0 ? sleeves[inHand].mesh.position : inspectPose().pos);
  }

  if (watching && window.__deck.clips()) clipSeen = true;
  updateHud();
}

function render() { composer.render(); }

// ---------- HUD ----------
let lastHint = '', lastStep = -1, toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 7000);
}

function updateHud() {
  let stepNo = 0, hint = 'Pick a record from the wall';
  const playing = needleDown && speed > 0.9 && !engine.ended;
  const hand = $('hand'), stepsEl = $('steps');
  if (hand.hidden !== (inHand < 0)) { hand.hidden = inHand < 0; stepsEl.hidden = inHand >= 0; }
  if (inHand >= 0) hint = flipped ? 'Click the sleeve to see the front' : 'Click the sleeve to flip it over';
  else if (!sleeves.length) hint = 'This crate is empty';
  else if (out < 0 || recState === 'none') stepNo = 0;
  else if (recState === 'sleeve' || recState === 'drag' || recState === 'fly') {
    stepNo = 1;
    hint = recState === 'drag' ? (drag && drag.over ? 'Let go to set it down' : snapAmt > 0.6 ? 'Let go to slide it back into the sleeve' : 'Carry it over the platter') : 'Drag the record onto the platter';
  } else if (armState === 'drag' && drag) {
    stepNo = 3;
    hint = armPhi >= PHI_OUT - 0.04
      ? 'Let go to drop the needle at ' + fmt(clamp((armPhi - PHI_OUT) / (PHI_IN - PHI_OUT), 0, 1) * engine.dur)
      : 'Swing the tonearm over the record';
  } else if (!motorOn) {
    stepNo = 2;
    hint = needleDown ? 'The needle is down. Press start.' : 'Press the start button';
  } else if (!needleDown) {
    stepNo = 3;
    hint = engine.ended ? 'Side finished. Drop the needle again, or pick another record.' : 'Lift the tonearm and drop the needle on the record';
  } else if (engine.ended) {
    stepNo = 4;
    hint = 'Side finished';
  } else if (!engine.ready) {
    stepNo = 4;
    hint = engine.name === 'spotify' ? 'Waiting for the Spotify player…' : engine.error ? 'This record would not load' : 'Pressing the record…';
  } else if (engine === fileEngine && fileEngine.blocked) {
    stepNo = 4;
    hint = 'Your browser is holding the sound back. Tap or click anywhere to start the music.';
  } else {
    stepNo = 4;
    hint = playing ? '' : 'Coming up to speed…';
  }
  if (hint !== lastHint) { $('hint').textContent = hint; lastHint = hint; }
  if (stepNo !== lastStep) {
    const lis = $('steps').children;
    for (let i = 0; i < lis.length; i++) lis[i].className = i === stepNo ? 'on' : i < stepNo ? 'done' : '';
    lastStep = stepNo;
  }
  const now = $('now');
  if (out >= 0) {
    const r = sleeves[out].rec;
    if (now.hidden || now.dataset.id !== r.id) {
      now.hidden = false;
      now.dataset.id = r.id;
      $('nowT').textContent = r.title;
      $('nowA').textContent = r.artist;
      const link = $('nowLink');
      link.hidden = !r.link;
      if (r.link) link.href = r.link;
    }
    $('nowK').textContent = playing ? 'Now spinning' : recState === 'platter' ? 'On the platter' : 'On the stand';
    const d = engine.dur || r.dur || 0, p = recState === 'platter' ? engine.pos : 0;
    $('nowBar').style.width = (d ? clamp(p / d, 0, 1) * 100 : 0) + '%';
    $('nowTime').textContent = fmt(p) + ' / ' + fmt(d);
  } else if (!now.hidden) now.hidden = true;
  const vb = $('viewBtn');
  const label = focusTarget > 0.5 ? 'Back to the wall' : 'To the turntable';
  if (vb.textContent !== label) vb.textContent = label;
}

$('viewBtn').addEventListener('click', () => { focusTarget = focusTarget > 0.5 ? 0 : 1; });
$('putBackBtn').addEventListener('click', () => putBack());
$('toStandBtn').addEventListener('click', () => { fx.ensure(); if (spEngine) spEngine.activate(); toStand(); });
$('loungeBtn').addEventListener('click', () => { fx.ensure(); setLounge(!loungeOn); });

// ---------- source panel and Spotify glue ----------
function togglePanel(on) {
  const p = $('panel');
  const open = on === undefined ? !p.classList.contains('on') : on;
  p.classList.toggle('on', open);
  $('sourceBtn').setAttribute('aria-expanded', String(open));
}
const status = (msg) => { $('panelStatus').textContent = msg || ''; };

function showSetup() {
  $('panelSetup').hidden = false;
  $('panelLists').hidden = true;
  $('redirect').textContent = sp.redirectUri();
  $('clientId').value = sp.store.get('client') || DEFAULT_CLIENT;
  const inFrame = sp.framed(), fromDisk = location.protocol === 'file:';
  $('framedNote').hidden = !inFrame;
  if (inDiscord) $('framedNote').textContent = 'Spotify sign-in is not available inside Discord, so this plays the demo crate. Open the web version to use your own playlists.';
  const hostNote = $('hostNote');
  hostNote.hidden = !(fromDisk || location.hostname === 'localhost');
  if (fromDisk) hostNote.textContent = 'This page was opened straight from disk, and Spotify cannot send you back to a file. Open it through the Start Needle Drop launcher, or any server on http://127.0.0.1.';
  const blocked = inFrame || fromDisk || inDiscord;
  for (const id of ['connectBtn', 'gateConnect']) { $(id).disabled = blocked; $(id).style.opacity = blocked ? 0.4 : 1; }
  // A hosted copy carries its own Client ID: testers get the checklist, and the build-your-own steps fold away.
  const hosted = !!DEFAULT_CLIENT && !fromDisk;
  $('gate').hidden = !hosted;
  $('ownApp').open = !hosted;
}
function gateNote(msg) { $('gateNote').textContent = msg || ''; $('gateNote').hidden = !msg; }
function listsNote(msg) { $('listsNote').textContent = msg || ''; $('listsNote').hidden = !msg; }
const NOT_LISTED = 'You signed in, but Spotify refused this account. That almost always means it is not on the tester list yet. Send the email on your Spotify account to whoever invited you, then reload this page once they have added you.';
const NO_PREMIUM = 'This account cannot play records here. Playback needs Spotify Premium, and mobile-only plans do not count. You can still browse your playlists, or use the demo crate.';

function showLists(lists) {
  $('panelSetup').hidden = true;
  $('panelLists').hidden = false;
  const box = $('lists');
  box.innerHTML = '';
  const cur = sp.store.get('playlist');
  for (const p of lists) {
    const b = document.createElement('button');
    if (p.id === cur && mode === 'spotify') b.className = 'cur';
    const n = document.createElement('b');
    n.style.fontWeight = '400';
    n.textContent = p.name;
    const c = document.createElement('span');
    c.textContent = p.total == null ? '' : p.total + ' tracks';
    b.append(n, c);
    b.addEventListener('click', () => openPlaylist(p.id, p.name));
    box.append(b);
  }
  if (!lists.length) status('No playlists found on this account.');
}

async function openPlaylist(id, name) {
  status('Pulling records…');
  try {
    const recs = await sp.playlistRecords(id);
    if (!recs.length) {
      status('Spotify returned no tracks for that playlist. Only playlists you own or collaborate on include their tracks.');
      return;
    }
    sp.store.set('playlist', id);
    loadCollection(recs, 'spotify', spEngine, name);
    status('');
    togglePanel(false);
  } catch (e) {
    status(e.message);
  }
}

async function enterSpotify(openPanel) {
  let lists;
  try {
    lists = await sp.playlists();
  } catch (e) {
    if (e.status !== 403) throw e;
    // Signed in, but not one of the five accounts Spotify lets this test app serve.
    showSetup();
    gateNote(NOT_LISTED);
    if (!DEFAULT_CLIENT) status('Spotify refused this account. In your Spotify app on the developer dashboard, open User Management and add this account, then reload this page.');
    togglePanel(true);
    return;
  }
  gateNote('');
  if (!spEngine) {
    spEngine = new sp.SpotifyEngine((msg) => {
      toast(msg);
      if (/Premium is required/.test(msg)) { listsNote(NO_PREMIUM); togglePanel(true); }
    });
    spEngine.connect().catch((e) => toast(e.message));
  }
  showLists(lists);
  if (openPanel) togglePanel(true);
  const last = sp.store.get('playlist');
  const lastList = last && lists.find((p) => p.id === last);
  if (lastList) await openPlaylist(lastList.id, lastList.name);
}

$('sourceBtn').addEventListener('click', () => togglePanel());
$('copyBtn').addEventListener('click', () => {
  const b = $('copyBtn');
  const done = (ok) => { b.textContent = ok ? 'Copied' : 'Select and copy it above'; setTimeout(() => { b.textContent = 'Copy redirect URI'; }, 1800); };
  try { navigator.clipboard.writeText(sp.redirectUri()).then(() => done(true), () => done(false)); } catch (e) { done(false); }
});
$('connectBtn').addEventListener('click', async () => {
  const id = $('clientId').value.trim();
  if (!/^[0-9a-zA-Z]{20,64}$/.test(id)) { status('That does not look like a Client ID.'); return; }
  try {
    status('Opening Spotify…');
    location.assign(await sp.loginUrl(id));
  } catch (e) { status(e.message); }
});
$('gateConnect').addEventListener('click', async () => {
  try {
    status('Opening Spotify…');
    location.assign(await sp.loginUrl(DEFAULT_CLIENT));
  } catch (e) { status(e.message); }
});
$('gateDemo').addEventListener('click', () => { togglePanel(false); });
$('demoBtn').addEventListener('click', () => { loadCollection(DEMO, 'demo', mock); togglePanel(false); });
$('signOutBtn').addEventListener('click', () => {
  sp.signOut();
  if (spEngine && spEngine.player) { try { spEngine.player.disconnect(); } catch (e) { /* ignore */ } }
  spEngine = null;
  loadCollection(DEMO, 'demo', mock);
  showSetup();
  gateNote(''); listsNote('');
  status('Signed out.');
});

// ---------- artist showcase ----------
// A showcase is this same page with a settings file beside it: the artist's tracks (audio file and cover
// image each), a title, and a theme. The Spotify version stays one button away.
async function loadShowcase(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('settings file not found');
  const cfg = await res.json();
  showcase = cfg;
  document.body.classList.add('showcase');
  applyTheme(cfg.theme);
  const base = new URL(url, location.href);
  const abs = (p) => (p ? new URL(p, base).href : null);
  const toRecords = (tracks, prefix, by) => (tracks || []).map((t, i) => {
    const d = DEMO[i % DEMO.length];
    return {
      id: prefix + i, title: t.title || 'Untitled', artist: t.artist || by || '', album: t.album || '',
      dur: t.length || (t.audio ? 0 : d.dur), audio: abs(t.audio), image: abs(t.cover), vinyl: /^#[0-9a-f]{6}$/i.test(t.vinyl || '') ? t.vinyl.toLowerCase() : null,
      seed: hash(t.title || 'x' + i) % 100000, style: i % 7, palette: (i * 5 + 2) % 8, feel: d.feel, bpm: d.bpm, scale: d.scale,
    };
  });
  const list = toRecords(cfg.tracks, 'show', cfg.title);
  showcaseList = list;
  const hosted = cfg.guest && toRecords((cfg.guest.tracks || []).filter((t) => t && t.audio), 'guest', cfg.guest.title);
  guestList = hosted && hosted.length ? hosted : null;
  loadCollection(list.length ? list : DEMO, 'showcase', mock, cfg.title || 'Showcase');
  if (cfg.title) { $('brandTitle').textContent = cfg.title; document.title = cfg.title; }
  $('brandSub').textContent = cfg.subtitle || 'Records you play by hand';
  $('sourceBtn').hidden = true;
  const bar = $('barBtn'), barUrl = cfg.spotifyBarUrl || '../';
  bar.hidden = false;
  bar.href = barUrl;
  bar.addEventListener('click', (e) => {
    if (inDiscord && discordSdk) { e.preventDefault(); discordSdk.commands.openExternalLink({ url: new URL(barUrl, location.href).href }).catch(() => {}); }
  });
  if (new URLSearchParams(location.search).has('design')) {
    const panel = $('design');
    panel.hidden = false;
    $('dDeck').value = theme.deck;
    $('dVinyl').value = theme.vinyl;
    $('dCounter').value = theme.counter;
    $('dClear').checked = !!theme.translucent;
    const show = () => { $('dOut').textContent = JSON.stringify({ deck: theme.deck, vinyl: theme.vinyl, translucent: !!theme.translucent, mat: theme.mat, counter: theme.counter, room: theme.room, speakers: theme.speakers, wall: theme.wall, shelf: theme.shelf }); };
    if (theme.mat !== 'stock') $('dMat').value = theme.mat;
    $('dMat').addEventListener('input', (e) => { applyTheme({ mat: e.target.value }); show(); });
    $('dSpk').checked = theme.speakers;
    $('dSpk').addEventListener('change', (e) => { applyTheme({ speakers: e.target.checked }); show(); });
    $('dWall').value = theme.wall;
    $('dWall').addEventListener('change', (e) => { applyTheme({ wall: e.target.value }); show(); });
    $('dShelf').value = theme.shelf;
    $('dShelf').addEventListener('change', (e) => { applyTheme({ shelf: e.target.value }); show(); });
    $('dRoom').value = theme.room;
    $('dRoom').addEventListener('change', (e) => { applyTheme({ room: e.target.value }); show(); });
    $('dClear').addEventListener('change', (e) => { applyTheme({ translucent: e.target.checked }); show(); });
    $('dDeck').addEventListener('input', (e) => { applyTheme({ deck: e.target.value }); show(); });
    $('dVinyl').addEventListener('input', (e) => { applyTheme({ vinyl: e.target.value }); show(); });
    $('dCounter').addEventListener('change', (e) => { applyTheme({ counter: e.target.value }); show(); });
    $('dCopy').addEventListener('click', () => { try { navigator.clipboard.writeText($('dOut').textContent).then(() => { $('dCopy').textContent = 'Copied'; }, () => {}); } catch (e) { /* select the text instead */ } });
    show();
  }
}

// ---------- boot ----------
window.addEventListener('error', (e) => pageErrors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => pageErrors.push(String(e.reason && e.reason.message || e.reason)));
window.addEventListener('resize', computeLayout);

async function boot() {
  const bytes = deckGlb.buffer.slice(deckGlb.byteOffset, deckGlb.byteOffset + deckGlb.byteLength);
  new GLTFLoader().parse(bytes, '', mountDeck, (e) => pageErrors.push('deck model: ' + (e && e.message)));
  computeLayout();
  if (document.fonts && document.fonts.load) {
    const want = ["30px 'Instrument Serif'", "500 12px 'DM Mono'", "60px 'Anton'"].map((f) => document.fonts.load(f).catch(() => {}));
    await Promise.race([Promise.all(want), new Promise((r) => setTimeout(r, 1500))]);
  }
  // Spotify sign-in cannot run inside a Discord Activity, so there the main page opens the artist showcase that sits beside it.
  // The showcase page names its settings file on the <html> tag (Discord's content policy blocks inline scripts).
  const named = document.documentElement.dataset.showcase || window.NEEDLE_SHOWCASE || null;
  const showUrl = named || (inDiscord ? 'showcase/showcase.json' : null);
  if (showUrl) {
    try { await loadShowcase(showUrl); } catch (e) { if (named) toast('The showcase settings would not load: ' + e.message); loadCollection(DEMO, 'demo', mock); }
  } else loadCollection(DEMO, 'demo', mock);
  showSetup();
  stash = await savedCrate();          // a crate dropped in on an earlier visit
  syncCrateUi();
  let last = performance.now();
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!manual) { step(dt); render(); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  if (!sp.framed() && !showcase) {
    try {
      const came = await sp.completeLogin();
      if (sp.signedIn()) await enterSpotify(came);
      else if (DEFAULT_CLIENT && location.protocol !== 'file:') togglePanel(true); // personal copy: go straight to Connect
    } catch (e) {
      toast(e.message);
      status(e.message);
    }
  }
  // the listening bar reopens on the visitor's own crate if that is what they were last playing
  if (!showcase && stash && sp.store.get('source') === 'local') openCrate(stash, { save: false });
}

// ---------- test and automation hooks ----------
function toScreen(p) {
  const v = p.clone().project(camera), r = canvas.getBoundingClientRect();
  return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
}
window.__deck = {
  state: () => ({
    mode, count: sleeves.length, out, recState, busy, motorOn, speed: +speed.toFixed(3), armState, armPhi: +armPhi.toFixed(4),
    needleDown, pos: +engine.pos.toFixed(3), dur: +engine.dur.toFixed(3), ended: engine.ended, ready: engine.ready,
    focus: +focus.toFixed(3), scroll: +scroll.toFixed(3), tweens: tweens.length, PHI_OUT, PHI_IN, portrait: L.portrait, rows: L.rows,
    audio: fx.ctx ? fx.ctx.state : 'none', source: !!(engine.src), engineError: engine.error, blocked: !!fileEngine.blocked, unlocked: fileEngine.unlocked, errors: pageErrors.slice(),
    crate: local && mode === 'local' ? { title: local.title, count: local.count, saved: !!local.saved } : null, stash: stash ? stash.title : null, side: mode === 'local' ? 'local' : side, guest: guestList ? guestList.length : 0,
    listen: +listenAmt.toFixed(3),
    levels: { l: +booth.env.l.toFixed(3), r: +booth.env.r.toFixed(3), bass: +booth.env.bass.toFixed(3), real: lvOut.real }, tapped: fileEngine.tapped,
    model: modelReady, discord: discordState, engine: engine.name, theme: { ...theme }, showcase: showcase ? showcase.title : null, inHand, flipped, tiltYaw: +tiltYaw.toFixed(3), tiltPitch: +tiltPitch.toFixed(3), lounge: loungeOn, loungeAmt: +lounge.toFixed(3), snap: +snapAmt.toFixed(3), board: collectionName,
    recHome: out >= 0 && record.visible ? +record.position.distanceTo(recPoseInSleeve(sleeves[out].mesh, SLIDE).pos).toFixed(3) : null,
    hint: lastHint, title: out >= 0 ? sleeves[out].rec.title : null,
  }),
  manual: (on) => { manual = on; },
  theme: (t) => { applyTheme(t); return { ...theme }; },
  vinylNow: () => ({ col: vinylCol, rec: recVinyl, hand: handCol, handShown: handDisc.visible, handMap: mHandVinyl.map === GROOVES.get(handCol).map, ring: '#' + landing.material.color.getHexString(), cached: GROOVES.size }),
  look: () => ({ wall: mWall.map.uuid, wall0: WALLS.plaster.uuid, shelf: mWood.map.uuid, shelf0: SHELVES.stock.uuid, counter: mConsole.map.uuid, wallOnScene: wall.material === mWall, ledges: ledges.every((l) => l.material === mWood) }),
  el: () => fileEngine.el,
  advance: (sec, dt = 1 / 60) => { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) step(dt); render(); },
  screen: (what, arg) => {
    scene.updateMatrixWorld(true);
    if (what === 'sleeve') return toScreen(sleeves[arg].mesh.getWorldPosition(V(0, 0, 0)));
    if (what === 'hand') return toScreen(sleeves[inHand].mesh.getWorldPosition(V(0, 0, 0)));
    if (what === 'lamp') return toScreen(V(LAMP.x, LAMP.y + 0.05, LAMP.z));
    if (what === 'peek') return toScreen(recPoseInSleeve(sleeves[out].mesh, SLIDE).pos);
    if (what === 'held') return toScreen(sleeves[out].mesh.getWorldPosition(V(0, 0, 0)).add(V(-0.9, 0, 0)));
    if (what === 'record') return toScreen(record.getWorldPosition(V(0, 0, 0)).add(recState === 'sleeve' ? V(0.9, 0, 0) : V(0, 0, 0.9)));
    if (what === 'platter') return toScreen(V(SPINDLE.x, REC_TOP, SPINDLE.z));
    if (what === 'lever') return toScreen(V(LEVER.x, LEVER.y + 0.08, LEVER.z));
    if (what === 'head') return toScreen(armTilt.localToWorld(V(0, -0.05, 2.3)));
    if (what === 'stylus') return toScreen(armTilt.localToWorld(V(0, -(PLINTH.h + ARM_PIVOT_H - REC_TOP), ARM_L)));
    if (what === 'groove') { const p = stylusAt(PHI_OUT + arg * (PHI_IN - PHI_OUT)); p.y += 0.15; return toScreen(p); }
    if (what === 'wall') return toScreen(V(L.cx + (arg || 0), L.baseY + ROW_H - 0.25, WALL_Z));
    return null;
  },
  pick: (i) => toStand(i), inspect, flip: flipHand, putBack: () => putBack(), toStand: () => toStand(), setLounge,
  place, unplace, putAway: () => putAway(), setMotor, dropAt, lift: liftArmHome,
  view: (v) => { focusTarget = v; },
  // true if any corner of a sleeve, or the rim of the disc, is inside the stand's board
  clips: () => {
    scene.updateMatrixWorld(true);
    const inside = (p) => { const q = boardBack.worldToLocal(p); return Math.abs(q.x) < 1.65 && Math.abs(q.y) < 1.15 && Math.abs(q.z) < 0.035; };
    let hit = false;
    sleeves.forEach((sl, i) => {
      if (sl.mesh.parent === shelfGroup) return;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        if (inside(sl.mesh.localToWorld(V(sx * S / 2, sy * S / 2, sz * 0.025)))) hit = true;
      }
      for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) if (inside(sl.mesh.localToWorld(V(u * S / 2, v * S / 2, -0.025)))) hit = true;
    });
    if (record.visible) for (let a = 0; a < 6.28; a += 0.2) if (inside(record.localToWorld(V(Math.cos(a) * R, 0, Math.sin(a) * R)))) hit = true;
    return hit || window.__deck.cutsCover();
  },
  // true if the disc passes through the face of its own cover (some of it in front, some inside, within the cover's outline)
  cutsCover: () => {
    if (!record.visible || out < 0) return false;
    scene.updateMatrixWorld(true);
    const sl = sleeves[out].mesh;
    let lo = 1e9, hi = -1e9;
    for (let r = 0.3; r <= R + 0.001; r += 0.15) for (let a = 0; a < 6.28; a += 0.131) {
      const q = sl.worldToLocal(record.localToWorld(V(Math.cos(a) * r, 0, Math.sin(a) * r)));
      if (Math.abs(q.x) < S / 2 - 0.02 && Math.abs(q.y) < S / 2 - 0.02) { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); }
    }
    return (lo < 0.02 && hi > 0.04) || (hi > -0.02 && lo < -0.04);
  },
  // test aid: tilt the disc 45 degrees where it sits in the sleeve's mouth, the old failure, and report whether the check notices
  probeCover: () => { const q = record.quaternion.clone(); record.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), 0.8)); const hit = window.__deck.cutsCover(); record.quaternion.copy(q); return hit; },
  watch: (on) => { if (on !== undefined) { watching = on; clipSeen = false; } return clipSeen; },
  // step without drawing and report whether anything passed through the board on the way
  watchClips: (sec, dt = 1 / 30) => { let hit = false; const n = Math.round(sec / dt); for (let i = 0; i < n; i++) { step(dt); if (window.__deck.clips()) hit = true; } render(); return hit; },
  // test aid: push the sleeve on the stand back by dz and report whether the clip check notices
  probeClip: (dz) => { const m = sleeves[out].mesh; m.position.z += dz; const hit = window.__deck.clips(); m.position.z -= dz; return hit; },
  ao: (on) => { aoPass.enabled = on; },
  toast,
};

boot();
