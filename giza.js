// جولة في أهرامات الجيزة — Giza Explorer (stage 1: plateau, three pyramids, the Sphinx, first-person walk)
// Units: 1 world unit = 1 metre. +X east, +Y up, -Z north. Origin = Khufu base centre, y=0 at its pavement.
import * as THREE from './lib/three.module.js';
import { mergeGeometries } from './lib/BufferGeometryUtils.js';
import { SPEEDS, STAMINA, staminaTick, canSprint, advancePhase, hipAngleFor, legCurve, armCurve } from './movement.js';
import { logicalBones, captureRest, flexAxes } from './rig.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { MeshoptDecoder } from './lib/meshopt_decoder.module.js';

const $ = (id) => document.getElementById(id);
const err = (m) => { const e = $('err'); e.textContent = (e.textContent + '\n' + m).slice(-800); console.error(m); };
window.addEventListener('error', (e) => err('ERR ' + e.message));

// ---------------------------------------------------------------- site data
// Sourced/rounded: base sides and surviving heights (see REFERENCES.md). Platform = local ground level.
const SITE = {
  khufu:    { name: 'هرم خوفو',   x: 0,    z: 0,   base: 230, h: 138.5, plat: 0,    courses: 100 },
  khafre:   { name: 'هرم خفرع',   x: -334, z: 354, base: 215, h: 136,   plat: 10,   courses: 96 },
  menkaure: { name: 'هرم منقرع',  x: -574, z: 739, base: 105, h: 62,    plat: 12.5, courses: 52 },
};
const SPHINX = { x: 330, z: 430, len: 73, h: 20 };

// ---------------------------------------------------------------- rng + noise
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20260725);
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const hash2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
function fbm(x, z, oct = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, z * f) * 2 - 1); f *= 2.03; a *= .5; } return s; }
const gauss = (dx, dz, r) => Math.exp(-(dx * dx + dz * dz) / (2 * r * r));

// ---------------------------------------------------------------- terrain height
function baseTerrain(x, z) {
  let h = 11 + fbm(x * 0.0013, z * 0.0013, 4) * 5.5 + fbm(z * 0.0019 + 31, x * 0.0019 - 17, 3) * 3.2 + fbm(x * 0.011, z * 0.011, 2) * 0.9;
  // تموجات رمل متوسطة الحجم تكسر خط الأفق المسطح
  h += (fbm(x * 0.0062 + 11, z * 0.0054 - 7, 3) - 0.5) * 4.6;
  // كدس رمل بعرض ٨٠-١٠٠ متر: بيكسر استواء المسافة المتوسطة
  h += (fbm(x * 0.0115 + 3, z * 0.0102 - 5, 2) - 0.5) * 3.8;
  h += (fbm(x * 0.0062 - 22, z * 0.0068 + 13, 2) - 0.5) * 4.2;
  // نتوءات صغيرة (٣٠ متر تقريبًا) عشان الأرض تحت رجل اللاعب تبقى مش مستوية
  h += (fbm(x * 0.033 - 9, z * 0.029 + 4, 2) - 0.5) * 1.1;
  h -= smoothstep(120, 620, x) * 44;                    // eastern escarpment down toward the valley
  h -= smoothstep(-160, -1500, x) * 9;                  // desert floor west
  h += 10 * gauss(x - SITE.khafre.x, z - SITE.khafre.z, 215);
  h += 12.5 * gauss(x - SITE.menkaure.x, z - SITE.menkaure.z, 185);
  h -= 9.5 * gauss(x - SPHINX.x, z - SPHINX.z, 72);     // Sphinx quarry hollow
  // western quarry faces: terraced cuts
  const q = fbm(x * 0.004 + 40, z * 0.004 - 20, 3);
  h += Math.max(0, q) * 6 * smoothstep(-40, -400, x) * (1 - smoothstep(-1100, -1500, x));
  return h;
}
function terrainH(x, z) {
  let h = baseTerrain(x, z);
  for (const k in SITE) {
    const p = SITE[k], d = Math.hypot(x - p.x, z - p.z), r = p.base * 0.62;
    const w = 1 - smoothstep(r, p.base * 1.5, d);
    if (w > 0) h = lerp(h, p.plat, w);
  }
  return h;
}

// ---------------------------------------------------------------- procedural textures
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function speckle(g, s, n, cols, rad) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    const x = rnd() * s, y = rnd() * s, r = rad * (0.35 + rnd());
    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  }
}
// draw a tile-safe element nine times so the texture wraps without seams
function wrapped(S, fn) { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) fn(dx, dy); }
function pyramidStoneTex() {
  const S = 512;
  return canvasTex(S, (g) => {
    g.fillStyle = '#c3b596'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 150; i++) {
      const x = rnd() * S, y = rnd() * S, r = 40 + rnd() * 170, light = rnd() > .5;
      wrapped(S, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, light ? 'rgba(214,202,176,.10)' : 'rgba(150,136,110,.09)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    for (let i = 0; i < 60; i++) {
      const x = rnd() * S, y = rnd() * S, w = 30 + rnd() * 90, h = 20 + rnd() * 70;
      g.fillStyle = 'rgba(' + (170 + rnd() * 40 | 0) + ',' + (158 + rnd() * 40 | 0) + ',' + (132 + rnd() * 36 | 0) + ',0.07)';
      wrapped(S, (dx, dy) => g.fillRect(x + dx, y + dy, w, h));
    }
  });
}

// one course of masonry per tile: each pyramid slab is exactly one course, so the
// horizontal joint is the geometry step itself and this tile carries the face.
function courseTex(color) {
  const S = 256;
  return canvasTex(S, (g) => {
    if (color) { g.fillStyle = '#c9bda0'; g.fillRect(0, 0, S, S); }
    else { g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); }
    let x = 0;
    while (x < S) {
      const w = 30 + rnd() * 84;
      if (color) {
        const v = 0.95 + rnd() * 0.10;
        g.fillStyle = 'rgb(' + Math.round(205 * v) + ',' + Math.round(193 * v) + ',' + Math.round(166 * v) + ')';
        g.fillRect(x + 1, 0, w - 2, S);
        const grd = g.createLinearGradient(0, 0, 0, S);
        grd.addColorStop(0, 'rgba(255,250,236,.12)');
        grd.addColorStop(0.45, 'rgba(0,0,0,0)');
        grd.addColorStop(1, 'rgba(255,250,236,.03)');
        g.fillStyle = grd; g.fillRect(x + 1, 0, w - 2, S);
      } else {
        g.fillStyle = '#8c8c8c'; g.fillRect(x + 1, 0, w - 2, S);
      }
      // the joint between two blocks: a real gap, with a lit lip on its far side
      if (color) {
        const jg = g.createLinearGradient(x - 2, 0, x + 4, 0);
        jg.addColorStop(0, 'rgba(110,98,76,0)');
        jg.addColorStop(0.45, 'rgba(110,98,76,.42)');
        jg.addColorStop(1, 'rgba(110,98,76,0)');
        g.fillStyle = jg; g.fillRect(x - 2, 0, 6, S);
      } else {
        g.fillStyle = 'rgba(44,44,44,.85)'; g.fillRect(x, 0, 2.2, S);
        g.fillStyle = 'rgba(170,170,170,.30)'; g.fillRect(x + 2.2, 0, 2.2, S);
      }
      x += w;
    }
    if (color) {
      // the shadow the course above throws down this face
      const sh = g.createLinearGradient(0, S * 0.45, 0, S);
      sh.addColorStop(0, 'rgba(48,40,28,0)');
      sh.addColorStop(1, 'rgba(48,40,28,.42)');
      g.fillStyle = sh; g.fillRect(0, S * 0.45, S, S * 0.55);
      for (let i = 0; i < 2600; i++) {
        const v = 150 + rnd() * 60 | 0;
        g.fillStyle = 'rgba(' + v + ',' + (v - 8) + ',' + (v - 26) + ',0.07)';
        g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3);
      }
    }
  });
}
function limestoneTex() {
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#c3b393'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 380; i++) {
      const x = rnd() * s, y = rnd() * s, r = 6 + rnd() * 24, warm = rnd() > .5;
      wrapped(s, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, warm ? 'rgba(206,190,158,.22)' : 'rgba(150,136,112,.18)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    speckle(g, s, 5200, ['rgba(96,86,68,.26)', 'rgba(232,222,198,.22)', 'rgba(140,124,96,.20)'], 1.1);
    // faint bedding lines
    g.strokeStyle = 'rgba(120,108,86,.13)'; g.lineWidth = 1.4;
    for (let y = 0; y < s; y += 34 + rnd() * 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y + (rnd() * 6 - 3)); g.stroke(); }
  });
}
function sphinxTex() {
  const S = 512;
  return canvasTex(S, (g) => {
    g.fillStyle = '#c2b294'; g.fillRect(0, 0, S, S);
    // horizontal beds, each a little different, with a hard line between them
    let y = 0;
    while (y < S) {
      const h = 16 + rnd() * 46;
      const v = 0.93 + rnd() * 0.14;
      g.fillStyle = 'rgb(' + Math.round(196 * v) + ',' + Math.round(182 * v) + ',' + Math.round(154 * v) + ')';
      g.fillRect(0, y, S, h);
      g.fillStyle = 'rgba(96,84,64,.28)'; g.fillRect(0, y + h - 1.6, S, 1.6);
      // erosion: the bed crumbles away in patches
      for (let i = 0; i < 26; i++) {
        g.fillStyle = 'rgba(' + (120 + rnd() * 60 | 0) + ',' + (108 + rnd() * 50 | 0) + ',' + (86 + rnd() * 40 | 0) + ',.10)';
        g.beginPath(); g.arc(rnd() * S, y + rnd() * h, 3 + rnd() * 16, 0, 6.283); g.fill();
      }
      y += h;
    }
    // deep vertical weathering channels
    for (let i = 0; i < 26; i++) {
      const x = rnd() * S;
      g.strokeStyle = 'rgba(92,80,60,.20)'; g.lineWidth = 1 + rnd() * 4;
      g.beginPath(); g.moveTo(x, 0);
      for (let yy = 0; yy <= S; yy += 32) g.lineTo(x + Math.sin(yy * 0.03 + i) * 4, yy);
      g.stroke();
    }
    speckle(g, S, 3000, ['rgba(90,78,58,.18)', 'rgba(232,220,196,.16)'], 1.2);
  });
}
function graniteTex() {
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#8d6a5c'; g.fillRect(0, 0, s, s);
    speckle(g, s, 4200, ['#6d4c42', '#a98476', '#c9a898', '#4a342d', '#e0c6b6'], 2.2);
    for (let i = 0; i < 120; i++) {
      const x = rnd() * s, y = rnd() * s, r = 8 + rnd() * 40;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(60,40,34,.20)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
  });
}
function sandTex() {
  return canvasTex(512, (g, s) => {
    g.fillStyle = '#bda67f'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * s, y = rnd() * s, r = 20 + rnd() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, rnd() > .5 ? 'rgba(205,186,150,.22)' : 'rgba(150,128,96,.20)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
    speckle(g, s, 4200, ['rgba(92,78,58,.34)', 'rgba(206,192,164,.20)', 'rgba(128,110,84,.26)'], 1.6);
  });
}


// open ground: fine grain and soft blotches, no straight lines anywhere, so the tiling
// never shows up as a grid the way the old coursed limestone did
function groundTex() {
  const S = 1024;
  return canvasTex(S, (g) => {
    g.fillStyle = '#dccfae'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * S, y = rnd() * S, r = 18 + rnd() * 90, warm = rnd() > .5;
      wrapped(S, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, warm ? 'rgba(228,214,180,.20)' : 'rgba(158,140,110,.17)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    for (let i = 0; i < 2400; i++) {
      const x = rnd() * S, y = rnd() * S, r = 2 + rnd() * 11, warm = rnd() > .5;
      wrapped(S, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, warm ? 'rgba(236,224,194,.24)' : 'rgba(150,132,102,.20)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    speckle(g, S, 26000, ['rgba(110,98,78,.16)', 'rgba(240,232,208,.16)', 'rgba(160,144,114,.13)'], .9);
  });
}

// close-up ground grain: pebbles and sand clumps, tiled small so the near field
// has something to look at instead of a smooth blur
function groundDetailTex() {
  const S = 512;
  return canvasTex(S, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 300; i++) {
      const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 26, dark = rnd() > .45;
      wrapped(S, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, dark ? 'rgba(120,108,86,.30)' : 'rgba(255,250,236,.34)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    for (let i = 0; i < 1400; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1.2 + rnd() * 3.4;
      g.fillStyle = rnd() > .5 ? 'rgba(96,84,66,.42)' : 'rgba(255,252,240,.40)';
      wrapped(S, (dx, dy) => { g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill(); });
    }
    speckle(g, S, 16000, ['rgba(104,92,72,.22)', 'rgba(255,255,255,.20)'], .8);
  }, 1, THREE.RepeatWrapping, THREE.RepeatWrapping);
}

// fire: a soft teardrop of light, white-hot core fading to orange, torn at the top so it
// does not read as a clean circle
// أثر قدم واحدة: بيضة مظلومة الحواف، بتتحط على الرمل كـ decal
function footPrintTex() {
  return canvasTex(128, (g, S) => {
    g.clearRect(0, 0, S, S);
    const cx = S / 2, cy = S / 2;
    const grd = g.createRadialGradient(cx, cy + 6, 4, cx, cy + 6, 34);
    grd.addColorStop(0, 'rgba(58,44,28,.85)');
    grd.addColorStop(0.62, 'rgba(58,44,28,.45)');
    grd.addColorStop(1, 'rgba(58,44,28,0)');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(cx, cy + 8, 26, 40, 0, 0, 6.283); g.fill();
    const g2 = g.createRadialGradient(cx, cy - 34, 2, cx, cy - 34, 20);
    g2.addColorStop(0, 'rgba(58,44,28,.7)');
    g2.addColorStop(1, 'rgba(58,44,28,0)');
    g.fillStyle = g2;
    g.beginPath(); g.ellipse(cx, cy - 34, 16, 14, 0, 0, 6.283); g.fill();
  });
}

// مسار أقدام على الرمل من الباب للبرا: بيتحط على الأرض المرسومة نفسها
function layFootprints() {
  const tex = footPrintTex();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9, alphaTest: 0.01, color: 0xffffff, blending: THREE.NormalBlending });
  const geo = new THREE.PlaneGeometry(0.5, 0.74);
  const N = 46;
  const path = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = 6 + Math.sin(t * 2.4) * 9 + t * 26;
    const z = -119 - t * 74 + Math.sin(t * 3.1) * 5;
    path.push([x, z]);
  }
  for (let i = 0; i < N; i++) {
    const [x0, z0] = path[i], [x1, z1] = path[i + 1];
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz);
    for (const side of [-1, 1]) {
      const px = x0 - dz / len * 0.17 * side, pz = z0 + dx / len * 0.17 * side;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, gridY(px, pz) + 0.02, pz);
      m.rotation.set(-Math.PI / 2, 0, -yaw + (side > 0 ? 0.06 : -0.06));
      m.renderOrder = 2;
      scene.add(m);
    }
  }
}

function fireTex() {
  const S = 128;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S * .5, S * .64, 2, S * .5, S * .58, S * .46);
  grd.addColorStop(0, 'rgba(255,255,238,0.98)');
  grd.addColorStop(.18, 'rgba(255,241,176,0.92)');
  grd.addColorStop(.42, 'rgba(255,182,72,0.60)');
  grd.addColorStop(.72, 'rgba(238,92,22,0.24)');
  grd.addColorStop(1, 'rgba(120,30,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 30; i++) {
    const x = rnd() * S, y = rnd() * S * .55, r = 4 + rnd() * 24;
    const gg = g.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, 'rgba(0,0,0,' + (.22 + rnd() * .5).toFixed(2) + ')');
    gg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gg; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function sparkTex() {
  const S = 32;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(255,246,214,1)');
  grd.addColorStop(.35, 'rgba(255,176,74,.8)');
  grd.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function jointBumpTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
  const rows = 4, rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    g.fillStyle = 'rgba(10,10,10,.95)'; g.fillRect(0, y + rh - 7, 512, 7);
    let x = (r % 2) * 40;
    while (x < 512) {
      const w = 48 + rnd() * 90;
      g.fillStyle = 'rgba(14,14,14,' + (0.75 + rnd() * 0.25).toFixed(2) + ')';
      g.fillRect(x, y, 6, rh - 7);
      x += w;
    }
  }
  for (let i = 0; i < 1400; i++) {
    const v = 110 + rnd() * 40 | 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.05)';
    g.fillRect(rnd() * 512, rnd() * 512, 2 + rnd() * 7, 2 + rnd() * 7);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}


// coursed masonry: the same 4-course tile as the joint bump, each block its own stone tone
function masonryTex() {
  const S = 512, rows = 4, rh = S / rows;
  return canvasTex(S, (g) => {
    g.fillStyle = '#7f7358'; g.fillRect(0, 0, S, S);
    for (let r = 0; r < rows; r++) {
      let x = -(r % 2) * 60;
      while (x < S) {
        const w = 78 + rnd() * 90;
        const v = 0.80 + rnd() * 0.30;
        const rr = Math.round(198 * v), gg = Math.round(184 * v), bb = Math.round(158 * v);
        g.fillStyle = 'rgb(' + rr + ',' + gg + ',' + bb + ')';
        g.fillRect(x + 2, r * rh + 2, w - 4, rh - 4);
        // worn, chipped edge on some blocks
        if (rnd() > 0.55) {
          g.fillStyle = 'rgba(96,86,66,.14)';
          g.beginPath(); g.arc(x + 3 + rnd() * w, r * rh + 3 + rnd() * rh, 4 + rnd() * 10, 0, 6.283); g.fill();
        }
        x += w;
      }
    }
    for (let i = 0; i < 2000; i++) {
      const v = 120 + rnd() * 90 | 0;
      g.fillStyle = 'rgba(' + v + ',' + (v - 8) + ',' + (v - 26) + ',0.12)';
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 4, 1 + rnd() * 4);
    }
  });
}


function pavementTex(withColor) {
  const S = 1024;
  return canvasTex(S, (g) => {
    if (withColor) { g.fillStyle = '#b6a98d'; g.fillRect(0, 0, S, S); }
    else { g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); }
    // broad mineral mottling
    for (let i = 0; i < 260; i++) {
      const x = rnd() * S, y = rnd() * S, r = 30 + rnd() * 150, light = rnd() > .5;
      wrapped(S, (dx, dy) => {
        const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grd.addColorStop(0, withColor ? (light ? 'rgba(214,203,178,.16)' : 'rgba(132,120,96,.15)') : (light ? 'rgba(150,150,150,.35)' : 'rgba(105,105,105,.35)'));
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x + dx, y + dy, r, 0, 6.283); g.fill();
      });
    }
    // bedding fractures in the limestone: straight seams along the layers, low contrast
    for (let i = 0; i < 30; i++) {
      const y0 = rnd() * S, slope = (rnd() - .5) * 0.05;
      g.strokeStyle = withColor ? 'rgba(96,86,66,.16)' : 'rgba(74,74,74,.30)';
      g.lineWidth = 0.8 + rnd() * 1.3;
      for (const dy of [-S, 0, S]) {
        g.beginPath(); g.moveTo(0, y0 + dy); g.lineTo(S, y0 + dy + S * slope); g.stroke();
      }
    }
    // gravel and chips
    const cols = withColor ? ['rgba(92,80,60,.35)', 'rgba(226,216,192,.28)', 'rgba(150,136,110,.30)', 'rgba(70,62,48,.30)']
      : ['rgba(60,60,60,.4)', 'rgba(170,170,170,.4)', 'rgba(120,120,120,.4)'];
    for (let i = 0; i < 7000; i++) {
      g.fillStyle = cols[(rnd() * cols.length) | 0];
      const r = 0.7 + rnd() * 2.4;
      g.beginPath(); g.arc(rnd() * S, rnd() * S, r, 0, 6.283); g.fill();
    }
  });
}

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0x5d6178);
scene.fog = new THREE.FogExp2(0x5b6377, 0.00052);
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, 0.1, 6000);

// ---------------------------------------------------------------- sky
const MOON_DIR = new THREE.Vector3(-0.52, 0.74, 0.72).normalize();  // west-south-west, high enough that the player's shadow is a body, not a smear
const SUN_DIR = new THREE.Vector3(-0.93, 0.09, 0.36).normalize();    // just set, west
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: {
    top: { value: new THREE.Color(0x141f3d) }, mid: { value: new THREE.Color(0x40507a) },
    hor: { value: new THREE.Color(0xa2948a) }, glow: { value: new THREE.Color(0xe0a06a) },
    sunDir: { value: SUN_DIR }, moonDir: { value: MOON_DIR },
  },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    varying vec3 vD; uniform vec3 top, mid, hor, glow, sunDir, moonDir;
    void main(){
      float y = clamp(vD.y, -1.0, 1.0);
      vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, y));
      c = mix(c, top, smoothstep(0.18, 0.75, y));
      float s = max(dot(normalize(vD), sunDir), 0.0);
      c += glow * pow(s, 5.0) * 0.30;                       // afterglow where the sun went down
      c += glow * pow(s, 120.0) * 0.30;
      float m = max(dot(normalize(vD), moonDir), 0.0);
      c += vec3(0.55,0.62,0.80) * pow(m, 260.0) * 0.55;     // moon halo
      c = mix(c, vec3(0.02,0.03,0.05), smoothstep(0.0, -0.12, y));
      gl_FragColor = vec4(c, 1.0);
    }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 20), skyMat));

// stars
{
  const N = 1400, pos = new Float32Array(N * 3), sz = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = rnd() * Math.PI * 2, v = Math.acos(1 - rnd() * 0.92);
    const r = 3600;
    pos[i * 3] = r * Math.sin(v) * Math.cos(u); pos[i * 3 + 1] = r * Math.cos(v); pos[i * 3 + 2] = r * Math.sin(v) * Math.sin(u);
    sz[i] = 1.2 + rnd() * 2.6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('asize', new THREE.BufferAttribute(sz, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { t: { value: 0 } },
    vertexShader: `attribute float asize; varying float vS; void main(){ vS = asize; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = asize*1.6; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vS; void main(){ vec2 d = gl_PointCoord-0.5; float a = smoothstep(0.5,0.0,length(d)); gl_FragColor = vec4(vec3(0.85,0.90,1.0), a*0.75); }`,
  });
  scene.add(new THREE.Points(g, m));
}
// moon disc
{
  const moon = new THREE.Mesh(new THREE.SphereGeometry(46, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8eeff, fog: false }));
  moon.position.copy(MOON_DIR).multiplyScalar(3200); scene.add(moon);
}

// ---------------------------------------------------------------- lights
const moon = new THREE.DirectionalLight(0xe2e8f4, 2.5);
moon.position.copy(MOON_DIR).multiplyScalar(600);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.near = 1; moon.shadow.camera.far = 1400;
moon.shadow.camera.left = -48; moon.shadow.camera.right = 48;
moon.shadow.camera.top = 48; moon.shadow.camera.bottom = -48;
moon.shadow.bias = -0.0003; moon.shadow.normalBias = 0.22;
moon.shadow.camera.updateProjectionMatrix();
scene.add(moon); scene.add(moon.target);

const sunset = new THREE.DirectionalLight(0xffd2a6, 0.30);
sunset.position.copy(SUN_DIR).multiplyScalar(600);
scene.add(sunset);

scene.add(new THREE.HemisphereLight(0x3f5480, 0x8a6f4e, 0.95));
scene.add(new THREE.AmbientLight(0x3f3d42, 0.56));
const fill = new THREE.DirectionalLight(0xa8b6d6, 0.62);
fill.position.set(0.72, 0.30, -0.42).multiplyScalar(600);
scene.add(fill);

// ---------------------------------------------------------------- materials
const texLime = limestoneTex(); texLime.repeat.set(1, 1);
// photographed masonry, used straight off the monument (see CREDITS.md)
const loader = new THREE.TextureLoader();
function photoTex(url, repeat) {
  const t = loader.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat, repeat);
  return t;
}
const texPyrPhoto = photoTex('./assets/giza/pyramid-face.jpg');
const texSphPhoto = photoTex('./assets/giza/sphinx-side.jpg');
texSphPhoto.wrapS = texSphPhoto.wrapT = THREE.ClampToEdgeWrapping;
const texPyr = courseTex(true);
const texPyrBump = courseTex(false);
const texGran = graniteTex();
const texSphinx = sphinxTex();
const texSand = sandTex(); texSand.repeat.set(120, 120);
const texGround = groundTex(); texGround.repeat.set(42, 42);
const texPave = pavementTex(true); texPave.repeat.set(26, 26);
const texPaveBump = pavementTex(false); texPaveBump.repeat.set(26, 26);
const texPaveFine = limestoneTex(); texPaveFine.repeat.set(90, 90);
const texGroundBump = canvasTex(256, (g, sz) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, sz, sz);
  for (let i = 0; i < 2600; i++) {
    const v = 96 + rnd() * 64 | 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.5)';
    const r = 1 + rnd() * 5;
    g.beginPath(); g.arc(rnd() * sz, rnd() * sz, r, 0, 6.283); g.fill();
  }
}, 1);
texGroundBump.repeat.set(480, 480);

const texJoint = jointBumpTex();
const texMasonry = masonryTex();
const matLime = new THREE.MeshStandardMaterial({ map: texPyr, color: 0xeee1c4, roughness: 0.95, metalness: 0, vertexColors: true, bumpMap: texPyrBump, bumpScale: 0.35 });
const matCasing = new THREE.MeshStandardMaterial({ map: texPyr, color: 0xfdf7e8, roughness: 0.6, metalness: 0, bumpMap: texPyrBump, bumpScale: 0.12 });
const matGranite = new THREE.MeshStandardMaterial({ map: texGran, color: 0xb08a7a, roughness: 0.82, metalness: 0 });
const matDark = new THREE.MeshStandardMaterial({ color: 0x201a14, roughness: 1 });
const matEntrance = new THREE.MeshStandardMaterial({ color: 0x1a1510, roughness: 1 });
const matCut = new THREE.MeshStandardMaterial({ color: 0x3a3025, roughness: 1 });
const matSphinx = new THREE.MeshStandardMaterial({ map: texSphinx, color: 0xd5c7a4, roughness: 0.98, bumpMap: texJoint, bumpScale: 0.35, side: THREE.DoubleSide, flatShading: true });
const matApron = new THREE.MeshStandardMaterial({ map: texLime, color: 0xa89b80, roughness: 1 });

// ---------------------------------------------------------------- terrain
let terrainMesh = null;
function buildTerrain() {
  const W = 3000, SEG = 360, cx = -100, cz = 370;
  const geo = new THREE.PlaneGeometry(W, W, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3);
  const cSand = new THREE.Color(0xd6bd90), cRock = new THREE.Color(0xc2ab86), cPale = new THREE.Color(0xddcaa6);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setX(i, x); pos.setZ(i, z);
    const y = terrainH(x, z); pos.setY(i, y);
    const hx = terrainH(x + 6, z) - terrainH(x - 6, z), hz = terrainH(x, z + 6) - terrainH(x, z - 6);
    const slope = Math.min(1, Math.hypot(hx, hz) / 14);
    // exposed limestone dominates; sand gathers in hollows and along the low ground
    const rockN = vnoise(x * 0.013, z * 0.013) * 0.6 + vnoise(x * 0.05, z * 0.05) * 0.4;
    const sandN = vnoise(x * 0.004 + 60, z * 0.004 - 30);
    const rockAmt = Math.min(1, Math.max(0, 0.16 + (rockN - 0.35) * 1.7 - sandN * 0.55 + slope * 0.6));
    const c = cSand.clone().lerp(cRock, rockAmt).lerp(cPale, (1 - slope) * 0.35 * vnoise(x * 0.007, z * 0.007));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ map: texGround, bumpMap: texGroundBump, bumpScale: 0.10, vertexColors: true, roughness: 0.88, metalness: 0 });
  // تفاصيل قريبة من اللاعب: حصى وحبيبات رمل بمقياس ٣٥ سم، بتختفي مع المسافة
  // عشان الأرض ما تبقاش بلان واحد أملس تحت رجله
  const detailTex = groundDetailTex();
  groundMat.onBeforeCompile = (sh) => {
    sh.uniforms.detailMap = { value: detailTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nvarying vec3 vWPos;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec3 d1 = texture2D(detailMap, vWPos.xz * 0.30).rgb;
        vec3 d2 = texture2D(detailMap, vWPos.xz * 0.074 + 0.37).rgb;
        float far = length(vViewPosition);
        float near = 1.0 - smoothstep(7.0, 42.0, far);
        float mid = 1.0 - smoothstep(26.0, 88.0, far);
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(1.0), d1 * 1.42, 0.60), near);
        diffuseColor.rgb *= mix(vec3(1.0), d2 * 1.18, mid * 0.16);
      }`);
  };
  const mesh = new THREE.Mesh(geo, groundMat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  terrainMesh = mesh;
  layFootprints();
  // ظل تلامس ناعم تحت الرجل: الظل الحقيقي طويل لأن القمر واطي،
  // البقعة دي بتخلي الجسم يبان واقف على الأرض
  {
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(S / 2, S / 2, 3, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(18,12,7,0.50)');
    grd.addColorStop(0.55, 'rgba(18,12,7,0.26)');
    grd.addColorStop(1, 'rgba(18,12,7,0)');
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    window.__contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.5 }));
    window.__contactShadow.rotation.x = -Math.PI / 2;
    window.__contactShadow.renderOrder = 3;
    scene.add(window.__contactShadow);
  }
}
// the rendered ground is a 8.3 m grid, so terrainH() and the surface you actually see can
// differ by tens of centimetres. Anything that lies flat on the ground is placed with a
// raycast against the real mesh instead of the height function.
// the terrain mesh is a regular grid over a 3000 m square, so the surface actually drawn
// between vertices is the bilinear interpolation of terrainH() at the grid corners. Props
// lying flat on the sand need that, not the analytic function.
const TERRAIN_GRID = { x0: -100 - 1500, z0: 370 - 1500, step: 3000 / 360, seg: 360 };
function gridY(x, z) {
  const G = TERRAIN_GRID;
  const fx = (x - G.x0) / G.step, fz = (z - G.z0) / G.step;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= G.seg || j >= G.seg) return terrainH(x, z);
  const tx = fx - i, tz = fz - j;
  const x0 = G.x0 + i * G.step, z0 = G.z0 + j * G.step, x1 = x0 + G.step, z1 = z0 + G.step;
  const h00 = terrainH(x0, z0), h10 = terrainH(x1, z0), h01 = terrainH(x0, z1), h11 = terrainH(x1, z1);
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}
const _downRay = new THREE.Raycaster();
const _downDir = new THREE.Vector3(0, -1, 0);
function groundY(x, z) {
  if (!terrainMesh) return terrainH(x, z);
  _downRay.set(new THREE.Vector3(x, terrainH(x, z) + 80, z), _downDir);
  _downRay.far = 200;
  const hit = _downRay.intersectObject(terrainMesh, false);
  return hit.length ? hit[0].point.y : terrainH(x, z);
}

// ---------------------------------------------------------------- pyramids
// one face of a pyramid, textured straight from the photograph of the same face: the
// apex, the left base corner and the near base corner of the photo are pinned to the
// apex and base corners of the geometry, so the real courses land in the right places
// the masonry is a seamless tile cut out of the middle of Khufu's own face (Kheops-Pyramid.jpg,
// see CREDITS.md): 30 real courses, mirrored so it wraps, repeated so one course is ~1.5 m
const PYR_TILE_U = 4.381, PYR_TILE_V = 6.178;
function pyrUV(s, t) { return [s * PYR_TILE_U, (1 - t) * PYR_TILE_V]; }
function courseGeo(wBot, wTop, ch, t0, t1) {
  // each face is a grid, not one quad: a single quad across a 230 m face makes the photo
  // smear along the base, because UVs interpolate linearly inside a triangle
  const pos = [], uv = [], idx = [];
  const hb = wBot * 0.5, ht = wTop * 0.5, NX = 24, NY = 32;
  for (let f = 0; f < 4; f++) {
    const rot = (x, z) => { for (let k = 0; k < f; k++) { const t = x; x = -z; z = t; } return [x, z]; };
    const a = rot(hb, hb), b = rot(hb, -hb), c = rot(ht, -ht), d = rot(ht, ht);
    const base = pos.length / 3;
    for (let j = 0; j <= NY; j++) {
      const t = j / NY;
      const b0 = [a[0] + (b[0] - a[0]) * 0, a[1] + (b[1] - a[1]) * 0];
      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const bx = a[0] + (b[0] - a[0]) * u, bz = a[1] + (b[1] - a[1]) * u;
        const tx = d[0] + (c[0] - d[0]) * u, tz = d[1] + (c[1] - d[1]) * u;
        pos.push(bx + (tx - bx) * t, ch * t, bz + (tz - bz) * t);
        const q = pyrUV(u, t0 + (t1 - t0) * t);
        uv.push(q[0], q[1]);
      }
    }
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k = base + j * (NX + 1) + i;
        idx.push(k, k + 1, k + NX + 2, k, k + NX + 2, k + NX + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// the moon rakes one corner, so the faces of a pyramid are never the same tone. The fill
// light in the scene is soft enough that the difference washes out at a few hundred metres,
// so the same falloff is baked into the geometry: faces turned to the moon keep their tone,
// faces turned away sit a step darker, and the corner between them reads as a real edge.
function bakeFaceTone(geo, away = 0.86, gain = 0.22) {
  const n = geo.attributes.normal, cnt = n.count, col = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) {
    const d = n.getX(i) * MOON_DIR.x + n.getY(i) * MOON_DIR.y + n.getZ(i) * MOON_DIR.z;
    const k = away + gain * Math.max(0, d);
    col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function pyramidGeoms(p) {
  const topW = p === SITE.khufu ? 10 : 6;
  return [courseGeo(p.base, topW, p.h, 0, 1)];
}
function addPyramid(p) {
  const g = new THREE.Group(); g.position.set(p.x, p.plat, p.z);

  const geoms = pyramidGeoms(p);
  const mat = new THREE.MeshStandardMaterial({
    map: texPyrPhoto, color: 0xf6e6c6, roughness: 0.96, metalness: 0,
    bumpMap: texPyrPhoto, bumpScale: 0.22, side: THREE.DoubleSide, vertexColors: true,
  });
  const merged = mergeGeometries(geoms);
  bakeFaceTone(merged);
  const m = new THREE.Mesh(merged, mat);
  m.castShadow = true; m.receiveShadow = true; g.add(m);
  const capW = p === SITE.khufu ? 10 : 6;
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(capW * 1.04, capW * 1.04),
    new THREE.MeshStandardMaterial({ color: 0x9a8b70, roughness: 1, side: THREE.DoubleSide }));
  cap.rotation.x = -Math.PI / 2; cap.position.y = p.h - 0.08; g.add(cap);
  // Khafre still carries its pale casing round the summit
  if (p === SITE.khafre) {
    const y0 = p.h * 0.66, w = p.base * (1 - y0 / p.h);
    const cg = courseGeo(w + 1.2, 5, p.h - y0, y0 / p.h, 1);
    cg.translate(0, y0, 0);
    const cm = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.6, metalness: 0, side: THREE.DoubleSide }));
    cm.castShadow = true; g.add(cm);
  }
  // Menkaure keeps its rough granite courses low on the faces
  if (p === SITE.menkaure) {
    const gg = courseGeo(p.base + 0.6, p.base * 0.86, p.h * 0.22, 0, 0.22);
    const gm = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: 0x9d7f6d, roughness: 0.9, side: THREE.DoubleSide }));
    gm.castShadow = true; g.add(gm);
  }
  // north face openings: dark patches lying flat on the slope, nothing pokes out of the face
  const facePatch = (w, h, x, y, tone) => {
    const slope = Math.atan((p.base / 2) / p.h);
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshStandardMaterial({ color: tone, roughness: 1 }));
    q.rotation.set(slope, Math.PI, 0);
    q.position.set(x, y, -p.base * 0.5 * (1 - y / p.h) + 0.09);
    g.add(q);
  };
  if (p === SITE.khufu) { facePatch(1.7, 1.9, -6.5, 17.4, 0x120e0a); facePatch(2.2, 2.2, 2.5, 10.4, 0x120e0a); }
  if (p === SITE.menkaure) { facePatch(15, 13, -4, 13, 0x1d1712); facePatch(1.6, 1.8, 2, 4.6, 0x120e0a); }
  scene.add(g);
  p.group = g;
  // collision footprint
  p.col = { hw: p.base / 2, h: p.h };
}

// ---------------------------------------------------------------- the Sphinx
// Built from a real side photograph (Wikimedia Commons, see CREDITS.md): the outline of
// the animal is traced off the photo, lofted into a body with real width, and the photo
// itself is projected back onto it. The profile is therefore the monument's own.
const SPH_IMG = { w: 960, h: 717, baseY: 505, scaleY: 15.6, x0: 210, x1: 800, worldLen: 73, worldX: 36.5 };
function sphWorldX(px) { return SPH_IMG.worldX - (px - SPH_IMG.x0) * SPH_IMG.worldLen / (SPH_IMG.x1 - SPH_IMG.x0); }
function sphWorldY(py) { return (SPH_IMG.baseY - py) / SPH_IMG.scaleY; }
function sphU(px) { return px / SPH_IMG.w; }
function sphV(y) { return 1 - (SPH_IMG.baseY - y * SPH_IMG.scaleY) / SPH_IMG.h; }

// silhouette traced off the photograph, in photo pixels
const SPH_BODY = [[212,505],[212,458],[220,428],[232,402],[246,380],[262,364],[285,351],[315,342],[360,337],[420,335],[490,336],[560,338],[630,342],[690,347],[735,355],[768,370],[790,392],[800,420],[803,458],[803,505]];
const SPH_HEAD = [[248,340],[246,305],[247,275],[250,250],[256,230],[265,212],[277,200],[292,194],[308,194],[322,199],[334,210],[344,226],[351,248],[355,275],[358,305],[360,340]];

// extrude the traced silhouette along z: the flanks carry the photograph, the rim is the
// same stone seen edge-on, so the profile is exactly the monument's
function reliefMesh(points, halfW, inset, segs) {
  const pos = [], uv = [], idx = [];
  const rings = [];
  // rings from the back face to the front face: inset, full, full, inset
  const zs = [-halfW, -halfW * 0.86, halfW * 0.86, halfW];
  const scales = [0.93, 1.0, 1.0, 0.93];
  const cx = 0, cy = 9.5;
  for (let r = 0; r < zs.length; r++) {
    const ring = [];
    for (const [x, y] of points) {
      const sx = cx + (x - cx) * scales[r], sy = cy + (y - cy) * scales[r];
      ring.push([sx, sy, zs[r]]);
    }
    rings.push(ring);
  }
  const n = points.length;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = rings[r][i], b = rings[r][j], c = rings[r + 1][j], d = rings[r + 1][i];
      const base = pos.length / 3;
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      for (const q of [a, b, c, d]) {
        const px = SPH_IMG.x0 + (SPH_IMG.worldX - q[0]) / SPH_IMG.worldLen * (SPH_IMG.x1 - SPH_IMG.x0);
        const py = SPH_IMG.baseY - q[1] * SPH_IMG.scaleY;
        uv.push(px / SPH_IMG.w, 1 - py / SPH_IMG.h);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  // cap the two flank faces with a fan round their centroid
  for (const r of [1, 2]) {
    const ring = rings[r];
    let cxs = 0, cys = 0;
    for (const q of ring) { cxs += q[0]; cys += q[1]; }
    cxs /= n; cys /= n;
    const cBase = pos.length / 3;
    pos.push(cxs, cys, ring[0][2]);
    const px0 = SPH_IMG.x0 + (SPH_IMG.worldX - cxs) / SPH_IMG.worldLen * (SPH_IMG.x1 - SPH_IMG.x0);
    const py0 = SPH_IMG.baseY - cys * SPH_IMG.scaleY;
    uv.push(px0 / SPH_IMG.w, 1 - py0 / SPH_IMG.h);
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const base = pos.length / 3;
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      for (const q of [a, b]) {
        const px = SPH_IMG.x0 + (SPH_IMG.worldX - q[0]) / SPH_IMG.worldLen * (SPH_IMG.x1 - SPH_IMG.x0);
        const py = SPH_IMG.baseY - q[1] * SPH_IMG.scaleY;
        uv.push(px / SPH_IMG.w, 1 - py / SPH_IMG.h);
      }
      if (r === 1) idx.push(cBase, base, base + 1);
      else idx.push(cBase, base + 1, base);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function weather(g, amt) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = vnoise(x * 0.55 + 11, z * 0.55 + y * 0.42) - 0.5;
    p.setXYZ(i, x + n * 0.35 * amt, y + n * 0.25 * amt, z + n * 0.45 * amt);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

function buildSphinx() {
  const g = new THREE.Group();
  const y = terrainH(SPHINX.x, SPHINX.z);
  g.position.set(SPHINX.x, y, SPHINX.z);
  // light weathered limestone, not the photograph: the stone has to read as one mass
  const stone = texLime.clone(); stone.needsUpdate = true; stone.repeat.set(7, 5);
  const mat = new THREE.MeshStandardMaterial({
    map: stone, color: 0xdccdaa, roughness: 1, metalness: 0,
    bumpMap: stone, bumpScale: 0.30, side: THREE.DoubleSide,
  });

  // the bedrock plinth the sculpture is cut from
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(84, 2.4, 23),
    new THREE.MeshStandardMaterial({ map: texLime, color: 0x9a8c70, roughness: 1, bumpMap: texJoint, bumpScale: 0.3 }));
  plinth.position.set(0, -0.7, 0); plinth.receiveShadow = true; g.add(plinth);

  // the animal: the traced outline, closed along the ground line, extruded
  const top = SPH_BODY.map(([px, py]) => [sphWorldX(px), Math.max(0.6, sphWorldY(py + 4))]).sort((a, b) => a[0] - b[0]);
  const pts = top.slice();
  pts.push([top[top.length - 1][0], 0.4], [top[0][0], 0.4]);
  g.add(new THREE.Mesh(reliefMesh(pts, 5.0, 0.96, 24), mat));

  // the head stands proud of the body line
  const head = SPH_HEAD.map(([px, py]) => [sphWorldX(px), Math.max(0.6, sphWorldY(py + 3))]).sort((a, b) => a[0] - b[0]);
  const hp = head.slice();
  hp.push([head[head.length - 1][0], 9.4], [head[0][0], 9.4]);
  g.add(new THREE.Mesh(reliefMesh(hp, 3.0, 0.96, 20), mat));

  // enclosure walls cut into the bedrock
  const wallMat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xc0b193, roughness: 1, bumpMap: texJoint, bumpScale: 0.3 });
  const ring = [[0, 38, 108, 3.4, 3.2], [0, -38, 108, 3.4, 3.2], [-54, 0, 3.4, 76, 3.2]];
  for (const [wx, wz, sx, sz, hh] of ring) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(sx, hh, sz), wallMat);
    w.position.set(wx, hh / 2 - 2.6, wz); w.castShadow = w.receiveShadow = true; g.add(w);
  }
  scene.add(g);
  SPHINX.group = g;
}

// ---------------------------------------------------------------- build the world
buildTerrain();
for (const k in SITE) addPyramid(SITE[k]);
buildSphinx();


// ---------------------------------------------------------------- ground detail: boulders, rubble, a worn track
function rockGeo(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    const k = 0.70 + 0.60 * vnoise(x * 2.1 + seed, z * 2.3 - seed);
    a.setXYZ(i, x * k, y * k * 0.62, z * k);
  }
  g.computeVertexNormals(); return g;
}
function scatterRocks() {
  const geo = rockGeo(3.7);
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xcfc2a6, roughness: 1 });
  const N = 820, inst = new THREE.InstancedMesh(geo, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const centres = [[-1200, 220, 150], [-1255, 150, 90], [-150, -140, 150], [120, -60, 170], [-330, 200, 150], [-560, 600, 140], [-700, 380, 200], [-170, -170, 90], [-95, -205, 70], [-215, -60, 80]];
  for (let i = 0; i < N; i++) {
    const c = centres[(rnd() * centres.length) | 0];
    const ang = rnd() * 6.283, r = Math.pow(rnd(), 0.6) * c[2];
    const x = c[0] + Math.cos(ang) * r, z = c[1] + Math.sin(ang) * r;
    // near the gate and the north face the player walks: pebbles and small stones only,
    // boulders stay out at the plateau's edges so nothing reads as a slab at his feet
    const nearWalk = Math.hypot(x, z + 120) < 85;
    const s = nearWalk ? 0.17 + Math.pow(rnd(), 2.2) * 0.42 : 0.22 + Math.pow(rnd(), 2.6) * 1.5;
    pos.set(x, gridY(x, z) - s * 0.18, z);
    q.setFromEuler(new THREE.Euler(rnd() * 0.4, rnd() * 6.28, rnd() * 0.4));
    sc.set(s * (0.85 + rnd() * 0.6), s * (0.62 + rnd() * 0.45), s * (0.85 + rnd() * 0.6));
    m.compose(pos, q, sc); inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);
}
function wornTrack() {
  const pts = [];
  for (let t = 0; t <= 1.0001; t += 0.02) {
    const x = lerp(-1290, -250, t) + Math.sin(t * 6) * 26;
    const z = lerp(250, 70, t) + Math.cos(t * 5) * 30;
    pts.push([x, z]);
  }
  const verts = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i], w = 3.4 + Math.sin(i * 0.7) * 1.2, h = terrainH(x, z) + 0.10;
    verts.push(x - w, h, z, x + w, h, z);
    if (i < pts.length - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb8a884, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.receiveShadow = true; scene.add(m);
}
// حصى صغير فعلي حوالين اللاعب وعلى مسار الباب: حجر بيتحرك ظله، مش نقط في التكستشر
function scatterPebbles() {
  const geo = rockGeo(2.3);
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xd2c5a6, roughness: 1 });
  const N = 420, inst = new THREE.InstancedMesh(geo, mat, N);
  inst.castShadow = true; inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const t = rnd();
    const px = 6 + Math.sin(t * 2.4) * 9 + t * 26 + (rnd() - 0.5) * 40;
    const pz = -119 - t * 74 + Math.sin(t * 3.1) * 5 + (rnd() - 0.5) * 40;
    const s = 0.06 + Math.pow(rnd(), 2.4) * 0.2;
    pos.set(px, gridY(px, pz) - s * 0.35, pz);
    q.setFromEuler(new THREE.Euler(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5));
    sc.set(s * (0.9 + rnd() * 0.7), s * (0.45 + rnd() * 0.4), s * (0.9 + rnd() * 0.7));
    m.compose(pos, q, sc); inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true; scene.add(inst);
}
scatterPebbles();
scatterRocks();
// عراقيب صخرية في المسافة: حِلَل صخرية ممدودة بتبان كشرائح bedrock
// داخلة في الرمل، مش حجر مبعوت في الفراغ — عشان المسافة تبقى رمل/صخر مش بلان واحد
function scatterOutcrops() {
  const geo = rockGeo(4.2);
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xa8997c, roughness: 1 });
  const CL = 22, PER = 7, N = CL * PER;
  const inst = new THREE.InstancedMesh(geo, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler();
  for (let c = 0; c < CL; c++) {
    const ang = (c * 2.399) % 6.283, rad = 195 + ((c * 83) % 330);
    const bx = Math.cos(ang) * rad, bz = Math.sin(ang) * rad;
    const along = ang + 1.2;                       // الحِلّة ممدودة في اتجاه واحد
    for (let k = 0; k < PER; k++) {
      const t = (k / (PER - 1) - 0.5) * 34;
      const x = bx + Math.cos(along) * t + (rnd() - 0.5) * 7;
      const z = bz + Math.sin(along) * t + (rnd() - 0.5) * 7;
      const s = 1.5 + Math.pow(rnd(), 1.3) * 3.4;
      pos.set(x, gridY(x, z) - s * 0.75, z);
      e.set((rnd() - .5) * 0.22, along + (rnd() - .5) * 0.5, (rnd() - .5) * 0.22);
      q.setFromEuler(e);
      sc.set(s * (1.5 + rnd() * 1.3), s * (0.95 + rnd() * 0.75), s * (0.85 + rnd() * 0.6));
      m.compose(pos, q, sc); inst.setMatrixAt(c * PER + k, m);
    }
  }
  inst.instanceMatrix.needsUpdate = true; scene.add(inst);
}
scatterOutcrops();
// bedrock pavement: wide flat limestone sheets breaking through the surface
{
  const g = new THREE.CylinderGeometry(1, 1.04, 1, 7, 1);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
    const k = 0.8 + 0.4 * vnoise(x * 4.1 + 7, z * 3.7 - 2);
    a.setXYZ(i, x * k, y, z * k);
  }
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xb0a287, roughness: 1, flatShading: true });
  const N = 190, inst = new THREE.InstancedMesh(g, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const centres = [[-320, 210, 240], [-700, 400, 500], [200, -200, 380], [-1150, 220, 300], [-120, 760, 300]];
  for (let i = 0; i < N; i++) {
    const c = centres[(rnd() * centres.length) | 0];
    const ang = rnd() * 6.283, r = Math.pow(rnd(), 0.55) * c[2];
    let x = c[0] + Math.cos(ang) * r, z = c[1] + Math.sin(ang) * r;
    // the north face is where the player walks: no sheets there, they read as dark plates underfoot
    const dW = Math.hypot(x, z + 120);
    if (dW < 165) { const k = 165 / (dW || 1); x = x * k; z = -120 + (z + 120) * k; }
    const sz = 5 + Math.pow(rnd(), 1.8) * 26;
    // sit on the rendered mesh, not the smooth height function, or the sheets float as plates
    pos.set(x, gridY(x, z) - (0.55 + rnd() * 0.7) * 0.95 - 0.45, z);
    q.setFromEuler(new THREE.Euler((rnd() - .5) * 0.05, rnd() * 6.28, (rnd() - .5) * 0.05));
    sc.set(sz * (0.7 + rnd() * 0.6), 0.75 + rnd() * 0.9, sz * (0.7 + rnd() * 0.6));
    m.compose(pos, q, sc); inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true; scene.add(inst);
}
// rubble skirt around each pyramid: broken casing and core stone on the plateau
{
  const geo = rockGeo(5.3);
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xbfb094, roughness: 1 });
  const N = 520, inst = new THREE.InstancedMesh(geo, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const p = SITE[['khufu', 'khafre', 'menkaure'][(rnd() * 3) | 0]];
    const ang = rnd() * 6.283, r = p.base * (0.55 + Math.pow(rnd(), 0.7) * 0.55);
    const x = p.x + Math.cos(ang) * r, z = p.z + Math.sin(ang) * r;
    const sz = 0.3 + Math.pow(rnd(), 2.6) * 2.6;
    pos.set(x, terrainH(x, z) - sz * 0.2, z);
    q.setFromEuler(new THREE.Euler(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5));
    sc.set(sz * (0.9 + rnd() * 0.6), sz * (0.5 + rnd() * 0.4), sz * (0.9 + rnd() * 0.6));
    m.compose(pos, q, sc); inst.setMatrixAt(i, m);
  }
  inst.instanceMatrix.needsUpdate = true; scene.add(inst);
}
// limestone shelf and outcrops near the western viewpoint: foreground scale reference
{
  const shelfGeo = new THREE.IcosahedronGeometry(1, 2);
  {
    const a = shelfGeo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      const k = 0.82 + 0.30 * vnoise(x * 3.1 + 2, z * 2.7 - 4);
      a.setXYZ(i, x * k, y * k * 0.78, z * k);
    }
    shelfGeo.computeVertexNormals();
  }
  const shelfMat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xd4c6a8, roughness: 1, bumpMap: texJoint, bumpScale: 0.30 });
  const spots = [[-1150, 205, 9, 5.2, 7], [-1120, 252, 6.5, 3.8, 5.5], [-1250, 168, 5.5, 3.0, 4.5], [-1075, 300, 11, 6.0, 8], [-985, 196, 7.5, 4.4, 6], [-1160, 120, 10, 5.0, 7.5]];
  for (const [x, z, sx, sy, sz] of spots) {
    const m = new THREE.Mesh(shelfGeo, shelfMat);
    const y = terrainH(x, z);
    m.position.set(x, y - sy * 0.30, z);
    m.scale.set(sx, sy, sz); m.rotation.y = rnd() * 6.28; m.rotation.z = (rnd() - .5) * 0.05;
    m.castShadow = m.receiveShadow = true; scene.add(m);
  }
}

// ---------------------------------------------------------------- player
const player = {
  pos: new THREE.Vector3(-1200, 0, 220), yaw: -1.8156, pitch: 0.02,
  vel: new THREE.Vector3(), crouch: false, crouchT: 0, run: false, eye: 1.65, bob: 0,
  stamina: STAMINA.max, runHeld: 0, sprinting: false,
};
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!AUDIO.ctx) initAudio();
  if (e.code === 'KeyC') player.crouch = !player.crouch;
  if (e.code === 'KeyF') toggleLight();
  if (e.code === 'KeyT') throwDecoy();
  if (e.code === 'KeyH') document.body.classList.toggle('hud');
  if (e.code === 'KeyM') { }
  if (e.code === 'Escape') { if (document.pointerLockElement) document.exitPointerLock(); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

// headlamp
const lamp = new THREE.SpotLight(0xfff0d2, 0, 120, 0.42, 0.55, 1.4);
lamp.castShadow = false;
scene.add(lamp); scene.add(lamp.target);
let lampOn = false;
function toggleLight() { lampOn = !lampOn; lamp.intensity = lampOn ? 24 : 0; }

// mouse look
let dragging = false;
canvas.addEventListener('click', () => { if (!started) return; canvas.requestPointerLock?.(); });
// لفة الكاميرا بتتجمّع في طابور وتتنفّذ بحد أقصى للسرعة، فاللف يبقى ناعم
// ومش بيلف زي الدوامة لو حرّكت الماوس بسرعة. حد ٩ راديان في الثانية = لفة كاملة في ٠.٧ ثانية
let pendingYaw = 0;
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  pendingYaw += -e.movementX * 0.0022;
  player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch - e.movementY * 0.0022));
});
// touch look + stick
const touch = { id: null, lx: 0, ly: 0, active: false };
if (matchMedia('(pointer:coarse)').matches) {
  document.body.classList.add('touch');
  // على الموبايل مفيش كيبورد: بدّل سطر المساعدة بحركة الإيد
  const h = $('hint');
  if (h) { h.textContent = 'اسحب على الشمال تمشي · اسحب على اليمين تبص · الزراير على اليمين'; setTimeout(() => h.classList.add('off'), 15000); }
}
canvas.addEventListener('touchstart', (e) => {
  const t = e.changedTouches[0];
  if (t.clientX < innerWidth * 0.4 && !touch.active) {
    touch.active = true; touch.id = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY;
  } else { touch.id = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY; touch.active = false; }
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    const dx = t.clientX - touch.lx, dy = t.clientY - touch.ly;
    if (touch.active && t.identifier === touch.id) {
      const k = Math.hypot(dx, dy) / 60;
      keys.KeyW = dy < -12 ? true : false; keys.KeyS = dy > 12 ? true : false;
      keys.KeyA = dx < -12 ? true : false; keys.KeyD = dx > 12 ? true : false;
      const el = $('stick'); if (el) el.style.opacity = Math.min(1, k);
    } else {
      player.yaw -= dx * 0.004; player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - dy * 0.004));
      touch.lx = t.clientX; touch.ly = t.clientY;
    }
  }
}, { passive: true });
canvas.addEventListener('touchend', () => { keys.KeyW = keys.KeyS = keys.KeyA = keys.KeyD = false; touch.active = false; }, { passive: true });
document.querySelectorAll('#tbtns b').forEach((b) => b.addEventListener('click', () => {
  const k = b.dataset.k;
  if (k === 'run') player.run = !player.run;
  if (k === 'crouch') player.crouch = !player.crouch;
  if (k === 'light') toggleLight();
  if (k === 'throw') throwDecoy();
  if (k === 'hud') document.body.classList.toggle('hud');
}));

// ---------------------------------------------------------------- the lure's story
// The first thread: a folded page pinned under a stone at the brazier, and a line of
// footprints walking away from the fire into the dark. The page carries no readable
// letters, only ink, so nothing here depends on a font being installed.
function noteTex() {
  const W = 256, H = 320;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  // fill the whole canvas first: the ragged outline is carried by the mesh, and a
  // transparent surround samples as a dark anti-aliased rim round the paper
  g.fillStyle = '#cfbb92'; g.fillRect(0, 0, W, H);
  const m = 12;
  // one continuous outline: moveTo only on the very first point, or the four edges
  // become four separate subpaths and fill() leaves the page hollow
  let started = false;
  const edge = (x0, y0, x1, y1, n) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t + (rnd() - .5) * 7, y = y0 + (y1 - y0) * t + (rnd() - .5) * 7;
      if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y);
    }
  };
  g.beginPath();
  edge(m, m, W - m, m, 9); edge(W - m, m, W - m, H - m, 11);
  edge(W - m, H - m, m, H - m, 9); edge(m, H - m, m, m, 11);
  g.closePath();
  g.fillStyle = '#cfbb92'; g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W, y = rnd() * H, r = 6 + rnd() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, rnd() > .5 ? 'rgba(150,124,84,.20)' : 'rgba(226,210,178,.20)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  }
  // scorched corner
  const bg = g.createRadialGradient(W - 18, H - 14, 4, W - 18, H - 14, 96);
  bg.addColorStop(0, 'rgba(58,36,20,.55)'); bg.addColorStop(1, 'rgba(58,36,20,0)');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // ink: handwriting, not ruled paper. short words of uneven length with gaps between
  // them, a slight lean to the whole hand, and the lines packed tight
  g.strokeStyle = 'rgba(46,31,19,.9)'; g.lineCap = 'round';
  g.save();
  g.translate(W / 2, H / 2); g.rotate(-0.04); g.translate(-W / 2, -H / 2);
  let y = 32;
  while (y < H - 24) {
    let x = 22 + rnd() * 12;
    const right = W - 20 - rnd() * 40;
    while (x < right) {
      const wordW = 5 + rnd() * 24;
      g.lineWidth = 1.5 + rnd() * 1.2;
      g.beginPath();
      g.moveTo(x, y + (rnd() - .5) * 1.4);
      const steps = 2 + (rnd() * 2 | 0);
      for (let k = 1; k <= steps; k++) {
        g.lineTo(x + (wordW * k) / steps, y + (rnd() - .5) * 2.4);
      }
      g.stroke();
      x += wordW + 3.5 + rnd() * 7.5;
    }
    y += 7.5 + rnd() * 2.5;
    if (rnd() > .84) y += 5.5;
  }
  g.restore();
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function footTex() {
  const W = 64, H = 96;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(46,36,26,.8)';
  g.beginPath(); g.ellipse(W / 2, H * .40, W * .30, H * .23, 0, 0, 6.283); g.fill();
  g.beginPath(); g.ellipse(W / 2, H * .78, W * .24, H * .15, 0, 0, 6.283); g.fill();
  for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(W * .5 + (i - 1.5) * W * .14, H * .11, W * .052, 0, 6.283); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let STORY = null;
function buildLureStory() {
  if (!LURE || !window.__lure) return;
  const bx = window.__lure.x, bz = window.__lure.z;
  const nx = bx - 1.05, nz = bz + 0.85;
  const gy = groundY(nx, nz);
  // a flat slab of limestone to lay the page on, so it sits proud of the sand and catches
  // the moon instead of being a dark patch on the ground
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.09, 0.8),
    new THREE.MeshStandardMaterial({ map: texLime, color: 0xcabb9c, roughness: 1 }));
  slab.position.set(nx, gy + 0.03, nz);
  slab.rotation.y = 0.6; slab.castShadow = slab.receiveShadow = true; scene.add(slab);
  const page = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.56),
    new THREE.MeshStandardMaterial({ map: noteTex(), transparent: true, roughness: .92, side: THREE.DoubleSide }));
  page.position.set(nx, gy + 0.085, nz);
  page.rotation.set(-Math.PI / 2 + 0.06, 0, 0.6);
  page.receiveShadow = true; scene.add(page);
  const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1),
    new THREE.MeshStandardMaterial({ map: texLime, color: 0xc3b498, roughness: 1 }));
  stone.position.set(nx + 0.22, gy + 0.11, nz + 0.18);
  stone.rotation.set(0.4, 1.1, 0.3); stone.castShadow = true; scene.add(stone);
  // footprints: someone stood at the fire and walked off to the north-east
  const fmat = new THREE.MeshBasicMaterial({ map: footTex(), transparent: true, opacity: .6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const fgeo = new THREE.PlaneGeometry(0.13, 0.29);
  const dir = -0.62;
  let px = bx + 0.7, pz = bz - 0.55;
  for (let i = 0; i < 15; i++) {
    px += Math.cos(dir) * 0.78; pz += Math.sin(dir) * 0.78;
    const side = (i % 2 ? 1 : -1) * 0.17;
    const sx = px + Math.cos(dir + Math.PI / 2) * side, sz = pz + Math.sin(dir + Math.PI / 2) * side;
    const f = new THREE.Mesh(fgeo, fmat);
    f.position.set(sx, groundY(sx, sz) + 0.015, sz);
    f.rotation.set(-Math.PI / 2, 0, -dir + Math.PI / 2 + (rnd() - .5) * 0.22);
    scene.add(f);
  }
  STORY = { x: nx, z: nz, seen: false, until: 0 };
  window.__story = { note: { x: +nx.toFixed(1), z: +nz.toFixed(1) }, prints: 15 };
}
function storyTick() {
  if (!STORY) return;
  const el = $('note');
  if (!STORY.seen && Math.hypot(player.pos.x - STORY.x, player.pos.z - STORY.z) < 7.0) {
    STORY.seen = true; STORY.until = performance.now() + 9500;
    if (el) { el.textContent = 'ورقة مطوية تحت حجر. الخط مش خطي… والمشعل منوّر من غير حد.'; el.classList.add('on'); }
    window.__story.seen = true;
  }
  if (STORY.seen && STORY.until && performance.now() > STORY.until) {
    STORY.until = 0; if (el) el.classList.remove('on');
  }
}

// ---------------------------------------------------------------- the second thread
// The prints out of the brazier walk north-east and stop at a snapped stake: a torn
// half page tied to it and a lamp dropped on its side. Read in order the two threads
// say someone was carried away from the fire.
let STORY2 = null;
function tornPageGeo() {
  const pts = [[-0.17, -0.23], [0.17, -0.23]];
  for (let i = 1; i <= 4; i++) pts.push([0.17 + (rnd() - .5) * .014, -0.23 + i * 0.107]);
  // ragged top with a deep tear, right to left
  pts.push([0.163, 0.222], [0.09, 0.21], [0.025, 0.095], [-0.025, 0.205], [-0.105, 0.226], [-0.17, 0.205]);
  for (let i = 1; i <= 3; i++) pts.push([-0.17 - (rnd() - .5) * .014, 0.205 - i * 0.145]);
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const g = new THREE.ShapeGeometry(sh);
  // a slight curl so it is not a flat card
  const pa = g.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i);
    pa.setZ(i, 0.012 * Math.cos(x * 7.0) + 0.008 * (y + 0.23));
  }
  pa.needsUpdate = true; g.computeVertexNormals();
  // ShapeGeometry hands back UVs in shape units, so normalise them over the bounding
  // box or the page samples one dark corner of the texture and reads as a black card
  g.computeBoundingBox();
  const bb = g.boundingBox, sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pa.getX(i) - bb.min.x) / sx, (pa.getY(i) - bb.min.y) / sy);
  }
  uv.needsUpdate = true;
  return g;
}
function woodTex() {
  const W = 64, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#8a6b46'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 210; i++) {
    const x = rnd() * W, w = 0.6 + rnd() * 1.6;
    const dark = rnd() > .38;
    g.strokeStyle = dark
      ? 'rgba(' + (62 + rnd() * 26 | 0) + ',' + (46 + rnd() * 20 | 0) + ',' + (30 + rnd() * 14 | 0) + ',' + (0.14 + rnd() * 0.22).toFixed(2) + ')'
      : 'rgba(' + (198 + rnd() * 36 | 0) + ',' + (168 + rnd() * 30 | 0) + ',' + (126 + rnd() * 26 | 0) + ',' + (0.08 + rnd() * 0.16).toFixed(2) + ')';
    g.lineWidth = w;
    g.beginPath();
    let cx = x;
    for (let y = 0; y <= H; y += 10) { cx += (rnd() - .5) * 4; if (y === 0) g.moveTo(cx, y); else g.lineTo(cx, y); }
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = rnd() * W, y = rnd() * H, r = 2 + rnd() * 4;
    const grd = g.createRadialGradient(x, y, 0, x, y, r * 2.6);
    grd.addColorStop(0, 'rgba(18,12,8,.85)'); grd.addColorStop(1, 'rgba(18,12,8,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r * 2.6, 0, 6.283); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function buildSecondThread() {
  if (!window.__lure) return;
  const b = window.__lure, dir = -0.62;
  const dx = Math.cos(dir), dz = Math.sin(dir);
  const sx = b.x + dx * 56, sz = b.z + dz * 56;
  const gy = groundY(sx, sz);
  // snapped stake, leaning away from the walker
  const wood = new THREE.MeshStandardMaterial({ map: woodTex(), color: 0xd9c7a4, roughness: .82 });
  const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.092, 1.34, 9), wood);
  stake.position.set(sx, gy + 0.60, sz);
  stake.rotation.set(0.13 * dz, 0.4, -0.13 * dx);
  stake.castShadow = true; scene.add(stake);
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.22, 6), wood);
  stump.position.set(sx + 0.34, groundY(sx + 0.34, sz - 0.2) + 0.08, sz - 0.2);
  stump.rotation.set(0.1, 1.2, 1.35); stump.castShadow = true; scene.add(stump);
  // the torn page tied to it
  const paper = noteTex();
  const page = new THREE.Mesh(tornPageGeo(),
    new THREE.MeshBasicMaterial({ map: paper, side: THREE.DoubleSide, color: 0xb3a88f }));
  page.position.set(sx - dx * 0.062, gy + 0.94, sz - dz * 0.062);
  page.rotation.set(-0.11, Math.atan2(dx, dz) + Math.PI, 0.12);
  // no shadow flags: a flat sheet casting onto itself drew a black rim round the page
  page.castShadow = false; page.receiveShadow = false; scene.add(page);
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x6f5c3e, roughness: .95 }));
  cord.position.set(sx - dx * 0.012, gy + 1.10, sz - dz * 0.012);
  cord.rotation.set(Math.PI / 2 - 0.12, 0.25, 0.10);
  scene.add(cord);
  // a lamp dropped on its side, mouth toward the stake
  const clay = new THREE.MeshStandardMaterial({ color: 0x8d6a4a, roughness: .9, flatShading: true });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.075, 9), clay);
  const lx = sx - 0.5, lz = sz + 0.28;
  lamp.position.set(lx, groundY(lx, lz) + 0.09, lz);
  lamp.rotation.set(Math.PI / 2 - 0.12, 0.7, 0.2); lamp.castShadow = true; scene.add(lamp);
  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.13, 7), clay);
  spout.position.set(lx + 0.11, groundY(lx, lz) + 0.1, lz - 0.02);
  spout.rotation.set(0, 0.7, -1.35); spout.castShadow = true; scene.add(spout);
  // drag furrow: the sand was ploughed from the prints to the stake and on past it
  // NOTE: the dragged-body groove in the sand was tried three ways (flat decal, shallow
  // channel, raised sand banks) and none read as disturbed ground at this scale, so it is
  // left out until the terrain can actually be deformed instead of layered over.
  STORY2 = { x: sx, z: sz, seen: false, until: 0 };
  window.__story2 = { stake: { x: +sx.toFixed(1), z: +sz.toFixed(1) } };
}
function story2Tick() {
  if (!STORY2) return;
  const el = $('note');
  if (!STORY2.seen && Math.hypot(player.pos.x - STORY2.x, player.pos.z - STORY2.z) < 6.5) {
    STORY2.seen = true; STORY2.until = performance.now() + 10000;
    if (el) { el.textContent = 'ورقة تانية مشقوقة ومربوطة على وتد مكسور. والقنديل واقع على الأرض… حد سابها ومشي.'; el.classList.add('on'); }
    window.__story2.seen = true;
  }
  if (STORY2.seen && STORY2.until && performance.now() > STORY2.until) {
    STORY2.until = 0; if (el) el.classList.remove('on');
  }
}

// ---------------------------------------------------------------- the open world
// Named places on the plateau, in metres from Khufu's base centre (+X east, -Z north).
// The first one is the village edge the player starts near; the rest are the real
// monuments and viewpoints of the Giza plateau.
const POINTS = [
  { x: -700, z: 120, name: 'جبانة الغرب' },
  { x: 0, z: -170, name: 'الوجه الشمالي لخوفو' },
  { x: -334, z: 195, name: 'الوجه الشمالي لخفرع' },
  { x: -574, z: 590, name: 'الهرم الأصغر - منقرع' },
  { x: 330, z: 385, name: 'أبو الهول' },
  { x: 430, z: 560, name: 'معبد الوادي' },
  { x: 120, z: -165, name: 'حفر المراكب' },
  { x: -900, z: -120, name: 'هضبة المشاهدة الغربية' },
  { x: -250, z: 660, name: 'مصاطب الجنوب' },
  { x: 520, z: 190, name: 'الجدار الشرقي' },
  { x: -210, z: 440, name: 'الطريق الصاعد لخفرع' },
  { x: 700, z: 700, name: 'المنحدر الشرقي' },
];

const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a8b73, roughness: .95 });
const markMat = new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: .6, emissive: 0x2a1d0a });

function buildPoints() {
  for (const p of POINTS) {
    const g = new THREE.Group();
    const y = gridY(p.x, p.z);
    g.position.set(p.x, y, p.z);
    // a low cairn of stacked stones, waist high, so it reads without a floating icon
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.85, 1.05, .35, 7), stoneMat);
    base.position.y = .17; g.add(base);
    let yy = .34, rr = .62;
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(rr, .26, rr * .82), stoneMat);
      b.position.set((Math.random() - .5) * .12, yy + .13, (Math.random() - .5) * .12);
      b.rotation.y = Math.random() * .6;
      g.add(b);
      yy += .26; rr *= .74;
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), markMat);
    cap.position.y = yy + .12; g.add(cap);
    base.castShadow = b => 0;
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    p.mesh = g;
  }
}

// A denser trail of small cairns between the named places, about one every 75 m,
// so the plateau has something to follow instead of empty sand.
const TRAIL_STEP = 30;
const START = { x: -1200, z: 220 };   // where the explorer opens his eyes
// a tower of four stacked stones: each course is a squashed boulder turned a little, so the
// silhouette is a hand-built cairn the way people actually mark a path, not a post
function trailTowerGeo() {
  const tower = [];
  const course = (w, h, d, y, ry, seed) => {
    const g2 = new THREE.IcosahedronGeometry(1, 1);
    const a2 = g2.attributes.position;
    for (let i = 0; i < a2.count; i++) {
      const x = a2.getX(i), yy = a2.getY(i), z = a2.getZ(i);
      const k = 0.78 + 0.34 * vnoise(x * 2.4 + seed, z * 2.6 - seed);
      a2.setXYZ(i, x * k * w, yy * k * h, z * k * d);
    }
    g2.rotateY(ry); g2.translate(0, y, 0); g2.computeVertexNormals();
    tower.push(g2);
  };
  course(0.44, 0.30, 0.42, 0.22, 0.3, 1.1);
  course(0.37, 0.26, 0.35, 0.62, -0.5, 2.7);
  course(0.29, 0.22, 0.28, 0.98, 0.9, 4.3);
  course(0.20, 0.16, 0.19, 1.26, 0.2, 5.9);
  return mergeGeometries(tower);
}

function buildTrail() {
  const merged = trailTowerGeo();
  const trailMat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xc2b394, roughness: .97 });
  let count = 0;
  const pts = [];
  const chain = [START, { x: window.__lure.x, z: window.__lure.z }, ...POINTS];
  for (let i = 0; i < chain.length; i++) {
    const a = chain[i], b = chain[(i + 1) % chain.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.round(len / TRAIL_STEP));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const jx = Math.sin(i * 12.9 + k * 4.7) * 9, jz = Math.cos(i * 7.3 + k * 5.1) * 9;
      const x = a.x + dx * t + jx, z = a.z + dz * t + jz;
      const m = new THREE.Mesh(merged, trailMat);
      m.position.set(x, gridY(x, z) - 0.06, z);
      m.rotation.y = (i * 1.7 + k) % 6.28;
      m.castShadow = true; m.receiveShadow = true;
      scene.add(m);
      pts.push({ x, z });
      count++;
    }
  }
  window.__trailCount = count;
  buildTrailProps(pts);
}

// Content along the trail: a taller waymarker with a gilded cap on every fourth cairn, so the
// line of stones has a rhythm; pottery and flint dropped beside it; and burnt-out torches
// stuck in the sand every few hundred metres, the people who walked this way before you.
function buildTrailProps(pts) {
  if (!pts.length) return;
  const mGeo = trailTowerGeo(); mGeo.scale(1.35, 1.35, 1.35);
  const mMat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xc6b697, roughness: .98 });
  const cGeo = new THREE.BoxGeometry(0.19, 0.05, 0.17);
  const cMat = new THREE.MeshStandardMaterial({ color: 0xa8813c, metalness: .5, roughness: .4 });
  let markers = 0;
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i], y = gridY(p.x, p.z);
    const mk = new THREE.Mesh(mGeo, mMat);
    mk.position.set(p.x, y - 0.05, p.z); mk.rotation.y = rnd() * 6.28;
    mk.castShadow = mk.receiveShadow = true; scene.add(mk);
    const cp = new THREE.Mesh(cGeo, cMat);
    cp.position.set(p.x, y + 1.44, p.z); cp.rotation.y = mk.rotation.y;
    cp.castShadow = true; scene.add(cp);
    markers++;
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  // sherds and flakes
  const sherdGeo = new THREE.BoxGeometry(0.15, 0.035, 0.19);
  const sherdMat = new THREE.MeshStandardMaterial({ color: 0x8d5c42, roughness: .92 });
  const NS = 260, sherds = new THREE.InstancedMesh(sherdGeo, sherdMat, NS);
  let ns = 0;
  for (let i = 0; i < NS; i++) {
    const p = pts[(rnd() * pts.length) | 0];
    const a = rnd() * 6.283, r = 0.7 + rnd() * 4.8;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    pos.set(x, gridY(x, z) + 0.022, z);
    q.setFromEuler(new THREE.Euler(0, rnd() * 6.283, 0));
    const k = 0.7 + rnd() * 1.2;
    sc.set(k, 1, k * (0.7 + rnd() * 0.7));
    m4.compose(pos, q, sc); sherds.setMatrixAt(ns++, m4);
  }
  sherds.count = ns; sherds.instanceMatrix.needsUpdate = true; sherds.receiveShadow = true;
  scene.add(sherds);
  // burnt-out torches
  const shaftGeo = new THREE.CylinderGeometry(0.045, 0.06, 1.5, 6); shaftGeo.translate(0, 0.75, 0);
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x3b2e20, roughness: .95 });
  const headGeo = new THREE.CylinderGeometry(0.085, 0.055, 0.24, 7); headGeo.translate(0, 1.6, 0);
  const headMat = new THREE.MeshStandardMaterial({ color: 0x171310, roughness: 1 });
  const spots = [];
  for (let i = 2; i < pts.length; i += 4) spots.push(pts[i]);
  const shafts = new THREE.InstancedMesh(shaftGeo, shaftMat, spots.length);
  const heads = new THREE.InstancedMesh(headGeo, headMat, spots.length);
  spots.forEach((p, i) => {
    const a = rnd() * 6.283, r = 1.0 + rnd() * 1.2;
    const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    pos.set(x, gridY(x, z) - 0.08, z);
    q.setFromEuler(new THREE.Euler((rnd() - .5) * 0.16, rnd() * 6.283, (rnd() - .5) * 0.16));
    sc.set(1, 0.9 + rnd() * 0.25, 1);
    m4.compose(pos, q, sc); shafts.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
  });
  shafts.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true;
  shafts.castShadow = heads.castShadow = true;
  scene.add(shafts); scene.add(heads);
  window.__trailProps = { markers, sherds: ns, torches: spots.length };
}

// The lure: a burning brazier about 150 m from the start point, on the line toward
// Khufu, so there is something warm and visible to walk toward on the first night.
function buildLure() {
  const dx = 0 - START.x, dz = 0 - START.z;
  const L = Math.hypot(dx, dz);
  const x = START.x + dx / L * 150, z = START.z + dz / L * 150;
  const y = terrainH(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.42, .22, .34, 12), new THREE.MeshStandardMaterial({ color: 0x3a2f22, roughness: .8, metalness: .35 }));
  bowl.position.y = .82; g.add(bowl);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x2e2519, roughness: .9 });
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .85, 6), legMat);
    const a = i * 2.09;
    leg.position.set(Math.cos(a) * .26, .42, Math.sin(a) * .26);
    leg.rotation.z = Math.cos(a) * .12; leg.rotation.x = -Math.sin(a) * .12;
    g.add(leg);
  }
  // fire: four additive layers of the same soft teardrop, each with its own scale,
  // offset and flicker phase, so the silhouette keeps changing instead of sitting still
  const ft = fireTex();
  const fire = [];
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ft, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: .8, fog: false }));
    const k = .58 + i * .15;
    sp.scale.set(k, k * 1.5, 1);
    sp.position.set(0, 1.2, 0);
    sp.userData = { k, ph: i * 1.9 + rnd() * 6.283, ox: (rnd() - .5) * .1, oz: (rnd() - .5) * .1 };
    g.add(sp); fire.push(sp);
  }
  // sparks: real points rising off the flame and dying out above it
  const NS = 56, spPos = new Float32Array(NS * 3), spV = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    spPos[i * 3] = (rnd() - .5) * .2; spPos[i * 3 + 1] = 1.1 + rnd() * 1.1; spPos[i * 3 + 2] = (rnd() - .5) * .2;
    spV[i] = .45 + rnd() * 1.1;
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: sparkTex(), color: 0xffc27a, size: .07, sizeAttenuation: true, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  g.add(sparks);
  const light = new THREE.PointLight(0xffa445, 3.2, 26, 2);
  light.position.y = 1.35; g.add(light);
  scene.add(g);
  window.__lure = { x: +x.toFixed(1), z: +z.toFixed(1), distFromStart: 150 };
  LURE = { group: g, fire, sparks, sparkV: spV, ns: NS, light, base: 3.2 };
}
let LURE = null;
function lureTick(t) {
  if (!LURE) return;
  const dt = Math.min(.05, Math.max(.001, t - (LURE.t === undefined ? t : LURE.t)));
  LURE.t = t;
  const f = .82 + Math.sin(t * 11.3) * .1 + Math.sin(t * 27.1 + 1.2) * .07;
  LURE.light.intensity = LURE.base * f;
  LURE.fire.forEach((sp, i) => {
    const u = sp.userData;
    const w = Math.sin(t * (6.2 + i * 1.7) + u.ph) * .5 + .5;
    const h = .82 + w * .62;
    sp.scale.set(u.k * (1.02 + w * .16), u.k * 1.5 * h, 1);
    sp.position.set(u.ox + Math.sin(t * 4.3 + u.ph) * .03, 1.16 + h * .26, u.oz + Math.cos(t * 3.4 + u.ph) * .03);
    sp.material.opacity = .55 + w * .35;
  });
  const a = LURE.sparks.geometry.attributes.position, arr = a.array;
  for (let i = 0; i < LURE.ns; i++) {
    arr[i * 3 + 1] += LURE.sparkV[i] * dt;
    arr[i * 3] += Math.sin(t * 3.1 + i) * .06 * dt;
    if (arr[i * 3 + 1] > 2.5) { arr[i * 3 + 1] = 1.08 + rnd() * .12; arr[i * 3] = (rnd() - .5) * .18; arr[i * 3 + 2] = (rnd() - .5) * .18; }
  }
  a.needsUpdate = true;
}

let pointTick = 0;
function pointsTick(dt) {
  pointTick -= dt;
  if (pointTick > 0) return;
  pointTick = .4;
  let best = null, bestD = Infinity;
  for (const p of POINTS) {
    const d = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (d < bestD) { bestD = d; best = p; }
  }
  // The page already owns the place label for the big monuments; the cairns just
  // need to exist in the world, so this only remembers what is nearest.
  window.__nearestPoint = best ? { name: best.name, dist: Math.round(bestD) } : null;
}

// ---------------------------------------------------------------- player body
// A visible body in third person, with the legs driven procedurally from the
// real ground speed (movement.js) so the feet stay planted instead of sliding.
const BODY = { ready: false, root: null, mesh: null, bones: null, flex: null, mixer: null,
  acts: {}, cur: null, ph: { ph: 0 } };

function loadBody() {
  const ld = new GLTFLoader();
  // The character GLBs carry KTX2 textures and meshopt-compressed geometry.
  try {
    ld.setMeshoptDecoder(MeshoptDecoder);
  } catch (e) { console.warn('body decoders', e); }
  ld.load('assets/char/casual_walker_lod1.glb', (gltf) => {
    const m = gltf.scene;
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    const box = new THREE.Box3().setFromObject(m);
    const h = box.max.y - box.min.y;
    if (h > .2) m.scale.setScalar(1.75 / h);
    const root = new THREE.Group();
    root.add(m);
    scene.add(root);
    captureRest(m);
    const bones = logicalBones(m);
    // A dim cool lamp that rides with the body, so the character still reads when
    // he walks through the pyramid's long moon shadow. It only reaches 4.5 m, so
    // the monument faces keep their own light.
    const rim = new THREE.PointLight(0x9fb4d8, .55, 4.5, 2);
    rim.position.set(0, 1.15, -.55);
    root.add(rim);
    BODY.root = root; BODY.mesh = m; BODY.bones = bones;
    BODY.flex = flexAxes(bones, THREE);
    BODY.mixer = new THREE.AnimationMixer(m);
    for (const clip of (gltf.animations || [])) {
      const n = clip.name.toLowerCase(), a = BODY.mixer.clipAction(clip);
      if (/idle|stand|breath/.test(n)) BODY.acts.Idle = a;
      else if (/run|sprint/.test(n)) BODY.acts.Run = a;
      else if (/walk/.test(n)) BODY.acts.Walk = a;
    }
    if (!BODY.acts.Idle && gltf.animations && gltf.animations[0]) BODY.acts.Idle = BODY.mixer.clipAction(gltf.animations[0]);
    if (BODY.acts.Idle) { BODY.acts.Idle.play(); BODY.cur = 'Idle'; }
    // A skinned mesh renders from its skeleton, so the geometry box can be far
    // off the visible size. Measure head-to-foot on the posed skeleton instead
    // and correct the scale so the body stands about 1.62 m.
    BODY.mixer.update(0);
    root.updateMatrixWorld(true);
    const hb = bones.head, fb = bones.foot_l || bones.foot_r;
    if (hb && fb) {
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      hb.getWorldPosition(a); fb.getWorldPosition(b);
      const skh = Math.abs(a.y - b.y) + .09;
      if (skh > .05 && skh < 500) m.scale.multiplyScalar(1.62 / skh);
    }
    // This rig binds in an A-pose with the arms spread wide. Work out, once,
    // the rotation that brings each upper arm to hanging, and carry it as the
    // base under the swing (same idea as the A-pose correction in game.js).
    BODY.armDown = {};
    for (const [up, fore] of [['upperarm_l', 'forearm_l'], ['upperarm_r', 'forearm_r']]) {
      const b = bones[up], f = bones[fore];
      if (!b || !b.parent) continue;
      const sh = new THREE.Vector3(), el = new THREE.Vector3();
      b.getWorldPosition(sh);
      (f || b).getWorldPosition(el);
      const cur = el.sub(sh);
      if (cur.length() < 1e-4) continue;
      cur.normalize();
      const R = new THREE.Quaternion().setFromUnitVectors(cur, new THREE.Vector3(0, -1, 0));
      const P = b.parent.getWorldQuaternion(new THREE.Quaternion());
      BODY.armDown[up] = P.clone().invert().multiply(R).multiply(P);
    }
    BODY.ready = true;
    window.__gizaBody = BODY;
  }, undefined, (e) => console.warn('player body failed', e));
}

function bodyClip(name) {
  if (BODY.cur === name) return;
  const next = BODY.acts[name];
  if (!next) return;
  const prev = BODY.acts[BODY.cur];
  next.reset().play();
  if (prev && prev !== next) { next.crossFadeFrom(prev, .18, false); }
  BODY.cur = name;
}

const _bq1 = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _bax = new THREE.Vector3(), _brv = new THREE.Vector3();

function bodyTick(dt, speed) {
  if (!BODY.ready) return;
  BODY.root.position.set(player.pos.x, player.pos.y, player.pos.z);
  // the model's own +Z is its forward; the camera looks down -Z at yaw 0
  BODY.root.rotation.y = player.yaw + Math.PI;
  const moving = speed > .15;
  bodyClip(speed > SPEEDS.run * .6 ? 'Run' : moving ? 'Walk' : 'Idle');
  if (BODY.cur === 'Run' && BODY.acts.Run) BODY.acts.Run.timeScale = Math.max(.6, Math.min(1.7, speed / SPEEDS.run));
  if (BODY.cur === 'Walk' && BODY.acts.Walk) BODY.acts.Walk.timeScale = Math.max(.5, Math.min(1.6, speed / SPEEDS.walk));
  BODY.mixer.update(dt);
  const R = BODY.bones;
  if (!R || !R.thigh_l) return;
  // ---- legs: stance curve from the real speed, overwriting the clip ----
  if (!moving) {
    for (const k of ['thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r']) {
      const b = R[k]; if (b && b.userData.__rest) b.quaternion.copy(b.userData.__rest);
    }
  } else {
  advancePhase(BODY.ph, speed, dt);
  const th = hipAngleFor(speed, .88);
  for (const [t, c, f, off] of [['thigh_l', 'calf_l', 'foot_l', 0], ['thigh_r', 'calf_r', 'foot_r', .5]]) {
    const tb = R[t], cb = R[c], fb = R[f];
    if (!tb || !cb) continue;
    const p = (BODY.ph.ph + off) % 1;
    const { hip, knee } = legCurve(p, th, .5);
    if (tb.userData.__rest) tb.quaternion.copy(tb.userData.__rest);
    if (cb.userData.__rest) cb.quaternion.copy(cb.userData.__rest);
    if (fb && fb.userData.__rest) fb.quaternion.copy(fb.userData.__rest);
    const ha = BODY.flex[t];
    if (ha) tb.quaternion.multiply(_bq1.setFromAxisAngle(ha, hip));
    const ka = BODY.flex[c];
    if (ka) cb.quaternion.multiply(_bq1.setFromAxisAngle(ka, knee));
    const fa = BODY.flex[f];
    if (fa) fb.quaternion.multiply(_bq1.setFromAxisAngle(fa, -(hip + knee) * .85));
  }
  }
  // ---- arms: hang, then swing about the body's left-right axis ----
  const { swing, forearm } = armCurve(speed, BODY.ph.ph * Math.PI * 2, moving, moving);
  BODY.root.getWorldQuaternion(_bq2);
  _brv.set(1, 0, 0).applyQuaternion(_bq2);
  const putA = (key, angle) => {
    const b = R[key];
    if (!b || !b.userData.__rest) return;
    b.parent.getWorldQuaternion(_bq2);
    _bq2.multiply(b.userData.__rest).invert();
    _bax.copy(_brv).applyQuaternion(_bq2).normalize();
    b.quaternion.copy(b.userData.__rest);
    b.quaternion.multiply(_bq1.setFromAxisAngle(_bax, angle));
  };
  // The arm overlay is off for this rig: its rest pose is an A-pose, so driving
  // the shoulder from rest spreads the arms out. The clip's own arms read better
  // here; the overlay stays available behind a flag for a proper pass.
  if (window.__gizaArmOverlay) { putA('upperarm_l', -swing); putA('upperarm_r', swing); }
  const putF = (key, angle) => {
    const b = R[key], ax = BODY.flex[key];
    if (!b || !ax || !b.userData.__rest) return;
    b.quaternion.copy(b.userData.__rest).multiply(_bq1.setFromAxisAngle(ax, angle));
  };
  if (window.__gizaArmOverlay) { putF('forearm_l', forearm); putF('forearm_r', forearm); }

  // ---- crouch: الجسم كله بينزل، الرُكب تتني، والصدر يميل لقدام شوية ----
  const ct = player.crouchT || 0;
  if (ct > 0.01) {
    const still = moving ? 0 : 1;
    BODY.root.position.y = player.pos.y - (0.24 + 0.10 * still) * ct;
    const kHip = (0.30 + 0.36 * still) * ct;
    const kKnee = (0.50 + 0.72 * still) * ct;
    const add = (key, ang) => {
      const b = R[key], ax = BODY.flex[key];
      if (b && ax) b.quaternion.multiply(_bq1.setFromAxisAngle(ax, ang));
    };
    for (const side of ['_l', '_r']) {
      add('thigh' + side, kHip);
      add('calf' + side, kKnee);
      add('foot' + side, -(kHip + kKnee) * 0.9);
    }
    const sp = R.chest || R.spine;
    if (sp && sp.userData.__rest) {
      sp.parent.getWorldQuaternion(_bq2);
      _bq2.multiply(sp.userData.__rest).invert();
      _bax.copy(_brv).applyQuaternion(_bq2).normalize();
      sp.quaternion.copy(sp.userData.__rest).multiply(_bq1.setFromAxisAngle(_bax, 0.26 * ct));
    }
  }
}

// collision: pyramids (tapered square), Sphinx box, world bounds
function collide(p) {
  for (const k in SITE) {
    const s = SITE[k], hw = s.col.hw * (1 - Math.max(0, (p.y - s.plat) / s.col.h));
    const dx = p.x - s.x, dz = p.z - s.z;
    const mx = hw + 1.2, mz = hw + 1.2;
    if (Math.abs(dx) < mx && Math.abs(dz) < mz && p.y < s.plat + s.h + 2) {
      const ox = mx - Math.abs(dx), oz = mz - Math.abs(dz);
      if (ox < oz) p.x = s.x + Math.sign(dx || 1) * mx; else p.z = s.z + Math.sign(dz || 1) * mz;
    }
  }
  // Sphinx + enclosure
  const sx = p.x - SPHINX.x, sz = p.z - SPHINX.z;
  if (Math.abs(sx) < 52 && Math.abs(sz) < 36) {
    if (Math.abs(sx) < 40 && Math.abs(sz) < 11) {
      const ox = 40 - Math.abs(sx), oz = 11 - Math.abs(sz);
      if (ox < oz) p.x = SPHINX.x + Math.sign(sx || 1) * 40; else p.z = SPHINX.z + Math.sign(sz || 1) * 11;
    }
  }
  const lim = 1480;
  p.x = Math.max(-100 - lim, Math.min(-100 + lim, p.x));
  p.z = Math.max(370 - lim, Math.min(370 + lim, p.z));
}

const CAM = { pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false };
const CAM_TMP = new THREE.Vector3();
let started = false, t0 = performance.now(), last = t0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started) {
    // Speeds come from the shared locomotion model so the plateau walk matches Sada.
    const holdRun = player.run || keys.ShiftLeft || keys.ShiftRight;
    let sp = SPEEDS.walk;
    player.sprinting = false;
    if (pendingYaw !== 0) {
      const maxStep = 9 * dt;
      const step = Math.max(-maxStep, Math.min(maxStep, pendingYaw * Math.min(1, dt * 26)));
      player.yaw += step; pendingYaw -= step;
      if (Math.abs(pendingYaw) < 1e-4) pendingYaw = 0;
    }
    player.crouchT += ((player.crouch ? 1 : 0) - player.crouchT) * Math.min(1, dt * 7);
    if (player.crouch) { sp = SPEEDS.walk * (1 - 0.45 * player.crouchT); player.runHeld = 0; }
    else if (holdRun) {
      player.runHeld += dt;
      sp = SPEEDS.run;
      if (player.runHeld > 0.8 && canSprint(player.stamina)) { sp = SPEEDS.sprint; player.sprinting = true; }
    } else player.runHeld = 0;
    player.stamina = staminaTick(player.stamina, player.sprinting ? SPEEDS.sprint : (holdRun ? SPEEDS.run : 0), dt);
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
    const wish = new THREE.Vector3(-sy * f + cy * s, 0, -cy * f - sy * s);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(sp);
    // تسارع هادي ووقفة أثقل: ٦٣٪ من السرعة في ٠.٣ ثانية، والوقوف في ٠.٦ ثانية
    player.vel.lerp(wish, 1 - Math.pow(wish.lengthSq() > 0 ? 0.03 : 0.19, dt));
    player.pos.x += player.vel.x * dt; player.pos.z += player.vel.z * dt;
    collide(player.pos);
    const gh = terrainH(player.pos.x, player.pos.z);
    player.pos.y = lerp(player.pos.y || gh, gh, 1 - Math.pow(0.0001, dt));
    const speed = player.vel.length();
    bodyTick(dt, speed);
    pointsTick(dt);
    lureTick(now * 0.001);
    storyTick();
    story2Tick();
    decoyTick(dt);
    guardTick(dt);
    gateTick();
    objTick();
    clockTick(dt);
    const bobPrev = player.bob;
    player.bob += dt * speed * 2.4;
    if (speed > 0.6 && Math.floor(player.bob / Math.PI) !== Math.floor(bobPrev / Math.PI)) {
      stepSound(player.crouch ? 'stone' : 'sand');
    }
    const eye = player.crouch ? 1.15 : player.eye;
    const bobY = Math.sin(player.bob) * Math.min(0.035, speed * 0.012);
    // third person: behind and above the body, smoothed, kept out of the sand and the pyramids
    const camD = 4.9, camH = 2.05;
    let tx = player.pos.x + Math.sin(player.yaw) * camD;
    let tz = player.pos.z + Math.cos(player.yaw) * camD;
    let ty = player.pos.y + camH + bobY;
    const gy = Math.max(gridY(tx, tz), groundY(tx, tz));
    if (ty < gy + 0.55) ty = gy + 0.55;
    for (const k in SITE) {
      const p = SITE[k]; if (!p.col) continue;
      const dx = Math.abs(tx - p.x), dz = Math.abs(tz - p.z);
      const m = Math.max(dx, dz);
      if (m < p.col.hw) {
        const top = (p.plat || 0) + p.col.h * (1 - m / p.col.hw);
        if (ty < top + 0.6) {
          tx = player.pos.x + Math.sin(player.yaw) * camD * 0.55;
          tz = player.pos.z + Math.cos(player.yaw) * camD * 0.55;
          ty = player.pos.y + camH * 0.9;
        }
      }
    }
    if (!CAM.init) { CAM.pos.set(tx, ty, tz); CAM.init = true; }
    const ck = 1 - Math.pow(0.0009, dt);
    CAM.pos.lerp(CAM_TMP.set(tx, ty, tz), ck);
    camera.position.copy(CAM.pos);
    // مربع ظل القمر بيتحرك مع اللاعب، فالظل يبان حاد تحت رجله في أي مكان على الهضبة
    moon.position.copy(player.pos).addScaledVector(MOON_DIR, 260);
    moon.target.position.copy(player.pos); moon.target.updateMatrixWorld();
    // لو الكاميرا اتقرّبت قوي من الجسم، نخفي الجسم عشان ما نشوفش ضهره
    const camNear = CAM.pos.distanceTo(player.pos);
    if (BODY.root) BODY.root.visible = camNear > 2.3;
    CAM.look.lerp(CAM_TMP.set(player.pos.x, player.pos.y + 1.35 - 0.30 * player.crouchT, player.pos.z), Math.min(1, ck * 1.7));
    camera.lookAt(CAM.look);
    camera.rotateX(player.pitch);
    // moon shadow follows the player
    moon.position.set(player.pos.x + MOON_DIR.x * 500, player.pos.y + MOON_DIR.y * 500, player.pos.z + MOON_DIR.z * 500);
    moon.target.position.set(player.pos.x, player.pos.y, player.pos.z);
    moon.target.updateMatrixWorld();
    if (window.__contactShadow) window.__contactShadow.position.set(player.pos.x, player.pos.y + 0.03, player.pos.z);
    // headlamp
    if (lampOn) {
      const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      lamp.position.copy(camera.position);
      lamp.target.position.copy(camera.position).add(dir.multiplyScalar(20));
      lamp.target.updateMatrixWorld();
    }
    const heading = ((-player.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const dirs = ['ش', 'ش.شرق', 'شرق', 'ج.شرق', 'ج', 'ج.غرب', 'غرب', 'ش.غرب'];
    $('compass').textContent = dirs[Math.round(heading / 45) % 8];
    // nearest landmark
    let best = null, bd = 1e9;
    for (const k in SITE) { const d = Math.hypot(player.pos.x - SITE[k].x, player.pos.z - SITE[k].z); if (d < bd) { bd = d; best = SITE[k]; } }
    const ds = Math.hypot(player.pos.x - SPHINX.x, player.pos.z - SPHINX.z);
    if (ds < bd) { best = { name: 'أبو الهول' }; bd = ds; }
    $('place').textContent = best ? `${best.name} · ${Math.round(bd)} م` : 'هضبة الجيزة';
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- UI
function setPose(x, z, yaw, pitch = 0.02) {
  player.pos.set(x, terrainH(x, z), z); player.yaw = yaw; player.pitch = pitch;
  player.vel.set(0, 0, 0);
  CAM.init = false; CAM.look.set(x, player.pos.y + 1.35, z);
}
function begin(x, z, yaw, pitch) {
  if (x !== undefined) setPose(x, z, yaw, pitch);
  started = true; $('title').classList.add('off'); $('load').classList.add('off');
  $('cont').style.display = 'none';
  try { localStorage.setItem('giza_started', '1'); } catch (e) { }
}
// الصوت لازم يتفتح من لمسة اللاعب: أي مدخل للعبة يفتحه، وأول لمسة أو زرار بعد كده كمان
$('start').onclick = () => { initAudio(); begin(); };
$('startNear').onclick = () => {
  initAudio();
  // التدريب قدام الباب: الورقتين معاك من الأول عشان تجرّب فتح الباب والدخول
  // من غير ما تمشي ١.٢ كيلو، وإلا الباب يفضل مقفول والتدريب يبقى طريق مسدود
  if (window.__story) window.__story.seen = true;
  if (window.__story2) window.__story2.seen = true;
  if (typeof STORY !== 'undefined' && STORY) STORY.seen = true;
  if (typeof STORY2 !== 'undefined' && STORY2) STORY2.seen = true;
  begin(4, -138, Math.PI, 0.06);
};
const SAVE_KEY = 'giza_save_v1';
function saveGame() {
  if (!started || END.state) return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      x: +player.pos.x.toFixed(1), z: +player.pos.z.toFixed(1),
      yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3),
      night: +NIGHT_LEFT.toFixed(1),
      s1: !!(window.__story && window.__story.seen),
      s2: !!(window.__story2 && window.__story2.seen)
    }));
  } catch (e) { }
}
setInterval(saveGame, 5000);
// لو اللعبة اتفتحت من التدريب أو المتابعة، أول لمسة أو زرار بيشغّل الصوت
const kickAudio = () => { try { initAudio(); } catch (e) { } };
window.addEventListener('touchstart', kickAudio, { once: true });
window.addEventListener('keydown', kickAudio, { once: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
window.addEventListener('pagehide', saveGame);
$('cont').onclick = () => {
  initAudio();
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { }
  if (s && typeof s.x === 'number') {
    if (s.s1) { if (window.__story) window.__story.seen = true; if (typeof STORY !== 'undefined' && STORY) STORY.seen = true; }
    if (s.s2) { if (window.__story2) window.__story2.seen = true; if (typeof STORY2 !== 'undefined' && STORY2) STORY2.seen = true; }
    if (typeof s.night === 'number' && s.night > 0) NIGHT_LEFT = s.night;
    begin(s.x, s.z, s.yaw, s.pitch || 0.02);
    return;
  }
  begin();
};
try { if (localStorage.getItem('giza_save_v1')) $('cont').style.display = ''; } catch (e) { }
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------------------------------------------------------------- the night watch
// Guards: cloaked figures that walk a short beat and sweep a lantern. Their light is
// also their sight: stand inside the cone and the alarm builds, get touched and the
// night puts you back on safe ground. Crouching shrinks the cone you can be caught in.
const GUARDS = [];
const GUARD_BEATS = [
  { pts: [[-1044, 186], [-1014, 168]], pause: 2.4, speed: 1.15 },
  { pts: [[-1002, 156], [-1040, 148]], pause: 2.0, speed: 1.05 },
  { pts: [[-58, -176], [64, -176]], pause: 3.0, speed: 1.25 },
  { pts: [[-334, 176], [-334, 246]], pause: 2.6, speed: 1.10 }
];
const GUARD_SIGHT = 12.5, GUARD_HALF = 0.52;
let GUARD_ALARM = 0, GUARD_CAUGHT = 0, GUARD_MSG_UNTIL = 0;

function guardConeTex() {
  const W = 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(W / 2, H, 6, W / 2, H, W * 0.52);
  grd.addColorStop(0, 'rgba(255,214,150,.55)');
  grd.addColorStop(0.45, 'rgba(255,196,120,.22)');
  grd.addColorStop(1, 'rgba(255,180,100,0)');
  g.fillStyle = grd;
  g.beginPath(); g.moveTo(W / 2, H); g.arc(W / 2, H, W * 0.52, Math.PI, 0); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function buildGuards() {
  const coneTex = guardConeTex();
  const clothTex = canvasTex(128, (g, sz) => {
    g.fillStyle = '#6a5c48'; g.fillRect(0, 0, sz, sz);
    for (let i = 0; i < 900; i++) {
      const x = rnd() * sz, y = rnd() * sz, v = 60 + rnd() * 70 | 0;
      g.fillStyle = 'rgba(' + v + ',' + (v * .88 | 0) + ',' + (v * .72 | 0) + ',' + (0.25 + rnd() * 0.4).toFixed(2) + ')';
      g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 6);
    }
    for (let y = 0; y < sz; y += 3) {
      g.fillStyle = 'rgba(30,24,18,.10)'; g.fillRect(0, y, sz, 1);
    }
  });
  clothTex.wrapS = clothTex.wrapT = THREE.RepeatWrapping; clothTex.repeat.set(2, 2);
  const cloak = new THREE.MeshStandardMaterial({ map: clothTex, color: 0x9a8b6f, roughness: .97,
    emissive: 0x2f2a20, emissiveIntensity: 0.42 });
  const vestMat = new THREE.MeshStandardMaterial({ map: clothTex, color: 0x6f6450, roughness: .98,
    emissive: 0x221d16, emissiveIntensity: 0.42 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x332a1d, roughness: .9 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x8a6b34, roughness: .45, metalness: .65 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffdca8, emissive: 0xffb060, emissiveIntensity: 3.2, roughness: .5 });
  const hoodMat = new THREE.MeshStandardMaterial({ map: clothTex, color: 0xb3a68c, roughness: 1,
    emissive: 0x332e25, emissiveIntensity: 0.42 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a6f4a, roughness: .9, emissive: 0x281a10, emissiveIntensity: 0.45 });
  for (const beat of GUARD_BEATS) {
    const g = new THREE.Group();
    // جلابية: جسم مخروطي بانحناءة كتف ووسط مشدود، مش مخروط
    const prof = [
      [0.02, 0.00], [0.27, 0.02], [0.28, 0.18], [0.25, 0.55], [0.235, 0.92],
      [0.25, 1.10], [0.255, 1.26], [0.225, 1.36], [0.16, 1.44], [0.075, 1.47],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const robe = new THREE.Mesh(new THREE.LatheGeometry(prof, 16), cloak);
    robe.castShadow = true; robe.receiveShadow = true; g.add(robe);
    // كتفين
    const vest = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.278, 0.40, 16, 1, true), vestMat);
    vest.position.y = 1.19; vest.castShadow = true; g.add(vest);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.256, 0.075, 16), beltMat);
    belt.position.y = 0.99; g.add(belt);
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), cloak);
    shoulders.scale.set(1, 0.55, 0.72); shoulders.position.y = 1.36; shoulders.castShadow = true; g.add(shoulders);
    // رقبة وراس
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.10, 8), skin);
    neck.position.y = 1.475; g.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), skin);
    head.scale.set(0.94, 1.06, 0.96); head.position.y = 1.585; head.castShadow = true; g.add(head);
    // طرحة: قماش ملفوف بسيط فوق الراس، مش حلقات
    const turban = new THREE.Mesh(new THREE.SphereGeometry(0.113, 16, 12), hoodMat);
    turban.scale.set(1.04, 0.78, 1.04); turban.position.y = 1.665; turban.castShadow = true; g.add(turban);
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.118, 0.062, 18, 1, true), hoodMat);
    wrap.position.y = 1.632; wrap.castShadow = true; g.add(wrap);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.20, 0.02), hoodMat);
    tail.position.set(0.10, 1.53, -0.055); tail.rotation.z = 0.18; g.add(tail);
    // دراعين بأكمام
    const mkArm = (sgn) => {
      const a = new THREE.Group();
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.42, 8), cloak);
      sleeve.position.y = -0.21; sleeve.castShadow = true; a.add(sleeve);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.30, 8), cloak);
      fore.position.y = -0.55; fore.castShadow = true; a.add(fore);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), skin);
      hand.position.y = -0.71; a.add(hand);
      a.position.set(sgn * 0.265, 1.33, 0);
      a.rotation.z = sgn * 0.17;
      g.add(a);
      return a;
    };
    const armL = mkArm(1), armR = mkArm(-1);
    // فانوس في الإيد الشمال
    // فانوس حقيقي: جسم نحاس + قزازة منوّرة + حلقة في الإيد
    const lant = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.15, 10), brassMat);
    body.castShadow = true; lant.add(body);
    const lid = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.05, 10), brassMat);
    lid.position.y = 0.098; lant.add(lid);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.048, 0.028, 10), brassMat);
    foot.position.y = -0.088; lant.add(foot);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.045, 0.115, 10), glowMat);
    lant.add(glass);
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.006, 5, 12, Math.PI), brassMat);
    bail.position.y = 0.125; lant.add(bail);
    lant.position.set(0.10, -0.58, 0.10); armR.add(lant);
    const lamp = new THREE.PointLight(0xffcf8f, 3.0, 16, 2);
    lamp.position.set(0.10, -0.58, 0.14); armR.add(lamp);
    // هالة خفيفة حوالين الفانوس نفسه، عشان يبان مصدر النور
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: fireTex(), color: 0xffcf8f, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, fog: false }));
    halo.scale.set(0.42, 0.42, 1); halo.position.set(0.10, -0.58, 0.10); armR.add(halo);
    const fill = new THREE.PointLight(0xe2e6ee, 0.85, 5.5, 2);
    fill.position.set(0, 2.15, 0.35); g.add(fill);
    const fillBack = new THREE.PointLight(0xd6dbe6, 0.75, 5.5, 2);
    fillBack.position.set(0, 2.10, -0.40); g.add(fillBack);
    const cone = new THREE.Mesh(new THREE.PlaneGeometry(GUARD_SIGHT, GUARD_SIGHT),
      new THREE.MeshBasicMaterial({ map: coneTex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: .85, side: THREE.DoubleSide }));
    cone.rotation.set(-Math.PI / 2, 0, 0);
    cone.position.set(0, 0.04, -GUARD_SIGHT / 2 + 0.4);
    g.add(cone);
    scene.add(g);
    const y0 = Math.atan2(beat.pts[1][0] - beat.pts[0][0], beat.pts[1][1] - beat.pts[0][1]);
    GUARDS.push({ root: g, cone, beat, yaw: y0, baseYaw: y0, tgt: 1, wait: 0, alarm: 0, state: 'patrol',
      x: beat.pts[0][0], z: beat.pts[0][1], armL, armR, robe, phase: rnd() * 6.28 });
  }
  window.__guards = { count: GUARDS.length };
}
function guardSafeSpot() {
  const l = window.__lure;
  return l ? { x: l.x - 3.2, z: l.z + 2.4 } : { x: START.x, z: START.z };
}
// ---------------------------------------------------------------- the thrown stone
const DECOY = { on: false, mesh: null, ring: null, t: 0, landedAt: 0,
  from: new THREE.Vector3(), to: new THREE.Vector3(), point: new THREE.Vector3() };
function throwDecoy() {
  const dx = -Math.sin(player.yaw), dz = -Math.cos(player.yaw);
  const to = new THREE.Vector3(player.pos.x + dx * 12, 0, player.pos.z + dz * 12);
  to.y = Math.max(gridY(to.x, to.z), groundY(to.x, to.z)) + 0.06;
  if (!DECOY.mesh) {
    DECOY.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 7, 5),
      new THREE.MeshStandardMaterial({ color: 0x6b6257, roughness: .95 }));
    scene.add(DECOY.mesh);
    DECOY.ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.32, 18),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    DECOY.ring.rotation.x = -Math.PI / 2; scene.add(DECOY.ring);
  }
  DECOY.from.set(player.pos.x, player.pos.y + 1.2, player.pos.z);
  DECOY.to.copy(to); DECOY.point.copy(to);
  DECOY.t = 0; DECOY.landedAt = 0; DECOY.on = true;
  DECOY.mesh.visible = true; DECOY.mesh.position.copy(DECOY.from);
}
function decoyTick(dt) {
  if (!DECOY.on) return;
  DECOY.t += dt;
  const T = 0.8;
  if (DECOY.t < T) {
    const k = DECOY.t / T;
    DECOY.mesh.position.lerpVectors(DECOY.from, DECOY.to, k);
    DECOY.mesh.position.y += Math.sin(k * Math.PI) * 3.2;
    return;
  }
  DECOY.mesh.position.copy(DECOY.to);
  if (!DECOY.landedAt) {
    DECOY.landedAt = performance.now();
    DECOY.ring.position.set(DECOY.to.x, DECOY.to.y + 0.02, DECOY.to.z);
    for (const G of GUARDS) {
      if (G.state === 'chase') continue;
      if (Math.hypot(G.x - DECOY.to.x, G.z - DECOY.to.z) < 24) { G.state = 'distract'; G.wait = 0; }
    }
    const el = $('note');
    if (el) { el.textContent = 'الطوبة وقعت. الحارس سمعها وراح يشوف.'; el.classList.add('on'); }
    GUARD_MSG_UNTIL = performance.now() + 2400;
  }
  const age = (performance.now() - DECOY.landedAt) / 1000;
  DECOY.ring.material.opacity = Math.max(0, 0.5 - age * 0.1);
  if (age > 5) { DECOY.on = false; DECOY.mesh.visible = false; DECOY.ring.material.opacity = 0; }
}
const PLAYER_LAST = { x: player.pos.x, z: player.pos.z };
let VANISH_T = 0;

function guardTick(dt) {
  if (!GUARDS.length) return;
  const el = $('note');
  const safe = guardSafeSpot();
  for (const G of GUARDS) {
    const p = G.beat.pts;
    if (G.state === 'chase') {
      const dx = player.pos.x - G.x, dz = player.pos.z - G.z, d = Math.hypot(dx, dz) || 1;
      G.x += (dx / d) * 2.7 * dt; G.z += (dz / d) * 2.7 * dt;
      G.yaw = Math.atan2(dx, dz);
      if (d < 1.7) {
        G.state = 'patrol'; G.alarm = 0; GUARD_ALARM = 0; GUARD_CAUGHT++;
        endNight('caught');
      }
    } else if (G.state === 'distract') {
      const dx = DECOY.point.x - G.x, dz = DECOY.point.z - G.z, d = Math.hypot(dx, dz);
      if (d < 1.6 || G.wait > 4) { G.state = 'patrol'; G.alarm = 0; G.wait = 0.8; }
      else { G.x += (dx / d) * 1.9 * dt; G.z += (dz / d) * 1.9 * dt; G.yaw = Math.atan2(dx, dz); G.wait += dt; }
    } else if (G.wait > 0) {
      G.wait -= dt;
      G.yaw = G.baseYaw + Math.sin(performance.now() * 0.0014 + G.x) * 0.72;
    } else {
      const t = p[G.tgt];
      const dx = t[0] - G.x, dz = t[1] - G.z, d = Math.hypot(dx, dz);
      if (d < 0.7) {
        G.tgt = (G.tgt + 1) % p.length; G.wait = G.beat.pause;
        const n = p[G.tgt];
        G.baseYaw = Math.atan2(n[0] - G.x, n[1] - G.z);
      } else {
        G.x += (dx / d) * G.beat.speed * dt; G.z += (dz / d) * G.beat.speed * dt;
        G.yaw = Math.atan2(dx, dz); G.baseYaw = G.yaw;
      }
    }
    const moving = (G.state === 'chase') || (G.state === 'distract') || (G.state === 'patrol' && !(G.wait > 0));
    G.phase += dt * (moving ? (G.state === 'chase' ? 9.5 : 6.2) : 1.4);
    const sw = moving ? 0.55 : 0.10;
    if (G.armL) { G.armL.rotation.x = Math.sin(G.phase) * sw; G.armR.rotation.x = -Math.sin(G.phase) * sw * 0.6; }
    if (G.robe) G.robe.rotation.z = Math.sin(G.phase * 0.5) * 0.03;
    G.root.position.set(G.x, terrainH(G.x, G.z) + (moving ? Math.abs(Math.sin(G.phase)) * 0.035 : 0), G.z);
    G.root.rotation.y = G.yaw;
    const dx = player.pos.x - G.x, dz = player.pos.z - G.z, d = Math.hypot(dx, dz);
    const reach = GUARD_SIGHT * (player.crouch ? 0.55 : 1);
    let ang = Math.atan2(dx, dz) - G.yaw;
    while (ang > Math.PI) ang -= Math.PI * 2;
    while (ang < -Math.PI) ang += Math.PI * 2;
    const seen = d < reach && Math.abs(ang) < GUARD_HALF && G.state !== 'chase' && G.state !== 'distract';
    if (seen) G.alarm = Math.min(1.6, G.alarm + dt * 1.5); else G.alarm = Math.max(0, G.alarm - dt * 0.85);
    if (G.alarm >= 1 && G.state !== 'chase') {
      G.state = 'chase'; GUARD_MSG_UNTIL = performance.now() + 2200; guardAlert();
      if (el) { el.textContent = 'الحارس شافك! اجري أو اختفي.'; el.classList.add('on'); }
    }
    if (G.state === 'chase' && d > reach * 1.7) {
      G.state = 'patrol'; G.alarm = 0;
      if (player.crouch) {
        GUARD_MSG_UNTIL = performance.now() + 3200;
        if (el) { el.textContent = 'اختفت في الضلمة. الحارس مش شايفك.'; el.classList.add('on'); }
      }
    }
    G.cone.material.opacity = 0.55 + Math.min(0.5, G.alarm * 0.4);
    G.cone.material.color.setHex(G.alarm > 0.6 ? 0xff8a5a : 0xffffff);
  }
  const mvx = player.pos.x - PLAYER_LAST.x, mvz = player.pos.z - PLAYER_LAST.z;
  const spd = Math.hypot(mvx, mvz) / Math.max(dt, 0.001);
  PLAYER_LAST.x = player.pos.x; PLAYER_LAST.z = player.pos.z;
  if (player.crouch && spd < 0.4) VANISH_T += dt; else VANISH_T = 0;
  if (VANISH_T > 1.6) {
    let broke = false;
    for (const G of GUARDS) if (G.state === 'chase') { G.state = 'patrol'; G.alarm = 0; broke = true; }
    if (broke) {
      GUARD_MSG_UNTIL = performance.now() + 3200;
      if (el) { el.textContent = 'اختفت في الضلمة. الحارس مش شايفك.'; el.classList.add('on'); }
    }
    VANISH_T = 0;
  }
  GUARD_ALARM = Math.max(...GUARDS.map(g => g.alarm));
  window.__decoy = { on: DECOY.on, x: +DECOY.point.x.toFixed(1), z: +DECOY.point.z.toFixed(1), vanish: +VANISH_T.toFixed(2), crouch: player.crouch, spd: +spd.toFixed(2) };
  window.__guards = { count: GUARDS.length, alarm: +GUARD_ALARM.toFixed(2), caught: GUARD_CAUGHT,
    states: GUARDS.map(g => g.state),
    g0: { x: +GUARDS[0].x.toFixed(1), z: +GUARDS[0].z.toFixed(1), yaw: +GUARDS[0].yaw.toFixed(2), a: +GUARDS[0].alarm.toFixed(2) } };
  if (GUARD_MSG_UNTIL && performance.now() > GUARD_MSG_UNTIL) {
    GUARD_MSG_UNTIL = 0; if (el) el.classList.remove('on');
  }
}

// ---------------------------------------------------------------- sound
// كل الأصوات بتتولد في الكود (مفيش ملفات صوت): ريح، خطوات على الرمل،
// إنذار الحارس، وصوت الفجر.
const AUDIO = { ctx: null, master: null, wind: null, ready: false };
function initAudio() {
  if (AUDIO.ctx) { if (AUDIO.ctx.state === 'suspended') AUDIO.ctx.resume(); return; }
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  const ctx = new C(); AUDIO.ctx = ctx;
  const master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  AUDIO.master = master;
  // ريح: ضوضاء مفلترة بتموج بطيء
  const len = Math.floor(ctx.sampleRate * 4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = last * 0.985 + w * 0.015; d[i] = last * 4.5; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 0.5;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  src.connect(lp); lp.connect(g); g.connect(master); src.start();
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lg = ctx.createGain(); lg.gain.value = 0.024;
  lfo.connect(lg); lg.connect(g.gain); lfo.start();
  g.gain.setTargetAtTime(0.055, ctx.currentTime, 4);
  AUDIO.wind = g; AUDIO.ready = true;
}
function noiseBurst(dur, freq, q, vol, decay) {
  const ctx = AUDIO.ctx; if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur);
  const b = ctx.createBuffer(1, n, ctx.sampleRate), ch = b.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(); src.buffer = b;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = ctx.createGain(); g.gain.value = vol;
  g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + decay);
  src.connect(bp); bp.connect(g); g.connect(AUDIO.master); src.start();
}
function stepSound(kind) {
  if (!AUDIO.ctx) return;
  const sand = kind !== 'stone';
  noiseBurst(sand ? 0.18 : 0.10, sand ? 520 : 1400, sand ? 0.7 : 1.4, sand ? 0.85 : 0.6, sand ? 0.22 : 0.11);
  if (sand) noiseBurst(0.09, 2400, 0.8, 0.18, 0.07);
}
function guardAlert() {
  if (!AUDIO.ctx) return;
  const ctx = AUDIO.ctx;
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 118;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
  o.connect(lp); lp.connect(g); g.connect(AUDIO.master);
  g.gain.exponentialRampToValueAtTime(0.42, ctx.currentTime + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.75);
  o.start(); o.stop(ctx.currentTime + 0.8);
  noiseBurst(0.28, 900, 0.7, 0.40, 0.32);
}
function chime(base, dur, vol) {
  const ctx = AUDIO.ctx; if (!ctx) return;
  [1, 1.5, 2.02].forEach((m, i) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * m;
    const g = ctx.createGain(); g.gain.value = 0.0001;
    o.connect(g); g.connect(AUDIO.master);
    g.gain.exponentialRampToValueAtTime(vol / (i + 1.4), ctx.currentTime + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0006, ctx.currentTime + dur);
    o.start(); o.stop(ctx.currentTime + dur + 0.1);
  });
}
const dawnSound = () => chime(196, 4.5, 0.5);
const winSound = () => { chime(262, 3.2, 0.45); setTimeout(() => chime(392, 3.6, 0.36), 420); };

// ---------------------------------------------------------------- end of the night
const END = { state: null };
function endNight(kind) {
  if (END.state) return;
  END.state = kind;
  started = false;
  document.body.classList.add('hud');   // شاشة النهاية تبقى نضيفة من غير خط الهدف والساعة
  try { document.exitPointerLock && document.exitPointerLock(); } catch (e) { }
  const box = $('end');
  if (box) {
    const t = kind === 'win' ? 'دخلت' : (kind === 'dawn' ? 'طلع الفجر' : 'مسكك حارس');
    const sub = kind === 'win'
      ? 'الباب اللي تحت خوفو فتح قبل الفجر، ودخلت جواه. الليلة خلصت لصالحك.'
      : (kind === 'dawn' ? 'الشمس طلعت والليلة خلصت، والباب لسه مقفول. المرة الجاية اجري في المسافات الطويلة.'
                         : 'حارس شافك ومسكك. لو حارس قرب منك، ارمي طوبة بعيد وهو هيروح ناحيتها وتسيب المكان.');
    const et = box.querySelector('.etitle'), es = box.querySelector('.esub');
    if (et) et.textContent = t;
    if (es) es.textContent = sub;
    box.classList.toggle('win', kind === 'win');
    box.classList.toggle('lose', kind !== 'win');
    box.classList.add('on');
  }
  try { localStorage.removeItem('giza_save_v1'); } catch (e) { }
  if (kind === 'dawn') dawnSound(); else if (kind === 'win') winSound();
  window.__end = { kind };
}
const againBtn = $('again');
if (againBtn) againBtn.addEventListener('click', () => location.reload());

// ---------------------------------------------------------------- the doorway
// The night's objective: a granite doorway at the foot of Khufu's north face, barred
// with a slab. The two pages in the world are what unbar it, so the exploring pays off
// at the door instead of only in a label.
const GATE = { x: 7, z: -116.6, open: false, warned: false, warnUntil: 0, openedAt: 0, dawnSaid: false };
function buildGate() {
  const gy = Math.max(gridY(GATE.x, GATE.z), groundY(GATE.x, GATE.z));
  const g = new THREE.Group(); g.position.set(GATE.x, gy, GATE.z); scene.add(g);
  const granite = new THREE.MeshStandardMaterial({ map: texGran, color: 0xd9cfb8, roughness: .9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0908, roughness: 1 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.4, 0.5), dark);
  back.position.set(0, 1.7, 0.34); g.add(back);
  for (const sgn of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(1.0, 3.7, 1.0), granite);
    jamb.position.set(sgn * 1.85, 1.85, -0.12); jamb.castShadow = false; jamb.receiveShadow = true; g.add(jamb);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.95, 1.05), granite);
  lintel.position.set(0, 3.95, -0.12); g.add(lintel);
  const step = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.34, 1.7), granite);
  step.position.set(0, 0.17, -0.72); step.receiveShadow = true; g.add(step);
  const slabMat = new THREE.MeshStandardMaterial({ map: texGran, color: 0xc9c3b6, roughness: .88 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(2.42, 3.16, 0.26), slabMat);
  slab.position.set(0, 1.65, -0.30); g.add(slab);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x8a6d38, roughness: .5, metalness: .7 }));
  ring.position.set(0, 1.55, -0.46); g.add(ring);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa552, emissiveIntensity: 2.6, roughness: .6 });
  for (const sgn of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), lampMat);
    lamp.position.set(sgn * 2.45, 2.65, -0.95); g.add(lamp);
    const pl = new THREE.PointLight(0xffb070, 3.4, 20, 2);
    pl.position.copy(lamp.position); g.add(pl);
  }
  GATE.grp = g; GATE.slab = slab; GATE.ring = ring;
}
function gateTick() {
  if (!GATE.grp) return;
  const el = $('note');
  const d = Math.hypot(player.pos.x - GATE.x, player.pos.z - GATE.z);
  const found = !!(window.__story && window.__story.seen) && !!(window.__story2 && window.__story2.seen);
  if (d > 10) GATE.warned = false;
  if (!GATE.open && found && d < 7.5) {
    GATE.open = true; GATE.openedAt = performance.now();
    GATE.warnUntil = performance.now() + 6000;
    if (el) { el.textContent = 'الباب بيتحرك… الورق اللي لقيته هو اللي فتحه.'; el.classList.add('on'); }
  } else if (!GATE.open && !found && !GATE.warned && d < 7.5) {
    GATE.warned = true; GATE.warnUntil = performance.now() + 6000;
    if (el) { el.textContent = 'الباب مقفول بحجر. في ورقتين في العالم، هما اللي بيفتحوه.'; el.classList.add('on'); }
  }
  if (GATE.open) {
    const t = Math.min(1, (performance.now() - GATE.openedAt) / 2600);
    GATE.slab.position.y = 1.65 + t * 3.35;
    GATE.ring.position.y = 1.55 + t * 3.35;
    if (t >= 0.9) { GATE.slab.visible = false; GATE.ring.visible = false; }
  }
  if (GATE.warnUntil && performance.now() > GATE.warnUntil) {
    GATE.warnUntil = 0; if (el) el.classList.remove('on');
  }
  if (GATE.open && d < 1.9) endNight('win');
  window.__gate = { x: GATE.x, z: GATE.z, open: GATE.open, found, dist: +d.toFixed(1) };
}

// ---------------------------------------------------------------- the objective line
// اللاعب لازم يعرف هو فين من المهمة من غير ما يقف قدام الباب ويستغرب
let OBJ_TXT = '';
function objTick() {
  const el = $('obj'); if (!el) return;
  const one = !!(window.__story && window.__story.seen);
  const two = !!(window.__story2 && window.__story2.seen);
  // المسافة للهدف اللي بعده: على هضبة كيلومتر مربع اللاعب محتاج يعرف هو بعيد قد إيه
  const away = (x, z) => Math.round(Math.hypot(player.pos.x - x, player.pos.z - z));
  let t;
  if (GATE.open) t = 'الباب فتح. ادخل جواه قبل الفجر.';
  else if (one && two) t = 'معاك الورقتين. الباب تحت الوش الشمالي لخوفو — ' + away(GATE.x, GATE.z) + ' م.';
  else if (one) {
    const s2 = window.__story2 && window.__story2.stake;
    t = 'لقيت ورقة (١ من ٢). الورقة التانية عند وتد مكسور' + (s2 ? ' — ' + away(s2.x, s2.z) + ' م.' : ' قريب من المشعل.');
  } else {
    const s1 = window.__story && window.__story.note;
    t = 'هدف الليلة: في ضوء مشعل بعيد في الصحرا' + (s1 ? ' — ' + away(s1.x, s1.z) + ' م.' : '. امشي ناحيته.');
  }
  if (t !== OBJ_TXT) { OBJ_TXT = t; el.textContent = t; }
}

// ---------------------------------------------------------------- the night clock
// One night to reach the door. The clock is the reason to move and to take risks.
const NIGHT_SECONDS = 900;
let NIGHT_LEFT = NIGHT_SECONDS, clockTxt = '';
function clockTick(dt) {
  if (!started) return;
  if (NIGHT_LEFT > 0) NIGHT_LEFT = Math.max(0, NIGHT_LEFT - dt);
  const el = $('clock');
  if (el) {
    const m = Math.floor(NIGHT_LEFT / 60), sec = Math.floor(NIGHT_LEFT % 60);
    const txt = 'الفجر بعد ' + m + ':' + String(sec).padStart(2, '0');
    if (txt !== clockTxt) { el.textContent = txt; clockTxt = txt; el.classList.toggle('low', NIGHT_LEFT < 120); }
  }
  if (NIGHT_LEFT === 0 && !GATE.dawnSaid) {
    GATE.dawnSaid = true;
    endNight('dawn');
  }
  window.__night = { left: Math.round(NIGHT_LEFT), gateOpen: GATE.open };
}

// capture / debug API
buildPoints();
buildLure();
buildTrail();
buildLureStory();
buildSecondThread();
buildGuards();
buildGate();
loadBody();

window.__giza = {
  ready: true, THREE, scene, camera,
  teleport: (x, z, yaw = player.yaw, pitch = 0.02) => { setPose(x, z, yaw, pitch); started = true; $('title').classList.add('off'); $('load').classList.add('off'); },
  look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
  fov: (v) => { camera.fov = v; camera.updateProjectionMatrix(); },
  hideUI: () => document.body.classList.add('hud'),
  player, keys, guardTick, decoyTick, throwDecoy, gateTick, clockTick, guards: GUARDS,
  setNight: (v) => { NIGHT_LEFT = v; }, saveGame: () => saveGame(), endNight, initAudio, audio: AUDIO, stepSound, guardAlert, dawnSound, winSound,
  shot: (w = 1600, h = 900) => {
    camera.position.set(player.pos.x, player.pos.y + (player.crouch ? 1.15 : player.eye), player.pos.z);
    camera.rotation.set(0, 0, 0);
    camera.rotateY(player.yaw); camera.rotateX(player.pitch);
    const oldA = camera.aspect;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    const d = renderer.domElement.toDataURL('image/png');
    camera.aspect = oldA; camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    return d;
  },
  pose: () => ({ x: +player.pos.x.toFixed(1), y: +player.pos.y.toFixed(1), z: +player.pos.z.toFixed(1), yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3) }),
  h: (x, z) => terrainH(x, z),
  cam: (x, y, z, yaw, pitch = 0, fov) => { started = false; $('title').classList.add('off'); camera.position.set(x, y, z); camera.rotation.set(0, 0, 0); camera.rotateY(yaw); camera.rotateX(pitch); if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); } renderer.render(scene, camera); },
};
setPose(-1200, 220, -1.8156, 0.02);
camera.position.set(player.pos.x, terrainH(player.pos.x, player.pos.z) + 1.65, player.pos.z);
requestAnimationFrame(frame);
setTimeout(() => { $('load').classList.add('off'); }, 900);
