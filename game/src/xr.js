// WebXR layer (Pico 4 or any immersive-vr browser): player rig, controllers + haptics, in-world HUD and menus,
// and two viewpoints — standing beside the ride, or sitting in gondola 0 and swinging with it.
// main.js keeps driving the game; this module only owns the camera while a session (or ?xrview preview) is active.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const DEG = Math.PI / 180;
// stand: metres from the ride's look point along its default camera bearing.
// seat: eye offset from the gondola centre in world metres at θ = 0, and the yaw the seat faces (0 = looking along -z).
const VIEWS = {
  // diesel: back-to-back benches, this one faces +z with the lap bar in front.
  // dj: middle of three seats, facing +z; the backrest (the big face) is at z ≈ +0.17 and the cushion ~0.75 m below
  // the eye, so sit 0.25 m in front of the backrest rather than inside it
  diesel: { stand: 6.5, seat: [0, 0.87, 0.3], seatYaw: Math.PI },
  dj: { stand: 8.5, seat: [0, 0.04, 0.42], seatYaw: Math.PI },
};
const MODES = [['stand', '站在旁边'], ['seat', '坐进吊舱']];

export function setupXR(g) {
  const { renderer, scene, camera, params } = g;
  const xr = renderer.xr;
  xr.enabled = true;
  xr.setReferenceSpaceType('local-floor');
  // shadows cost Pico 4 ~20 fps on these rides (208k tris, 290 draws), so they're off in VR. Don't lower the framebuffer
  // scale: Pico Browser's projection layer is incomplete at any scale != 1 (GL_INVALID_FRAMEBUFFER_OPERATION, black screen)
  const setShadows = (on) => {
    renderer.shadowMap.enabled = on;
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
  };

  // anchor: where the player is (scene root when standing, the gondola pivot when seated), facing its -z.
  // dolly: recentre offset that puts the tracked head on the anchor; holds the camera and controllers.
  const anchor = new THREE.Group(), dolly = new THREE.Group(), ui = new THREE.Group();
  anchor.add(dolly, ui);
  dolly.add(camera);
  scene.add(anchor);
  ui.visible = false;

  const preview = params.get('xrview');   // flat-screen preview of the VR viewpoint, for screenshots
  let mode = preview || (localStorage.getItem('swing_xr_mode') === 'seat' ? 'seat' : 'stand');
  let snap = 0, recenterIn = 0, eyeY = 1.6, frame = 0, floor = true;
  const drives = () => xr.isPresenting || !!preview;
  const seated = () => mode === 'seat';

  const flatSky = scene.background;
  const vrSky = (() => {
    // equirect gradient: zenith at the top, horizon glow at the middle, fog colour below
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#1a2150'); gr.addColorStop(0.3, '#4b4f86'); gr.addColorStop(0.44, '#c9877a'); gr.addColorStop(0.5, '#f3b78a'); gr.addColorStop(0.56, '#2c3360');
    x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  })();

  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

  function place() {
    const rig = g.rig();
    if (!rig) return;
    if (!drives()) {
      scene.add(anchor);
      anchor.position.set(0, 0, 0); anchor.quaternion.identity(); anchor.scale.setScalar(1);
      dolly.position.set(0, 0, 0); dolly.rotation.set(0, 0, 0);
      ui.visible = false;
      return;
    }
    const V = VIEWS[g.ride().id];
    if (seated()) {
      // solve the anchor's pivot-local transform with the swing at rest, then let the pivot carry it
      const pivot = rig.pivots[0], th = pivot.rotation.x;
      pivot.rotation.x = 0;
      pivot.updateMatrixWorld(true);
      const eye = g.gondolaPos(0, new THREE.Vector3(), 0).add(_v.fromArray(V.seat));
      pivot.add(anchor);
      anchor.position.copy(pivot.worldToLocal(eye));
      anchor.quaternion.copy(pivot.getWorldQuaternion(_q).invert()).multiply(new THREE.Quaternion().setFromAxisAngle(UP, V.seatYaw + snap));
      anchor.scale.setScalar(1 / pivot.getWorldScale(_v).x);   // the 动感秋千 root is scaled; keep the player 1:1
      pivot.rotation.x = th;
      pivot.updateMatrixWorld(true);
    } else {
      const look = g.camLook();
      _v.copy(g.camBase()).sub(look).setY(0).normalize();
      scene.add(anchor);
      anchor.position.copy(look).addScaledVector(_v, V.stand).setY(0);
      anchor.quaternion.setFromAxisAngle(UP, Math.atan2(_v.x, _v.z) + snap);
      anchor.scale.setScalar(1);
    }
    ui.visible = true;
  }

  // put the tracked head on the anchor facing its -z; standing keeps the real floor height
  function recenter() {
    if (preview && !xr.isPresenting) {
      camera.position.set(0, 0, 0);
      dolly.position.set(0, seated() ? 0 : 1.6, 0);
      dolly.rotation.set(0, 0, 0);
      eyeY = seated() ? 0 : 1.6;
    } else {
      const h = camera.position, hy = _e.setFromQuaternion(camera.quaternion, 'YXZ').y;
      dolly.rotation.set(0, -hy, 0);
      dolly.position.set(h.x, seated() ? h.y : floor ? 0 : h.y - 1.6, h.z).applyAxisAngle(UP, -hy).negate();
      eyeY = seated() ? 0 : floor ? h.y : 1.6;
    }
    menu.mesh.position.set(0, eyeY - 0.05, -1.5);
    hud.mesh.position.set(0, eyeY - 0.42, -1.25);
    hud.mesh.rotation.x = -Math.atan2(0.42, 1.25);
  }

  function setMode(m) {
    if (m === mode) return;
    mode = m;
    snap = 0;
    localStorage.setItem('swing_xr_mode', m);
    place();
    recenter();
  }

  // ---- canvas panels ----
  function panel(w, h, metres) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(metres, metres * h / w), mat);
    mesh.renderOrder = 10;
    ui.add(mesh);
    return { c, x: c.getContext('2d'), tex, mesh, buttons: [], key: '' };
  }
  const menu = panel(1024, 800, 1.25);
  const hud = panel(1024, 560, 1.1);
  // the gauge moves every frame, so it gets its own small canvas; the big HUD canvas only re-uploads when its content
  // changes — on Pico each 1024×560 upload is expensive (uploading every 2nd frame: 72 → ~38 fps)
  const gauge = panel(256, 256, 1.1 * 290 / 1024);
  ui.remove(gauge.mesh);
  hud.mesh.add(gauge.mesh);
  gauge.mesh.position.set(1.1 * (869 / 1024 - 0.5), 1.1 * 560 / 1024 * (0.5 - 405 / 560), 0.001);
  gauge.mesh.renderOrder = 11;

  function rr(x, px, py, w, h, r) {
    x.beginPath();
    x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }
  function text(x, s, px, py, size, color, align = 'center', outline = 0) {
    x.font = `900 ${size}px system-ui,"PingFang SC","Noto Sans CJK SC",sans-serif`;
    x.textAlign = align; x.textBaseline = 'middle';
    if (outline) { x.lineJoin = 'round'; x.lineWidth = outline; x.strokeStyle = '#1B2A6B'; x.strokeText(s, px, py); }
    x.fillStyle = color; x.fillText(s, px, py);
  }

  // menus mirror the DOM screens: one row of buttons per line, `on` marks the current choice
  function menuSpec() {
    const st = g.game.state, D = g.DIFFS, R = g.RIDES, viewRow = MODES.map(([m, l]) => ({ label: l, on: mode === m, fn: () => setMode(m) }));
    if (st === 'loading') return { title: '装配秋千中…', rows: [] };
    if (st === 'title') return { title: '荡到顶！', rows: [
      R.map((r, i) => ({ label: r.name, on: g.rideIdx() === i, fn: () => g.selectRide(i) })),
      D.map((d, i) => ({ label: d.name, on: g.diff() === i, fn: () => g.selectDiff(i) })),
      viewRow,
      [{ label: '开 荡', big: true, fn: g.startGame }],
    ], foot: g.game.best ? `最高 ${g.game.best}` : '' };
    if (st === 'paused') return { title: '暂停', rows: [[{ label: '继 续', big: true, fn: g.resumeGame }], [{ label: '重来', fn: g.restartGame }, { label: '返回', fn: g.goTitle }], viewRow] };
    if (st === 'end') return { title: String(g.game.score), rows: [[{ label: '再 荡', big: true, fn: g.startGame }, { label: '返回', fn: g.goTitle }], viewRow],
      foot: `${g.ride().name} · ${D[g.diff()].name} · 最高 ${g.game.best}` };
    return null;
  }

  function drawMenu(hover) {
    const spec = menuSpec();
    menu.mesh.visible = !!spec;
    if (!spec) { menu.buttons = []; return; }
    const key = JSON.stringify([spec.title, spec.foot, spec.rows.map((r) => r.map((b) => [b.label, b.on])), hover]);
    if (key === menu.key) return;
    menu.key = key;
    const { x, c } = menu, W = c.width;
    x.clearRect(0, 0, W, c.height);
    x.fillStyle = 'rgba(12,16,42,.86)';
    rr(x, 4, 4, W - 8, c.height - 8, 40); x.fill();
    x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,.18)'; x.stroke();
    text(x, spec.title, W / 2, 110, 104, '#FFC93C', 'center', 18);
    menu.buttons = [];
    let y = 220;
    for (const row of spec.rows) {
      const big = row.some((b) => b.big), h = big ? 112 : 84, gap = 22;
      const bw = big ? 300 : Math.min(260, (W - 120 - gap * (row.length - 1)) / row.length);
      let px = (W - (bw * row.length + gap * (row.length - 1))) / 2;
      for (const b of row) {
        const i = menu.buttons.length, hov = hover === i;
        rr(x, px, y, bw, h, 24);
        x.fillStyle = b.big ? (hov ? '#ff6a55' : '#E8402F') : b.on ? '#FFC93C' : hov ? 'rgba(70,90,170,.95)' : 'rgba(30,40,95,.95)';
        x.fill();
        x.lineWidth = hov ? 8 : 4; x.strokeStyle = hov ? '#fff' : b.on || b.big ? '#1B2A6B' : 'rgba(255,255,255,.3)'; x.stroke();
        text(x, b.label, px + bw / 2, y + h / 2 + 2, big ? 54 : 40, b.on ? '#1B2A6B' : '#FFF6E0');
        menu.buttons.push({ x: px, y, w: bw, h, fn: b.fn });
        px += bw + gap;
      }
      y += h + 30;
    }
    if (spec.foot) text(x, spec.foot, W / 2, Math.min(c.height - 40, y + 20), 36, '#FFC93C');
    menu.tex.needsUpdate = true;
  }

  // HUD: score · bolts · time on top, judge / countdown in the middle, combo LEDs and the gauge at the bottom
  let judgeMsg = null;
  function drawHud(s) {
    const st = g.game.state, G = g.game;
    hud.mesh.visible = st === 'play' || st === 'countdown';
    if (!hud.mesh.visible) return;
    if (frame % 3 === 0) {
      gauge.x.clearRect(0, 0, 256, 256);
      gauge.x.drawImage(g.gaugeCanvas, 0, 0, 256, 256);
      gauge.tex.needsUpdate = true;
    }
    const now = performance.now(), judging = judgeMsg && now - judgeMsg.t < 700;
    const key = JSON.stringify([st, G.score, Math.ceil(G.time), G.lives, G.fever > 0, G.combo, s.hot, Math.ceil(G.cd), G.goT > 0, G.boltsT > 0,
      judging ? Math.floor((now - judgeMsg.t) / 50) : -1]);
    if (key === hud.key) return;
    hud.key = key;
    const { x, c } = hud, W = c.width, H = c.height;
    x.clearRect(0, 0, W, H);
    const pill = (px, w, s2) => { rr(x, px, 10, w, 76, 30); x.fillStyle = 'rgba(18,26,70,.85)'; x.fill(); text(x, s2, px + w / 2, 50, 46, '#fff'); };
    pill(20, 220, String(G.score));
    pill(W - 180, 160, String(Math.ceil(G.time)));
    const lives = g.lives();
    for (let i = 0; i < lives; i++) {
      const on = i < G.lives, cx = W / 2 + (i - (lives - 1) / 2) * 52;
      x.beginPath();
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; x.lineTo(cx + 19 * Math.cos(a), 48 + 19 * Math.sin(a)); }
      x.closePath(); x.fillStyle = on ? '#c9d2e8' : 'rgba(255,255,255,.15)'; x.fill();
      x.beginPath(); x.arc(cx, 48, 7, 0, 7); x.fillStyle = on ? '#596080' : 'rgba(0,0,0,.2)'; x.fill();
    }
    if (G.fever > 0) { rr(x, W / 2 - 130, 96, 260, 52, 20); x.fillStyle = '#ff6a2c'; x.fill(); text(x, 'FEVER ×2', W / 2, 123, 36, '#fff'); }
    // centre: countdown / GO / bolts beat the judge text
    let big = null;
    if (st === 'countdown') big = [String(Math.max(1, Math.ceil(G.cd))), '#FFC93C'];
    else if (G.goT > 0) big = ['GO!', '#FFC93C'];
    else if (G.boltsT > 0) big = ['AW, BOLTS!', '#FFE38A'];
    if (big) text(x, big[0], W / 2, 250, 120, big[1], 'center', 20);
    else if (judging) {
      const k = (now - judgeMsg.t) / 700;
      x.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      text(x, judgeMsg.text, W / 2, 260 - k * 40, 80 * (k < 0.15 ? 0.6 + k / 0.15 * 0.55 : 1), judgeMsg.color, 'center', 14);
      x.globalAlpha = 1;
    }
    // combo LEDs
    const lx = 60, ly = H - 110;
    rr(x, lx - 30, ly - 40, 7 * 64 + 20, 80, 40);
    x.fillStyle = 'rgba(18,26,70,.85)'; x.fill();
    if (s.hot) { x.lineWidth = 6; x.strokeStyle = '#FFC93C'; x.stroke(); }
    for (let i = 0; i < 7; i++) {
      x.beginPath(); x.arc(lx + 4 + i * 64, ly, 22, 0, 7);
      x.fillStyle = G.fever > 0 ? '#fff' : i < G.combo ? '#FFE7A0' : '#3a3f55';
      x.shadowColor = G.fever > 0 ? '#ff7a3c' : '#FFC93C'; x.shadowBlur = G.fever > 0 || i < G.combo ? 24 : 0;
      x.fill();
    }
    x.shadowBlur = 0;
    hud.tex.needsUpdate = true;
  }

  // ---- controllers ----
  const ray = new THREE.Raycaster();
  const ctrls = [0, 1].map((i) => {
    const c = xr.getController(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.85 }));
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.11), new THREE.MeshStandardMaterial({ color: 0x1B2A6B, emissive: 0x2a3c8f }));
    knob.position.z = 0.05;
    c.add(line, knob);
    c.visible = false;
    c.addEventListener('connected', (e) => { c.userData.src = e.data; c.visible = true; });
    c.addEventListener('disconnected', () => { c.userData.src = null; c.visible = false; });
    c.addEventListener('selectstart', () => onSelect(o));
    dolly.add(c);
    const o = { c, line, prev: [], turned: false, hover: -1 };
    return o;
  });

  function pointAt(o) {
    if (!menu.mesh.visible || !ui.visible) return null;
    ray.setFromXRController(o.c);
    const hit = ray.intersectObject(menu.mesh)[0];
    if (!hit) return null;
    const px = hit.uv.x * menu.c.width, py = (1 - hit.uv.y) * menu.c.height;
    return { dist: hit.distance, i: menu.buttons.findIndex((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) };
  }

  function pulse(o, k, ms) { o.c.userData.src?.gamepad?.hapticActuators?.[0]?.pulse?.(k, ms); }

  function onSelect(o) {
    const p = pointAt(o);
    if (p && p.i >= 0) { g.sfx.init(); g.sfx.click(); pulse(o, 0.3, 15); menu.buttons[p.i].fn(); return; }
    if (g.game.state === 'play') g.tap();
  }

  function togglePause() {
    const st = g.game.state;
    if (st === 'play' || st === 'countdown') g.pauseGame();
    else if (st === 'paused') g.resumeGame();
  }

  // A/X pause, B/Y switch viewpoint, grip recentre, thumbstick left/right snap-turns 45°
  function poll() {
    for (const o of ctrls) {
      const gp = o.c.userData.src?.gamepad;
      if (!gp) continue;
      const down = (i) => !!gp.buttons[i]?.pressed && !o.prev[i];
      if (down(4)) togglePause();
      if (down(5)) setMode(seated() ? 'stand' : 'seat');
      if (down(1)) recenter();
      const ax = gp.axes[2] ?? 0;
      if (Math.abs(ax) > 0.7 && !o.turned) { snap -= Math.sign(ax) * 45 * DEG; o.turned = true; place(); }
      else if (Math.abs(ax) < 0.3) o.turned = false;
      o.prev = gp.buttons.map((b) => b.pressed);
    }
  }

  function hover() {
    let h = -1;
    for (const o of ctrls) {
      if (!o.c.visible) continue;
      const p = pointAt(o);
      o.line.scale.z = p ? p.dist : 3;
      o.line.material.opacity = menu.mesh.visible ? 0.85 : 0.25;
      if (p && p.i >= 0) h = p.i;
    }
    return h;
  }

  // ---- session ----
  xr.addEventListener('sessionstart', () => {
    const s = xr.getSession();
    s.addEventListener('visibilitychange', () => { if (s.visibilityState !== 'visible') g.pauseGame(); });
    camera.near = 0.05;
    scene.background = vrSky;
    setShadows(false);
    snap = 0;
    place();
    recenterIn = 3;   // head pose is valid only after the first XR frames
  });
  xr.addEventListener('sessionend', () => {
    camera.near = 0.1;
    camera.scale.setScalar(1);
    scene.background = flatSky;
    setShadows(true);
    g.pauseGame();
    place();
    g.resize();
  });

  const btn = document.getElementById('btnVR');
  navigator.xr?.isSessionSupported('immersive-vr').then((ok) => { if (ok) btn.classList.add('show'); }).catch(() => {});
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    g.sfx.init();
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      // no floor-level space (boundary not set up): fall back to 'local' and assume a 1.6 m eye height
      floor = await s.requestReferenceSpace('local-floor').then(() => true, () => false);
      xr.setReferenceSpaceType(floor ? 'local-floor' : 'local');
      await xr.setSession(s);
      btn.textContent = '进入 VR';
    } catch (err) {
      console.error('XR', err);
      // Pico Browser rejects immersive sessions while another app (e.g. the boundary setup) has focus, and can stay
      // stuck rejecting them afterwards until the browser process is restarted
      btn.textContent = err.name === 'NotSupportedError' ? 'VR 启动失败：完成安全边界设置后，彻底关闭浏览器再重开本页' : `VR 启动失败：${err.name} ${err.message}`;
    }
  });

  if (preview) {
    camera.fov = 95;
    camera.updateProjectionMatrix();
    scene.background = vrSky;
  }

  return {
    drives,
    get mode() { return mode; },
    setMode,
    // main.js has just moved the flat camera (setCamBase), so camera.position isn't the head pose until the next XR frame
    onRide() { place(); if (drives()) recenterIn = 2; },
    ready() { place(); if (preview) recenter(); },
    judge(textS, color) { judgeMsg = { text: textS, color, t: performance.now() }; },
    haptic(p) {
      const ms = Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p;
      ctrls.forEach((o) => pulse(o, Math.min(1, 0.3 + ms / 80), ms));
    },
    // returns true when this module owns the camera this frame
    update(dt, s) {
      if (!drives()) return false;
      frame++;
      if (recenterIn > 0 && --recenterIn === 0) recenter();
      if (preview && !xr.isPresenting) camera.rotation.set(+(params.get('pitch') || 0) * DEG, +(params.get('yaw') || 0) * DEG, 0, 'YXZ');
      poll();
      drawMenu(hover());
      drawHud(s);
      camera.getWorldDirection(_v);
      g.view.side = _v.x >= 0 ? 1 : -1;
      return true;
    },
    debug: () => ({ presenting: xr.isPresenting, floor, mode, snap: Math.round(snap / DEG), eyeY: +eyeY.toFixed(2), ctrls: ctrls.filter((o) => o.c.visible).length }),
  };
}
