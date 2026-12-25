// جولة في أهرامات الجيزة — Giza Explorer (stage 1: plateau, three pyramids, the Sphinx, first-person walk)
// Units: 1 world unit = 1 metre. +X east, +Y up, -Z north. Origin = Khufu base centre, y=0 at its pavement.
import * as THREE from './lib/three.module.js';
import { mergeGeometries } from './lib/BufferGeometryUtils.js';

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
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0x5d6178);
scene.fog = new THREE.FogExp2(0x5b6377, 0.00040);
const camera = new THREE.PerspectiveCamera(43, innerWidth / innerHeight, 0.1, 6000);

// ---------------------------------------------------------------- sky
const MOON_DIR = new THREE.Vector3(-0.52, 0.46, 0.72).normalize();  // low in the west-south-west: rakes across the faces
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
const moon = new THREE.DirectionalLight(0xcfdcff, 2.9);
moon.position.copy(MOON_DIR).multiplyScalar(600);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.near = 1; moon.shadow.camera.far = 1400;
moon.shadow.camera.left = -260; moon.shadow.camera.right = 260;
moon.shadow.camera.top = 260; moon.shadow.camera.bottom = -260;
moon.shadow.bias = -0.00025; moon.shadow.normalBias = 2.4;
scene.add(moon); scene.add(moon.target);

const sunset = new THREE.DirectionalLight(0xffd2a6, 0.42);
sunset.position.copy(SUN_DIR).multiplyScalar(600);
scene.add(sunset);

scene.add(new THREE.HemisphereLight(0x48639a, 0x74624a, 1.15));
scene.add(new THREE.AmbientLight(0x39456a, 0.55));
const fill = new THREE.DirectionalLight(0x9db0d6, 1.05);
fill.position.set(0.72, 0.30, -0.42).multiplyScalar(600);
scene.add(fill);

// ---------------------------------------------------------------- materials
const texLime = limestoneTex(); texLime.repeat.set(1, 1);
const texPyr = courseTex(true);
const texPyrBump = courseTex(false);
const texGran = graniteTex();
const texSphinx = sphinxTex();
const texSand = sandTex(); texSand.repeat.set(120, 120);
const texPave = pavementTex(true); texPave.repeat.set(60, 60);
const texPaveBump = pavementTex(false); texPaveBump.repeat.set(60, 60);
const texGroundBump = canvasTex(256, (g, sz) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, sz, sz);
  for (let i = 0; i < 2600; i++) {
    const v = 96 + rnd() * 64 | 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.5)';
    const r = 1 + rnd() * 5;
    g.beginPath(); g.arc(rnd() * sz, rnd() * sz, r, 0, 6.283); g.fill();
  }
}, 1);
texGroundBump.repeat.set(430, 430);

const texJoint = jointBumpTex();
const texMasonry = masonryTex();
const matLime = new THREE.MeshStandardMaterial({ map: texPyr, color: 0xeee1c4, roughness: 0.95, metalness: 0, vertexColors: true, bumpMap: texPyrBump, bumpScale: 0.35 });
const matCasing = new THREE.MeshStandardMaterial({ map: texPyr, color: 0xfdf7e8, roughness: 0.6, metalness: 0, bumpMap: texPyrBump, bumpScale: 0.12 });
const matGranite = new THREE.MeshStandardMaterial({ map: texGran, color: 0xb08a7a, roughness: 0.82, metalness: 0 });
const matDark = new THREE.MeshStandardMaterial({ color: 0x201a14, roughness: 1 });
const matCut = new THREE.MeshStandardMaterial({ color: 0x3a3025, roughness: 1 });
const matSphinx = new THREE.MeshStandardMaterial({ map: texSphinx, color: 0xd5c7a4, roughness: 0.98, bumpMap: texJoint, bumpScale: 0.35, side: THREE.DoubleSide, flatShading: true });
const matApron = new THREE.MeshStandardMaterial({ map: texLime, color: 0xa89b80, roughness: 1 });

// ---------------------------------------------------------------- terrain
function buildTerrain() {
  const W = 3000, SEG = 360, cx = -100, cz = 370;
  const geo = new THREE.PlaneGeometry(W, W, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3);
  const cSand = new THREE.Color(0xc4ad83), cRock = new THREE.Color(0xa89b82), cPale = new THREE.Color(0xc9bda1);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setX(i, x); pos.setZ(i, z);
    const y = terrainH(x, z); pos.setY(i, y);
    const hx = terrainH(x + 6, z) - terrainH(x - 6, z), hz = terrainH(x, z + 6) - terrainH(x, z - 6);
    const slope = Math.min(1, Math.hypot(hx, hz) / 14);
    // exposed limestone dominates; sand gathers in hollows and along the low ground
    const rockN = vnoise(x * 0.013, z * 0.013) * 0.6 + vnoise(x * 0.05, z * 0.05) * 0.4;
    const sandN = vnoise(x * 0.004 + 60, z * 0.004 - 30);
    const rockAmt = Math.min(1, Math.max(0, 0.30 + rockN * 0.85 - sandN * 0.45 + slope * 0.5));
    const c = cSand.clone().lerp(cRock, rockAmt).lerp(cPale, (1 - slope) * 0.35 * vnoise(x * 0.007, z * 0.007));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: texPave, bumpMap: texPaveBump, bumpScale: 0.45, vertexColors: true, roughness: 1, metalness: 0 }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// ---------------------------------------------------------------- pyramids
// one course of a pyramid face: a tapered quad ring, so the silhouette stays a straight
// line while the face keeps the batter of the real monument
function courseGeo(wBot, wTop, ch, uRep) {
  const pos = [], uv = [], idx = [];
  const hb = wBot * 0.5, ht = wTop * 0.5;
  for (let f = 0; f < 4; f++) {
    const rot = (x, z) => { for (let k = 0; k < f; k++) { const t = x; x = -z; z = t; } return [x, z]; };
    const a = rot(hb, hb), b = rot(hb, -hb), c = rot(ht, -ht), d = rot(ht, ht);
    const base = pos.length / 3;
    pos.push(a[0], 0, a[1], b[0], 0, b[1], c[0], ch, c[1], d[0], ch, d[1]);
    uv.push(0, 0, uRep, 0, uRep, 1, 0, 1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function pyramidGeoms(p, opts = {}) {
  const list = [];
  // courses from 0.4 m to 1.2 m, uneven all the way up
  const edges = [0];
  let y = 0;
  while (y < p.h - 0.6) { y += 0.4 + rnd() * 0.8; edges.push(Math.min(y, p.h)); }
  if (edges[edges.length - 1] < p.h) edges.push(p.h);
  for (let i = 0; i < edges.length - 1; i++) {
    const y0 = edges[i], ch = edges[i + 1] - edges[i];
    const wBot = p.base * (1 - y0 / p.h), wTop = p.base * (1 - (y0 + ch) / p.h);
    if (wTop < (p === SITE.khufu ? 9 : 3.0)) break;
    // this course stands proud of the one below it, or sits back from it: 5 to 30 cm
    const off = (rnd() - 0.42) * 0.34;
    const g = courseGeo(wBot + off * 2, wTop + off * 2, ch, wBot / 11.5);
    const uv = g.attributes.uv;
    const uOff = rnd() * 7;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) + uOff, uv.getY(k));
    g.translate(0, y0, 0);
    const shade = 0.93 + 0.07 * vnoise(i * 3.7, 11.2);
    const c = new THREE.Color(shade, shade * (0.99 + 0.015 * vnoise(i * 1.3, 5.1)), shade * 0.955);
    const cnt = g.attributes.position.count, arr = new Float32Array(cnt * 3);
    for (let k = 0; k < cnt; k++) { arr[k * 3] = c.r; arr[k * 3 + 1] = c.g; arr[k * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    list.push(g);
  }
  return list;
}
function addPyramid(p) {
  const g = new THREE.Group(); g.position.set(p.x, p.plat, p.z);

  let lime = pyramidGeoms(p);
  let casingFrom = 0;
  if (p === SITE.khafre) casingFrom = Math.floor(p.courses * 0.66);
  if (p === SITE.menkaure) casingFrom = 0;

  // Khafre: pale casing survives high around the summit with a ragged lower edge
  let lower = lime, upper = [];
  if (p === SITE.khafre) { lower = lime.slice(0, casingFrom); upper = lime.slice(casingFrom); }
  if (lower.length) {
    const m = new THREE.Mesh(mergeGeometries(lower), matLime);
    m.castShadow = true; m.receiveShadow = false; g.add(m);
  }
  if (upper.length) {
    const m = new THREE.Mesh(mergeGeometries(upper), matCasing);
    m.castShadow = true; m.receiveShadow = false; g.add(m);
  }
  // Menkaure: rough red granite casing courses low on the faces
  if (p === SITE.menkaure) {
    const gran = [];
    for (let i = 0; i < 12; i++) {
      const y0 = i * (p.h / p.courses);
      const s = p.base * (1 - (y0 + p.h / p.courses) / p.h) + 0.7;
      const b = new THREE.BoxGeometry(s, p.h / p.courses * 1.02, s);
      const buv = b.attributes.uv;
      for (let k = 0; k < buv.count; k++) buv.setXY(k, buv.getX(k) * (s / 7.4), buv.getY(k) * ((p.h / p.courses) / 5.8));
      b.translate(0, y0 + p.h / p.courses / 2, 0);
      gran.push(b);
    }
    const m = new THREE.Mesh(mergeGeometries(gran), matGranite);
    m.castShadow = true; m.receiveShadow = false; g.add(m);
  }
  // north face openings: original entrance high, later breach lower (Khufu); gash (Menkaure)
  if (p === SITE.khufu) {
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 3), matDark);
    e1.position.set(-6.5, 17.4, -p.base * 0.5 * (1 - 17.4 / p.h) + 0.4); g.add(e1);
    const e2 = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 3), matDark);
    e2.position.set(2.5, 10.4, -p.base * 0.5 * (1 - 10.4 / p.h) + 0.4); g.add(e2);
  }
  if (p === SITE.menkaure) {
    // the historic north-face gash: a dark cut, distinct from the entry
    const gash = new THREE.Mesh(new THREE.BoxGeometry(17, 15, 5), matCut);
    gash.position.set(-4, 13, -p.base * 0.5 * (1 - 13 / p.h) + 1.4); g.add(gash);
    const entry = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 3), matDark);
    entry.position.set(2, 4.6, -p.base * 0.5 * (1 - 4.6 / p.h) + 0.5); g.add(entry);
  }
  scene.add(g);
  p.group = g;
  // collision footprint
  p.col = { hw: p.base / 2, h: p.h };
}

// ---------------------------------------------------------------- the Sphinx
// Cut from the living rock: one body mass, the forelegs running forward to the paws,
// then the nemes head with its lappets on the shoulders and the face inside the frame.
// Sections are rounded rectangles (superellipse), so the mass has flat-ish faces and
// worn corners instead of pipe-ends.
function loftX(sections, segs = 24, rough = 0) {
  const pos = [], idx = [];
  for (const s of sections) {
    const cy = (s.y0 + s.y1) * 0.5, hh = (s.y1 - s.y0) * 0.5, n = s.sq || 2.4, ex = 2 / n;
    for (let i = 0; i <= segs; i++) {
      const a = i / segs * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const u = Math.sign(c) * Math.pow(Math.abs(c), ex), v = Math.sign(sn) * Math.pow(Math.abs(sn), ex);
      pos.push(s.x, cy + u * hh, v * s.hw);
    }
  }
  const seg = segs + 1;
  for (let k = 0; k < sections.length - 1; k++) {
    for (let i = 0; i < segs; i++) {
      const a = k * seg + i, b = a + 1, c = a + seg, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  for (let i = 1; i < segs; i++) {
    idx.push(0, i, i + 1);
    const last = (sections.length - 1) * seg;
    idx.push(last, last + i + 1, last + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = [];
  for (let k = 0; k < sections.length; k++) for (let i = 0; i <= segs; i++) uv.push(i / segs * 2.2, k / (sections.length - 1) * 2.6);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  if (rough) weather(g, rough);
  return g;
}
function loftY(sections, segs = 24, rough = 0) {
  const pos = [], idx = [];
  for (const s of sections) {
    const n = s.sq || 2.4, ex = 2 / n;
    for (let i = 0; i <= segs; i++) {
      const a = i / segs * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const u = Math.sign(c) * Math.pow(Math.abs(c), ex), v = Math.sign(sn) * Math.pow(Math.abs(sn), ex);
      pos.push(s.cx + u * s.hd, s.y, v * s.hw);
    }
  }
  const seg = segs + 1;
  for (let k = 0; k < sections.length - 1; k++) {
    for (let i = 0; i < segs; i++) {
      const a = k * seg + i, b = a + 1, c = a + seg, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  for (let i = 1; i < segs; i++) {
    idx.push(0, i + 1, i);
    const last = (sections.length - 1) * seg;
    idx.push(last, last + i, last + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = [];
  for (let k = 0; k < sections.length; k++) for (let i = 0; i <= segs; i++) uv.push(i / segs * 2.2, k / (sections.length - 1) * 2.2);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  if (rough) weather(g, rough);
  return g;
}
// erosion: push the surface in and out a little so the stone is not a clean extrusion
function weather(g, amt) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = vnoise(x * 0.55 + 11, z * 0.55 + y * 0.42) - 0.5;
    const n2 = vnoise(x * 1.7 - 4, z * 1.7 + y * 1.1) - 0.5;
    p.setXYZ(i, x + (n * 0.8 + n2 * 0.25) * amt, y + (n * 0.5 + n2 * 0.2) * amt, z + (n * 0.9 + n2 * 0.3) * amt);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
}

function buildSphinx() {
  const g = new THREE.Group();
  const y = terrainH(SPHINX.x, SPHINX.z);
  g.position.set(SPHINX.x, y, SPHINX.z);
  const mat = matSphinx;
  const put = (geo, x, yy, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, yy, z); m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };

  // the bedrock plinth the sculpture is cut from
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(84, 2.4, 23), new THREE.MeshStandardMaterial({ map: texSphinx, color: 0x9a8c70, roughness: 1, bumpMap: texJoint, bumpScale: 0.3 }));
  plinth.position.set(0, -0.6, 0); plinth.receiveShadow = true; g.add(plinth);

  // body: haunches high and wide, the back dipping, the chest narrower and lifted
  put(loftX([
    { x: -35.0, y0: 1.6, y1: 9.8, hw: 3.8, sq: 3.0 },
    { x: -33.0, y0: 1.1, y1: 10.8, hw: 4.6, sq: 2.8 },
    { x: -29.0, y0: 1.0, y1: 11.3, hw: 5.2, sq: 2.7 },
    { x: -24.0, y0: 1.0, y1: 11.4, hw: 5.5, sq: 2.7 },
    { x: -18.0, y0: 1.0, y1: 11.0, hw: 5.3, sq: 2.7 },
    { x: -11.0, y0: 1.0, y1: 10.2, hw: 4.9, sq: 2.7 },
    { x: -4.0, y0: 1.0, y1: 9.9, hw: 4.7, sq: 2.7 },
    { x: 3.0, y0: 1.0, y1: 10.2, hw: 4.6, sq: 2.7 },
    { x: 9.0, y0: 1.0, y1: 11.4, hw: 4.4, sq: 2.6 },
    { x: 14.0, y0: 1.2, y1: 12.2, hw: 4.0, sq: 2.5 },
    { x: 17.0, y0: 1.8, y1: 12.0, hw: 3.3, sq: 2.3 },
  ], 18, 0.9), 0, 0, 0);

  // forelegs: outside the body line, the top edge stepping down from the breast to the paws
  for (const zz of [2.9, -2.9]) {
    put(loftX([
      { x: 15.0, y0: 1.1, y1: 11.8, hw: 2.4, sq: 3.0 },
      { x: 19.0, y0: 1.1, y1: 6.4, hw: 2.3, sq: 3.0 },
      { x: 24.0, y0: 1.1, y1: 4.9, hw: 2.2, sq: 3.0 },
      { x: 30.0, y0: 1.1, y1: 4.0, hw: 2.1, sq: 3.0 },
      { x: 34.5, y0: 1.1, y1: 3.1, hw: 2.2, sq: 3.2 },
      { x: 37.0, y0: 1.1, y1: 2.6, hw: 2.0, sq: 3.2 },
    ], 14, 0.4), 0, 0, zz);
    for (let i = 0; i < 4; i++) {
      put(new THREE.BoxGeometry(1.6, 0.7, 0.62), 36.2, 1.75, zz + (i - 1.5) * 0.78);
    }
  }
  // hind paws tucked forward of the haunches
  for (const zz of [4.2, -4.2]) {
    put(loftX([
      { x: -25.0, y0: 1.0, y1: 5.2, hw: 1.7, sq: 2.8 },
      { x: -20.0, y0: 1.0, y1: 3.4, hw: 1.7, sq: 2.8 },
      { x: -16.0, y0: 1.0, y1: 2.6, hw: 1.8, sq: 2.8 },
    ], 16, 0.35), 0, 0, zz);
  }
  // tail curled along the right haunch
  put(loftX([
    { x: -34.5, y0: 3.6, y1: 5.2, hw: 0.75, sq: 2.0 },
    { x: -31.0, y0: 2.4, y1: 4.2, hw: 0.7, sq: 2.0 },
    { x: -27.0, y0: 1.4, y1: 3.2, hw: 0.7, sq: 2.0 },
    { x: -23.0, y0: 1.1, y1: 2.4, hw: 0.65, sq: 2.0 },
  ], 12, 0.2), 0, 0, 4.55);

  // neck rising off the shoulders
  put(loftY([
    { y: 11.0, cx: 8.4, hd: 4.0, hw: 3.7, sq: 2.6 },
    { y: 12.4, cx: 8.4, hd: 3.8, hw: 3.4, sq: 2.6 },
    { y: 13.6, cx: 8.4, hd: 3.6, hw: 3.1, sq: 2.6 },
  ], 16, 0.35), 0, 0, 0);

  // the nemes: wings flare wide at the chin, the crown narrows and tips back
  put(loftY([
    { y: 12.8, cx: 8.6, hd: 3.4, hw: 2.9, sq: 2.6 },
    { y: 13.8, cx: 8.5, hd: 4.0, hw: 3.4, sq: 2.9 },
    { y: 15.2, cx: 8.4, hd: 3.9, hw: 3.2, sq: 2.9 },
    { y: 16.8, cx: 8.5, hd: 3.7, hw: 2.9, sq: 2.7 },
    { y: 18.4, cx: 8.7, hd: 3.2, hw: 2.5, sq: 2.6 },
    { y: 19.6, cx: 8.9, hd: 2.5, hw: 1.9, sq: 2.3 },
    { y: 20.0, cx: 9.1, hd: 1.7, hw: 1.2, sq: 2.0 },
  ], 18, 0.4), 0, 0, 0);

  // the face inside the nemes frame
  put(loftX([
    { x: 11.8, y0: 13.5, y1: 18.3, hw: 1.75, sq: 2.6 },
    { x: 13.0, y0: 13.7, y1: 18.1, hw: 1.6, sq: 2.6 },
    { x: 13.8, y0: 14.2, y1: 17.5, hw: 1.25, sq: 2.4 },
  ], 14, 0.28), 0, 0, 0);
  put(new THREE.BoxGeometry(0.7, 0.4, 3.0), 13.7, 17.2, 0);
  put(new THREE.BoxGeometry(0.8, 1.1, 1.0), 13.9, 16.1, 0);
  put(new THREE.BoxGeometry(0.45, 0.3, 2.0), 13.8, 15.2, 0);
  put(new THREE.BoxGeometry(0.8, 0.8, 1.4), 13.6, 14.6, 0);
  put(new THREE.ConeGeometry(0.26, 1.0, 8), 13.9, 18.1, 0, 0.35, 0, 0);

  // the lappets, and the wings sweeping back over the shoulders
  for (const zz of [3.1, -3.1]) {
    put(new THREE.BoxGeometry(3.0, 5.4, 0.8), 11.0, 10.8, zz, zz > 0 ? 0.05 : -0.05, 0, 0);
    put(new THREE.BoxGeometry(6.0, 1.8, 0.7), 7.0, 13.2, zz, 0, zz > 0 ? 0.06 : -0.06, 0);
  }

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
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xd0c1a2, roughness: 1 });
  const N = 900, inst = new THREE.InstancedMesh(geo, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const centres = [[-1200, 220, 150], [-1255, 150, 90], [-150, -140, 150], [120, -60, 170], [-330, 200, 150], [-560, 600, 140], [-700, 380, 200]];
  for (let i = 0; i < N; i++) {
    const c = centres[(rnd() * centres.length) | 0];
    const ang = rnd() * 6.283, r = Math.pow(rnd(), 0.6) * c[2];
    const x = c[0] + Math.cos(ang) * r, z = c[1] + Math.sin(ang) * r;
    const s = 0.35 + Math.pow(rnd(), 2.4) * 3.2;
    pos.set(x, terrainH(x, z) - s * 0.12, z);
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
scatterRocks();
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
  const mat = new THREE.MeshStandardMaterial({ map: texLime, color: 0x9c8f75, roughness: 1, flatShading: true });
  const N = 190, inst = new THREE.InstancedMesh(g, mat, N);
  inst.castShadow = inst.receiveShadow = true;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const centres = [[-320, 210, 240], [-700, 400, 500], [200, -200, 380], [-1150, 220, 300], [-120, 760, 300]];
  for (let i = 0; i < N; i++) {
    const c = centres[(rnd() * centres.length) | 0];
    const ang = rnd() * 6.283, r = Math.pow(rnd(), 0.55) * c[2];
    const x = c[0] + Math.cos(ang) * r, z = c[1] + Math.sin(ang) * r;
    const sz = 5 + Math.pow(rnd(), 1.8) * 26;
    pos.set(x, terrainH(x, z) - 1.1 + rnd() * 0.3, z);
    q.setFromEuler(new THREE.Euler((rnd() - .5) * 0.05, rnd() * 6.28, (rnd() - .5) * 0.05));
    sc.set(sz * (0.7 + rnd() * 0.6), 0.8 + rnd() * 1.6, sz * (0.7 + rnd() * 0.6));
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
  const shelfGeo = new THREE.IcosahedronGeometry(1, 1);
  {
    const a = shelfGeo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i), y = a.getY(i), z = a.getZ(i);
      const k = 0.82 + 0.30 * vnoise(x * 3.1 + 2, z * 2.7 - 4);
      a.setXYZ(i, x * k, y * k * 0.78, z * k);
    }
    shelfGeo.computeVertexNormals();
  }
  const shelfMat = new THREE.MeshStandardMaterial({ map: texLime, color: 0xc6b696, roughness: 1, flatShading: true, bumpMap: texJoint, bumpScale: 0.35 });
  const spots = [[-1150, 205, 16, 4.5, 11], [-1120, 252, 11, 3.2, 8], [-1250, 168, 9, 2.6, 7], [-1075, 300, 20, 5.5, 13], [-985, 196, 13, 3.6, 9], [-1160, 120, 18, 4.2, 12]];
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
  vel: new THREE.Vector3(), crouch: false, run: false, eye: 1.65, bob: 0,
};
const keys = {};
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyC') player.crouch = !player.crouch;
  if (e.code === 'KeyF') toggleLight();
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
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.3, Math.min(1.3, player.pitch - e.movementY * 0.0022));
});
// touch look + stick
const touch = { id: null, lx: 0, ly: 0, active: false };
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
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
  if (k === 'hud') document.body.classList.toggle('hud');
}));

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

let started = false, t0 = performance.now(), last = t0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (started) {
    const sp = (player.run ? 5.0 : 1.6) * (player.crouch ? 0.55 : 1);
    const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
    const wish = new THREE.Vector3(-sy * f + cy * s, 0, -cy * f - sy * s);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(sp);
    player.vel.lerp(wish, 1 - Math.pow(0.0016, dt));
    player.pos.x += player.vel.x * dt; player.pos.z += player.vel.z * dt;
    collide(player.pos);
    const gh = terrainH(player.pos.x, player.pos.z);
    player.pos.y = lerp(player.pos.y || gh, gh, 1 - Math.pow(0.0001, dt));
    const speed = player.vel.length();
    player.bob += dt * speed * 2.4;
    const eye = player.crouch ? 1.15 : player.eye;
    const bobY = Math.sin(player.bob) * Math.min(0.035, speed * 0.012);
    camera.position.set(player.pos.x, player.pos.y + eye + bobY, player.pos.z);
    camera.rotation.set(0, 0, 0);
    camera.rotateY(player.yaw); camera.rotateX(player.pitch);
    // moon shadow follows the player
    moon.position.set(player.pos.x + MOON_DIR.x * 500, player.pos.y + MOON_DIR.y * 500, player.pos.z + MOON_DIR.z * 500);
    moon.target.position.set(player.pos.x, player.pos.y, player.pos.z);
    moon.target.updateMatrixWorld();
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
}
function begin(x, z, yaw, pitch) {
  if (x !== undefined) setPose(x, z, yaw, pitch);
  started = true; $('title').classList.add('off'); $('load').classList.add('off');
  $('cont').style.display = 'none';
  try { localStorage.setItem('giza_started', '1'); } catch (e) { }
}
$('start').onclick = () => begin();
$('startNear').onclick = () => begin(4, -138, Math.PI, 0.06);
$('cont').onclick = () => {
  try {
    const s = JSON.parse(localStorage.getItem('giza_save_v1') || 'null');
    if (s) { begin(s.x, s.z, s.yaw, s.pitch || 0.02); return; }
  } catch (e) { }
  begin();
};
if (localStorage.getItem('giza_started')) $('cont').style.display = '';
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// capture / debug API
window.__giza = {
  ready: true,
  teleport: (x, z, yaw = player.yaw, pitch = 0.02) => { setPose(x, z, yaw, pitch); started = true; $('title').classList.add('off'); $('load').classList.add('off'); },
  look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
  fov: (v) => { camera.fov = v; camera.updateProjectionMatrix(); },
  hideUI: () => document.body.classList.add('hud'),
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
