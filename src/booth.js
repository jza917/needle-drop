// The listening-bar room: a back-lit record display, a booth block, two speakers on stands, a mixer with level meters.
// Everything here is an original, generic design. One unit is 10 cm; the booth top is y = 0, the floor is y = -9.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { counterTexture, rng } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FLOOR_Y = -9;
export const BOOTH = { x0: -6.9, x1: 7.9, z1: 11.4, cx: 0.5, reach: 11.9 };   // booth top extent; reach: half-width out to the speakers' outer edges
// Speakers standing on the counter in the shelf room: offset either side of the wall's centre, and how far out they reach.
export const COUNTER_SPK = { cx: -0.9, off: 9.25, z: 0.25, scale: 0.86, reach: 11.0, top: 5.2 };

function mesh(geo, mat, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

// One display cell: warm light that pools at the bottom and falls off toward the frame.
function cellTexture() {
  const s = 128, c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, s, 0, 0);
  g.addColorStop(0, '#fff0d2');
  g.addColorStop(0.35, '#f3cf9a');
  g.addColorStop(1, '#b98a52');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const e = ctx.createLinearGradient(0, 0, s, 0);
  e.addColorStop(0, 'rgba(40,22,8,0.42)');
  e.addColorStop(0.16, 'rgba(40,22,8,0)');
  e.addColorStop(0.84, 'rgba(40,22,8,0)');
  e.addColorStop(1, 'rgba(40,22,8,0.42)');
  ctx.fillStyle = e;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function concrete(repeat, tint) {
  const c = counterTexture('concrete');
  c.map.repeat.set(repeat[0], repeat[1]);
  return new THREE.MeshStandardMaterial({ map: c.map, color: tint, roughness: 0.94, metalness: 0 });
}

// A two-way speaker with a round woofer and a dome tweeter. Returns the group and the part of the woofer that moves.
function makeSpeaker(M) {
  const g = new THREE.Group();
  const W = 3.3, H = 5.7, D = 3.0, front = D / 2, T = 0.45;   // T: baffle thickness, the drivers sit in holes cut through it
  const wy = -0.95, ty = 1.72, px = 0.98, py = ty + 0.38;
  const cab = mesh(new RoundedBoxGeometry(W, H, D - T, 3, 0.14), M.cabinet);
  cab.position.z = -T / 2;
  g.add(cab);
  const shape = new THREE.Shape();
  const hw = W / 2, hh = H / 2, rr = 0.14;
  shape.moveTo(-hw + rr, -hh);
  shape.lineTo(hw - rr, -hh); shape.quadraticCurveTo(hw, -hh, hw, -hh + rr);
  shape.lineTo(hw, hh - rr); shape.quadraticCurveTo(hw, hh, hw - rr, hh);
  shape.lineTo(-hw + rr, hh); shape.quadraticCurveTo(-hw, hh, -hw, hh - rr);
  shape.lineTo(-hw, -hh + rr); shape.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
  const hole = (x, y, r) => { const h = new THREE.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); shape.holes.push(h); };
  hole(0, wy, 1.24); hole(0, ty, 0.68); hole(px, py, 0.24);
  const baffle = mesh(new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 48 }), M.baffle);
  baffle.position.z = front - T;
  g.add(baffle);
  const backing = mesh(new THREE.PlaneGeometry(W - 0.3, H - 0.3), M.hole, false, false);
  backing.position.z = front - T + 0.012;
  g.add(backing);

  // woofer: trim ring, rubber surround, and a paper cone with a dust cap that move together
  const trim = mesh(new THREE.TorusGeometry(1.27, 0.05, 10, 64), M.steel, false);
  trim.position.set(0, wy, front + 0.005);
  g.add(trim);
  const surround = mesh(new THREE.TorusGeometry(1.12, 0.13, 12, 64), M.rubber, false);
  surround.position.set(0, wy, front - 0.1);
  surround.scale.z = 0.6;
  g.add(surround);
  const moving = new THREE.Group();
  const baseZ = front - 0.1;
  moving.position.set(0, wy, baseZ);
  g.add(moving);
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const k = i / 14;
    pts.push(new THREE.Vector2(1.02 - 0.66 * k, -0.33 * Math.pow(k, 0.8)));
  }
  const cone = mesh(new THREE.LatheGeometry(pts, 64), M.cone, false);
  cone.rotation.x = Math.PI / 2;      // lathe axis (y) to the speaker axis (z)
  moving.add(cone);
  const cap = mesh(new THREE.SphereGeometry(0.46, 32, 12, 0, Math.PI * 2, 0, 0.9), M.cap, false);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = -0.33 - 0.46 * Math.cos(0.9) + 0.03;
  moving.add(cap);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const s = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), M.steel, false);
    s.rotation.x = Math.PI / 2;
    s.position.set(Math.cos(a) * 1.4, wy + Math.sin(a) * 1.4, front + 0.015);
    g.add(s);
  }

  // tweeter: a soft dome in a shallow dish
  const dishPts = [];
  for (let i = 0; i <= 8; i++) { const k = i / 8; dishPts.push(new THREE.Vector2(0.3 + 0.38 * k, -0.16 * (1 - k) * (1 - k))); }
  const dish = mesh(new THREE.LatheGeometry(dishPts, 48), M.steelDark, false);
  dish.rotation.x = Math.PI / 2;
  dish.position.set(0, ty, front - 0.02);
  g.add(dish);
  const dome = mesh(new THREE.SphereGeometry(0.3, 28, 10, 0, Math.PI * 2, 0, 1.1), M.cap, false);
  dome.rotation.x = Math.PI / 2;
  dome.position.set(0, ty, front - 0.18 - 0.3 * Math.cos(1.1) + 0.03);
  g.add(dome);
  // power light
  const led = mesh(new THREE.CircleGeometry(0.04, 12), M.led, false, false);
  led.position.set(-1.25, -H / 2 + 0.34, front + 0.006);
  g.add(led);
  return { g, moving, baseZ, H, D };
}

function makeStand(M, height) {
  const g = new THREE.Group();
  const base = mesh(new RoundedBoxGeometry(3.3, 0.2, 3.6, 2, 0.06), M.stand);
  base.position.y = 0.1;
  const post = mesh(new THREE.BoxGeometry(0.62, height - 0.3, 0.9), M.stand);
  post.position.y = 0.2 + (height - 0.3) / 2;
  const top = mesh(new RoundedBoxGeometry(2.7, 0.12, 2.5, 2, 0.04), M.stand);
  top.position.y = height - 0.06;
  g.add(base, post, top);
  return g;
}

// A small two-channel mixer. The only live part is the pair of level meters.
function makeMixer(M) {
  const g = new THREE.Group();
  const W = 2.6, H = 0.44, D = 3.4, top = H + 0.06;
  const body = mesh(new RoundedBoxGeometry(W, H, D, 3, 0.07), M.mixer);
  body.position.y = 0.06 + H / 2;
  g.add(body);
  for (const [x, z] of [[-1, -1.4], [1, -1.4], [-1, 1.4], [1, 1.4]]) {
    const f = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 16), M.rubber, false);
    f.position.set(x, 0.03, z);
    g.add(f);
  }
  const plate = mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.2), M.plate, false);
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = top + 0.002;
  g.add(plate);

  const knob = (x, z, r, mat) => {
    const k = new THREE.Group();
    const b = mesh(new THREE.CylinderGeometry(r * 0.92, r, 0.2, 24), mat);
    b.position.y = 0.1;
    const tick = mesh(new THREE.BoxGeometry(0.022, 0.012, r * 0.8), M.tick, false, false);
    tick.position.set(0, 0.205, -r * 0.5);
    k.add(b, tick);
    k.position.set(x, top, z);
    g.add(k);
    return k;
  };
  const r = rng(77);
  for (const x of [-0.82, 0.82]) {
    [-1.28, -0.86, -0.44].forEach((z) => { knob(x, z, 0.14, M.knob).rotation.y = (r() - 0.5) * 2.6; });
    const slot = mesh(new THREE.BoxGeometry(0.05, 0.01, 1.0), M.hole, false, false);
    slot.position.set(x, top + 0.006, 0.52);
    g.add(slot);
    const capM = mesh(new RoundedBoxGeometry(0.26, 0.14, 0.38, 2, 0.03), M.fader);
    capM.position.set(x, top + 0.08, 0.52 - 0.2 + r() * 0.2);
    g.add(capM);
  }
  knob(0, 0.42, 0.19, M.knobAccent).rotation.y = -0.5;
  const xslot = mesh(new THREE.BoxGeometry(1.1, 0.01, 0.05), M.hole, false, false);
  xslot.position.set(0, top + 0.006, 1.36);
  g.add(xslot);
  const xcap = mesh(new RoundedBoxGeometry(0.36, 0.14, 0.24, 2, 0.03), M.fader);
  xcap.position.set(0.08, top + 0.08, 1.36);
  g.add(xcap);

  // level display: two columns of 12 segments, set into a dark window
  const SEG = 12;
  const win = mesh(new THREE.PlaneGeometry(0.62, 1.62), M.hole, false, false);
  win.rotation.x = -Math.PI / 2;
  win.position.set(0, top + 0.004, -0.72);
  g.add(win);
  const segGeo = new THREE.PlaneGeometry(0.2, 0.09);
  segGeo.rotateX(-Math.PI / 2);
  const leds = new THREE.InstancedMesh(segGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), SEG * 2);
  const m4 = new THREE.Matrix4();
  for (let c = 0; c < 2; c++) for (let i = 0; i < SEG; i++) {
    m4.makeTranslation(c ? 0.14 : -0.14, top + 0.008, -0.03 - i * 0.125);
    leds.setMatrixAt(c * SEG + i, m4);
    leds.setColorAt(c * SEG + i, new THREE.Color(0x101010));
  }
  leds.frustumCulled = false;
  g.add(leds);
  return { g, leds, SEG };
}

export function createBooth(C) {
  const { WALL_Z, PITCH, ROW_H, S, LEAN, mConsole } = C;
  const M = {
    cabinet: new THREE.MeshStandardMaterial({ color: 0x241c16, roughness: 0.62 }),
    baffle: new THREE.MeshStandardMaterial({ color: 0x0e0e0f, roughness: 0.78 }),
    cone: new THREE.MeshStandardMaterial({ color: 0x4b4843, roughness: 0.93, side: THREE.DoubleSide }),
    cap: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.38 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.82 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x3a3b3d, metalness: 0.9, roughness: 0.4 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, metalness: 0.7, roughness: 0.45 }),
    hole: new THREE.MeshBasicMaterial({ color: 0x030303 }),
    led: new THREE.MeshBasicMaterial({ color: 0xff9a4d }),
    stand: new THREE.MeshStandardMaterial({ color: 0x121213, metalness: 0.55, roughness: 0.5 }),
    mixer: new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.55, roughness: 0.48 }),
    plate: new THREE.MeshStandardMaterial({ color: 0x232427, metalness: 0.4, roughness: 0.6 }),
    knob: new THREE.MeshStandardMaterial({ color: 0x0f0f10, roughness: 0.5 }),
    knobAccent: new THREE.MeshStandardMaterial({ color: 0xc9c9c4, metalness: 0.9, roughness: 0.32 }),
    fader: new THREE.MeshStandardMaterial({ color: 0xd2d2cd, metalness: 0.85, roughness: 0.35 }),
    tick: new THREE.MeshBasicMaterial({ color: 0xf2efe6 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.6 }),
    body: new THREE.MeshStandardMaterial({ color: 0x0f0f10, roughness: 0.7 }),
  };
  const wallMat = concrete([9, 3], 0x6f6a62);
  const floorMat = concrete([10, 5], 0x3c3a37);

  // ---- things that stay put ----
  const room = new THREE.Group();
  const floor = mesh(new THREE.PlaneGeometry(200, 80), floorMat, false, true);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, FLOOR_Y, WALL_Z + 30);
  room.add(floor);

  // booth: a slab in the chosen counter material on a dark body. The slab keeps the counter's texture scale.
  const bw = BOOTH.x1 - BOOTH.x0, bd = BOOTH.z1 - WALL_Z, bcx = (BOOTH.x0 + BOOTH.x1) / 2, bcz = (WALL_Z + BOOTH.z1) / 2;
  const slabGeo = new THREE.BoxGeometry(bw, 0.6, bd);
  const uv = slabGeo.attributes.uv, pos = slabGeo.attributes.position, nor = slabGeo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, (pos.getX(i) + bcx + 60) / 120, 1 - (pos.getZ(i) + bd / 2) / 14);
    else uv.setXY(i, (pos.getX(i) + pos.getZ(i) + bcx + 60) / 120, 0.5 + pos.getY(i) / 14);
  }
  const slab = mesh(slabGeo, mConsole, false, true);
  slab.position.set(bcx, -0.3, bcz);
  room.add(slab);
  const body = mesh(new THREE.BoxGeometry(bw - 0.5, -FLOOR_Y - 0.6, bd - 0.3), M.body, true, true);
  body.position.set(bcx, (FLOOR_Y - 0.6) / 2, bcz - 0.1);
  room.add(body);
  // the display sits on a plinth that runs the width of the wall
  const plinth = mesh(new THREE.BoxGeometry(200, -FLOOR_Y + 0.9, 0.7), M.frame, false, true);
  plinth.position.set(0, (FLOOR_Y + 0.9) / 2, WALL_Z + 0.35);
  room.add(plinth);

  // speakers on stands either side of the booth, turned in toward the listener
  const speakers = [];
  const SP_Y = 3.75, SP_Z = 0.1;
  for (const side of [-1, 1]) {
    const sp = makeSpeaker(M);
    const x = BOOTH.cx + side * (BOOTH.reach - 2.0);
    const standH = SP_Y - sp.H / 2 - FLOOR_Y;
    const stand = makeStand(M, standH);
    stand.position.set(x, FLOOR_Y, SP_Z);
    stand.rotation.y = -side * 0.3;
    sp.g.position.set(x, SP_Y, SP_Z);
    sp.g.rotation.order = 'YXZ';
    sp.g.rotation.y = -side * 0.3;
    sp.g.rotation.x = -0.09;        // leaned back a touch, toward a listener standing at the booth
    room.add(stand, sp.g);
    speakers.push(sp);
  }

  // the same speakers standing on the counter, on isolation pads, for the shelf room
  const counter = new THREE.Group();
  for (const side of [-1, 1]) {
    const sp = makeSpeaker(M);
    const holder = new THREE.Group();
    holder.position.set(COUNTER_SPK.cx + side * COUNTER_SPK.off, 0, COUNTER_SPK.z);
    holder.rotation.y = -side * 0.3;
    holder.scale.setScalar(COUNTER_SPK.scale);
    const pad = mesh(new RoundedBoxGeometry(3.1, 0.16, 2.8, 2, 0.05), M.rubber);
    pad.position.y = 0.08;
    sp.g.position.y = 0.16 + sp.H / 2;
    sp.g.rotation.x = -0.05;
    holder.add(pad, sp.g);
    counter.add(holder);
    speakers.push(sp);
  }

  const mixer = makeMixer(M);
  mixer.g.position.set(C.mixerAt.x, 0, C.mixerAt.z);
  room.add(mixer.g);

  // warm light off the display onto the booth and the backs of things
  const spill = new THREE.DirectionalLight(0xffc98a, 0);
  spill.position.set(0, 6, WALL_Z + 0.5);
  spill.target.position.set(0, 0, 7);
  room.add(spill, spill.target);

  // ---- the display, which scrolls with the records ----
  const grid = new THREE.Group();
  const glowMat = new THREE.MeshBasicMaterial({ map: cellTexture() });
  const glow = mesh(new THREE.PlaneGeometry(1, 1), glowMat, false, false);
  grid.add(glow);
  let dividers = null, shades = null;
  const shadeGeo = new THREE.PlaneGeometry(PITCH - 0.09, ROW_H - 0.09);
  const shadeMat = new THREE.MeshBasicMaterial({ color: 0x0a0603, transparent: true, opacity: 0.955, depthWrite: false });

  function layout({ rows, cols, baseY, count }) {
    const c0 = -10, c1 = Math.max(cols, 1) + 9, n = c1 - c0 + 1;
    const x0 = (c0 - 0.5) * PITCH, x1 = (c1 + 0.5) * PITCH, y0 = baseY - 0.09, y1 = baseY + rows * ROW_H;
    glow.scale.set(x1 - x0, y1 - y0, 1);
    glow.position.set((x0 + x1) / 2, (y0 + y1) / 2, WALL_Z + 0.03);
    glowMat.map.repeat.set(n, rows);
    glowMat.map.offset.set(0, 0);

    if (dividers) { grid.remove(dividers); dividers.geometry.dispose(); }
    dividers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, y1 - y0, 0.62), M.frame, n + 1);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i <= n; i++) {
      m4.makeTranslation(x0 + i * PITCH, (y0 + y1) / 2, WALL_Z + 0.31);
      dividers.setMatrixAt(i, m4);
    }
    dividers.castShadow = false;
    dividers.receiveShadow = true;
    dividers.frustumCulled = false;
    grid.add(dividers);

    // cells with no record stay softly lit: a shade knocks their light down so the records carry the wall
    if (shades) { grid.remove(shades); shades.dispose(); }
    const cells = [];
    for (let c = c0; c <= c1; c++) for (let r = 0; r < rows; r++) {
      const i = c * rows + r;
      if (c >= 0 && i < count) continue;
      cells.push([c, r]);
    }
    shades = new THREE.InstancedMesh(shadeGeo, shadeMat, cells.length);
    cells.forEach(([c, r], k) => {
      m4.makeTranslation(c * PITCH, baseY + (rows - 1 - r) * ROW_H + (ROW_H - 0.09) / 2, WALL_Z + 0.05);
      shades.setMatrixAt(k, m4);
    });
    shades.frustumCulled = false;
    shades.renderOrder = 1;
    grid.add(shades);
  }

  // ---- per-frame: cones follow the bass, meters follow the level ----
  const env = { bass: 0, l: 0, r: 0, peakL: 0, peakR: 0 };
  const lit = [], dim = [];
  for (let i = 0; i < mixer.SEG; i++) {
    const c = i < 8 ? [0.08, 0.85, 0.3] : i < 10 ? [1.0, 0.55, 0.04] : [1.0, 0.1, 0.06];
    lit.push(new THREE.Color(c[0], c[1], c[2]));
    dim.push(new THREE.Color(c[0] * 0.014, c[1] * 0.014, c[2] * 0.014));
  }
  const toSeg = (v) => {   // level 0..1 to lit segments, on a decibel scale from -30 dB to +3 dB
    if (v <= 0.0001) return 0;
    return THREE.MathUtils.clamp(((20 * Math.log10(v) + 30) / 33) * mixer.SEG, 0, mixer.SEG);
  };
  function update(dt, t, lv, dimK) {
    const follow = (cur, target, up, down) => cur + (target - cur) * (1 - Math.exp(-dt * (target > cur ? up : down)));
    env.bass = follow(env.bass, lv.bass, 60, 14);
    env.l = follow(env.l, lv.l, 50, 9);
    env.r = follow(env.r, lv.r, 50, 9);
    env.peakL = Math.max(env.peakL - dt * 0.45, env.l);
    env.peakR = Math.max(env.peakR - dt * 0.45, env.r);
    // exaggerated so it reads from across the room: the cone pushes out and swells a little with each hit
    const b = Math.min(1, env.bass), buzz = Math.sin(t * 61) * 0.012 * Math.min(1, env.l + env.r);
    for (const sp of speakers) {
      sp.moving.position.z = sp.baseZ + b * 0.24 + buzz;
      sp.moving.scale.setScalar(1 + b * 0.05);
    }
    const nL = toSeg(env.l), nR = toSeg(env.r), pL = Math.floor(toSeg(env.peakL) - 0.001), pR = Math.floor(toSeg(env.peakR) - 0.001);
    for (let i = 0; i < mixer.SEG; i++) {
      mixer.leds.setColorAt(i, i < nL || (i === pL && env.peakL > 0.02) ? lit[i] : dim[i]);
      mixer.leds.setColorAt(mixer.SEG + i, i < nR || (i === pR && env.peakR > 0.02) ? lit[i] : dim[i]);
    }
    mixer.leds.instanceColor.needsUpdate = true;
    glowMat.color.setScalar(C.glow * dimK);
    spill.intensity = C.spill * dimK;
  }

  return { room, grid, counter, layout, update, wallMat, frameMat: M.frame, env, mixer: mixer.g, speakers };
}
