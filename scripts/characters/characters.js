/*
 * 3D animated chat characters for the Hi Chroney widget: a boy, a girl and an elephant.
 * Source of public/chroney-characters.js (build it with `npm run characters:build`).
 *
 * widget.js loads the built file only when an account picks one of these characters in
 * Website chat › Chat avatar, then calls HiChroneyCharacters.mount(button, kind, motion).
 * The character blinks, looks around and breathes all the time; unless the account chose
 * "Just blinks" it also plays a short activity every so often (wave, wink, giggle, spin, nap,
 * music, peek-a-boo, and on the pill: walking along it, hiding behind it, jumping out of it,
 * shrinking to a circle and growing back), with soft sounds unless "No sounds" was chosen.
 * Visitors who ask their device for less motion get a still character. If the browser cannot
 * draw 3D, the still picture (client/public/avatars/avatar-animated-*.png) stays.
 *
 * One hidden WebGL canvas draws every view and copies the picture into plain canvases, so the
 * settings page can show several characters at once without running out of 3D contexts.
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, OrthographicCamera, Group, Mesh, MeshStandardMaterial,
  MeshBasicMaterial, SphereGeometry, CapsuleGeometry, CylinderGeometry, ConeGeometry, TorusGeometry,
  BoxGeometry, HemisphereLight, DirectionalLight,
} from 'three';

if (!window.HiChroneyCharacters) {
  // ---------- the characters ----------
  const COL = {
    boy: { skin: 0xf3c3a0, nose: 0xe8a585, hair: 0x3a2618, top: 0x3d7be0, legs: 0x2c3650, shoe: 0x26262e, cheek: 0xff8585 },
    girl: { skin: 0xf6caa9, nose: 0xeca98b, hair: 0x5b2f1e, top: 0xff6f91, legs: 0xf6caa9, shoe: 0xd8436a, cheek: 0xff7b90, bow: 0xffcf3a },
    elephant: { skin: 0x8a9fcd, inner: 0xf49ab6, top: 0x8a9fcd, legs: 0x8a9fcd, shoe: 0xe9eef8, cheek: 0xff9ab2 },
  };
  // Circle behind the character in the chat button (same colours as the still pictures).
  const BG = { boy: ['#fff6cf', '#f2c14e'], girl: ['#f6f0ff', '#b99af0'], elephant: ['#eafcf6', '#86d8c2'] };
  const PITCH = { boy: 1, girl: 1.3, elephant: 0.8 };
  const kindOf = (k) => (COL[k] ? k : 'boy');

  const M = (c, r = 0.55, x) => new MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: 0 }, x || {}));
  const G = () => new Group();
  const add = (p, o, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); p.add(o); return o; };
  const mesh = (g, m) => new Mesh(g, m);
  const sph = (r, w = 28, h = 20) => new SphereGeometry(r, w, h);
  const cap = (r, l, a = 6, b = 14) => new CapsuleGeometry(r, l, a, b);
  const zOn = (x, y, r) => Math.sqrt(Math.max(0, r * r - x * x - y * y));
  const TRUNK = [-0.5, -0.3, -0.6, -0.8], TRUNK_UP = [-1.6, -0.6, -0.6, -0.6];

  function build(kind) {
    const c = COL[kind], ele = kind === 'elephant', girl = kind === 'girl';
    const R = { root: G(), pivot: G(), body: G(), head: G(), eyes: [], armA: G(), armB: G(), legA: G(), legB: G(), trunk: [], ears: [] };
    R.root.add(R.pivot); R.pivot.position.y = 1.6; R.pivot.add(R.body); R.body.position.y = -1.6;
    const B = R.body, skin = M(c.skin), top = M(c.top), legM = M(c.legs), dark = M(0x1d1a24, 0.18);
    const white = new MeshBasicMaterial({ color: 0xffffff }), hair = c.hair ? M(c.hair, 0.75) : null;
    if (ele) add(B, mesh(sph(0.66), skin), 0, 0.98, 0).scale.set(1, 1.02, 0.9);
    else add(B, mesh(cap(0.48, 0.38, 8, 20), top), 0, 1.0, 0);
    if (girl) add(B, mesh(new ConeGeometry(0.78, 0.78, 28), top), 0, 0.74, 0);
    if (kind === 'boy') add(B, mesh(new TorusGeometry(0.3, 0.07, 8, 20), M(0xffffff)), 0, 1.42, 0).rotation.x = Math.PI / 2;
    [[R.legA, 1], [R.legB, -1]].forEach(([L, s]) => {
      add(B, L, 0.22 * s, 0.52, 0);
      if (ele) {
        add(L, mesh(new CylinderGeometry(0.22, 0.24, 0.5, 18), legM), 0, -0.27, 0);
        add(L, mesh(new CylinderGeometry(0.25, 0.25, 0.08, 18), M(c.shoe, 0.6)), 0, -0.5, 0);
      } else {
        add(L, mesh(cap(0.15, 0.22), legM), 0, -0.22, 0);
        add(L, mesh(sph(0.19), M(c.shoe, 0.45)), 0, -0.44, 0.06).scale.set(1, 0.62, 1.35);
      }
    });
    [[R.armA, 1], [R.armB, -1]].forEach(([A, s]) => {
      add(B, A, 0.5 * s, 1.32, 0);
      add(A, mesh(cap(0.13, 0.28), ele ? skin : top), 0, -0.26, 0);
      add(A, mesh(sph(0.15), skin), 0, -0.52, 0);
    });
    const H = R.head; add(B, H, 0, 1.45, 0);
    const hd = add(H, mesh(sph(1, 40, 30), skin), 0, 0.85, 0); if (ele) hd.scale.set(1.06, 0.96, 1);
    const ex = ele ? 0.4 : 0.35, ey = ele ? 0.12 : 0.1;
    [1, -1].forEach((s) => {
      const e = G(); add(H, e, ex * s, 0.85 + ey, zOn(ex, ey, 0.97)); e.rotation.y = Math.atan2(ex * s, 0.9) * 0.8;
      add(e, mesh(sph(0.15), dark)).scale.set(1, 1.35, 0.55);
      add(e, mesh(sph(0.05, 12, 8), white), 0.05, 0.08, 0.07);
      add(e, mesh(sph(0.025, 10, 8), white), -0.04, -0.06, 0.07);
      if (girl) add(e, mesh(new BoxGeometry(0.13, 0.035, 0.03), dark), 0.11 * s, 0.19, 0).rotation.z = 0.55 * s;
      e.userData.x = e.position.x; R.eyes.push(e);
      const ck = add(H, mesh(sph(0.17, 16, 12), M(c.cheek, 0.9, { transparent: true, opacity: 0.5 })), 0.6 * s, 0.65, zOn(0.6, -0.2, 0.93));
      ck.scale.set(1, 0.65, 0.3); ck.rotation.y = Math.atan2(0.6 * s, 0.75);
    });
    const my = ele ? -0.52 : -0.32, mz = zOn(0, my, 0.99), mx = Math.asin(-my);
    R.mouth = add(H, mesh(new TorusGeometry(0.12, 0.033, 8, 20, Math.PI), M(0x5b2630, 0.5)), 0, 0.85 + my, mz); R.mouth.rotation.set(mx, 0, Math.PI);
    R.open = add(H, mesh(sph(0.13, 18, 12), M(0x7a2333, 0.6)), 0, 0.85 + my - 0.05, mz - 0.03); R.open.scale.set(1, 0.8, 0.35); R.open.rotation.x = mx;
    if (!ele) {
      add(H, mesh(sph(0.075, 12, 10), M(c.nose)), 0, 0.75, zOn(0, -0.1, 1.0));
      [1, -1].forEach((s) => add(H, mesh(sph(0.2, 16, 12), skin), 0.98 * s, 0.85, 0).scale.set(0.55, 1, 0.9));
    }
    if (kind === 'boy') {
      add(H, mesh(new SphereGeometry(1.07, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.42), hair), 0, 0.85, -0.02).rotation.x = -0.32;
      [[-0.38, 1.56, 0.6], [-0.1, 1.66, 0.62], [0.2, 1.64, 0.6], [0.45, 1.53, 0.52]].forEach(([x, y, z], i) => {
        const f = add(H, mesh(sph(0.26, 16, 12), hair), x, y, z); f.scale.set(1.1, 0.55, 0.75); f.rotation.z = (i - 1.5) * 0.25;
      });
    }
    if (girl) {
      add(H, mesh(new SphereGeometry(1.08, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.46), hair), 0, 0.85, -0.02).rotation.x = -0.28;
      add(H, mesh(sph(1.06), hair), 0, 0.72, -0.2).scale.set(1.04, 1.02, 0.9);
      [[-0.34, 1.58, 0.6], [0, 1.66, 0.64], [0.34, 1.58, 0.6]].forEach(([x, y, z], i) => {
        const f = add(H, mesh(sph(0.27, 16, 12), hair), x, y, z); f.scale.set(1.15, 0.55, 0.7); f.rotation.z = (i - 1) * 0.3;
      });
      [1, -1].forEach((s) => {
        add(H, mesh(sph(0.34), hair), 1.12 * s, 0.48, -0.15).scale.set(0.9, 1.15, 0.9);
        const bw = G(); add(H, bw, 1.02 * s, 0.92, -0.05); bw.rotation.y = 0.9 * s;
        const bm = M(c.bow, 0.5);
        add(bw, mesh(new ConeGeometry(0.12, 0.24, 14), bm), 0.12, 0, 0).rotation.z = Math.PI / 2;
        add(bw, mesh(new ConeGeometry(0.12, 0.24, 14), bm), -0.12, 0, 0).rotation.z = -Math.PI / 2;
        add(bw, mesh(sph(0.065, 12, 10), bm));
      });
    }
    if (ele) {
      [1, -1].forEach((s) => {
        const e = G(); add(H, e, 0.82 * s, 0.95, -0.1); e.userData.base = -1.0 * s; e.userData.s = s; e.rotation.y = e.userData.base;
        add(e, mesh(sph(0.75), skin), 0, 0, -0.55).scale.set(0.16, 1, 0.95);
        add(e, mesh(sph(0.56), M(c.inner, 0.7)), 0.07 * s, -0.02, -0.55).scale.set(0.1, 0.95, 0.85);
        R.ears.push(e);
      });
      const st = G(); add(H, st, 0, 0.6, zOn(0, -0.25, 0.9)); let par = st;
      const rad = [0.24, 0.2, 0.17, 0.145, 0.125];
      for (let i = 0; i < TRUNK.length; i++) {
        const g = G(); add(par, g, 0, i ? -0.17 : 0, 0); g.userData.base = TRUNK[i]; g.rotation.x = TRUNK[i];
        add(g, mesh(new CylinderGeometry(rad[i], rad[i + 1], 0.19, 18), skin), 0, -0.085, 0);
        add(g, mesh(sph(rad[i + 1], 16, 10), skin), 0, -0.17, 0);
        R.trunk.push(g); par = g;
      }
      add(par, mesh(new CylinderGeometry(0.08, 0.08, 0.02, 14), M(0x4d3a48)), 0, -0.29, 0);
      [-0.12, 0, 0.12].forEach((x) => { add(H, mesh(cap(0.035, 0.18, 4, 8), M(0x5b6a8c)), x, 1.86, 0).rotation.z = -x * 2.2; });
      add(B, mesh(cap(0.05, 0.3, 4, 8), skin), 0, 0.75, -0.62).rotation.x = -0.6;
    }
    return R;
  }

  function makeScene() {
    const s = new Scene();
    s.add(new HemisphereLight(0xffffff, 0x9aa6be, 0.75));
    const d = new DirectionalLight(0xffffff, 0.8); d.position.set(-3, 5, 6); s.add(d);
    const f = new DirectionalLight(0xfff0e0, 0.3); f.position.set(5, 1, 4); s.add(f);
    const r = new DirectionalLight(0xffffff, 0.5); r.position.set(0, 4, -6); s.add(r);
    return s;
  }

  // ---------- poses ----------
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const seg = (p, a, b) => clamp((p - a) / (b - a));
  const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  const back = (p) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
  const bump = (p, a, b) => Math.sin(seg(p, a, b) * Math.PI);
  const hold = (p, a, b, c, d) => Math.min(ease(seg(p, a, b)), 1 - ease(seg(p, c, d)));
  const lerp = (a, b, u) => a + (b - a) * u;
  const eyesTo = (R, s) => R.eyes.forEach((e) => { e.scale.y = Math.min(e.scale.y, s); });
  const wide = (R, s) => R.eyes.forEach((e) => e.scale.set(s, s, 1));
  const trunkUp = (R, u, tl) => R.trunk.forEach((g, i) => { g.rotation.x = lerp(g.userData.base, TRUNK_UP[i], u); g.rotation.z += Math.sin(tl * 9 - i) * 0.15 * u; });
  const armsUp = (R, u, tl = 0) => { R.armA.rotation.z += 2.4 * u + Math.sin(tl * 10) * 0.2 * u; R.armB.rotation.z -= 2.4 * u + Math.sin(tl * 10 + 1) * 0.2 * u; };
  const openMouth = (R) => { R.open.visible = true; R.mouth.visible = false; };

  function rest(R) {
    R.root.position.set(0, 0, 0); R.root.rotation.set(0, 0, 0);
    R.pivot.rotation.set(0, 0, 0); R.pivot.position.y = 1.6; R.body.scale.set(1, 1, 1);
    R.head.rotation.set(0, 0, 0);
    R.armA.rotation.set(0, 0, 0.2); R.armB.rotation.set(0, 0, -0.2); R.legA.rotation.set(0, 0, 0); R.legB.rotation.set(0, 0, 0);
    R.eyes.forEach((e) => { e.scale.set(1, 1, 1); e.position.x = e.userData.x; });
    R.mouth.visible = true; R.open.visible = false; R.mouth.scale.set(1, 1, 1);
    R.ears.forEach((e) => { e.rotation.y = e.userData.base; });
    R.trunk.forEach((g) => { g.rotation.x = g.userData.base; g.rotation.z = 0; });
  }
  function idle(v, t, dt) {
    const R = v.R;
    if (t > v.nextLook) {
      if (Math.random() < 0.35) { v.tlx = 0; v.tly = 0; } else { v.tlx = (Math.random() * 2 - 1) * 0.6; v.tly = (Math.random() * 2 - 1) * 0.3 + 0.05; }
      v.nextLook = t + 1.2 + Math.random() * 2.8;
    }
    const k = Math.min(1, dt * 6); v.lx += (v.tlx - v.lx) * k; v.ly += (v.tly - v.ly) * k;
    R.head.rotation.y = v.lx * 0.55; R.head.rotation.x = -v.ly * 0.3 + Math.sin(t * 1.3) * 0.03; R.head.rotation.z = Math.sin(t * 0.9) * 0.05 - v.lx * 0.06;
    R.eyes.forEach((e) => { e.position.x = e.userData.x + v.lx * 0.05; });
    const br = Math.sin(t * 2.4); R.body.scale.set(1 - br * 0.008, 1 + br * 0.022, 1);
    R.armA.rotation.z = 0.2 + br * 0.04; R.armB.rotation.z = -0.2 - br * 0.04;
    if (t > v.blinkAt) { v.blinkT = t; v.blinkAt = t + (Math.random() < 0.2 ? 0.28 : 2 + Math.random() * 3); }
    const bp = (t - v.blinkT) / 0.16;
    if (bp >= 0 && bp < 1) { const s = 1 - Math.sin(bp * Math.PI) * 0.92; R.eyes.forEach((e) => { e.scale.y = s; }); }
    R.ears.forEach((e) => { e.rotation.y = e.userData.base + Math.sin(t * 2.6) * 0.1 * e.userData.s; });
    R.trunk.forEach((g, i) => { g.rotation.z = Math.sin(t * 1.6 - i * 0.5) * 0.1; });
  }
  function walkCycle(R, w, tl) {
    const ph = tl * 9;
    R.legA.rotation.x = Math.sin(ph) * 0.6 * w; R.legB.rotation.x = -Math.sin(ph) * 0.6 * w;
    R.armA.rotation.x = -Math.sin(ph) * 0.5 * w; R.armB.rotation.x = Math.sin(ph) * 0.5 * w;
    R.pivot.position.y += Math.abs(Math.cos(ph)) * 0.08 * w; R.head.rotation.y *= 1 - 0.7 * w;
  }
  const above = (g, dx = 0) => [g.cx + dx, g.slotTop + 2];

  /*
   * Activities. dur in seconds; cues fire once at a point of the activity (a sound name or a
   * function given the layout). pose moves the character; stage activities also place the
   * full-size character above the pill (place) while the one in the circle dips out (dip).
   */
  const ACTS = {
    wave: { dur: 2.6, cues: [[0.05, 'hi']], pose(R, p, tl) {
      const u = hold(p, 0, 0.15, 0.85, 1);
      R.armA.rotation.z += u * 2.55 + Math.sin(tl * 11) * 0.35 * u; R.head.rotation.z -= 0.12 * u; R.head.rotation.y *= 1 - u; R.mouth.scale.set(1 + 0.3 * u, 1 + 0.3 * u, 1);
      if (R.trunk.length) { trunkUp(R, u, tl); R.ears.forEach((e) => { e.rotation.y += Math.sin(tl * 14) * 0.25 * u * e.userData.s; }); }
    } },
    wink: { dur: 1.5, cues: [[0.4, 'blip']], pose(R, p) {
      const b = bump(p, 0.25, 0.75); R.eyes[0].scale.y = Math.min(R.eyes[0].scale.y, 1 - b * 0.92);
      R.head.rotation.z += 0.16 * bump(p, 0.1, 0.9); R.head.rotation.y *= 1 - bump(p, 0, 1); R.mouth.scale.set(1.25, 1.25, 1);
    } },
    giggle: { dur: 2.1, cues: [[0.08, 'giggle'], [0.5, 'giggle']], pose(R, p, tl) {
      const u = hold(p, 0, 0.1, 0.85, 1); if (u > 0.3) openMouth(R);
      R.pivot.position.y += Math.abs(Math.sin(tl * 13)) * 0.12 * u; R.head.rotation.z += Math.sin(tl * 13) * 0.1 * u; eyesTo(R, 1 - 0.65 * u);
      if (R.trunk.length) trunkUp(R, 0.5 * u, tl);
    } },
    spin: { dur: 1.7, cues: [[0.02, 'whoosh']], pose(R, p) {
      const q = seg(p, 0.05, 0.95); R.pivot.rotation.y = ease(q) * Math.PI * 2; R.pivot.position.y += Math.sin(q * Math.PI) * 0.35;
      R.armA.rotation.z += 0.9 * Math.sin(q * Math.PI); R.armB.rotation.z -= 0.9 * Math.sin(q * Math.PI);
    } },
    nap: { dur: 4.6, cues: [[0.12, 'snore'], [0.2, (g) => fx(g, 'z', ...above(g, 10))], [0.4, (g) => fx(g, 'z', ...above(g, 16))], [0.6, (g) => fx(g, 'Z', ...above(g, 6))], [0.86, 'pop']], pose(R, p, tl) {
      const u = hold(p, 0.05, 0.15, 0.8, 0.86); eyesTo(R, 1 - 0.93 * u);
      R.head.rotation.x += 0.35 * u; R.head.rotation.z += 0.18 * u; R.head.rotation.y *= 1 - u; R.body.scale.y += Math.sin(tl * 2) * 0.03 * u;
      R.trunk.forEach((g) => { g.rotation.x += 0.25 * u; });
      const w = bump(p, 0.86, 1); if (w > 0.05) { wide(R, 1 + 0.35 * w); R.pivot.position.y += 0.25 * w; if (w > 0.3) openMouth(R); }
    } },
    music: { dur: 3.8, cues: [[0.04, 'tune'], [0.1, (g) => fx(g, '♪', ...above(g, -8))], [0.35, (g) => fx(g, '♫', ...above(g, 12))], [0.6, (g) => fx(g, '♪', ...above(g, 2))]], pose(R, p, tl) {
      const u = hold(p, 0, 0.1, 0.88, 1), s = Math.sin(tl * 7);
      R.head.rotation.z += s * 0.25 * u; R.pivot.rotation.z = s * 0.07 * u; R.pivot.position.y += Math.abs(s) * 0.06 * u; eyesTo(R, 1 - 0.6 * u);
      R.armA.rotation.z += (0.6 + 0.3 * s) * u; R.armB.rotation.z -= (0.6 - 0.3 * s) * u;
      if (R.trunk.length) trunkUp(R, 0.6 * u, tl);
    } },
    peek: { dur: 2.7, cues: [[0.04, 'down'], [0.7, 'pop']], pose(R, p, tl) {
      R.root.position.y = -3.4 * (ease(seg(p, 0.05, 0.25)) - ease(seg(p, 0.55, 0.72))) + Math.sin(seg(p, 0.62, 0.8) * Math.PI) * 0.25;
      const w = bump(p, 0.68, 0.97);
      if (w > 0.05) { wide(R, 1 + 0.3 * w); if (w > 0.4) openMouth(R); armsUp(R, 0.8 * w, tl); if (R.trunk.length) trunkUp(R, w, tl); }
    } },
    walk: { dur: 8, stage: true, dip: [0, 0.06, 0.93, 1], cues: [[0.07, 'pop'], [0.5, 'hi'], [0.87, 'down'], [0.94, 'pop']], pose(R, p, tl, v) {
      const w = Math.max(seg(p, 0.16, 0.18) - seg(p, 0.45, 0.47), seg(p, 0.53, 0.55) - seg(p, 0.82, 0.84));
      R.root.rotation.y = 1.2 * ease(seg(p, 0.13, 0.17)) - 2.4 * ease(seg(p, 0.47, 0.53)) + 1.2 * ease(seg(p, 0.83, 0.87));
      walkCycle(R, w, tl);
      const u = bump(p, 0.47, 0.53); R.armA.rotation.z += 2.3 * u + Math.sin(tl * 12) * 0.3 * u; if (R.trunk.length) trunkUp(R, u, tl);
      if (w > 0.5) { const st = Math.floor(tl * 9 / Math.PI); if (st !== v.step) { v.step = st; sound('step'); } }
    }, place(p, g) {
      const yh = g.top - 3.8 * g.S;
      return [lerp(g.cx, g.sx - 14 * g.k, ease(seg(p, 0.16, 0.47)) - ease(seg(p, 0.53, 0.84))), lerp(yh, g.top, ease(seg(p, 0.06, 0.14)) - ease(seg(p, 0.86, 0.93)))];
    } },
    hide: { dur: 6.6, stage: true, dip: [0, 0.06, 0.93, 1], cues: [[0.08, 'down'], [0.12, 'pop'], [0.55, 'boo'], [0.56, (g) => fx(g, 'boo!', g.sx - 6 * g.k, g.top + 2.6 * g.S, true)], [0.63, 'giggle'], [0.94, 'pop']], pose(R, p, tl) {
      if (p < 0.5) { R.head.rotation.y = Math.sin(seg(p, 0.17, 0.42) * Math.PI * 2) * 0.75; R.head.rotation.x = -0.1; }
      else {
        const u = hold(p, 0.54, 0.58, 0.78, 0.84); wide(R, 1 + 0.25 * u); if (u > 0.3) openMouth(R); armsUp(R, u, tl);
        R.head.rotation.z += Math.sin(tl * 13) * 0.08 * u; if (R.trunk.length) trunkUp(R, u, tl);
      }
    }, place(p, g) {
      const yh = g.top - 3.8 * g.S;
      if (p < 0.5) return [lerp(g.cx, g.sx, 0.42), lerp(yh, g.top - 2.15 * g.S, ease(seg(p, 0.08, 0.16)) - ease(seg(p, 0.42, 0.48)))];
      return [g.sx - 6 * g.k, lerp(yh, g.top - 1.45 * g.S, back(seg(p, 0.54, 0.6)) - ease(seg(p, 0.8, 0.87)))];
    } },
    jump: { dur: 3.8, stage: true, dip: [0, 0.05, 0.93, 1], cues: [[0.05, 'boing'], [0.4, 'thud'], [0.47, 'tada'], [0.48, (g) => fx(g, '✦', g.cx + 66 * g.k, g.top + 3.6 * g.S)], [0.52, (g) => fx(g, '✦', g.cx + 100 * g.k, g.top + 3.2 * g.S)], [0.74, 'whoosh'], [0.93, 'pop']], pose(R, p, tl) {
      const q = seg(p, 0.05, 0.4), q2 = seg(p, 0.74, 0.92);
      R.pivot.rotation.x = -ease(q) * Math.PI * 2;
      const tuck = Math.sin(q * Math.PI) + Math.sin(q2 * Math.PI) * 0.6; R.legA.rotation.x = -0.9 * tuck; R.legB.rotation.x = -0.9 * tuck;
      const land = bump(p, 0.4, 0.5); R.body.scale.y -= 0.18 * land; R.body.scale.x += 0.1 * land;
      const u = hold(p, 0.46, 0.5, 0.68, 0.74); armsUp(R, u, tl); if (u > 0.3) openMouth(R); if (R.trunk.length) trunkUp(R, u, tl);
    }, place(p, g) {
      const xL = g.cx + 84 * g.k, yh = g.top - 3.8 * g.S, q = seg(p, 0.05, 0.4), q2 = seg(p, 0.74, 0.92);
      if (p < 0.74) return [lerp(g.cx, xL, q), lerp(yh, g.top, q) + Math.sin(q * Math.PI) * 105 * g.k];
      return [lerp(xL, g.cx, q2), lerp(g.top, yh, q2) + Math.sin(q2 * Math.PI) * 45 * g.k];
    } },
  };
  const MINI_ACTS = Object.keys(ACTS).filter((a) => !ACTS[a].stage);

  // ---------- sound (only after the visitor's first tap/click/key: browsers block it before) ----------
  let audio = null, soundKind = 'boy';
  const unlockAudio = () => {
    try {
      if (!audio) { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audio = new Ctx(); }
      if (audio && audio.state === 'suspended') audio.resume().catch(() => {});
    } catch (e) { /* no sound then */ }
  };
  const ready = () => audio && audio.state === 'running';
  function tone(f, d, o = {}) {
    const t = audio.currentTime + (o.at || 0), os = audio.createOscillator(), g = audio.createGain();
    os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.v || 0.1, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    os.connect(g).connect(audio.destination); os.start(t); os.stop(t + d + 0.03);
  }
  function toot(k) {
    const t = audio.currentTime, os = audio.createOscillator(), fl = audio.createBiquadFilter(), g = audio.createGain();
    os.type = 'sawtooth'; os.frequency.setValueAtTime(250 * k, t); os.frequency.exponentialRampToValueAtTime(520 * k, t + 0.16); os.frequency.exponentialRampToValueAtTime(410 * k, t + 0.5);
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(700, t); fl.frequency.linearRampToValueAtTime(2600, t + 0.18); fl.frequency.linearRampToValueAtTime(700, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    os.connect(fl).connect(g).connect(audio.destination); os.start(t); os.stop(t + 0.6);
  }
  const SOUNDS = {
    hi: (k, ele) => (ele ? toot(k) : (tone(660 * k, 0.12), tone(880 * k, 0.14, { at: 0.14 }))),
    blip: (k) => tone(1200 * k, 0.09, { to: 1700 * k, type: 'triangle', v: 0.06 }),
    giggle: (k) => [0, 0.11, 0.22, 0.33, 0.44].forEach((a, i) => tone((950 - i * 70) * k, 0.08, { at: a, type: 'triangle', v: 0.06 })),
    whoosh: (k) => tone(300 * k, 0.6, { to: 1300 * k, type: 'triangle', v: 0.05 }),
    snore: () => { tone(150, 0.8, { to: 105, v: 0.045 }); tone(150, 0.8, { at: 1.2, to: 105, v: 0.045 }); },
    tune: (k) => [523, 659, 784, 659, 880, 784].forEach((f, i) => tone(f * k, 0.2, { at: i * 0.26, type: 'triangle', v: 0.05 })),
    down: (k) => tone(700 * k, 0.22, { to: 260 * k, v: 0.06 }),
    pop: (k) => tone(420 * k, 0.13, { to: 1000 * k, v: 0.08 }),
    step: (k) => tone(230 * k, 0.05, { v: 0.03 }),
    boo: (k, ele) => (ele ? toot(k) : tone(330 * k, 0.35, { to: 210 * k, type: 'triangle', v: 0.08 })),
    boing: (k) => tone(190 * k, 0.4, { to: 820 * k, v: 0.07 }),
    thud: () => tone(110, 0.14, { v: 0.1 }),
    tada: (k) => [784, 988, 1175].forEach((f, i) => tone(f * k, i === 2 ? 0.35 : 0.12, { at: i * 0.12, type: 'triangle', v: 0.06 })),
  };
  let soundOn = false;
  function sound(name) {
    if (!soundOn || !ready() || !SOUNDS[name]) return;
    try { SOUNDS[name](PITCH[soundKind], soundKind === 'elephant'); } catch (e) { /* ignore */ }
  }

  // ---------- one 3D canvas for every view ----------
  let gl = null, glFailed = false;
  function renderer() {
    if (gl || glFailed) return gl;
    try {
      const c = document.createElement('canvas');
      gl = new WebGLRenderer({ canvas: c, alpha: true, antialias: true, powerPreference: 'low-power' });
      gl.setPixelRatio(1); gl.setClearColor(0x000000, 0);
      c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
    } catch (e) { gl = null; glFailed = true; }
    return gl;
  }
  let bufW = 0, bufH = 0;
  // Draws a view's scene and copies it into the view's own canvas (w × h device pixels).
  function paint(v, w, h) {
    const r = renderer(); if (!r || w < 1 || h < 1) return false;
    if (w > bufW || h > bufH) { bufW = Math.max(bufW, w); bufH = Math.max(bufH, h); r.setSize(bufW, bufH, false); }
    r.setViewport(0, 0, w, h);
    r.clear();
    r.render(v.scene, v.cam);
    if (v.canvas.width !== w) v.canvas.width = w;
    if (v.canvas.height !== h) v.canvas.height = h;
    const ctx = v.ctx || (v.ctx = v.canvas.getContext('2d'));
    if (!ctx) return false;
    ctx.clearRect(0, 0, w, h);
    if (v.circle) {
      const g = ctx.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h / 2, w * 0.6), c = BG[v.kind];
      g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
      ctx.save(); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.fill(); ctx.clip();
    }
    ctx.drawImage(r.domElement, 0, bufH - h, w, h, 0, 0, w, h);
    if (v.circle) ctx.restore();
    return true;
  }
  const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

  function makeView(canvas, kind, type) {
    const v = { canvas, kind, type, scene: makeScene(), R: build(kind), lx: 0, ly: 0, tlx: 0, tly: 0, nextLook: 0, blinkAt: 1 + Math.random() * 2, blinkT: -9, act: null, circle: type !== 'stage' };
    v.scene.add(v.R.root);
    if (type === 'stage') { v.cam = new OrthographicCamera(0, 100, 100, 0, 1, 1000); v.cam.position.z = 300; }
    else { v.cam = new PerspectiveCamera(24, 1, 0.1, 100); v.cam.position.set(0, 2.2, 7.2); v.cam.lookAt(0, 2.2, 0); }
    return v;
  }

  // ---------- the loop ----------
  const views = new Set(), controllers = new Set();
  let raf = 0, lastT = 0, lastPaint = 0;
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  function frame(now) {
    raf = 0;
    const t = now / 1000, dt = Math.min(0.05, Math.max(0, t - lastT)); lastT = t;
    controllers.forEach((c) => c.step(t));
    let busy = false, more = false;
    views.forEach((v) => { if (v.act) busy = true; });
    const due = busy || now - lastPaint > 33; // 30 frames a second while only idling
    if (due) lastPaint = now;
    views.forEach((v) => {
      if (!v.canvas.isConnected) { views.delete(v); return; }
      if (v.still) { if (!v.drawn) v.drawn = drawView(v, t, 0, true); return; }
      more = true;
      if (due) drawView(v, t, dt, false);
    });
    if (more || controllers.size) wake();
  }
  function drawView(v, t, dt, still) {
    const R = v.R;
    rest(R);
    if (!still) idle(v, t, dt);
    if (v.type === 'stage') {
      const a = v.act; if (!a) return false;
      const A = ACTS[a.name], tl = t - a.t0, p = Math.min(1, tl / A.dur);
      A.pose(R, p, tl, a);
      const [x, y] = A.place(p, a.g);
      R.root.position.set(x, y, 0); R.root.scale.setScalar(a.g.S);
      return paint(v, Math.round(a.g.w * dpr()), Math.round(a.g.h * dpr()));
    }
    if (v.act) {
      const a = v.act, A = ACTS[a.name], tl = t - a.t0, p = tl / A.dur;
      if (p >= 1) v.act = null;
      else if (A.stage) R.root.position.y = -3.6 * (ease(seg(p, A.dip[0], A.dip[1])) - ease(seg(p, A.dip[2], A.dip[3])));
      else A.pose(R, p, tl, a);
    }
    const size = v.canvas.clientWidth || v.canvas.parentNode && v.canvas.parentNode.clientWidth || 52;
    const ok = paint(v, Math.round(size * dpr()), Math.round(size * dpr()));
    if (ok && v.onPainted) { v.onPainted(); v.onPainted = null; }
    return ok;
  }

  // ---------- effects above the button (notes, z's, "boo!", sparkles) ----------
  function fx(g, text, x, y, bubble) {
    if (!g.fxBox) return;
    const s = document.createElement('span');
    s.className = bubble ? 'hcx3-fx hcx3-boo' : 'hcx3-fx';
    s.textContent = text; s.style.left = x + 'px'; s.style.bottom = y + 'px';
    g.fxBox.appendChild(s);
    setTimeout(() => { if (s.parentNode) s.parentNode.removeChild(s); }, 1700);
  }

  const CSS = [
    '.hcx-slot{position:relative;overflow:hidden}',
    '.hcx-slot>canvas.hcx3{position:absolute;inset:0;width:100%!important;height:100%!important;display:block;border-radius:50%}',
    '@media (max-width:480px){#hichroney-widget-button.pill-style .hcx-slot.hcx-slot{width:36px!important;height:36px!important}}',
    '.hcx3-layer{position:fixed;pointer-events:none}',
    '.hcx3-fx{position:absolute;transform:translate(-50%,0);font:700 17px/1 system-ui,-apple-system,sans-serif;color:#3b2a20;text-shadow:0 1px 0 #fff,0 0 3px #fff;animation:hcx3-up 1.6s ease-out forwards;white-space:nowrap}',
    '.hcx3-boo{font-size:14px;background:#fff;padding:5px 10px;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.18);text-shadow:none;animation:hcx3-pop 1.3s ease-out forwards}',
    '@keyframes hcx3-up{from{opacity:0;transform:translate(-50%,0) scale(.6)}20%{opacity:1}to{opacity:0;transform:translate(-50%,-60px) scale(1.15) rotate(12deg)}}',
    '@keyframes hcx3-pop{0%{opacity:0;transform:translate(-50%,8px) scale(.5)}15%{opacity:1;transform:translate(-50%,0) scale(1.08)}80%{opacity:1}to{opacity:0;transform:translate(-50%,-6px)}}',
    '#hichroney-widget-button.hcx-morph{transition:width .6s cubic-bezier(.34,1.56,.64,1)!important}',
    '#hichroney-widget-button.hcx-shrunk{width:68px!important}',
    '#hichroney-widget-button.hcx-morph .pill-input-container{transition:opacity .25s,max-width .5s,padding .5s}',
    '#hichroney-widget-button.hcx-shrunk .pill-input-container{opacity:0!important;max-width:0!important;padding:0!important;flex:0 0 0!important;overflow:hidden!important}',
  ].join('');
  function injectCss() {
    if (document.getElementById('hcx3-style')) return;
    const style = document.createElement('style');
    style.id = 'hcx3-style'; style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- the website chat button ----------
  const ACT_NAMES = Object.keys(ACTS).concat('regrow');
  const players = [];
  function mount(button, kind, motion) {
    if (!button || button.__hcx || !renderer()) return;
    button.__hcx = true;
    kind = kindOf(kind); soundKind = kind;
    injectCss();
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lively = !reduced && motion !== 'calm';
    soundOn = lively && motion !== 'quiet';
    if (soundOn) ['pointerdown', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, unlockAudio, { passive: true, capture: true }));

    const minis = new Set();
    const upgrade = () => {
      const slots = button.querySelectorAll('.hcx-slot:not([data-hcx])');
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        slot.setAttribute('data-hcx', '1');
        const canvas = document.createElement('canvas');
        canvas.className = 'hcx3'; canvas.setAttribute('aria-hidden', 'true');
        slot.appendChild(canvas);
        const v = makeView(canvas, kind, 'mini');
        v.still = reduced;
        v.onPainted = () => { slot.style.backgroundImage = 'none'; };
        minis.add(v); views.add(v);
      }
      minis.forEach((v) => { if (!v.canvas.isConnected) minis.delete(v); });
      wake();
    };
    upgrade();
    if (window.MutationObserver) new MutationObserver(upgrade).observe(button, { childList: true, subtree: true });
    if (!lively) return;

    const nudgeShowing = () => ['hichroney-proactive-nudge', 'hichroney-message-nudges'].some((id) => {
      const el = document.getElementById(id);
      if (!el) return false;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.height > 0;
    });
    const pillIdle = () => {
      const c = button.classList;
      return c.contains('pill-style') && !c.contains('pill--close') && !c.contains('pill-expanded') &&
        (c.contains('hcx-morph') || button.getBoundingClientRect().width > 150) && !nudgeShowing();
    };
    const containerZ = () => {
      for (let n = button; n && n !== document.body; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.position === 'fixed') { const z = parseInt(cs.zIndex, 10); return isNaN(z) ? 999999 : z; }
      }
      return 999999;
    };
    const visibleMini = () => { let out = null; minis.forEach((v) => { if (!out && v.canvas.isConnected && v.canvas.offsetWidth > 0) out = v; }); return out; };

    let cur = null, stage = null, layers = [];
    const clear = () => {
      layers.forEach((l) => { if (l.parentNode) l.parentNode.removeChild(l); }); layers = [];
      if (stage) { views.delete(stage); stage = null; }
      minis.forEach((v) => { v.act = null; });
      button.classList.remove('hcx-morph', 'hcx-shrunk');
      cur = null;
    };
    const layer = (g, z, tag) => {
      const el = document.createElement(tag);
      el.className = 'hcx3-layer'; el.setAttribute('aria-hidden', 'true');
      el.style.cssText = 'left:' + g.left + 'px;top:' + (g.bottom - g.h) + 'px;width:' + g.w + 'px;height:' + g.h + 'px;z-index:' + z;
      document.body.appendChild(el); layers.push(el); return el;
    };
    const run = (name) => {
      const mini = visibleMini(); if (!mini) return;
      const t = performance.now() / 1000;
      if (name === 'regrow') {
        cur = { name, t0: t, end: t + 2.6, fired: new Set(), cues: [[0, 'down'], [0.42, 'pop']], dur: 2.6 };
        button.classList.add('hcx-morph', 'hcx-shrunk');
        setTimeout(() => { if (cur && cur.name === 'regrow') { button.classList.remove('hcx-shrunk'); minis.forEach((v) => { v.act = { name: 'wave', t0: performance.now() / 1000 }; }); } }, 1000);
        wake(); return;
      }
      const A = ACTS[name], rect = button.getBoundingClientRect(), sr = mini.canvas.getBoundingClientRect();
      const k = Math.max(0.6, rect.height / 64), z = containerZ();
      const g = { k, S: 21 * k, top: rect.height, w: Math.round(rect.width + 40 * k), h: Math.round(270 * k), left: Math.round(rect.left - 20 * k), bottom: rect.bottom };
      g.cx = sr.left + sr.width / 2 - g.left; g.sx = rect.right - 34 * k - g.left;
      g.slotTop = rect.bottom - sr.top;
      g.fxBox = layer(g, z + 1, 'div');
      cur = { name, t0: t, end: t + A.dur, fired: new Set(), cues: A.cues, dur: A.dur, g, stage: !!A.stage };
      minis.forEach((v) => { v.act = { name, t0: t, g }; });
      if (A.stage) {
        const c = layer(g, z - 1, 'canvas');
        c.style.width = g.w + 'px'; c.style.height = g.h + 'px';
        stage = makeView(c, kind, 'stage');
        stage.cam.right = g.w; stage.cam.top = g.h; stage.cam.updateProjectionMatrix();
        stage.act = { name, t0: t, g, step: -1 };
        views.add(stage);
      }
      wake();
    };
    controllers.add({ step(t) {
      if (!cur) return;
      if (t >= cur.end || (cur.stage && !pillIdle())) { clear(); return; }
      const p = (t - cur.t0) / cur.dur;
      cur.cues.forEach((c, i) => {
        if (p >= c[0] && !cur.fired.has(i)) { cur.fired.add(i); if (typeof c[1] === 'string') sound(c[1]); else if (cur.g) c[1](cur.g); }
      });
    } });

    // Every 9–15 s at first, slowing down as the visit goes on (never more than every 40 s).
    let count = 0, last = '';
    const next = () => setTimeout(tick, Math.min((9000 + Math.random() * 6000) * Math.pow(1.35, Math.floor(count / 6)), 40000));
    const tick = () => {
      if (document.hidden || cur || !visibleMini()) return next();
      const pill = pillIdle();
      let pick;
      if (pill && count % 5 === 4) pick = 'regrow';
      else {
        const choices = Object.keys(ACTS).filter((a) => a !== last && (pill || !ACTS[a].stage));
        pick = choices[Math.floor(Math.random() * choices.length)];
      }
      last = pick; count += 1;
      run(pick); next();
    };
    setTimeout(tick, 3500 + Math.random() * 2000);
    players.push((name) => {
      const needsPill = name === 'regrow' || (ACTS[name] && ACTS[name].stage);
      if (ACT_NAMES.indexOf(name) >= 0 && !cur && (!needsPill || pillIdle())) run(name);
    });
  }
  /** Plays one activity now on every mounted chat button (e.g. play('walk')); ignored while one runs. */
  function play(name) { players.forEach((p) => p(name)); }

  /**
   * Shows a character in any canvas (the settings page previews): it idles and now and then
   * plays a short silent activity. Returns a function that stops it.
   */
  function attach(canvas, kind) {
    if (!canvas || !renderer()) return null;
    const v = makeView(canvas, kindOf(kind), 'preview');
    v.still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    views.add(v);
    let timer = 0;
    const later = () => {
      timer = setTimeout(() => {
        if (!views.has(v)) return;
        if (!document.hidden && !v.act) v.act = { name: MINI_ACTS[Math.floor(Math.random() * MINI_ACTS.length)], t0: performance.now() / 1000 };
        later();
      }, 6000 + Math.random() * 6000);
    };
    if (!v.still) later();
    wake();
    return () => { clearTimeout(timer); views.delete(v); };
  }

  /** A still picture of the character in its circle, as a PNG data URL (used to make the avatar pictures). */
  function still(kind, size) {
    const canvas = document.createElement('canvas');
    canvas.style.width = size + 'px';
    const v = makeView(canvas, kindOf(kind), 'preview');
    rest(v.R);
    return paint(v, size, size) ? canvas.toDataURL('image/png') : null;
  }

  window.HiChroneyCharacters = { mount, play, attach, still, kinds: Object.keys(COL), canDraw: () => !!renderer() };
}
