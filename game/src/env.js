// Sky dressing: stars, a ring of dusk clouds, a banner plane and a hot-air balloon circling the park.
// All procedural (canvas textures + primitives), no shadows, no fog, a handful of draw calls — the headset has little headroom.
// Stars and clouds follow the camera's position so they read as infinitely far; the plane and balloon fly around the ride.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SKY_R = 85;   // inside camera.far (100)
const rand = (a, b) => a + Math.random() * (b - a);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// two layers twinkling out of phase; brightness fades toward the horizon glow
function stars() {
  const layers = [0, 1].map(() => {
    const n = 900, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const el = Math.asin(rand(Math.sin(10 * Math.PI / 180), 1)), az = rand(0, Math.PI * 2);
      pos.set([Math.cos(el) * Math.cos(az) * SKY_R, Math.sin(el) * SKY_R, Math.cos(el) * Math.sin(az) * SKY_R], i * 3);
      const k = THREE.MathUtils.smoothstep(el, 0.17, 0.7) * rand(0.35, 1);
      c.setHSL(rand(0.55, 0.7) - (Math.random() < 0.2 ? 0.5 : 0), 0.4, 0.85).multiplyScalar(k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, transparent: true,
      depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  });
  layers[1].material.size = 1.6;
  return layers;
}

// three cloud shapes in one atlas, lit pink-peach from below like the horizon
function clouds() {
  const ROWS = 3;
  const tex = canvasTex(512, 256 * ROWS, (x, w, h) => {
    for (let r = 0; r < ROWS; r++) {
      const y0 = r * 256;
      for (let i = 0; i < 14; i++) {
        const px = rand(0.18, 0.82) * w, py = y0 + 150 - Math.sin((px / w) * Math.PI) * rand(30, 80), pr = rand(40, 95);
        const g = x.createRadialGradient(px, py, 0, px, py, pr);
        g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.55, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      }
      x.globalCompositeOperation = 'source-atop';
      const tint = x.createLinearGradient(0, y0 + 40, 0, y0 + 220);
      tint.addColorStop(0, '#d9cff5'); tint.addColorStop(0.55, '#e9b3b8'); tint.addColorStop(1, '#f6ad86');
      x.fillStyle = tint; x.fillRect(0, y0, w, 256);
      x.globalCompositeOperation = 'source-over';
    }
  });
  const parts = [];
  for (let i = 0; i < 24; i++) {
    const w = rand(16, 34), g = new THREE.PlaneGeometry(w, w * 0.5);
    const row = i % ROWS, uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, (ROWS - 1 - row + uv.getY(k)) / ROWS);
    const az = (i / 24) * Math.PI * 2 + rand(-0.12, 0.12), r = rand(58, 76), y = rand(9, 30);
    g.rotateY(-az - Math.PI / 2);   // face the centre
    g.translate(Math.cos(az) * r, y, Math.sin(az) * r);
    parts.push(g);
  }
  return new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.8,
    depthWrite: false, fog: false, side: THREE.DoubleSide }));
}

// cartoon prop plane towing a 荡到顶！ banner; flies along +x in its local frame
function plane() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.5, flatShading: true, fog: false });
  const red = new THREE.MeshStandardMaterial({ color: 0xe8402f, roughness: 0.5, flatShading: true, fog: false });
  const hull = mergeGeometries([
    new THREE.CylinderGeometry(0.42, 0.22, 4.6, 8).rotateZ(Math.PI / 2),
    new THREE.BoxGeometry(1.3, 0.1, 7).translate(0.5, 0.05, 0),
    new THREE.BoxGeometry(0.8, 0.08, 2.4).translate(-2.1, 0.15, 0),
    new THREE.BoxGeometry(0.9, 1.1, 0.08).translate(-2.1, 0.6, 0),
  ]);
  g.add(new THREE.Mesh(hull, body));
  g.add(new THREE.Mesh(new THREE.ConeGeometry(0.43, 0.7, 8).rotateZ(-Math.PI / 2).translate(2.65, 0, 0), red));
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2, 0.16), red);
  prop.position.x = 3.02;
  g.add(prop);
  const lamp = (color, x, z) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 4), new THREE.MeshBasicMaterial({ color, fog: false })); m.position.set(x, 0.05, z); g.add(m); return m; };
  const lights = [lamp(0xff3030, 0.5, -3.5), lamp(0x30ff60, 0.5, 3.5), lamp(0xffffff, -2.1, 0)];
  // banner on a tow line
  const tex = canvasTex(1024, 192, (x, w, h) => {
    x.fillStyle = '#FFF6E0'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#E8402F'; x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14);
    x.font = '900 120px system-ui,"PingFang SC","Noto Sans CJK SC",sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#1B2A6B';
    x.fillText('荡到顶！', w / 2, h / 2 + 6);
  });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7, 12, 1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false }));
  banner.position.set(-9.5, -0.6, 0);
  g.add(banner);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2.3, 0, 0), new THREE.Vector3(-5, -0.6, 0)]),
    new THREE.LineBasicMaterial({ color: 0x555566, fog: false }));
  g.add(line);
  const base = banner.geometry.attributes.position.array.slice();
  return { g, prop, lights, banner, base };
}

function balloon() {
  const g = new THREE.Group();
  const cols = ['#E8402F', '#FFC93C', '#FFF6E0', '#3b6fe0', '#FFC93C', '#E8402F', '#7FE3FF', '#FFF6E0'];
  const tex = canvasTex(512, 64, (x, w, h) => cols.concat(cols).forEach((c, i, a) => { x.fillStyle = c; x.fillRect((i * w) / a.length, 0, w / a.length + 1, h); }));
  const env = new THREE.SphereGeometry(3, 16, 12);
  env.scale(1, 1.18, 1);
  g.add(new THREE.Mesh(env, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, flatShading: true, fog: false })));
  const basket = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 1.1), new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9, fog: false }));
  basket.position.y = -4.9;
  g.add(basket);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false }));
  flame.position.y = -4.1;
  g.add(flame);
  return { g, flame };
}

export function setupEnv(scene, camera) {
  const sky = new THREE.Group();
  const starLayers = stars();
  sky.add(...starLayers, clouds());
  scene.add(sky);
  const P = plane(), B = balloon();
  scene.add(P.g, B.g);
  const _v = new THREE.Vector3();

  return {
    update(dt, t, fever) {
      sky.position.copy(camera.getWorldPosition(_v));
      sky.rotation.y = t * 0.004;   // clouds drift
      starLayers[0].material.opacity = (fever ? 1 : 0.85) * (0.8 + 0.2 * Math.sin(t * 1.7));
      starLayers[1].material.opacity = (fever ? 1 : 0.85) * (0.8 + 0.2 * Math.sin(t * 2.3 + 2));
      // plane: 75 s laps, banked into the turn
      const a = t * (Math.PI * 2 / 75), R = 46;
      P.g.position.set(Math.cos(a) * R, 24 + Math.sin(a * 3) * 1.5, Math.sin(a) * R);
      P.g.rotation.set(0, -a - Math.PI / 2, 0);
      P.g.rotateX(-0.22);
      P.prop.rotation.x = t * 40;
      P.lights[0].visible = P.lights[1].visible = true;
      P.lights[2].visible = (t % 1.2) < 0.08;
      const pos = P.banner.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, P.base[i * 3 + 2] + Math.sin(P.base[i * 3] * 0.9 + t * 7) * 0.25 * (0.5 - P.base[i * 3] / 9));
      pos.needsUpdate = true;
      // balloon: slow 4-minute lap the other way, bobbing, burner flickering
      const b = -t * (Math.PI * 2 / 240) + 2;
      B.g.position.set(Math.cos(b) * 30, 15 + Math.sin(t * 0.4) * 1.2, Math.sin(b) * 30);
      B.g.rotation.y = t * 0.05;
      B.flame.scale.setScalar(0.7 + 0.5 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7)));
    },
  };
}
