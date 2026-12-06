// 荡到顶！ — one-tap pendulum rhythm demo built on the Blender "Diesel swing" and "动感秋千" GLBs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as sfx from './audio.js';
import { setupXR } from './xr.js';
import { setupEnv } from './env.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const params = new URLSearchParams(location.search);
const AUTOPLAY = params.has('autoplay');

// ---- tuning ----
const PIVOT_Y = 3.48, ARM = 2.15;
const G_OVER_L = 9.8 / 2.6;      // slightly longer effective arm -> ~3.3s period, easier rhythm
const BRAKE = 0.72, ROUND_TIME = 60, FEVER_TIME = 8;
// Swing energy e = ω²/(2g/L) + 1 - cosθ, in units where e = 2 just clears the top (a full loop).
// The bolts shear when e passes `brk`, so looping is the goal and over-pumping is the risk.
// difficulty presets: pump window (s from bottom), pump strength, damping, break energy, lives, balloon lifetime
const DIFFS = [
  { name: '简单', winP: 0.10, winG: 0.24, pumpP: 0.60, pumpG: 0.42, damp: 0.03, brk: 3.8, lives: 5, life: [14, 5] },
  { name: '普通', winP: 0.075, winG: 0.17, pumpP: 0.55, pumpG: 0.34, damp: 0.04, brk: 3.2, lives: 3, life: [11, 4] },
  { name: '困难', winP: 0.05, winG: 0.11, pumpP: 0.50, pumpG: 0.30, damp: 0.05, brk: 2.75, lives: 2, life: [7, 3] },
];
const LOOP_E = 2;
let diff = Math.min(2, +(params.get('diff') ?? localStorage.getItem('swing_diff') ?? 1) || 0);
let DAMP, PUMP_PERFECT, PUMP_GOOD, WIN_PERFECT, WIN_GOOD, E_BREAK, E_DANGER, LIVES;
function applyDiff(i) {
  diff = i;
  const d = DIFFS[i];
  ({ damp: DAMP, pumpP: PUMP_PERFECT, pumpG: PUMP_GOOD, winP: WIN_PERFECT, winG: WIN_GOOD, lives: LIVES } = d);
  E_BREAK = d.brk;
  // danger = one more perfect pump at the bottom would shear the bolts
  const wb = Math.sqrt(2 * G_OVER_L * E_BREAK) - PUMP_PERFECT;
  E_DANGER = wb * wb / (2 * G_OVER_L);
}
applyDiff(diff);

// Rides share the same physics; only the model, framing and light hooks differ.
// pivot/arm/lanes are world units; lanes = x of each gondola, `mirror` = second gondola swings opposite.
const DJ_K = 0.8;   // the 动感秋千 blend is built ~25% larger than the diesel ride
const RIDES = [
  { id: 'diesel', name: '柴油秋千', glb: 'diesel', scale: 1, pivotY: PIVOT_Y, pivotZ: 0, arm: ARM, lanes: [0], laneW: 2.2, hitR: ARM - 0.55,
    restY: 2, cam: [[-9.4, 3.2, 3.6], [0, 2.8, 0.2]], shadow: 6, bestTag: '' },
  { id: 'dj', name: '动感秋千', glb: 'dj', scale: DJ_K, pivotY: 4.36 * DJ_K, pivotZ: -0.15 * DJ_K, arm: 2.2 * DJ_K, lanes: [-2.03 * DJ_K, 2.03 * DJ_K], mirror: true,
    laneW: 1.9, hitR: 3.0 * DJ_K, restY: 2.55, cam: [[-10.2, 5.0, 8.8], [0, 3.5, 0.3]], shadow: 8.5, bestTag: 'dj_' },
];
let rideIdx = Math.min(RIDES.length - 1, +(params.get('ride') ?? localStorage.getItem('swing_ride') ?? 0) || 0);
const ride = () => RIDES[rideIdx];
const bestKey = () => 'swing_best_' + ride().bestTag + diff;

// ---- renderer / scene ----
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = skyTexture();
scene.fog = new THREE.Fog(0x2c3360, 22, 45);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;   // RoomEnvironment is lopsided; keep it low so the far side of the orbit is not washed out

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
// player-adjustable orbit around the ride: yaw/pitch offsets from the ride's default angle, plus zoom
const CAM_LOOK = new THREE.Vector3();
let CAM_DIST, CAM_YAW0, CAM_PITCH0;
function setCamBase([base, look]) {
  CAM_LOOK.set(...look);
  const off = new THREE.Vector3(...base).sub(CAM_LOOK);
  CAM_DIST = off.length(); CAM_YAW0 = Math.atan2(off.z, off.x); CAM_PITCH0 = Math.asin(off.y / CAM_DIST);
  camera.position.set(...base);
}
setCamBase(ride().cam);
const view = { yaw: 0, pitch: 0, zoom: 1, side: 1 };
try { Object.assign(view, JSON.parse(localStorage.getItem('swing_view') || '{}')); } catch (e) { /* keep default */ }

scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x3a2c28, 0.9));
const sun = new THREE.DirectionalLight(0xffe2c0, 2.4);
sun.position.set(-5, 9, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 25 });
sun.shadow.bias = -0.0005;
scene.add(sun);
const rim = new THREE.DirectionalLight(0x7fb4ff, 1.1);
rim.position.set(6, 4, -6);
scene.add(rim);

const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshStandardMaterial({ color: 0x1f2438, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.01;
ground.receiveShadow = true;
scene.add(ground);
const env = setupEnv(scene, camera);

let camFit = 1;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // keep the whole arc in frame on tall-ish screens; in portrait widen and pull back so the swing's
  // horizontal reach matches the 16:10 landscape framing
  const a = w / h;
  camera.fov = a < 1 ? 66 : a < 1.6 ? 48 : 40;
  camera.updateProjectionMatrix();
  camFit = a < 1 ? Math.tan(24 * DEG) * 1.6 / (Math.tan(33 * DEG) * a) * 0.92 : 1;
}
addEventListener('resize', resize);
resize();

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#1a2150'); gr.addColorStop(0.55, '#4b4f86'); gr.addColorStop(0.8, '#c9877a'); gr.addColorStop(1, '#f3b78a');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let xr = null;   // WebXR layer, set up once the scene exists
const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); xr?.haptic(ms); };

// ---- models ----
// one rig per ride; `rig` is the active one. Balloons always come from the diesel GLB.
const rigs = [];
let rig = null;
const balloonSrc = { geo: null, mat: null };
const _box = new THREE.Box3(), _size = new THREE.Vector3();

async function loadModel(i) {
  const r = RIDES[i];
  const bin = Uint8Array.from(atob(window.GLB_B64[r.glb]), (c) => c.charCodeAt(0));
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bin.buffer, '');
  const root = gltf.scene;
  root.scale.setScalar(r.scale);
  root.updateMatrixWorld(true);
  const R = { ride: r, root, pivots: [], leds: [], arrows: [], redBtn: null, fx: {}, warn: null, canopy: null, rams: [], eyes: [], lift: 0 };
  const seen = new Set();   // materials are shared between meshes; adjust each once
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const m = o.material;
    if (o.name.startsWith('Platform_')) o.castShadow = false;
    // studs, pixels and dots: their shadows are invisible but each is a draw call
    if (r.id === 'dj' && _box.setFromObject(o).getSize(_size).length() < 0.3) o.castShadow = false;
    if (seen.has(m)) return;
    seen.add(m);
    // Blender emission strengths are tuned for Cycles; tame them for realtime tone mapping
    if (m.emissiveIntensity > 1) m.emissiveIntensity = Math.min(2.4, m.emissiveIntensity * 0.22);
    if (m.name.startsWith('Mat_LED_') && /^Mat_LED_\d$/.test(m.name)) R.leds[+m.name.slice(8)] = m;
    if (m.name === 'Mat_WhiteFence' || m.name === 'Mat_SilverArm') m.color.multiplyScalar(0.7);
    // mirror-sharp clearcoat picks up the environment's light panels as blown-out glare from some orbit angles
    if (m.clearcoat) m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.4);
    if (m.name === 'Mat_Deck') { m.clearcoat = 0; m.roughness = 0.6; }
  });
  R.ledOn = R.leds[0].emissiveIntensity || 2;
  if (r.id === 'diesel') {
    R.pivots = [root.getObjectByName('SwingPivot')];
    const bt = root.getObjectByName('Balloon_T_L');
    balloonSrc.geo = bt.geometry;
    balloonSrc.mat = bt.material;
    setupDieselFx(R);
  } else {
    R.pivots = ['Pivot_L', 'Pivot_R'].map((n) => root.getObjectByName(n));
    R.canopy = root.getObjectByName('Canopy');
    R.rams = ['Ram_L', 'Ram_R'].map((n) => root.getObjectByName(n));
    R.eyes = ['EyeScreen_L', 'EyeScreen_R'].map((n) => root.getObjectByName(n));
    R.eyes.forEach((o) => { o.visible = false; });
    R.ledOn = 2;
    setupDjFx(R);
  }
  root.visible = false;
  scene.add(root);
  rigs[i] = R;
}

function setRide(i) {
  if (rig) rig.root.visible = false;
  rideIdx = i;
  rig = rigs[i];
  rig.root.visible = true;
  setCamBase(ride().cam);
  const s = ride().shadow;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s });
  sun.shadow.camera.updateProjectionMatrix();
  xr?.onRide();
}

// ---- LED cables: a port of the v6 Blender cable shader (glTF can't carry node graphs) ----
// UV.x runs 0..1 along every cable, so pulses travel strictly along the tube; the tube centre is a hot core colour and
// the silhouette a deeper sheath colour (Layer Weight "Facing", blend 0.45). Values mirror make_flowing_cable_mat().
// The 动感秋千's opal tubes have no usable UVs, so its chase runs outward from the centre line in world |x|.
const CABLES = {
  Mat_Cable_YellowCoil: { core: [1.0, 0.90, 0.25], edge: [1.0, 0.48, 0.01], base: 0.85, pulse: 5.5, rep: 3.0, speed: 0.032, sharp: 6.0 },
  Mat_Cable_YellowRim: { core: [1.0, 0.88, 0.22], edge: [1.0, 0.45, 0.01], base: 0.95, pulse: 4.8, rep: 2.0, speed: 0.025, sharp: 5.5 },
  Mat_Cable_YellowHoop: { core: [1.0, 0.90, 0.25], edge: [1.0, 0.48, 0.01], base: 0.90, pulse: 5.5, rep: 2.0, speed: 0.028, sharp: 6.5, swingDir: true },
  Mat_Cable_WhiteBlue: { core: [0.82, 0.94, 1.0], edge: [0.08, 0.42, 1.0], base: 0.75, pulse: 5.8, rep: 1.5, speed: 0.038, sharp: 7.0 },
  Mat_Cable_Blue: { core: [0.35, 0.72, 1.0], edge: [0.02, 0.20, 0.95], base: 0.90, pulse: 5.0, rep: 1.0, speed: 0.030, sharp: 5.5 },
  Mat_Cable_CanopyDome: { core: [0.85, 0.95, 1.0], edge: [0.12, 0.48, 1.0], base: 0.95, pulse: 5.2, rep: 3.0, speed: 0.026, sharp: 6.5 },
  Mat_Cable_Arrows: { core: [0.88, 0.96, 1.0], edge: [0.15, 0.55, 1.0], base: 1.20, pulse: 4.8, rep: 1.0, speed: 0.045, sharp: 5.0 },
  // 动感秋千: rep is pulses per metre
  opal_canopy: { core: [1.0, 0.86, 0.55], edge: [1.0, 0.52, 0.12], base: 0.55, pulse: 2.6, rep: 0.9, speed: 0.03, sharp: 4.0, coord: 'x' },
  opal_gondola: { core: [1.0, 0.86, 0.55], edge: [1.0, 0.52, 0.12], base: 0.65, pulse: 2.2, rep: 1.6, speed: 0.04, sharp: 3.0, coord: 'x' },
};
const BLENDER_FPS = 24;
const CABLE_GAIN = 1.9;   // Cycles + Filmic vs realtime ACES: same look needs more emission

function cableMaterial(src, c) {
  const m = src.clone();
  m.emissive.setRGB(1, 1, 1);
  m.emissiveIntensity = 1;
  const lin = (v) => new THREE.Color().setRGB(...v);
  m.userData.fx = { uP: { value: 0 }, uBoost: { value: 1 }, uWarn: { value: 0 }, uCore: { value: lin(c.core) }, uEdge: { value: lin(c.edge) },
    uCable: { value: new THREE.Vector4(c.base * CABLE_GAIN, c.pulse * CABLE_GAIN, c.rep, c.sharp) } };
  // meshopt-quantized meshes keep their dequantization on a node, so world position is the only stable coordinate
  const coord = c.coord === 'x' ? 'abs((modelMatrix * vec4(transformed, 1.0)).x)' : 'uv.x';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.fx);
    sh.vertexShader = 'varying float vFxU;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvFxU = ${coord};`);
    sh.fragmentShader = 'varying float vFxU;\nuniform float uP, uBoost, uWarn;\nuniform vec3 uCore, uEdge;\nuniform vec4 uCable;\n' +
      sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fxFacing = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.9);   // Layer Weight Facing, blend 0.45
        float fxPulse = pow(sin(fract(vFxU * uCable.z - uP) * PI), uCable.w);
        float fxE = (uCable.x + uCable.y * fxPulse) * mix(1.0, 0.35, fxFacing) * uBoost;
        vec3 fxCol = mix(mix(uCore, uEdge, fxFacing), mix(vec3(1.0, 0.25, 0.1), vec3(1.0, 0.02, 0.0), fxFacing), uWarn);
        totalEmissiveRadiance = fxCol * fxE;`);
  };
  m.customProgramCacheKey = () => 'cable_' + (c.coord || 'uv');
  return m;
}

function setupDieselFx(R) {
  R.root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name, c = CABLES[name];
    if (c && !o.name.startsWith('Canopy_Arrow')) {
      R.fx[name] = R.fx[name] || { mat: cableMaterial(o.material, c), c };
      o.material = R.fx[name].mat;
    }
    if (o.name === 'Canopy_RedButtons') { o.material = o.material.clone(); R.redBtn = { mat: o.material, k: o.material.emissiveIntensity }; }
  });
  // beam arrows: one material each so they can chase toward the centre on top of their own flow
  R.root.traverse((o) => { if (o.isMesh && o.name.startsWith('Canopy_Arrow')) R.arrows.push(o); });
  R.arrows.forEach((o) => {
    o.material = cableMaterial(o.material, CABLES.Mat_Cable_Arrows);
    const n = +o.name.slice(-1);   // 0..2 left beam, 3..5 right beam; 0 and 5 are the outer ends
    o.userData.i = n < 3 ? n : 5 - n;
  });
  R.warn = R.fx.Mat_Cable_YellowCoil;   // springs turn red when the next swing would break the bolts
}

function setupDjFx(R) {
  // opal piping on the gondolas doubles as the bolt-danger warning; the marquee and canopy tubes just chase
  const onGondola = (o) => { for (let p = o; p; p = p.parent) if (R.pivots.includes(p)) return true; return false; };
  R.root.traverse((o) => {
    if (!o.isMesh || o.material.name !== 'Warm opal LED') return;
    const key = onGondola(o) ? 'opal_gondola' : 'opal_canopy';
    R.fx[key] = R.fx[key] || { mat: cableMaterial(o.material, CABLES[key]), c: CABLES[key] };
    o.material = R.fx[key].mat;
  });
  R.warn = R.fx.opal_gondola;
}

let fxFlash = 0;
const flashFx = (k) => { fxFlash = Math.max(fxFlash, k); };

function updateLightFx(dt, t, hot, danger) {
  const playing = game.state === 'play' || game.state === 'countdown';
  const fever = game.fever > 0;
  // Blender's flow speed is the idle pace; swinging, fever and the bolt-danger zone push it faster
  const mult = 1 + (playing ? Math.abs(game.omega) * 0.6 : 0) + (fever ? 2 : 0) + danger * 4;
  fxFlash = Math.max(0, fxFlash - dt * 3);
  const boost = 1 + fxFlash;
  for (const f of Object.values(rig.fx)) {
    // hoop pulses run with the swing's direction
    const dir = f.c.swingDir && playing ? Math.sign(game.omega || 1) : 1;
    f.mat.userData.fx.uP.value += dt * f.c.speed * BLENDER_FPS * mult * dir;
    f.mat.userData.fx.uBoost.value = boost;
  }
  const w = rig.warn.mat.userData.fx;
  w.uWarn.value = danger;
  w.uBoost.value = boost * (1 + danger * 0.5 * (1 + Math.sin(t * 20)));
  if (rig.redBtn) rig.redBtn.mat.emissiveIntensity = rig.redBtn.k * (Math.sin(t * (fever ? 14 : 3)) > 0 ? 1 : 0.3);
  // eye screens light up for fever
  rig.eyes.forEach((o) => { o.visible = fever; });
  // arrows: lazy chase normally, fast bright chase inside the pump window, all-on flash on a hit
  rig.arrows.forEach((o) => {
    const u = o.material.userData.fx;
    u.uP.value += dt * CABLES.Mat_Cable_Arrows.speed * BLENDER_FPS * mult;
    const on = 0.5 + 0.5 * Math.sin(t * (hot ? 14 : 3) - o.userData.i * 1.4);
    u.uBoost.value = (hot ? 0.35 + 1.3 * on * on : 0.25 + 0.6 * on * on) + fxFlash;
  });
}

// 动感秋千 loop clearance: gondola top height above the pivot (Blender units) for amplitude 0..180° in 10° steps.
// The canopy rides up on the rams so the gondolas can swing through where the marquee was.
const DJ_TOP = [0.15, 0.17, 0.19, 0.21, 0.25, 0.28, 0.39, 0.95, 1.5, 2.04, 2.54, 2.99, 3.38, 3.7, 3.93, 4.07, 4.11, 4.11, 4.11];
function updateCanopy(dt, amp) {
  if (!rig.canopy) return;
  const a = Math.min(180, amp / DEG), i = Math.min(17, Math.floor(a / 10));
  const top = DJ_TOP[i] + (DJ_TOP[i + 1] - DJ_TOP[i]) * (a / 10 - i);
  const target = THREE.MathUtils.smoothstep(a, 35, 60) * Math.max(0.35, top + 0.1);
  // up fast so nothing clips, down slowly so it reads as hydraulics
  rig.lift += (target - rig.lift) * Math.min(1, dt * (target > rig.lift ? 7 : 1.2));
  rig.canopy.position.y = rig.lift;
  rig.rams.forEach((o) => { o.scale.y = 0.19 + rig.lift; });
}

// ---- game state ----
const game = window.__game = {
  state: 'loading', theta: 0, omega: 0, score: 0, lives: LIVES, time: ROUND_TIME,
  combo: 0, fever: 0, pass: 0, pumpedPass: -1, lockout: 0, maxAngle: 0, perfects: 0, goods: 0,
  brakes: 0, popped: 0, breaks: 0, fps: 0, best: 0,
};
const balloons = [];
const particles = [];
const loadBest = () => { game.best = +(localStorage.getItem(bestKey()) || (diff === 1 && localStorage.getItem('swing_best')) || 0); };
loadBest();

// gondola k of the active ride; mirrored gondolas swing at -theta
function gondolaPos(theta, out = new THREE.Vector3(), k = 0) {
  const r = ride(), m = k && r.mirror ? -1 : 1;
  return out.set(r.lanes[k], r.pivotY - r.arm * Math.cos(theta), r.pivotZ - m * r.arm * Math.sin(theta));
}
const burstGondolas = (color, n) => ride().lanes.forEach((_, k) => burst(gondolaPos(game.theta, undefined, k), color, Math.ceil(n / ride().lanes.length)));

function spawnBalloon() {
  // pick a side the player isn't already crowded on, and an angle tier
  const side = Math.random() < 0.5 ? -1 : 1;
  const r = Math.random();
  const tier = r < 0.45 ? 0 : r < 0.8 ? 1 : 2;
  // gold balloons sit high on the arc; the ones near the top need a full loop
  const ang = [28, 60, 110][tier] + Math.random() * [27, 40, 68][tier];
  const theta = side * ang * DEG;
  if (balloons.some((b) => Math.abs(b.theta - theta) < 12 * DEG)) return;
  const mat = balloonSrc.mat.clone();
  mat.color = new THREE.Color([0xffffff, 0x8fd4ff, 0xffd34d][tier]);
  mat.emissive = new THREE.Color([0x000000, 0x0a2a55, 0x6b4a00][tier]);
  const mesh = new THREE.Mesh(balloonSrc.geo, mat);
  mesh.scale.setScalar([2.0, 2.4, 2.9][tier]);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 * [1, 1.15, 1.35][tier], 0.025, 8, 40),
    new THREE.MeshBasicMaterial({ color: [0xffffff, 0x7fe3ff, 0xffc93c][tier], transparent: true, opacity: 0.8 }));
  const grp = new THREE.Group();
  grp.add(mesh, ring);
  // sit just inside the gondola path so the hull visibly "hits" it; twin rides pick a gondola
  const rd = ride(), k = Math.floor(Math.random() * rd.lanes.length), m = k && rd.mirror ? -1 : 1;
  grp.position.set(rd.lanes[k] + (Math.random() - 0.5) * rd.laneW, rd.pivotY - rd.hitR * Math.cos(theta), rd.pivotZ - m * rd.hitR * Math.sin(theta));
  ring.rotation.y = Math.PI / 2;
  scene.add(grp);
  balloons.push({ theta, tier, grp, mesh, ring, age: 0, life: DIFFS[diff].life[0] + Math.random() * DIFFS[diff].life[1], born: grp.position.y });
}

function popBalloon(b, i) {
  const pts = [100, 220, 450][b.tier] * (game.fever > 0 ? 2 : 1);
  game.score += pts;
  game.popped++;
  judge(`+${pts}`, ['#ffffff', '#7FE3FF', '#FFC93C'][b.tier]);
  sfx.pop(b.tier);
  buzz(20);
  burst(b.grp.position, [0xffffff, 0x7fe3ff, 0xffc93c][b.tier], 22);
  scene.remove(b.grp);
  balloons.splice(i, 1);
}

const pGeo = new THREE.SphereGeometry(0.05, 6, 4);
function burst(pos, color, n) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(pGeo, mat);
    m.position.copy(pos);
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 3);
    scene.add(m);
    particles.push({ m, v, life: 0.7 + Math.random() * 0.4, t: 0 });
  }
}

let judgeTimer = null;
function judge(text, color) {
  xr?.judge(text, color);
  const el = $('judge');
  el.textContent = text;
  el.style.color = color;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
  clearTimeout(judgeTimer);
  judgeTimer = setTimeout(() => el.classList.remove('pop'), 700);
}

// seconds until (or since) the gondola passes the bottom
function timeFromBottom() {
  if (amplitude() < 6 * DEG) return 0;   // nearly at rest: any tap kicks it off
  const w = Math.abs(game.omega);
  return w < 1e-3 ? Infinity : Math.abs(game.theta) / w;
}

// id of the bottom crossing we're nearest to: approaching counts as the upcoming one
function bottomId() {
  return Math.sign(game.theta) !== Math.sign(game.omega) ? game.pass + 1 : game.pass;
}

// a touch is judged at finger-down but applied on release (or after a short hold), so a drag can turn into a camera move instead
function snapTap() {
  if (game.state !== 'play' || game.lockout > 0) return null;
  return { t: timeFromBottom(), dir: Math.abs(game.omega) < 0.05 ? -1 : Math.sign(game.omega), id: bottomId() };
}

function tap(snap = snapTap()) {
  if (!snap || game.state !== 'play' || game.lockout > 0) return;
  const { t, dir, id } = snap;
  const fresh = game.pumpedPass !== id;
  if (fresh && t < WIN_GOOD) {
    const perfect = t < WIN_PERFECT;
    game.omega += dir * (perfect ? PUMP_PERFECT : PUMP_GOOD) * (game.fever > 0 ? 1.1 : 1);
    game.pumpedPass = id;
    game.combo++;
    perfect ? game.perfects++ : game.goods++;
    game.score += (perfect ? 30 : 12) * (game.fever > 0 ? 2 : 1);
    judge(perfect ? 'PERFECT' : 'GOOD', perfect ? '#FFC93C' : '#7FE3FF');
    sfx.pump(perfect, game.combo);
    buzz(perfect ? 25 : 12);
    flashFx(perfect ? 0.8 : 0.35);
    if (game.combo >= 7 && game.fever <= 0) {
      game.fever = FEVER_TIME;
      flashFx(1.2);
      judge('FEVER!', '#ff8a3c');
      sfx.fever();
    }
  } else {
    game.omega *= BRAKE;
    game.combo = 0;
    game.brakes++;
    judge('刹车', '#c9d2ff');
    sfx.brake();
  }
}

function breakBolts() {
  game.lives--;
  game.breaks++;
  game.combo = 0;
  game.fever = 0;
  game.omega *= 0.3;
  game.loopChain = 0;
  game.lockout = 1.4;
  shake = 0.6;
  sfx.bolts();
  buzz([60, 40, 90]);
  burstGondolas(0xff5a3c, 30);
  game.boltsT = 1.2;
  if (game.lives <= 0) game.endT = 1.3;
}

function onLoop() {
  if (game.state !== 'play') return;
  game.loops++;
  game.loopChain++;
  const pts = 300 * Math.min(game.loopChain, 5) * (game.fever > 0 ? 2 : 1);
  game.score += pts;
  judge(game.loopChain > 1 ? `LOOP ×${game.loopChain}` : 'LOOP!', '#ff8a3c');
  sfx.loop(game.loopChain);
  buzz(35);
  flashFx(1.5);
  burstGondolas(0xffc93c, 26);
  shake = Math.max(shake, 0.25);
}

function startGame() {
  sfx.init();
  $('lives').innerHTML = '<i>🔩</i>'.repeat(LIVES);
  // released from 40° so the first loop is ~10-15 s of good pumping away
  Object.assign(game, { theta: 40 * DEG, omega: 0, score: 0, lives: LIVES, time: ROUND_TIME, combo: 0, fever: 0, pass: 0,
    pumpedPass: -1, lockout: 0, maxAngle: 0, perfects: 0, goods: 0, brakes: 0, popped: 0, breaks: 0, spawnT: 0, loops: 0, loopChain: 0, loopDir: 0,
    cd: AUTOPLAY ? 0.6 : 3, cdShown: -1, goT: 0, boltsT: 0, endT: 0, alarmT: 0 });
  balloons.splice(0).forEach((b) => scene.remove(b.grp));
  show('hud');
  game.state = 'countdown';
}

// countdown runs off the game clock so pausing freezes it too
function tickCountdown(dt) {
  game.cd -= dt * (AUTOPLAY ? 5 : 1);
  const n = Math.max(0, Math.ceil(game.cd));
  const el = $('start3');
  if (n !== game.cdShown) {
    game.cdShown = n;
    el.style.display = 'flex';
    el.textContent = n > 0 ? n : 'GO!';
    sfx.count(n);
    if (n === 0) { game.state = 'play'; game.goT = 0.6; }
  }
}

function endGame() {
  if (game.state === 'end') return;
  game.state = 'end';
  $('start3').style.display = 'none';
  $('bolts').style.display = 'none';
  game.best = Math.max(game.best, game.score);
  localStorage.setItem(bestKey(), game.best);
  $('endScore').textContent = game.score;
  $('endStats').textContent = `${ride().name} · ${DIFFS[diff].name} · 最高 ${game.best}`;
  sfx.end();
  show('end');
}

function pauseGame() {
  if (game.state !== 'play' && game.state !== 'countdown') return;
  game.resumeTo = game.state;
  game.state = 'paused';
  sfx.pause(true);
  $('pause').classList.add('show');
}

function resumeGame() {
  if (game.state !== 'paused') return;
  game.state = game.resumeTo;
  $('pause').classList.remove('show');
  sfx.pause(false);
  last = performance.now();
}

function goTitle() {
  balloons.splice(0).forEach((b) => scene.remove(b.grp));
  $('pause').classList.remove('show');
  $('start3').style.display = 'none';
  $('bolts').style.display = 'none';
  sfx.pause(false);
  game.state = 'title';
  game.theta = 0; game.omega = 0;
  show('title');
}

function show(id) {
  for (const s of document.querySelectorAll('.scr')) s.classList.toggle('show', s.id === id);
  if (id === 'title') renderDiff();
}

function renderDiff() {
  document.querySelectorAll('#diff button').forEach((b, i) => b.classList.toggle('on', i === diff));
  document.querySelectorAll('#ride button').forEach((b, i) => b.classList.toggle('on', i === rideIdx));
  $('best').textContent = game.best ? `最高 ${game.best}` : '';
}
function selectDiff(i) { applyDiff(i); localStorage.setItem('swing_diff', i); loadBest(); renderDiff(); }
function selectRide(i) {
  if (game.state !== 'title' || !rigs[i]) return;
  setRide(i); localStorage.setItem('swing_ride', i); loadBest(); renderDiff();
}
function restartGame() { $('pause').classList.remove('show'); sfx.pause(false); startGame(); }
document.querySelectorAll('#diff button').forEach((b, i) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.init(); sfx.click(); selectDiff(i); }));
document.querySelectorAll('#ride button').forEach((b, i) => b.addEventListener('click', (e) => { e.stopPropagation(); sfx.init(); sfx.click(); selectRide(i); }));

// Android back: play -> pause -> title; end -> title
window.onBack = () => {
  if (game.state === 'play' || game.state === 'countdown') { pauseGame(); return true; }
  if (game.state === 'paused' || game.state === 'end') { goTitle(); return true; }
  return false;
};
document.addEventListener('visibilitychange', () => {
  if (renderer.xr.isPresenting) return;   // the XR session reports its own visibility
  if (document.hidden) { pauseGame(); sfx.pause(true); }
  else if (game.state !== 'paused') sfx.pause(false);
});

// ---- input ----
const onBtn = (id, fn) => $(id).addEventListener('click', (e) => { e.stopPropagation(); sfx.init(); sfx.click(); fn(); });
onBtn('btnStart', startGame);
onBtn('btnAgain', startGame);
onBtn('btnEndHome', goTitle);
onBtn('btnPause', pauseGame);
onBtn('btnResume', resumeGame);
onBtn('btnRestart', restartGame);
onBtn('btnHome', goTitle);
onBtn('btnView', () => { Object.assign(view, { yaw: 0, pitch: 0, zoom: 1 }); saveView(); });
// one finger: tap = pump, drag = orbit the camera; two fingers: pinch = zoom
const touches = new Map();
const TAP_SLOP = 10, TAP_HOLD = 0.18;
const saveView = () => {
  localStorage.setItem('swing_view', JSON.stringify({ yaw: view.yaw, pitch: view.pitch, zoom: view.zoom }));
  $('btnView').classList.toggle('show', Math.abs(view.yaw) > 0.02 || Math.abs(view.pitch) > 0.02 || Math.abs(view.zoom - 1) > 0.02);
};
saveView();
const pinchDist = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
function commitTouch(p) { if (p.snap) { tap(p.snap); p.snap = null; } }
addEventListener('pointerdown', (e) => {
  sfx.init();   // first touch unlocks audio (title music starts here)
  if (e.target.closest('button')) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), snap: snapTap(), drag: false });
  if (touches.size === 2) view.pinch0 = { d: pinchDist(), zoom: view.zoom };
});
addEventListener('pointermove', (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (touches.size >= 2) {
    const d = pinchDist();
    if (Math.abs(d - view.pinch0.d) > TAP_SLOP) {
      for (const q of touches.values()) { q.snap = null; q.drag = true; }
      view.zoom = THREE.MathUtils.clamp(view.pinch0.zoom * view.pinch0.d / d, 0.7, 1.7);
      saveView();
    }
    return;
  }
  if (!p.drag && Math.hypot(p.x - p.x0, p.y - p.y0) > TAP_SLOP) { p.drag = true; p.snap = null; }
  if (p.drag) {
    const k = 3.2 / Math.min(innerWidth, innerHeight);
    view.yaw -= dx * k;
    view.pitch = THREE.MathUtils.clamp(view.pitch + dy * k, -CAM_PITCH0 - 0.05, 1.25 - CAM_PITCH0);
    saveView();
  }
});
const endTouch = (e) => {
  const p = touches.get(e.pointerId);
  if (!p) return;
  if (e.type === 'pointerup') commitTouch(p);
  touches.delete(e.pointerId);
  if (touches.size < 2) view.pinch0 = null;
};
addEventListener('pointerup', endTouch);
addEventListener('pointercancel', endTouch);
addEventListener('wheel', (e) => { view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.001), 0.7, 1.7); saveView(); }, { passive: true });
addEventListener('keydown', (e) => {
  if (e.code === 'Space') tap();
  if (e.code === 'Escape') game.state === 'paused' ? resumeGame() : pauseGame();
});

// ---- HUD bits ----
const ledEls = [...document.querySelectorAll('#leds span')];
const gctx = $('gauge').getContext('2d');
function drawGauge(amp, e, hot) {
  const W = 240, cx = W / 2, cy = W / 2, R = 84;
  const TAU = Math.PI * 2;
  gctx.clearRect(0, 0, W, W);
  gctx.lineCap = 'round';
  gctx.fillStyle = 'rgba(18,26,70,.82)';
  gctx.beginPath(); gctx.arc(cx, cy, 116, 0, TAU); gctx.fill();
  // screen-space: from the default side (camera at -x) positive theta swings to the left; angle 0 = straight down
  const pt = (th, r) => [cx - view.side * r * Math.sin(th), cy + r * Math.cos(th)];
  const arc = (a0, a1, r, color, w) => { gctx.beginPath(); gctx.strokeStyle = color; gctx.lineWidth = w; gctx.arc(cx, cy, r, Math.PI / 2 - a1, Math.PI / 2 - a0); gctx.stroke(); };
  const line = (th, r0, r1, color, w) => { const [x0, y0] = pt(th, r0), [x1, y1] = pt(th, r1); gctx.beginPath(); gctx.strokeStyle = color; gctx.lineWidth = w; gctx.moveTo(x0, y0); gctx.lineTo(x1, y1); gctx.stroke(); };
  // reach ring: how high this swing gets; closes into a full circle once it can loop
  const over = e > E_DANGER, loop = e >= LOOP_E;
  const col = over ? (Math.sin(performance.now() / 60) > 0 ? '#ff5a3c' : '#ffb02c') : loop ? '#FFC93C' : '#7FE3FF';
  if (loop) arc(-Math.PI, Math.PI, 106, col, 8);
  else if (amp > 2 * DEG) arc(-amp, amp, 106, col, 8);
  // clock ticks every 30°, the top one longer
  for (let k = 1; k < 12; k++) if (k !== 6) line(k * 30 * DEG, 88, 96, 'rgba(255,255,255,.4)', 4);
  line(Math.PI, 82, 96, 'rgba(255,255,255,.6)', 5);
  // pump zone at the bottom: the angle the swing covers inside the GOOD / PERFECT windows at its current speed
  const wBottom = Math.sqrt(2 * G_OVER_L * Math.max(e, 0));
  const zGood = THREE.MathUtils.clamp(wBottom * WIN_GOOD, 6 * DEG, 50 * DEG), zPerf = THREE.MathUtils.clamp(wBottom * WIN_PERFECT, 3 * DEG, zGood);
  const flash = hot ? 0.75 + 0.25 * Math.sin(performance.now() / 40) : 0;
  arc(-zGood, zGood, R, hot ? `rgba(127,227,255,${flash})` : 'rgba(127,227,255,.32)', 16);
  arc(-zPerf, zPerf, R, hot ? `rgba(255,201,60,${0.6 + 0.4 * flash})` : 'rgba(255,201,60,.55)', 16);
  // fixed lowest-point marker: a gold notch pointing at the centre
  const [mx, my] = pt(0, 113);
  gctx.fillStyle = '#FFC93C';
  gctx.beginPath(); gctx.moveTo(cx, my - 22); gctx.lineTo(mx - 11, my); gctx.lineTo(mx + 11, my); gctx.closePath(); gctx.fill();
  for (const b of balloons) {
    gctx.fillStyle = ['#fff', '#7FE3FF', '#FFC93C'][b.tier];
    const [x, y] = pt(b.theta, R);
    gctx.beginPath(); gctx.arc(x, y, [7, 8, 10][b.tier], 0, TAU); gctx.fill();
  }
  // needle: tapered hand with a short counterweight tail
  const th = game.theta, s = view.side;
  const ux = -s * Math.sin(th), uy = Math.cos(th);   // unit vector along the hand
  const nx = -uy, ny = ux;
  const needle = over ? '#ff5a3c' : hot ? '#FFC93C' : '#ffffff';
  const hand = (dx, dy, c) => {
    gctx.beginPath();
    gctx.moveTo(cx + dx + ux * 100, cy + dy + uy * 100);
    gctx.lineTo(cx + dx + nx * 7, cy + dy + ny * 7);
    gctx.lineTo(cx + dx - ux * 26 + nx * 4, cy + dy - uy * 26 + ny * 4);
    gctx.lineTo(cx + dx - ux * 26 - nx * 4, cy + dy - uy * 26 - ny * 4);
    gctx.lineTo(cx + dx - nx * 7, cy + dy - ny * 7);
    gctx.closePath();
    gctx.fillStyle = c; gctx.fill();
  };
  hand(3, 4, 'rgba(0,0,0,.4)');
  hand(0, 0, needle);
  gctx.fillStyle = needle;
  gctx.beginPath(); gctx.arc(cx, cy, 12, 0, TAU); gctx.fill();
  gctx.fillStyle = 'rgba(18,26,70,1)';
  gctx.beginPath(); gctx.arc(cx, cy, 5, 0, TAU); gctx.fill();
}

// ---- autoplay bot (smoke tests): pump to a target amplitude, brake if too high ----
function bot(e) {
  if (game.state !== 'play') return;
  // aim just past the highest live balloon; anything near the top means "go for the loop"
  let want = balloons.length ? Math.max(...balloons.map((b) => 1 - Math.cos(Math.min(Math.PI, Math.abs(b.theta) + 6 * DEG)))) : 0.5;
  if (want > 1.9) want = LOOP_E + 0.2;
  const target = Math.min(want, E_DANGER - 0.05);
  const t = timeFromBottom();
  if (e < target && t < 0.04 && game.pumpedPass !== bottomId()) tap();
  else if (e > target + 0.5 && Math.abs(game.theta) > 40 * DEG && Math.random() < 0.05) tap();
}

// ---- main loop ----
let shake = 0, last = performance.now(), fpsAcc = 0, fpsN = 0, idleT = 0;
const tmp = new THREE.Vector3();

function energy() {
  return game.omega * game.omega / (2 * G_OVER_L) + (1 - Math.cos(game.theta));
}

function amplitude() {
  // energy-based amplitude estimate (no damping); π once the swing can loop
  const e = energy();
  return e >= LOOP_E ? Math.PI : Math.acos(1 - e);
}

function step(dt) {
  if (game.state === 'paused') return;
  if (game.state === 'countdown') tickCountdown(dt);
  if (game.goT > 0) { game.goT -= dt; if (game.goT <= 0) $('start3').style.display = 'none'; }
  if (game.boltsT > 0) { game.boltsT -= dt; $('bolts').style.display = game.boltsT > 0 ? 'flex' : 'none'; }
  if (game.endT > 0) { game.endT -= dt; if (game.endT <= 0) endGame(); }
  if (game.state === 'play') {
    game.time -= dt;
    if (game.time <= 0) { game.time = 0; endGame(); }
    game.lockout = Math.max(0, game.lockout - dt);
    game.fever = Math.max(0, game.fever - dt);
    if (game.fever <= 0 && game.combo >= 7) game.combo = 0;
    game.spawnT = (game.spawnT || 0) - dt;
    if (game.spawnT <= 0 && balloons.length < 3) { spawnBalloon(); game.spawnT = 1.6; }
  } else if (game.state === 'title' || game.state === 'loading') {
    // gentle attract-mode swing behind the title card
    idleT += dt;
    game.theta = -38 * DEG * Math.sin(idleT * 1.9);
    game.omega = -38 * DEG * 1.9 * Math.cos(idleT * 1.9);
  }
  if (game.state === 'play' || game.state === 'countdown' || game.state === 'end') {
    // semi-implicit Euler with substeps
    const n = 4, h = dt / n;
    for (let i = 0; i < n; i++) {
      const prev = game.theta;
      game.omega += (-G_OVER_L * Math.sin(game.theta) - DAMP * game.omega) * h;
      game.theta += game.omega * h;
      // keep θ in (-π, π]; wrapping over the top is a loop, a sign change near the bottom is a pass
      if (game.theta > Math.PI) { game.theta -= 2 * Math.PI; onLoop(); }
      else if (game.theta < -Math.PI) { game.theta += 2 * Math.PI; onLoop(); }
      else if (Math.sign(prev) !== Math.sign(game.theta) && prev !== 0) game.pass++;
    }
    const dir = Math.sign(game.omega);
    if (dir && dir !== game.loopDir) { game.loopDir = dir; game.loopChain = 0; }
    if (game.state === 'play') {
      game.maxAngle = Math.max(game.maxAngle, Math.abs(game.theta));
      if (energy() > E_BREAK && game.lockout <= 0) breakBolts();
    }
  }
  // balloons
  for (let i = balloons.length - 1; i >= 0; i--) {
    const b = balloons[i];
    b.age += dt;
    b.grp.position.y = b.born + Math.sin(b.age * 2.2) * 0.06 + Math.max(0, b.age - b.life) * 2;
    b.mesh.rotation.y += dt * 0.8;
    b.ring.material.opacity = 0.5 + 0.35 * Math.sin(b.age * 6);
    if (game.state === 'play' && Math.sign(game.theta) === Math.sign(b.theta) && Math.abs(game.theta) >= Math.abs(b.theta) - 3 * DEG) { popBalloon(b, i); continue; }
    if (b.age > b.life + 1.5) { scene.remove(b.grp); balloons.splice(i, 1); }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    p.v.y -= 6 * dt;
    p.m.position.addScaledVector(p.v, dt);
    p.m.material.opacity = Math.max(0, 1 - p.t / p.life);
    if (p.t > p.life) { scene.remove(p.m); particles.splice(i, 1); }
  }
}

function render(dt) {
  if (!rig) return;
  rig.pivots.forEach((p, k) => { p.rotation.x = k && ride().mirror ? -game.theta : game.theta; });
  const amp = amplitude();
  updateCanopy(dt, amp);
  const t = performance.now() / 1000;
  const playing = game.state === 'play';
  // LED pucks on the hull / equalizer columns = combo meter; the equalizer dances on the title screen
  const dance = rig.canopy && !playing && game.state !== 'countdown';
  rig.leds.forEach((m, i) => {
    const on = game.fever > 0 ? 0.5 + 0.5 * Math.sin(t * 14 + i)
      : dance ? (Math.sin(t * 5 + i * 1.7) + Math.sin(t * 3.1 - i) > 0.3 ? 0.8 : 0.08)
      : (i < game.combo ? 1 : 0.04);
    m.emissiveIntensity = rig.ledOn * on;
    ledEls[i].classList.toggle('on', i < game.combo);
  });
  $('leds').classList.toggle('fever', game.fever > 0);
  // beam arrows flash inside the pump window
  const hot = game.state === 'play' && game.pumpedPass !== bottomId() && timeFromBottom() < WIN_GOOD;
  $('leds').classList.toggle('hot', hot);
  sfx.update(Math.abs(game.omega), playing || game.state === 'end');
  sfx.setIntensity(playing || game.state === 'countdown' ? (game.fever > 0 ? 3 : game.combo >= 3 ? 2 : 1) : 0);
  // danger: the next perfect pump would break the bolts
  const e = energy();
  const danger = playing ? THREE.MathUtils.clamp((e - (E_DANGER - 0.6)) / 0.6, 0, 1) : 0;
  if (playing && e > E_DANGER && game.lockout <= 0) {
    game.alarmT -= dt;
    if (game.alarmT <= 0) { sfx.alarm(); game.alarmT = 0.45; }
  }
  updateLightFx(dt, t, hot, danger);
  for (const p of touches.values()) if (p.snap && (performance.now() - p.t0) / 1000 > TAP_HOLD) commitTouch(p);
  shake = Math.max(0, shake - dt);
  // in VR the headset owns the camera: no orbit, drift or shake
  if (!xr?.update(dt, { amp, e, hot })) orbitCamera();
  env.update(dt, t, game.fever > 0);
  renderer.render(scene, camera);
  if (game.state === 'play' || game.state === 'countdown') {
    $('score').textContent = game.score;
    $('time').textContent = Math.ceil(game.time);
    $('fever').style.display = game.fever > 0 ? 'block' : 'none';
    [...$('lives').children].forEach((el, i) => el.classList.toggle('off', i >= game.lives));
    drawGauge(amp, e, hot);
  }
  if (AUTOPLAY) bot(e);
}

// camera: player orbit, drifting toward the gondola, plus shake
function orbitCamera() {
  gondolaPos(game.theta, tmp);
  // the raised canopy pulls the framing up and back
  const lift = rig.lift * ride().scale;
  const yaw = CAM_YAW0 + view.yaw, pitch = CAM_PITCH0 + view.pitch, dist = CAM_DIST * view.zoom * camFit * (1 + lift * 0.07);
  // twin rides swing symmetrically, so only the height drift applies
  const lookY = CAM_LOOK.y + lift * 0.5 + (tmp.y - ride().restY) * 0.25, lookZ = CAM_LOOK.z + (ride().mirror ? 0 : tmp.z * 0.25);
  camera.position.set(
    CAM_LOOK.x + dist * Math.cos(pitch) * Math.cos(yaw),
    Math.max(0.4, (CAM_LOOK.y + lookY) / 2 + dist * Math.sin(pitch)),
    (CAM_LOOK.z + lookZ) / 2 + dist * Math.cos(pitch) * Math.sin(yaw));
  if (shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake * 0.5, (Math.random() - 0.5) * shake * 0.5, (Math.random() - 0.5) * shake * 0.5));
  camera.lookAt(CAM_LOOK.x, lookY, lookZ);
  view.side = camera.position.x <= CAM_LOOK.x ? 1 : -1;
}

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 1) { game.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  step(dt);
  render(dt);
}

xr = setupXR({
  renderer, scene, camera, params, game, sfx, view, DIFFS, RIDES, gaugeCanvas: $('gauge'),
  rig: () => rig, ride, rideIdx: () => rideIdx, diff: () => diff, lives: () => LIVES, gondolaPos,
  camLook: () => CAM_LOOK, camBase: () => new THREE.Vector3(...ride().cam[0]), resize,
  tap: () => tap(), startGame, pauseGame, resumeGame, restartGame, goTitle, selectDiff, selectRide,
});

if (params.has('debug')) window.__three = { scene, camera, renderer };
window.__debug = () => ({ ride: ride().id, lift: +(rig?.lift ?? 0).toFixed(2), diff: DIFFS[diff].name, audio: sfx.state(), state: game.state, score: game.score, lives: game.lives, maxAngle: Math.round(game.maxAngle / DEG),
  view: [Math.round(view.yaw / DEG), Math.round(view.pitch / DEG), +view.zoom.toFixed(2)], perfects: game.perfects, goods: game.goods, brakes: game.brakes, popped: game.popped, breaks: game.breaks, loops: game.loops, fps: game.fps, xr: xr.debug() });

Promise.all(RIDES.map((_, i) => loadModel(i))).then(() => {
  setRide(rideIdx);
  $('loading').style.display = 'none';
  game.state = 'title';
  show('title');
  xr.ready();
  if (AUTOPLAY) startGame();
}).catch((e) => { $('loading').textContent = '加载失败：' + e.message; console.error(e); });
// setAnimationLoop drives both the flat page and the XR session's frame loop
renderer.setAnimationLoop(loop);
