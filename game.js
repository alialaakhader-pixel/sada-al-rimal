import * as THREE from 'three';
import { hipAngleFor, advancePhase, legCurve, armCurve } from './movement.js';
import { SKILLS, SKILL_IDS, createState, train, award, effectsFor, serialize, deserialize, MAX_LEVEL, LEVEL_COST, EFFECTS } from './skills.js';
import { LOGICAL, normBone, boneIndex, pickBone, logicalBones, captureRest, flexAxes as flexAxesOf } from './rig.js';
import { createAnubisGuardian, createMummyGuardian, createKareemFieldGear } from './models-pro.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { clone as skClone } from './lib/SkeletonUtils.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from './lib/RoomEnvironment.js';
import { EffectComposer } from './lib/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './lib/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './lib/postprocessing/OutputPass.js';

const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');

// ---------- renderer / scene ----------
let renderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', precision: 'highp' }); } catch (e) { if (window.__showErr) __showErr('WebGL مش شغال على المتصفح ده: ' + e.message); throw e; }
// Higher internal resolution and hardware anisotropy reduce the soft/pixelated look without forcing full native 3x DPR on mobile.
const renderDpr = isTouch ? Math.min(devicePixelRatio || 1, 1.75) : Math.min(devicePixelRatio || 1, 2.25);
renderer.setPixelRatio(renderDpr);
const maxAnisotropy = renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function' ? renderer.capabilities.getMaxAnisotropy() : 4;
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.toneMappingExposure = 1.08;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55; } catch (e) { console.warn('env failed', e); }
const SUNSET = new THREE.Color(0xd9824a);
scene.background = SUNSET;
scene.fog = new THREE.FogExp2(0xc98a58, 0.0065);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 900);
let composer = null;
if (!isTouch) { try { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .35, .6, .85)); composer.addPass(new OutputPass()); } catch (e) { composer = null; } }
addEventListener('resize', () => { if (composer) composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

let skyMat;
// sky gradient dome
{
  const g = new THREE.SphereGeometry(500, 24, 16);
  const m = skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { n: { value: 0 } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float n;varying vec3 p;
float h3(vec3 q){q=fract(q*0.3183099+vec3(0.11,0.17,0.13));q*=17.0;return fract(q.x*q.y*q.z*(q.x+q.y+q.z));}
void main(){
  vec3 d=normalize(p); float h=d.y;
  vec3 a=vec3(.95,.55,.28),b=vec3(.35,.22,.38),c=vec3(.08,.07,.17);
  vec3 col=mix(a,b,smoothstep(0.,.25,h)); col=mix(col,c,smoothstep(.2,.8,h));
  col=mix(col,vec3(.02,.03,.08)+vec3(.04,.05,.1)*smoothstep(0.,.5,1.-h),n);
  col+=vec3(.10,.13,.21)*exp(-abs(h)*13.0)*n;
  col+=vec3(.17,.11,.07)*exp(-abs(h)*55.0)*n;
  if(n>0.01){
    vec3 g=floor(d*130.0), f=fract(d*130.0);
    float sh=h3(g);
    vec3 sc=vec3(h3(g+1.3),h3(g+2.7),h3(g+4.1));
    float sd=length(f-sc);
    float dens=0.45+0.55*h3(floor(d*7.0)+vec3(3.1,1.7,5.3));
    float star=smoothstep(0.34,0.03,sd)*step(0.78-0.30*dens,sh)*smoothstep(0.02,0.28,h);
    float big=smoothstep(0.42,0.03,sd)*step(0.95-0.04*dens,sh)*smoothstep(0.02,0.28,h);
    col+=vec3(0.82,0.88,1.0)*(star*0.85+big*0.9)*n*dens;
    vec3 md=normalize(vec3(-0.46,0.40,-0.76));
    float mdot=max(dot(d,md),0.0);
    float disc=smoothstep(0.99925,0.99955,mdot);
    float halo=pow(mdot,1400.0)*0.22+pow(mdot,90.0)*0.045;
    col+=vec3(1.0,0.95,0.84)*(disc*1.15+halo)*n;
  }
  gl_FragColor=vec4(col,1.);
}` });
  scene.add(new THREE.Mesh(g, m));
}
const sun = new THREE.DirectionalLight(0xffb070, 2.2);
sun.position.set(-60, 28, -40);
sun.castShadow = true; sun.shadow.mapSize.set(isTouch ? 1536 : 3072, isTouch ? 1536 : 3072); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 });
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffc89a, 0x5a3a24, 1.0);
scene.add(hemi);
// Moonlight: a cool directional light from the same direction as the moon drawn
// in the sky shader, so the sand has shape at night instead of flat colour.
const moonLight = new THREE.DirectionalLight(0xa9c2ff, 0);
moonLight.position.set(-138, 62, -228);
moonLight.castShadow = true;
// A tight frustum around the player keeps the moon shadow crisp enough to read
// on open sand instead of dissolving into the noise of a wide map.
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 200, far: 360 });
moonLight.shadow.bias = -0.0004; moonLight.shadow.normalBias = .02;
moonLight.shadow.camera.updateProjectionMatrix();
scene.add(moonLight, moonLight.target);

// ---------- procedural textures ----------
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.max(1, Math.min(maxAnisotropy || 4, isTouch ? 4 : 8)); return t;
}
const noise = (ctx, w, h, n, a) => { for (let i = 0; i < n; i++) { ctx.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * a})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); } };
// Soft contact shadows: a dark blob decal under each object, so nothing reads
// as pasted on the sand. Cheap enough for a phone, unlike a second shadow map.
const blobTex = canvasTex(64, 64, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.85)'); g.addColorStop(.45, 'rgba(0,0,0,.5)'); g.addColorStop(.78, 'rgba(0,0,0,.16)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
function blobShadow(parent, rx, rz, op, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), new THREE.MeshBasicMaterial({ map: blobTex, color: 0x000000, transparent: true, opacity: op === undefined ? .72 : op, depthWrite: false, fog: true }));
  m.rotation.x = -Math.PI / 2; m.position.y = y === undefined ? .025 : y; m.renderOrder = 1; parent.add(m); return m;
}
const sandTex = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#c99a5f'; x.fillRect(0, 0, w, h); noise(x, w, h, 9000, .12); for (let i = 0; i < 30; i++) { x.strokeStyle = 'rgba(120,80,40,.12)'; x.beginPath(); const y = Math.random() * h; x.moveTo(0, y); x.bezierCurveTo(w / 3, y + 12, 2 * w / 3, y - 12, w, y); x.stroke(); } }, [60, 60]);
const wallTex = canvasTex(512, 512, (x, w, h) => {
  x.fillStyle = '#b9a07c'; x.fillRect(0, 0, w, h); noise(x, w, h, 12500, .14);
  const rowH = 64, blockW = 112;
  for (let row = 0; row < 8; row++) {
    const y = row * rowH;
    x.strokeStyle = 'rgba(63,43,27,.28)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(0, y); x.lineTo(w, y + (Math.random() - .5) * 3); x.stroke();
    x.strokeStyle = 'rgba(255,225,177,.16)'; x.lineWidth = 1;
    x.beginPath(); x.moveTo(0, y + 4); x.lineTo(w, y + 4); x.stroke();
    const offset = row % 2 ? -blockW / 2 : 0;
    for (let col = -1; col < 6; col++) {
      const xx = offset + col * blockW + (Math.random() - .5) * 5;
      x.strokeStyle = 'rgba(65,46,29,.22)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(xx, y + 2); x.lineTo(xx + (Math.random() - .5) * 5, y + rowH - 2); x.stroke();
      x.strokeStyle = 'rgba(255,229,190,.12)'; x.lineWidth = 1;
      x.beginPath(); x.moveTo(xx + 3, y + 2); x.lineTo(xx + 3, y + rowH - 2); x.stroke();
    }
  }
  for (let i = 0; i < 28; i++) {
    const sx = Math.random() * w, sy = Math.random() * h;
    x.strokeStyle = 'rgba(52,39,28,.2)'; x.lineWidth = 1; x.beginPath();
    x.moveTo(sx, sy); x.lineTo(sx + (Math.random() - .5) * 18, sy + 8 + Math.random() * 22);
    x.lineTo(sx + (Math.random() - .5) * 26, sy + 20 + Math.random() * 28); x.stroke();
  }
}, [3, 1]);
const floorTex = canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#6b4a30'; x.fillRect(0, 0, w, h); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#7a5638' : '#5e4029'; x.fillRect(0, i * 32, w, 30); } noise(x, w, h, 3000, .12); }, [6, 6]);
const woodTex = canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#4a2f1b'; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(0,0,0,${Math.random() * .25})`; x.beginPath(); x.moveTo(0, Math.random() * h); x.lineTo(w, Math.random() * h); x.stroke(); } });

// ---------- ground + desert ----------
// Two scales of sand: fine grain near the camera, broad dune bands further out.
const sandFine = canvasTex(512, 512, (x, w, h) => {
  x.fillStyle = '#c99a5f'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { const g = Math.random(); x.fillStyle = `rgba(${g < .5 ? '86,58,30' : '255,232,196'},${Math.random() * .16})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.2, 1 + Math.random() * 2.2); }
  for (let i = 0; i < 220; i++) { x.strokeStyle = `rgba(${Math.random() < .5 ? '120,80,40' : '244,220,184'},${.03 + Math.random() * .05})`; x.lineWidth = .5 + Math.random() * .8; const y = Math.random() * h, len = 20 + Math.random() * 90, x0 = Math.random() * w; x.beginPath(); x.moveTo(x0, y); x.quadraticCurveTo(x0 + len * .5, y + (Math.random() - .5) * 8, x0 + len, y); x.stroke(); }
}, [400, 400]);
// Broad moonlit patches: soft overlapping radial blobs, never straight bands.
// Hard-edged strips on sand read as painted stripes, so every edge here fades out.
const duneTex = canvasTex(1024, 1024, (x, w, h) => {
  x.clearRect(0, 0, w, h);
  for (let i = 0; i < 38; i++) {
    const cx = Math.random() * w, cy = Math.random() * h, r = 110 + Math.random() * 230;
    const light = Math.random() < .5;
    const col = light ? '255,240,214' : '40,27,16';
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(' + col + ',' + (light ? .13 : .19) + ')');
    g.addColorStop(.55, 'rgba(' + col + ',' + (light ? .05 : .08) + ')');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    x.save(); x.translate(cx, cy); x.rotate(Math.random() * 3.14); x.scale(1, .45 + Math.random() * .55); x.translate(-cx, -cy);
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill(); x.restore();
  }
}, [1, 1]);
const groundGeo = new THREE.PlaneGeometry(1200, 1200, 110, 110);
{ const pa = groundGeo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const gx = pa.getX(i), gz = pa.getY(i);
    // The plane is rotated -PI/2 about X, so local +Y maps to world -Z. Use the
    // world Z here or the flat village square lands at z = -32 instead of +32.
    const dc = Math.hypot(gx - 62, (-gz) - 32);         // keep the village square flat
    const flat = Math.min(1, Math.max(0, (dc - 32) / 30));
    const und = Math.sin(gx * .055 + 1.3) * Math.cos(gz * .048 - .7) * .55 + Math.sin(gx * .019 - .4) * Math.cos(gz * .023 + 1.1) * 1.15 + Math.sin((gx + gz) * .008) * 1.1;
    pa.setZ(i, und * flat);
  }
  groundGeo.computeVertexNormals(); }
const sandPh = new THREE.TextureLoader().load('assets/tex/ph/dense_sand_diff.jpg');
sandPh.wrapS = sandPh.wrapT = THREE.RepeatWrapping; sandPh.colorSpace = THREE.SRGBColorSpace;
sandPh.repeat.set(300, 300); sandPh.anisotropy = 4;
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: sandPh, bumpMap: sandFine, bumpScale: 2.1, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
let duneOverlay = null;
{ const ov = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: duneTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
  duneOverlay = ov;
  ov.rotation.x = -Math.PI / 2; ov.position.y = .02; ov.renderOrder = .5; scene.add(ov); }
// The desert surface undulates by up to a few metres, so it pokes through any
// interior built at y = 0 and swallows the character's legs. Hide it indoors.
let horizonRidges = null;
function setOutdoorSurface(v) {
  // Sink the desert under the interior instead of hiding it: hiding leaves holes
  // in rooms whose own floor does not reach the walls, and the sky shows through.
  const y = v ? 0 : -3.4;
  ground.position.y = y;
  if (duneOverlay) duneOverlay.position.y = y + .02;
  // the far horizon cones are huge and their bases cut into the rooms, so they
  // are hidden indoors rather than left to paint blue slabs across the floor
  if (horizonRidges) horizonRidges.visible = !!v;
}
// stones and dry scrub so the ground is not a bare coloured plane
{ const sg = new THREE.DodecahedronGeometry(.26, 0), sm = new THREE.MeshStandardMaterial({ color: 0x6d6353, roughness: 1, flatShading: true });
  const im = new THREE.InstancedMesh(sg, sm, 140); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler();
  for (let i = 0; i < 140; i++) {
    // Cluster the stones in a few groups: an even scatter reads as noise, groups
    // give the eye something to land on.
    const CL = [[34, 18], [44, 45], [58, 15], [71, 41], [80, 25], [50, 31]];
    const c = CL[i % CL.length];
    const x = c[0] + (Math.random() - .5) * 7.5, z = c[1] + (Math.random() - .5) * 7.5;
    const sc = .28 + Math.random() * .75; P.set(x, sc * .22, z); E.set(Math.random() * 3, Math.random() * 3, Math.random() * 3); Q.setFromEuler(E); S.set(sc, sc * (.6 + Math.random() * .5), sc);
    M.compose(P, Q, S); im.setMatrixAt(i, M);
  }
  im.instanceMatrix.needsUpdate = true; im.castShadow = false; scene.add(im);
  // Dry desert scrub: a clump of thin straw-coloured spikes, not a solid blob.
  // Small, sparse and dry, so it reads as scrub instead of a rock painted green.
  { const twig = new THREE.ConeGeometry(.045, .60, 4, 1);
    const twigM = new THREE.MeshStandardMaterial({ color: 0x4e412a, roughness: 1 });
    const CLU = [[36, 22], [47, 40], [61, 18], [74, 38], [55, 33], [82, 28]];
    const n = CLU.length, per = 7;
    const bi = new THREE.InstancedMesh(twig, twigM, n * per);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const cx = CLU[i][0] + (Math.random() - .5) * 4, cz = CLU[i][1] + (Math.random() - .5) * 4, sc = .8 + Math.random() * .5;
      for (let j = 0; j < per; j++) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * .26;
        P.set(cx + Math.cos(a) * r, .30 * sc, cz + Math.sin(a) * r);
        E.set((Math.random() - .5) * .55, Math.random() * 3, (Math.random() - .5) * .55);
        Q.setFromEuler(E); S.set(sc, sc * (.85 + Math.random() * 1.0), sc);
        M.compose(P, Q, S); bi.setMatrixAt(k++, M);
      }
    }
    bi.instanceMatrix.needsUpdate = true; bi.castShadow = true; scene.add(bi); }
}
// ---------- distant horizon: ridges, palms and haze so the desert does not end at a line ----------
{ const ridgeM = new THREE.MeshBasicMaterial({ color: 0x22304c, fog: true });
  horizonRidges = new THREE.Group(); scene.add(horizonRidges);
  const ridgeM2 = new THREE.MeshBasicMaterial({ color: 0x18233a, fog: true });
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2 + Math.random() * .12, dist = 150 + Math.random() * 120;
    const w = 80 + Math.random() * 150, hh = 7 + Math.random() * 15;
    const m = new THREE.Mesh(new THREE.ConeGeometry(w * .5, hh, 5, 1), i % 3 ? ridgeM : ridgeM2);
    m.position.set(62 + Math.cos(a) * dist, hh * .32, 32 + Math.sin(a) * dist);
    m.rotation.y = Math.random() * 3; m.scale.z = .45 + Math.random() * .5; horizonRidges.add(m);
  }
  const barkTex = canvasTex(64, 256, (x, w, h) => {
    x.fillStyle = '#5b4630'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const yy = i * 5.6 + Math.random() * 2;
      x.fillStyle = `rgba(${28 + Math.random() * 30 | 0},${20 + Math.random() * 22 | 0},${12 + Math.random() * 16 | 0},.55)`;
      x.fillRect(0, yy, w, 2 + Math.random() * 2.4);
      x.fillStyle = 'rgba(196,166,120,.16)'; x.fillRect(0, yy + 3, w, 1.2);
    }
    for (let i = 0; i < 200; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * .12})`; x.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
  });
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping; barkTex.repeat.set(1, 3);
  const palmBark = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: .12, color: 0xb9a488, roughness: 1 });
  const palmBark2 = new THREE.MeshStandardMaterial({ map: barkTex, color: 0x8f7a5e, roughness: 1 });
  const palmTrunk = new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 1 });
  const palmLeaf = new THREE.MeshStandardMaterial({ color: 0x33452c, roughness: .85, side: THREE.DoubleSide });
  const palmLeaf2 = new THREE.MeshStandardMaterial({ color: 0x465a34, roughness: .8, side: THREE.DoubleSide });
  for (let i = 0; i < 16; i++) {
    const a = Math.random() * Math.PI * 2, dist = 46 + Math.random() * 46;
    const g = new THREE.Group(); g.position.set(62 + Math.cos(a) * dist, 0, 32 + Math.sin(a) * dist); g.rotation.y = Math.random() * 3;
    const ph = 15 + Math.random() * 6;
    // one bent, tapering trunk with bark rings instead of stacked cylinders
    const lean = (Math.random() - .5) * .7;
    const trunkGeo = new THREE.CylinderGeometry(.17, .42, ph, 10, 18);
    const tp = trunkGeo.attributes.position;
    for (let i = 0; i < tp.count; i++) {
      const tt = (tp.getY(i) + ph / 2) / ph;
      tp.setX(i, tp.getX(i) + lean * tt * tt * ph * .34);
      tp.setZ(i, tp.getZ(i) + Math.sin(tt * 2.6) * .1);
    }
    trunkGeo.computeVertexNormals();
    const trunk = new THREE.Mesh(trunkGeo, palmBark);
    trunk.position.y = ph / 2; trunk.castShadow = true; g.add(trunk);
    for (let k = 0; k < 5; k++) {
      const cr = new THREE.Mesh(new THREE.CylinderGeometry(.3 - k * .03, .34 - k * .03, .16, 9), palmBark2);
      cr.position.set(lean * Math.pow(.8 + k * .04, 2) * ph * .34, ph * (.78 + k * .045), 0);
      cr.castShadow = true; g.add(cr);
    }
    const crownY = ph + .1, crownX = Math.sin(lean) * ph * .25;
    // fronds: tapered blades that arc out and droop, so the moon catches them
    for (let k = 0; k < 9; k++) {
      const an = k / 9 * Math.PI * 2 + Math.random() * .2, len = 3.4 + Math.random() * 1.8;
      const fr = new THREE.Group(); fr.position.set(crownX, crownY, 0); fr.rotation.y = an;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(.52, len, 3, 1, false), k % 2 ? palmLeaf : palmLeaf2);
      blade.rotation.z = -Math.PI / 2 + .55; blade.position.set(len * .42, -.35, 0); blade.scale.z = .22; blade.castShadow = true;
      fr.add(blade);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(.3, len * .55, 3, 1, false), k % 2 ? palmLeaf2 : palmLeaf);
      tip.rotation.z = -Math.PI / 2 + .95; tip.position.set(len * .82, -1.05, 0); tip.scale.z = .2; tip.castShadow = true;
      fr.add(tip); g.add(fr);
    }
    blobShadow(g, 3.6, 3.6, .38);
    scene.add(g);
  }
  const hazeTex = canvasTex(8, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(40,60,105,0)'); gr.addColorStop(.62, 'rgba(58,78,120,.30)'); gr.addColorStop(1, 'rgba(92,104,132,.62)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(300, 300, 46, 40, 1, true), new THREE.MeshBasicMaterial({ map: hazeTex, transparent: true, depthWrite: false, side: THREE.BackSide, fog: false }));
  haze.position.y = 22; haze.renderOrder = -2; scene.add(haze);
}
// dunes
for (let i = 0; i < 26; i++) {
  const r = 30 + Math.random() * 60;
  const d = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1, color: 0xe0b078 }));
  const a = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 260;
  d.position.set(Math.cos(a) * dist, -r * .78, Math.sin(a) * dist);
  d.scale.y = .38; scene.add(d);
}
// pyramid (user-supplied, CC-BY 4.0, credits in credits.html)
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const ktx2Loader = new KTX2Loader()
  .setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/basis/')
  .detectSupport(renderer);
loader.setKTX2Loader(ktx2Loader);
loader.load('assets/pyramid/scene.glb', gltf => {
  const m = gltf.scene;
  const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new THREE.Vector3());
  const s = 90 / Math.max(size.x, size.z);
  m.scale.setScalar(s);
  const b2 = new THREE.Box3().setFromObject(m);
  m.position.set(-110, -b2.min.y, -170);
  m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = !isTouch; if (o.material) o.material.fog = true; } });
  scene.add(m);
  const m2 = m.clone(); m2.scale.multiplyScalar(.7); m2.position.set(-30, -b2.min.y * .7, -230); scene.add(m2);
  pyramidLoaded = true;
}, undefined, e => console.warn('pyramid failed', e));
let pyramidLoaded = false;
const bigAssets = {};
function loadBig(name, url, place) {
  loader.load(url, gltf => {
    const m = gltf.scene; m.traverse(o => { if (o.isMesh) { o.frustumCulled = true; if (o.material) o.material.fog = true; } });
    const b = new THREE.Box3().setFromObject(m); const sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    console.log(name, 'bounds', sz.x.toFixed(1), sz.y.toFixed(1), sz.z.toFixed(1), 'min.y', b.min.y.toFixed(1));
    place(m, b, sz, c); scene.add(m); bigAssets[name] = m;
  }, undefined, e => console.warn(name, 'failed', e));
}
function loadWorld() {
  if (isTouch) return; // phones: skip the 50 MB backdrops (memory/load time)
  loadBig('desert', 'assets/desert/scene.gltf', (m, b, sz, c) => { const s = 900 / Math.max(sz.x, sz.z); m.scale.setScalar(s); m.position.set(-c.x * s + 0, -b.max.y * s * .0 - b.min.y * s - 3, -c.z * s - 80); });
  loadBig('giza', 'assets/giza/scene-opt.glb', (m, b, sz, c) => { const s = 420 / Math.max(sz.x, sz.z); m.scale.setScalar(s); m.position.set(-c.x * s + 40, -b.min.y * s, -c.z * s - 520); });
}


// ---------- user-supplied models (all CC0 / CC-BY / CC-BY-SA, see credits.html) ----------
const gltfCache = {};
function getGLTF(url) { return gltfCache[url] || (gltfCache[url] = new Promise((res, rej) => loader.load(url, res, undefined, rej))); }
// A phone renders the shadow map in a second pass, so every mesh that casts one
// costs twice. Pebbles and small props read the same without their own shadow,
// so they are dropped from the shadow pass after the world and each chapter build.
let shadowPruned = 0;
function pruneShadowCasters(minR = .35) {
  let n = 0;
  scene.traverse(o => {
    if (!o.isMesh || !o.castShadow || o.isInstancedMesh) return;
    const g = o.geometry; if (!g) return;
    if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch (e) { return; } }
    const r = (g.boundingSphere ? g.boundingSphere.radius : 0) * Math.max(o.scale.x, o.scale.y, o.scale.z);
    if (r > 0 && r < minR) { o.castShadow = false; n++; }
  });
  shadowPruned = n;
  return n;
}
function placeModel(url, { size, along = 'max', x, y = 0, z, ry = 0, rx = 0, rz = 0, solid = 0, name }) {
  getGLTF(url).then(gltf => {
    const m = gltf.scene.clone(true); m.updateMatrixWorld(true);
    let b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3());
    const dim = along === 'y' ? sz.y : Math.max(sz.x, sz.y, sz.z);
    const s = size / dim; m.scale.setScalar(s);
    const g = new THREE.Group(); g.add(m);
    g.rotation.set(rx, ry, rz); g.updateMatrixWorld(true);
    b = new THREE.Box3().setFromObject(g); const c = b.getCenter(new THREE.Vector3());
    m.position.set(-c.x, -b.min.y, -c.z); g.position.set(x, y, z);
    g.traverse(o => { if (o.isMesh) { o.castShadow = !isTouch; o.receiveShadow = !isTouch; if (o.material) o.material.envMapIntensity = .6; } });
    scene.add(g); models[name] = g;
    if (solid) walls.push({ minX: x - solid, maxX: x + solid, minZ: z - solid, maxZ: z + solid, id: name });
    console.log('model', name, 'ok');
  }).catch(e => console.warn(name, 'failed', e));
}
const models = {};
function loadModels() {
  placeModel('assets/scarab/scene.glb', { size: .16, x: -9.3, y: .8, z: -6.7, name: 'scarab' });
  placeModel('assets/cat/scene.glb', { size: .55, along: 'y', x: -1.8, y: 1.8, z: 7.2, ry: Math.PI, name: 'cat' });
  placeModel('assets/khopesh/scene.glb', { size: 1.3, x: -9.82, y: 1.5, z: -3.6, ry: Math.PI / 2, rz: Math.PI / 2, name: 'khopesh' });
  placeModel('assets/pillars/scene.glb', { size: 2.9, along: 'y', x: 17.6, y: 0, z: -5, ry: -Math.PI / 2, solid: .7, name: 'pillars' });
  decorHouse();
}

// ---------- house ----------

// ================= shared humanoid clip library =================
// KayKit Adventurers (CC0, Kay Lousberg) supplies the clip set: walk, run,
// lie down / lie idle / stand up, jump start / air / land, dodge, interact.
// Every clip is retargeted at runtime onto the active hero rig with
// rest-relative deltas, so the hero keeps his own mesh and skeleton.
const HERO_RETARGET = !/[?&]nort=1/.test(location.search);
// KayKit clip bones -> logical joint, and logical joint -> whatever the target
// rig calls it. Works for the Mixamo boy (mixamorig:LeftArm_09) and for the
// Tevy human (upperarm_L) without a per-rig table.
// Quaternius Universal Animation Library (CC0) joint names, same logical joints.
const UAL_SRC = {
  'DEF-hips': 'hips', 'DEF-spine.001': 'spine', 'DEF-spine.003': 'chest', 'DEF-head': 'head',
  'DEF-upper_arm.L': 'upperarm_l', 'DEF-forearm.L': 'forearm_l', 'DEF-hand.L': 'hand_l',
  'DEF-upper_arm.R': 'upperarm_r', 'DEF-forearm.R': 'forearm_r', 'DEF-hand.R': 'hand_r',
  'DEF-thigh.L': 'thigh_l', 'DEF-shin.L': 'calf_l', 'DEF-foot.L': 'foot_l', 'DEF-toe.L': 'toe_l',
  'DEF-thigh.R': 'thigh_r', 'DEF-shin.R': 'calf_r', 'DEF-foot.R': 'foot_r', 'DEF-toe.R': 'toe_r'
};
const KAYKIT_SRC = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  'upperarm.l': 'upperarm_l', 'lowerarm.l': 'forearm_l', 'hand.l': 'hand_l',
  'upperarm.r': 'upperarm_r', 'lowerarm.r': 'forearm_r', 'hand.r': 'hand_r',
  'upperleg.l': 'thigh_l', 'lowerleg.l': 'calf_l', 'foot.l': 'foot_l', 'toes.l': 'toe_l',
  'upperleg.r': 'thigh_r', 'lowerleg.r': 'calf_r', 'foot.r': 'foot_r', 'toes.r': 'toe_r'
};
function retargetHumanoid(clip, srcRoot, dstRoot) {
  const src = boneIndex(srcRoot), dstLog = logicalBones(dstRoot), tracks = [];
  for (const t of clip.tracks) {
    const m = /^([^.]+)\.quaternion$/.exec(t.name); if (!m) continue;
    const sname = m[1].toLowerCase();
    const logical = KAYKIT_SRC[sname]; if (!logical) continue;
    const db = dstLog[logical]; if (!db) continue;
    const sb = src[normBone(sname)] || src[normBone(m[1])]; if (!sb) continue;
    const restS = sb.userData.__rest || sb.quaternion.clone();
    const restD = db.userData.__rest || db.quaternion.clone();
    const inv = restS.clone().invert(), q = new THREE.Quaternion(), tmp = new THREE.Quaternion();
    const v = t.values, out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 4) {
      q.set(v[i], v[i + 1], v[i + 2], v[i + 3]);
      tmp.copy(inv).multiply(q);
      q.copy(restD).multiply(tmp);
      out[i] = q.x; out[i + 1] = q.y; out[i + 2] = q.z; out[i + 3] = q.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(db.uuid + '.quaternion', Array.from(t.times), Array.from(out)));
  }
  if (!tracks.length) return null;
  return new THREE.AnimationClip('rt_' + clip.name, clip.duration, tracks);
}
// World-space bake: the source and target rigs have different rest
// orientations (KayKit is Blender-native, the boy is Mixamo), so copying local
// quaternion deltas tips the body the wrong way on the big poses such as lying
// down. This samples the clip, converts each bone to a world-space delta and
// solves the target's local rotation parent-first, which keeps the pose intact
// on any rig.
function worldQuat(o) { const q = new THREE.Quaternion(); o.getWorldQuaternion(q); return q; }
function boneDepth(o) { let d = 0, p = o.parent; while (p) { d++; p = p.parent; } return d; }
function bakeRetarget(clip, srcRoot, dstRoot, fps, srcMap) {
  fps = fps || 24; srcMap = srcMap || KAYKIT_SRC;
  const srcIdx = boneIndex(srcRoot), dstLog = logicalBones(dstRoot), pairs = [];
  for (const sname in srcMap) {
    const sb = srcIdx[normBone(sname)], db = dstLog[srcMap[sname]];
    if (sb && db) pairs.push({ sb, db });
  }
  if (pairs.length < 8) return null;
  pairs.sort((a, b) => boneDepth(a.db) - boneDepth(b.db));
  srcRoot.updateMatrixWorld(true); dstRoot.updateMatrixWorld(true);
  const srcRest = new Map(), dstRest = new Map(), dstRestLocal = new Map();
  for (const p of pairs) {
    srcRest.set(p, worldQuat(p.sb));
    dstRest.set(p, worldQuat(p.db));
    dstRestLocal.set(p, p.db.quaternion.clone());
  }
  const mixer = new THREE.AnimationMixer(srcRoot);
  const act = mixer.clipAction(clip); act.play();
  const times = [], samples = new Map(pairs.map(p => [p, []]));
  const dur = clip.duration, step = 1 / fps;
  for (let t = 0; t <= dur + 1e-4; t += step) {
    mixer.setTime(Math.min(t, dur));
    srcRoot.updateMatrixWorld(true);
    for (const p of pairs) { p.db.quaternion.copy(dstRestLocal.get(p)); }
    dstRoot.updateMatrixWorld(true);
    for (const p of pairs) {
      const delta = worldQuat(p.sb).multiply(srcRest.get(p).clone().invert());
      const desired = delta.multiply(dstRest.get(p));
      const parentW = p.db.parent ? worldQuat(p.db.parent) : new THREE.Quaternion();
      const local = parentW.invert().multiply(desired).normalize();
      p.db.quaternion.copy(local);
      p.db.updateMatrixWorld(true);
      samples.get(p).push(local.clone());
    }
    times.push(t);
  }
  act.stop(); mixer.uncacheClip(clip);
  for (const p of pairs) p.db.quaternion.copy(dstRestLocal.get(p));
  dstRoot.updateMatrixWorld(true);
  const tracks = [];
  for (const p of pairs) {
    const vals = new Float32Array(times.length * 4);
    const arr = samples.get(p);
    for (let i = 0; i < arr.length; i++) { vals[i * 4] = arr[i].x; vals[i * 4 + 1] = arr[i].y; vals[i * 4 + 2] = arr[i].z; vals[i * 4 + 3] = arr[i].w; }
    tracks.push(new THREE.QuaternionKeyframeTrack(p.db.uuid + '.quaternion', times.slice(), Array.from(vals)));
  }
  return new THREE.AnimationClip('bake_' + clip.name, dur, tracks);
}
function groundChild(g, m, targetH) {
  g.updateMatrixWorld(true);
  let bb = new THREE.Box3().setFromObject(m);
  const s = targetH / (bb.getSize(new THREE.Vector3()).y || targetH);
  m.scale.multiplyScalar(s);
  g.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(m);
  bb.applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert());
  const c = bb.getCenter(new THREE.Vector3());
  m.position.x -= c.x; m.position.z -= c.z; m.position.y -= bb.min.y;
  g.updateMatrixWorld(true);
  return bb;
}

function groundSkinned(g, m, targetH) {
  g.updateMatrixWorld(true);
  let bb = new THREE.Box3().setFromObject(m, true);
  const s = targetH / (bb.getSize(new THREE.Vector3()).y || targetH);
  m.scale.multiplyScalar(s);
  g.updateMatrixWorld(true);
  bb = new THREE.Box3().setFromObject(m, true);
  bb.applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert());
  const c = bb.getCenter(new THREE.Vector3());
  m.position.x -= c.x; m.position.z -= c.z; m.position.y -= bb.min.y;
  g.updateMatrixWorld(true);
  return bb;
}
// ---- mummy: Sketchfab model retargeted from the boy's walk clip ----
const RIG_MAP = { pelvis: 'pelvis', spine: 'spine_01', chest: 'spine_03', neck: 'neck_01', head: 'head',
  armL: 'upperarm_l', armR: 'upperarm_r', foreL: 'lowerarm_l', foreR: 'lowerarm_r',
  thighL: 'thigh_l', thighR: 'thigh_r', calfL: 'calf_l', calfR: 'calf_r' };
function rigBones(root) {
  const bones = {}, rest = {};
  root.traverse(o => {
    const n = (o.name || '').toLowerCase(); if (!n) return;
    for (const k in RIG_MAP) { if (bones[k]) continue; if (n.startsWith(RIG_MAP[k])) { bones[k] = o; rest[k] = o.quaternion.clone(); } }
  });
  return { bones, rest };
}
const _rq = new THREE.Quaternion(), _re = new THREE.Euler();
function poseRig(rig, phase, amt) {
  const b = rig.bones, r = rig.rest; if (!b.thighL || !b.armL) return;
  const sw = Math.sin(phase), sw2 = Math.sin(phase * 2);
  const put = (k, x, y, z) => { const o = b[k]; if (!o) return; _re.set(x, y, z); _rq.setFromEuler(_re); o.quaternion.copy(r[k]).multiply(_rq); };
  put('thighL', sw * amt, 0, 0); put('thighR', -sw * amt, 0, 0);
  put('calfL', Math.max(0, -sw) * amt * 1.1, 0, 0); put('calfR', Math.max(0, sw) * amt * 1.1, 0, 0);
  put('armL', -sw * amt * .75, 0, 0); put('armR', sw * amt * .75, 0, 0);
  put('spine', .06 * amt, 0, sw * .07 * amt); put('chest', .04 * amt, sw2 * .03 * amt, 0);
  put('head', 0, 0, -sw * .08 * amt);
}
const RT_MAP = { Spine2: 'chest', Spine1: 'spine', Spine: 'spine', Hips: 'pelvis', Neck: 'neck', Head: 'head',
  LeftArm: 'armL', LeftForeArm: 'foreL', RightArm: 'armR', RightForeArm: 'foreR',
  LeftUpLeg: 'thighL', LeftLeg: 'calfL', RightUpLeg: 'thighR', RightLeg: 'calfR' };
function retargetClip(clip, srcRoot, rig) {
  const srest = {}; srcRoot.traverse(o => { if (o.isBone) srest[o.name] = o.quaternion.clone(); });
  const keys = Object.keys(RT_MAP), tracks = [], used = {};
  for (const t of clip.tracks) {
    const m = /^([^.]+)\.quaternion$/.exec(t.name); if (!m) continue;
    const sname = m[1];
    const key = keys.find(k => sname.toLowerCase().includes(k.toLowerCase())); if (!key) continue;
    const tb = rig.bones[RT_MAP[key]]; if (!tb || used[RT_MAP[key]]) continue;
    const sq = srest[sname]; if (!sq) continue;
    used[RT_MAP[key]] = 1;
    const tr = rig.rest[RT_MAP[key]];
    const v = t.values, out = new Float32Array(v.length);
    const q = new THREE.Quaternion(), inv = sq.clone().invert(), tmp = new THREE.Quaternion();
    for (let i = 0; i < v.length; i += 4) {
      q.set(v[i], v[i + 1], v[i + 2], v[i + 3]);
      tmp.copy(inv).multiply(q);
      q.copy(tr).multiply(tmp);
      out[i] = q.x; out[i + 1] = q.y; out[i + 2] = q.z; out[i + 3] = q.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(tb.uuid + '.quaternion', Array.from(t.times), Array.from(out)));
  }
  return tracks.length ? new THREE.AnimationClip('mummy_walk', clip.duration, tracks) : null;
}
let mummyGLB = null, mummyLoading = false, obeliskReady = false;
function loadMummyModel(g, bar) {
  const apply = src => {
    const m = skClone(src);
    m.traverse(o => {
      if (!o.isMesh) return; o.castShadow = !isTouch; o.frustumCulled = false;
      if (o.material) { o.material = o.material.clone(); o.material.userData.e = 0x000000; o.material.userData.i = 0;
        o.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11)); diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, .55) * vec3(1.0,.95,.86) * 1.02;'); }; }
    });
    g.children.slice().forEach(c => { if (c !== bar) g.remove(c); });
    g.add(m);
    // The skinned bounds are only right once the bones sit inside the updated group,
    // so attach first, then measure and scale to a real 2.05 m mummy on the floor.
    g.updateMatrixWorld(true);
    groundSkinned(g, m, 2.05);
    // This rig does not share the boy's bind orientation, so a retargeted clip mangles the
    // skeleton. Keep the bone map and let enemyTick's procedural gait drive it instead.
    g.userData.rig = rigBones(m);
    g.userData.mix = null;
    // A key light travels with the mummy: the catacombs are lit by scattered wall
    // lamps, and without this it reads as a dark statue instead of a body.
    if (!g.userData.keyLight) {
      const kl = new THREE.PointLight(0xffb877, 5.5, 11, 1.6);
      kl.position.set(0, 2.1, 0.7);
      g.add(kl); g.userData.keyLight = kl;
    }
    g.updateMatrixWorld(true);
  };
  if (mummyGLB) return apply(mummyGLB);
  if (mummyLoading) { setTimeout(() => loadMummyModel(g, bar), 400); return; }
  mummyLoading = true;
  loader.load('assets/char/Mummy.glb', gltf => { mummyGLB = gltf.scene; mummyLoading = false; try { apply(mummyGLB); } catch (err) { console.warn('mummy apply failed', err); } }, undefined, e => { mummyLoading = false; console.warn('mummy failed', e); });
}

// ---- village: walking boy NPC + owner-provided obelisk ----
const ADV_A = new THREE.Vector3(52, 0, 45), ADV_B = new THREE.Vector3(63.5, 0, 46.5);
// The boy walks a closed loop around the market instead of sliding back and
// forth on one line, at a steady speed so his stride matches the ground.
const ADV_PATH = [[50.2, 42.4], [56.8, 43.6], [63.4, 43.2], [68.2, 40.6], [68.4, 37.8], [63.6, 39.6], [57.2, 40.2], [50.6, 41.2]];
const ADV_SPEED = 1.22;
let advSeg = 0, advT = 0, advThing = null, advGLTF = null;
function npcTick(dt) {
  if (!adventurerNPC) return;
  const g = adventurerNPC;
  const pd = Math.hypot(player.position.x - g.position.x, player.position.z - g.position.z);
  const pause = S.ch === 2 && pd < 3.2;
  if (pause) {
    if (advAct) advAct.timeScale = .3;
    const face = Math.atan2(player.position.x - g.position.x, player.position.z - g.position.z);
    let df = face - g.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
    g.rotation.y += df * Math.min(1, dt * 2.2);
  } else {
    const tgt = ADV_PATH[advSeg];
    const dx = tgt[0] - g.position.x, dz = tgt[1] - g.position.z, d = Math.hypot(dx, dz);
    if (d < .28) { advSeg = (advSeg + 1) % ADV_PATH.length; }
    else {
      const stp = Math.min(d, ADV_SPEED * dt);
      g.position.x += dx / d * stp; g.position.z += dz / d * stp;
      const want = Math.atan2(dx, dz);
      let df = want - g.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
      g.rotation.y += df * Math.min(1, dt * 3.4);
      if (advAct) advAct.timeScale = Math.min(1.45, Math.max(.72, ADV_SPEED / 1.15));
      window.__boyPhase = (window.__boyPhase || 0) + dt * 4.4;
      g.position.y = Math.abs(Math.sin(window.__boyPhase)) * .035;
      if (window.__boyArms) window.__boyArms.forEach((a, i) => { const sw = Math.sin(window.__boyPhase + (i % 2 ? Math.PI : 0)); a.b.rotation.x = a.x + sw * .42; a.b.rotation.z = a.z + Math.abs(sw) * .10 * a.s; });
    }
    if (pause) g.position.y = 0;
  }
  if (advThing) { advThing.x = g.position.x; advThing.z = g.position.z; }
}
function talkAdventurer() {
  const lines = [
    '<b>الغلام:</b> «انتَ من البيت الكبير؟ أنا كنت مع القافلة... قعدت هنا لوحدي لما نزلوا تحت البير.»',
    '<b>الغلام:</b> «في السرداب بيت وزن. الترتيب مكتوب على الحيطة. اقرا الحيطة الأول قبل ما تدوس، وإلا الحجر بيرجعك من الأول.»',
    '<b>الغلام:</b> «ولو خدت الجعران الدهب، الفخاخ هتسرع. اجرى وما تبصش ورا.»'
  ];
  let i = 0; const show = () => { if (i < lines.length) panel(lines[i], [['التالي', () => { i++; show(); }]]); else { S.advTalked = true; objective(); panel('<h3>الغلام</h3>«خد بالك من نفسك. أنا هستنى هنا... لو رجعت.»', [['تمام', closePanel]]); } }; show();
}

const walls = []; // AABBs {minX,maxX,minZ,maxZ, id}
let LV = 0, level = 0; const FH = 3.2;
const WALL_H = 3, T = 0.25;
const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallTex, bumpScale: .24, roughness: .97 });
// Painted plaster for the house: the interior walls were using the desert stone
// block texture, which made a family home read like a ruin.
const plasterTex = canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = '#d8c8ad'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const g = x.createRadialGradient(Math.random() * w, Math.random() * h, 2, Math.random() * w, Math.random() * h, 26 + Math.random() * 46);
    g.addColorStop(0, 'rgba(255,246,228,.20)'); g.addColorStop(1, 'rgba(150,128,100,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  }
  x.globalAlpha = .10; x.strokeStyle = '#8d7a5e'; x.lineWidth = 2;
  for (let i = 0; i < 16; i++) { const px = Math.random() * w; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + 8, h * .35, px - 7, h * .7, px + 3, h); x.stroke(); }
  x.globalAlpha = 1; noise(x, w, h, 2600, .07);
}, [2, 1]);
const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, bumpMap: plasterTex, bumpScale: .06, roughness: .98, color: 0xffffff });
const doorFrameMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .8 });
function wall(x1, z1, x2, z2, id) {
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, w = Math.abs(x2 - x1) + (x1 === x2 ? T : 0), d = Math.abs(z2 - z1) + (z1 === z2 ? T : 0);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), wallMat.clone());
  m.material.map = wallTex.clone(); m.material.map.repeat.set(Math.max(w, d) / 3, 1); m.material.map.needsUpdate = true; m.material.bumpMap = m.material.map;
  m.position.set(cx, LV * FH + WALL_H / 2, cz); m.castShadow = m.receiveShadow = !isTouch; scene.add(m);
  const bb = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, id, mesh: m, lvl: LV };
  walls.push(bb); return bb;
}
// outer: x -10..10, z -8..8, front door gap on z=8 at x 1..3
wall(-10, -8, 10, -8); wall(-10, -8, -10, 8); wall(10, 8, 10, -2);          // east wall: storeroom side gap handled below
wall(-10, 8, 0.6, 8); wall(3.4, 8, 10, 8);
// interior: Karim room x<-3,z>0 | living x>-3,z>0 | father x<-1,z<0 | kitchen x>-1,z<0
wall(-10, 0, -6.2, 0); wall(-4.8, 0, -1, 0);           // karim/father wall gap -6.2..-4.8 (door)
wall(-1, 0, -1, -3.2); wall(-1, -4.6, -1, -8);         // father/kitchen gap door -3.2..-4.6
wall(-3, 8, -3, 5.4); wall(-3, 3.8, -3, 0);            // karim/living gap door
wall(-1, 0, 3.6, 0); wall(5.0, 0, 10, 0);              // living/kitchen gap door 3.6..5
wall(10, -2, 10, 8 - 16 + 6 + 0 === 0 ? -2 : -2.001);  // tiny filler
// storeroom behind kitchen (x 10..15, z -8..-2), secret door in kitchen east wall z -6.2..-4.6
wall(10, -2, 15, -2); wall(15, -2, 15, -8); wall(10, -8, 15, -8);
wall(10, -4.6, 10, -2); wall(10, -8, 10, -6.2);
// every wall built so far is a house interior wall: paint it instead of leaving it stone
walls.forEach(w => { if (w.mesh && w.id === undefined) {
  const m = plasterMat.clone(); m.map = plasterTex.clone();
  m.map.repeat.set(Math.max(1, (w.maxX - w.minX) / 2.4), Math.max(1, (w.maxZ - w.minZ) / 2.4));
  m.map.needsUpdate = true; m.bumpMap = m.map; w.mesh.material = m;
} });
const secret = wall(10, -6.2, 10, -4.6, 'secret');
secret.mesh.material = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .8 });
const stoneKey = { open: false };
let secretDoorPivot=null, secretDoorClosed=false, secretDoorBusy=false;
// floors / ceilings
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 16), new THREE.MeshStandardMaterial({ map: floorTex, bumpMap: floorTex, bumpScale: 1.5, roughness: .6 }));
floor.rotation.x = -Math.PI / 2; floor.position.set(0, .01, 0); floor.receiveShadow = true; scene.add(floor);
const floor2 = new THREE.Mesh(new THREE.PlaneGeometry(5, 6), new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 1 }));
floor2.rotation.x = -Math.PI / 2; floor2.position.set(12.5, .01, -5); scene.add(floor2);
const roofMat = new THREE.MeshStandardMaterial({ color: 0x7a6a56, roughness: 1, side: THREE.BackSide });
const slabMat = new THREE.MeshStandardMaterial({ map: floorTex, bumpMap: floorTex, bumpScale: 1.5, roughness: .6, side: THREE.DoubleSide });
[[-1.65, 0, 17.1, 16.4], [9.85, 0, .7, 16.4], [8.2, -3.6, 2.6, 9.2], [8.2, 8.05, 2.6, .3], [12.5, -5, 5.2, 6.3]].forEach(([x, z, w, d]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, .2, d), slabMat); m.position.set(x, WALL_H + .1, z); m.receiveShadow = true; scene.add(m); });
const roof = new THREE.Mesh(new THREE.BoxGeometry(20.4, .3, 16.4), roofMat); roof.position.set(0, WALL_H + FH + .15, 0); scene.add(roof);
const roof2 = new THREE.Mesh(new THREE.BoxGeometry(5.4, .3, 6.4), roofMat); roof2.position.set(12.5, WALL_H + .15, -5); scene.add(roof2);

// exterior detail: parapet, plinth, windows, awning, palms, car
{
  const sand = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallTex, bumpScale: 2, color: 0xe6d2a8, roughness: 1 });
  const par = (x, z, w, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, .5, d), sand); m.position.set(x, WALL_H + FH + .55, z); m.castShadow = !isTouch; scene.add(m); };
  par(0, 8.15, 20.6, .25); par(0, -8.15, 20.6, .25); par(-10.15, 0, .25, 16.3); par(10.15, 0, .25, 16.3);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(20.8, .45, 16.8), new THREE.MeshStandardMaterial({ color: 0x8a7556, roughness: 1 })); plinth.position.set(0, .22, 0); plinth.material.side = THREE.BackSide; scene.add(plinth);
  const glass = new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0xffb060, emissiveIntensity: .8, roughness: .2, metalness: .3 });
  const dayTex = canvasTex(128, 96, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#fdf8e6'); g.addColorStop(.55, '#ffeec4'); g.addColorStop(1, '#efcf9c');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.ellipse(w * .66, h * .26, w * .2, h * .12, 0, 0, 6.3); x.fill();
    x.fillStyle = 'rgba(205,168,112,.5)'; x.beginPath(); x.moveTo(0, h); x.lineTo(0, h * .74); x.quadraticCurveTo(w * .32, h * .6, w * .58, h * .76); x.quadraticCurveTo(w * .82, h * .9, w, h * .72); x.lineTo(w, h); x.fill();
    noise(x, w, h, 320, .05);
  });
  const win = (x, z, ry, y = 1.7) => {
    const g = new THREE.Group();
    // outside face: frame, dark glass, muntins
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.4, .1), doorFrameMat); f.position.z = .15; f.castShadow = !isTouch;
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.12, .1), glass); p.position.z = .17;
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.12, .13), doorFrameMat), c2 = new THREE.Mesh(new THREE.BoxGeometry(1.42, .07, .13), doorFrameMat);
    c1.position.z = .19; c2.position.z = .19;
    g.add(f, p, c1, c2);
    // inside face: a lit pane with its own surround, so the room has daylight
    const fi = new THREE.Mesh(new THREE.BoxGeometry(1.72, 1.42, .09), doorFrameMat); fi.position.z = -.16;
    const pi = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 1.08), new THREE.MeshBasicMaterial({ map: dayTex })); pi.position.z = -.13; pi.rotation.y = Math.PI;
    const mi1 = new THREE.Mesh(new THREE.BoxGeometry(.07, 1.08, .05), doorFrameMat); mi1.position.set(0, 0, -.115);
    const mi2 = new THREE.Mesh(new THREE.BoxGeometry(1.36, .07, .05), doorFrameMat); mi2.position.set(0, 0, -.115);
    g.add(fi, pi, mi1, mi2);
    // sill on the room side
    const si = new THREE.Mesh(new THREE.BoxGeometry(1.86, .07, .26), doorFrameMat); si.position.set(0, -.76, -.1); si.castShadow = !isTouch; g.add(si);
    g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  };
  win(-7, 8.02, 0); win(-1.6, 8.02, 0); win(7, 8.02, 0); win(-10.02, 4, Math.PI / 2); win(-10.02, -4, Math.PI / 2); win(5, -8.02, 0); win(-7, 8.02, 0, 4.9); win(-1.6, 8.02, 0, 4.9); win(7, 8.02, 0, 4.9); win(-10.02, 4, Math.PI / 2, 4.9); win(-10.02, -3, Math.PI / 2, 4.9); win(10.02, -2, Math.PI / 2, 4.9); win(10.02, 5, Math.PI / 2, 4.9);
  const aw = new THREE.Mesh(new THREE.BoxGeometry(3.6, .12, 1.8), new THREE.MeshStandardMaterial({ map: woodTex, roughness: .8 })); aw.position.set(2, 2.7, 8.9); aw.rotation.x = .12; aw.castShadow = !isTouch; scene.add(aw);
  [[.7, 8.9], [3.3, 8.9]].forEach(([x, z]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, 2.7, 8), doorFrameMat); p.position.set(x, 1.35, z); p.castShadow = !isTouch; scene.add(p); });
  // Packed-earth street in front of the house: the ground outside was bare sand
  // with nothing to read as a road.
  {
    const st = canvasTex(512, 512, (x, w, h) => {
      x.fillStyle = '#c3a97a'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2800; i++) { const r = Math.random();
        x.fillStyle = `rgba(${r < .5 ? '118,96,68' : '238,222,190'},${.04 + Math.random() * .10})`;
        x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3); }
      for (const rz of [w * .34, w * .63]) {
        for (const [lw, al] of [[20, .14], [9, .28]]) {
          x.strokeStyle = `rgba(96,74,50,${al})`; x.lineWidth = lw; x.beginPath();
          for (let px = 0; px <= w; px += 16) { const py = rz + Math.sin(px * .019) * 5; px ? x.lineTo(px, py) : x.moveTo(px, py); }
          x.stroke();
        }
      }
      for (let i = 0; i < 200; i++) { const px = Math.random() * w, py = Math.random() * h, sz = 1 + Math.random() * 2.4;
        const t2 = 96 + Math.random() * 52 | 0;
        x.fillStyle = `rgba(${t2 + 14},${t2 + 2},${t2 - 16},.75)`;
        x.beginPath(); x.ellipse(px, py, sz, sz * .7, Math.random() * 3, 0, 6.3); x.fill(); }
      const g2 = x.createRadialGradient(w / 2, h / 2, w * .10, w / 2, h / 2, w * .44);
      g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(.7, 'rgba(0,0,0,.55)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
      x.globalCompositeOperation = 'destination-out'; x.fillStyle = g2; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'source-over';
    });
    const street = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 48), new THREE.MeshStandardMaterial({ map: st, transparent: true, roughness: .96, depthWrite: false }));
    street.rotation.x = -Math.PI / 2; street.position.set(0, .03, 31); street.receiveShadow = !isTouch; street.renderOrder = 1; scene.add(street);
    // stone paving down the middle of the lane
    const laneTex = canvasTex(256, 1024, (x, w, h) => {
      x.fillStyle = '#6f6350'; x.fillRect(0, 0, w, h);
      let yy = 0, row = 0;
      while (yy < h) {
        const rh = 30 + Math.random() * 22; let xx = -Math.random() * 40;
        while (xx < w) {
          const rw = 42 + Math.random() * 44, t = 122 + Math.random() * 34 | 0;
          x.fillStyle = `rgb(${t},${t - 12},${t - 32})`;
          x.fillRect(xx + 2, yy + 2, Math.min(rw, w - xx) - 4, rh - 4);
          x.fillStyle = `rgba(255,246,220,${.05 + Math.random() * .07})`;
          x.fillRect(xx + 4, yy + 3, Math.min(rw, w - xx) - 8, 2);
          xx += rw;
        }
        yy += rh; row++;
      }
      noise(x, w, h, 2200, .07);
    });
    laneTex.wrapS = laneTex.wrapT = THREE.RepeatWrapping; laneTex.repeat.set(1, 6);
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 44), new THREE.MeshStandardMaterial({ map: laneTex, bumpMap: laneTex, bumpScale: .35, roughness: .95 }));
    lane.rotation.x = -Math.PI / 2; lane.position.set(0, .05, 29); lane.receiveShadow = !isTouch; lane.renderOrder = 1; scene.add(lane);
    // kerbs so the paved lane reads as a raised path, not a decal
    for (const kx of [-2.42, 2.42]) {
      const kb = new THREE.Mesh(new THREE.BoxGeometry(.22, .13, 44), new THREE.MeshStandardMaterial({ color: 0xa2916f, roughness: 1, bumpMap: wallTex, bumpScale: .4 }));
      kb.position.set(kx, .06, 29); kb.castShadow = kb.receiveShadow = !isTouch; scene.add(kb);
    }
  }
  // Roadside clutter so the street outside the door is not empty sand.
  {
    const clayM = new THREE.MeshStandardMaterial({ color: 0xa5653c, roughness: .9 });
    const clayM2 = new THREE.MeshStandardMaterial({ color: 0x8a5233, roughness: .92 });
    const crateM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7a5a34, roughness: .88 });
    const sackM = new THREE.MeshStandardMaterial({ color: 0xa89572, roughness: 1 });
    const stoneM2 = new THREE.MeshStandardMaterial({ color: 0x9c8a6c, roughness: 1, bumpMap: wallTex, bumpScale: .5 });
    const jar = (x, z, sc, m) => {
      const g = new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.13,.01],[.22,.10],[.26,.24],[.22,.40],[.13,.50],[.11,.56]].map(q => new THREE.Vector2(q[0], q[1])), 16), m);
      g.position.set(x, 0, z); g.scale.setScalar(sc); g.castShadow = !isTouch; scene.add(g);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(.115 * sc, .022 * sc, 6, 16), m);
      lip.rotation.x = Math.PI / 2; lip.position.set(x, .56 * sc, z); scene.add(lip);
    };
    jar(4.5, 12.6, 1.0, clayM); jar(5.25, 13.1, .78, clayM2); jar(-1.6, 15.4, .9, clayM2);
    // crate stack
    [[-1.2, 12.9, 0], [-1.2, 12.9, .52], [-1.9, 13.4, 0]].forEach(([x, z, y], i) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(.52, .46, .52), crateM);
      c.position.set(x, .23 + y, z); c.rotation.y = i * .4; c.castShadow = c.receiveShadow = !isTouch; scene.add(c);
      for (const sgn of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.54, .06, .06), new THREE.MeshStandardMaterial({ color: 0x4a3620, roughness: .9 })); b.position.set(x, .23 + y + sgn * .17, z); b.rotation.y = i * .4; scene.add(b); }
    });
    // sacks and a low stone bench
    [[-2.5, 12.4], [-2.1, 11.9]].forEach(([x, z], i) => {
      const sa = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 10), sackM);
      sa.scale.set(1, .78, .82); sa.position.set(x, .24, z); sa.rotation.y = i; sa.castShadow = !isTouch; scene.add(sa);
    });
    const bench = new THREE.Mesh(new THREE.BoxGeometry(.46, .18, 2.0), stoneM2);
    bench.position.set(3.35, .42, 23.5); bench.castShadow = bench.receiveShadow = !isTouch; scene.add(bench);
    for (const sz of [-.75, .75]) { const lg = new THREE.Mesh(new THREE.BoxGeometry(.4, .36, .22), stoneM2); lg.position.set(3.35, .18, 23.5 + sz); lg.castShadow = !isTouch; scene.add(lg); }
  }
  // Neighbour houses lining the street around Karim's house.
  {
    const nPlaster = new THREE.MeshStandardMaterial({ map: plasterTex, bumpMap: plasterTex, bumpScale: .08, roughness: .98, color: 0xf2e6cf });
    const nPlaster2 = new THREE.MeshStandardMaterial({ map: plasterTex, bumpMap: plasterTex, bumpScale: .1, roughness: .98, color: 0xe8d6b4 });
    const nWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb98d55, roughness: .85, emissive: 0x1a1008, emissiveIntensity: 1 });
    const nDark = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 });
    const nWinGlass = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: .5, metalness: .1, emissive: 0xffa855, emissiveIntensity: .85 });
    const nStone = new THREE.MeshStandardMaterial({ color: 0x9d8b6b, roughness: 1, bumpMap: wallTex, bumpScale: .6 });
    const box = (m, x, y, z, w, h, d, ry = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = !isTouch; scene.add(o); return o; };
    const nHouse = (cx, cz, w, d, h, side, mat, idx) => {
      const t = .32, fx = cx + side * (w / 2 - t / 2);
      // back and side walls
      box(mat, cx - side * (w / 2 - t / 2), h / 2, cz, t, h, d);
      box(mat, cx, h / 2, cz - d / 2 + t / 2, w, h, t);
      box(mat, cx, h / 2, cz + d / 2 - t / 2, w, h, t);
      // front wall with a door gap
      const gap = 1.5, seg = (d - gap) / 2;
      box(mat, fx, h / 2, cz - gap / 2 - seg / 2, t, h, seg);
      box(mat, fx, h / 2, cz + gap / 2 + seg / 2, t, h, seg);
      box(mat, fx, h - .45, cz, t, .9, gap); // lintel
      // roof slab and parapet
      box(nStone, cx, h + .11, cz, w + .5, .22, d + .5);
      box(nStone, cx, h + .48, cz - d / 2 - .18, w + .5, .5, .3);
      box(nStone, cx, h + .48, cz + d / 2 + .18, w + .5, .5, .3);
      box(nStone, cx - side * (w / 2 + .18), h + .48, cz, .3, .5, d + .5);
      box(nStone, cx + side * (w / 2 + .18), h + .48, cz, .3, .5, d + .5);
      // doorway: dark recess, wooden leaf, frame, steps
      box(nDark, fx - side * .46, 1.05, cz, .1, 2.1, gap - .12);
      const room = new THREE.Mesh(new THREE.PlaneGeometry(gap - .2, 1.98), new THREE.MeshBasicMaterial({ color: 0xc98a45 }));
      room.position.set(fx - side * .38, 1.02, cz); room.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(room);
      const room2 = new THREE.Mesh(new THREE.PlaneGeometry(gap - .5, .5), new THREE.MeshBasicMaterial({ color: 0x5a3b22 }));
      room2.position.set(fx - side * .37, .28, cz); room2.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; scene.add(room2);
      // one leaf swung open into the room
      box(nWood, fx - side * .55, 1.02, cz - gap / 2 - .02, 1.0, 2.02, .07);
      box(nWood, fx + side * .12, 1.12, cz - gap / 2 + .07, .12, 2.24, .12);
      box(nWood, fx + side * .12, 1.12, cz + gap / 2 - .07, .12, 2.24, .12);
      box(nWood, fx + side * .12, 2.2, cz, .14, .14, gap);
      box(nStone, fx + side * .38, .09, cz, .75, .18, gap + .3);
      box(nStone, fx + side * .58, .04, cz, .35, .1, gap + .1);
      // base plinth band
      box(nStone, cx, .28, cz, w + .28, .56, d + .28);
      // two lit windows on the front
      for (const wz of [cz - d / 4 - .2, cz + d / 4 + .2]) {
        const ww = 1.35, wh = 1.05, wy = 1.68;
        box(nDark, fx + side * .17, wy, wz, .08, wh, ww);
        box(nWinGlass, fx + side * .2, wy, wz, .05, wh - .16, ww - .16);
        box(nWood, fx + side * .23, wy, wz - ww / 2 + .07, .14, wh + .2, .14);
        box(nWood, fx + side * .23, wy, wz + ww / 2 - .07, .14, wh + .2, .14);
        box(nWood, fx + side * .23, wy + wh / 2 - .07, wz, .14, .14, ww);
        box(nWood, fx + side * .23, wy - wh / 2 + .07, wz, .14, .14, ww);
        box(nWood, fx + side * .25, wy, wz, .09, wh - .1, .08);
        box(nWood, fx + side * .25, wy, wz, .09, .08, ww - .1);
        // shutters
        box(nWood, fx + side * .26, wy, wz - ww / 2 - .34, .1, wh + .1, .62);
        box(nWood, fx + side * .26, wy, wz + ww / 2 + .34, .1, wh + .1, .62);
        box(nStone, fx + side * .3, wy - wh / 2 - .1, wz, .34, .12, ww + .5);
      }
      // small lantern beside the door
      box(nDark, fx + side * .1, 2.3, cz - gap / 2 - .35, .16, .26, .16);
      const lg2 = new THREE.Mesh(new THREE.SphereGeometry(.09, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffcf8a, emissive: 0xffa040, emissiveIntensity: 1.1, roughness: .5 }));
      lg2.position.set(fx + side * .1, 2.3, cz - gap / 2 - .35); scene.add(lg2);
      // awning over the door
      const aw = box(nWood, fx + side * .5, 2.42, cz, 1.05, .07, gap + .7);
      aw.rotation.z = side * .1;
      // fabric awning on poles over the door
      const stripe = canvasTex(64, 64, (x, w2, h2) => {
        for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#e8dcc0' : '#b4614a'; x.fillRect(i * 8, 0, 8, h2); }
        x.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 40; i++) x.fillRect(Math.random() * 64, Math.random() * 64, 1, 1);
      });
      const awn = new THREE.Mesh(new THREE.BoxGeometry(1.9, .06, gap + 1.0), new THREE.MeshStandardMaterial({ map: stripe, roughness: .9, side: THREE.DoubleSide, color: 0xfff2dd, emissive: 0x3a2a18, emissiveIntensity: .5 }));
      awn.position.set(fx + side * .85, 2.62, cz); awn.rotation.z = side * .22; awn.castShadow = !isTouch; scene.add(awn);
      for (const pz of [cz - gap / 2 - .4, cz + gap / 2 + .4]) {
        box(nWood, fx + side * 1.62, 1.3, pz, .08, 2.6, .08);
      }
      // wooden balcony on the upper floor
      if (idx % 2 === 0) {
        const by = h - .9;
        box(nStone, fx + side * .62, by, cz, 1.3, .12, 3.0);
        box(nWood, fx + side * 1.24, by + .45, cz, .09, .9, 3.0);
        for (const pz of [cz - 1.4, cz - .45, cz + .45, cz + 1.4]) box(nWood, fx + side * 1.24, by + .5, pz, .09, .95, .09);
        box(nWood, fx + side * .62, by + .9, cz, 1.25, .09, 3.0);
        for (const bz of [cz - 1.2, cz + 1.2]) { const br = box(nWood, fx + side * .5, by - .35, bz, .8, .1, .1); br.rotation.z = side * .6; }
        box(nWood, fx + side * .05, by + .55, cz - 1.2, .1, 1.9, .95); // shutter door on the balcony
      }
      // outside stair up the side of one house
      if (idx === 1 || idx === 3) {
        const steps = 8, sx = cx + side * (w / 2 - .9);
        for (let i = 0; i < steps; i++) {
          const sy = .12 + i * .22;
          box(nStone, sx, sy, cz + d / 2 - .5 - i * .34, 1.15, .22, .4);
        }
        box(nStone, sx, steps * .22, cz + d / 2 - .5 - steps * .34 + .6, 1.15, .12, 1.4);
        box(nWood, sx, steps * .22 + .55, cz + d / 2 - .5 - steps * .34 + 1.1, 1.0, 1.1, .1);
        for (let i = 0; i < steps; i += 2) box(nWood, sx - side * .55, .12 + i * .22 + .45, cz + d / 2 - .5 - i * .34, .07, .9, .07);
      }
      // protruding roof joists
      for (let jz = -d / 2 + .8; jz < d / 2; jz += 1.5) {
        const jb = box(nWood, fx + side * .18, h - .18, cz + jz, .55, .13, .13);
        jb.castShadow = !isTouch;
      }
      // low mastaba seat against the wall
      if (idx % 3 === 0) box(nStone, fx + side * .55, .2, cz + d / 2 - 1.6, 1.1, .4, 2.0);
      const shTex = canvasTex(128, 128, (x, ww, hh) => { const g = x.createRadialGradient(ww / 2, hh / 2, 4, ww / 2, hh / 2, ww / 2); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.55, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, ww, hh); });
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(w + 2.2, d + 2.2), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.set(cx, .05, cz); sh.renderOrder = 2; scene.add(sh);
    };
    nHouse(-8.6, 14.5, 7, 9, 3.7, 1, nPlaster, 0);
    nHouse(-8.9, 26, 7.6, 10, 3.25, 1, nPlaster2, 1);
    nHouse(8.6, 15.5, 7, 9, 3.4, -1, nPlaster2, 2);
    nHouse(8.9, 27.5, 7.6, 10.5, 3.9, -1, nPlaster, 3);
    nHouse(-9, 38.5, 7, 11, 3.5, 1, nPlaster, 4);
    nHouse(9, 40, 7, 11, 3.3, -1, nPlaster2, 5);
  }
  // street life: people, a cart and a donkey, washing on the line
  {
    // street people: real rigged humans cloned from the same man rig Karim uses
    const npcMixers = [];
    {
      window.__streetNPC = { build: gltf => {
        if (window.__npcDone) return; window.__npcDone = 1;
        const walkClip = gltf.animations.find(a => /walk/i.test(a.name)) || gltf.animations[0];
        gltf.scene.updateMatrixWorld(true);
        const srcBox = new THREE.Box3().setFromObject(gltf.scene);
        const srcH = srcBox.getSize(new THREE.Vector3()).y || 1.8;
        const mk = (x, z, ry, o) => {
          o = o || {};
          const root = skClone(gltf.scene);
          const sc = (o.h || 1.72) / srcH;
          root.scale.setScalar(sc);
          root.rotation.y = ry;
          const ctr = srcBox.getCenter(new THREE.Vector3());
          root.position.set(x - ctr.x * sc, -srcBox.min.y * sc, z - ctr.z * sc);
          scene.add(root);
          try {
            root.traverse(n => {
              if (!n.isMesh) return;
              n.castShadow = !isTouch; n.frustumCulled = false;
              const tint = m => { const c = m.clone(); if (o.tint && c.color) c.color.setHex(o.tint); return c; };
              n.material = Array.isArray(n.material) ? n.material.map(tint) : tint(n.material);
            });
          } catch (err) { console.warn('npc tint failed', err.message); }
          root.updateMatrixWorld(true);
          const bones = {}; root.traverse(n => { if (n.isBone) bones[n.name] = n; });
          // the skinned body renders offset from the raw bone positions, so the
          // robe and tarha hang off the mesh node's own anchor instead
          let anchor = new THREE.Vector3();
          { let sm = null; root.traverse(n => { if (!sm && n.isSkinnedMesh) sm = n; });
            if (sm) { root.updateMatrixWorld(true); sm.getWorldPosition(anchor); root.worldToLocal(anchor); } }
          if (o.cloth) {
            try {
              renderer.localClippingEnabled = true;
              const drop0 = o.sit ? (.52 * (o.h || 1.72) - (o.seat == null ? .51 : o.seat)) : 0;
              const neckY = root.position.y + 1.5 * sc - drop0;
              const below = new THREE.Plane(new THREE.Vector3(0, -1, 0), neckY);
              const above = new THREE.Plane(new THREE.Vector3(0, 1, 0), -neckY);
              root.traverse(n => { if (!n.isMesh) return;
                n.material = new THREE.MeshStandardMaterial({ color: o.cloth, roughness: .96, side: THREE.DoubleSide, clippingPlanes: [below] }); });
              const head = skClone(gltf.scene);
              head.scale.copy(root.scale); head.position.copy(root.position); head.rotation.copy(root.rotation);
              head.traverse(n => { if (!n.isMesh) return; const m = n.material.clone(); m.clippingPlanes = [above]; m.side = THREE.DoubleSide; m.clipShadows = false; n.material = m; n.castShadow = !isTouch; n.frustumCulled = false; });
              scene.add(head); o._head = head;
            } catch (e) { console.warn('cloth failed', e.message); }
          }
          if (o.tarha) {
            const tm = new THREE.MeshStandardMaterial({ color: o.tarha, roughness: .97, side: THREE.DoubleSide });
            const hd = new THREE.Mesh(new THREE.SphereGeometry(.175, 16, 14), tm);
            hd.scale.set(1.02, 1.08, 1.12); hd.position.set(anchor.x, anchor.y + 1.6, anchor.z + .03); hd.castShadow = !isTouch; root.add(hd);
            const dr = new THREE.Mesh(new THREE.CylinderGeometry(.15, .26, .5, 16, 1, true), tm);
            dr.position.set(anchor.x, anchor.y + 1.29, anchor.z + .03); root.add(dr);
            const face = new THREE.Mesh(new THREE.SphereGeometry(.1, 14, 12), new THREE.MeshStandardMaterial({ color: o.face || 0x9a7a5c, roughness: .9 }));
            face.scale.set(1, 1.2, .62); face.position.set(anchor.x, anchor.y + 1.58, anchor.z + .17); root.add(face);
          }
          let mixer = null;
          if (walkClip) {
            mixer = new THREE.AnimationMixer(root);
            const act = mixer.clipAction(walkClip); act.play(); act.time = o.t || 0;
            if (o.paused) { act.paused = true; mixer.update(0); }
            npcMixers.push({ mixer, speed: o.paused ? 0 : (o.speed || 1) });
          }
          if (o.sit) {
            const seat = o.seat == null ? .5 : o.seat;
            const drop = .52 * (o.h || 1.72) - seat;
            root.position.y -= drop;
            if (o._head) { o._head.position.y -= drop; const cb = {}; o._head.traverse(n => { if (n.isBone) cb[n.name] = n; });
              for (const k of ['LeftUpLeg', 'RightUpLeg']) if (cb[k]) cb[k].rotation.x -= 1.1;
              for (const k of ['LeftLeg', 'RightLeg']) if (cb[k]) cb[k].rotation.x += 1.15;
              if (cb.LeftArm) cb.LeftArm.rotation.x -= .3;
              if (cb.RightArm) cb.RightArm.rotation.x -= .3; }
            for (const k of ['LeftUpLeg', 'RightUpLeg']) if (bones[k]) bones[k].rotation.x -= 1.1;
            for (const k of ['LeftLeg', 'RightLeg']) if (bones[k]) bones[k].rotation.x += 1.15;
            if (bones.LeftArm) bones.LeftArm.rotation.x -= .35;
            if (bones.RightArm) bones.RightArm.rotation.x -= .35;
            if (mixer) { mixer.stopAllAction(); mixer = null; }
          }
          return root;
        };

      },
      buildWalker: gltf => {
        if (window.__walkerDone) return; window.__walkerDone = 1;
        const clip = gltf.animations.find(a => /walk/i.test(a.name)) || gltf.animations[0];
        gltf.scene.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(gltf.scene);
        const hh = bb.getSize(new THREE.Vector3()).y || 1.8;
        const ctr = bb.getCenter(new THREE.Vector3());
        const mk2 = (x, z, ry, o) => {
          const root = skClone(gltf.scene);
          const sc = (o.h || 1.75) / hh;
          root.scale.setScalar(sc); root.rotation.y = ry;
          root.position.set(x - ctr.x * sc, -bb.min.y * sc, z - ctr.z * sc);
          scene.add(root);
          root.traverse(n => { if (!n.isMesh) return; n.castShadow = !isTouch; n.frustumCulled = false;
            const t = m => { const c = m.clone(); if (o.tint && c.color) c.color.setHex(o.tint); return c; };
            n.material = Array.isArray(n.material) ? n.material.map(t) : t(n.material); });
          let mx = null;
          if (clip) { mx = new THREE.AnimationMixer(root); const a = mx.clipAction(clip); a.play(); a.time = o.t || 0;
            npcMixers.push({ mixer: mx, speed: o.speed || 1 }); }
          if (o.sit) {
            const seat = o.seat == null ? .51 : o.seat;
            root.position.y -= .52 * (o.h || 1.75) - seat;
            const bn = {}; root.traverse(n => { if (n.isBone) bn[n.name] = n; });
            for (const k of ['thigh_L', 'thigh_R']) if (bn[k]) bn[k].rotation.x -= 1.15;
            for (const k of ['calf_L', 'calf_R']) if (bn[k]) bn[k].rotation.x += 1.2;
            if (bn.upperarm_L) bn.upperarm_L.rotation.x -= .35;
            if (bn.upperarm_R) bn.upperarm_R.rotation.x -= .35;
            if (mx) { mx.stopAllAction(); mx = null; }
          }
          return root;
        };
      } };
      { const ld2 = new GLTFLoader(); ld2.setMeshoptDecoder(MeshoptDecoder);
        try { ld2.setKTX2Loader(ktx2Loader); } catch (e) {}
        ld2.load('assets/char/Karim_man.glb', g => window.__streetNPC.build(g), undefined, e => console.warn('street npc load failed', e && e.message)); }

      const clk = new THREE.Clock();
      const tick = () => { const dt = Math.min(.05, clk.getDelta()); for (const n of npcMixers) if (n.speed) n.mixer.update(dt * n.speed); requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }
    // low-poly villagers: simple bodies in a clear galabeya, in the street's own style
    {
      const clothM = c => new THREE.MeshStandardMaterial({ color: c, roughness: .95, flatShading: true });
      const skinM = new THREE.MeshStandardMaterial({ color: 0x9a7350, roughness: .9, flatShading: true });
      const darkM = new THREE.MeshStandardMaterial({ color: 0x2c2620, roughness: .95, flatShading: true });
      const folk = [];
      const head = (b, k, o) => {
        const add = (m, px, py, pz) => { m.position.set(px * k, py * k, pz * k); m.castShadow = !isTouch; b.add(m); return m; };
        add(new THREE.Mesh(new THREE.CylinderGeometry(.062, .075, .1, 7), skinM), 0, 1.27, 0);
        add(new THREE.Mesh(new THREE.SphereGeometry(.115, 10, 8), skinM), 0, 1.4, 0);
        for (const ex of [-.045, .045]) add(new THREE.Mesh(new THREE.SphereGeometry(.016, 5, 4), darkM), ex, 1.41, .1);
        if (o.tarha) {
          const t = add(new THREE.Mesh(new THREE.SphereGeometry(.138, 10, 8), clothM(o.tarha)), 0, 1.415, -.008); t.scale.set(1.02, 1.06, 1.06);
          add(new THREE.Mesh(new THREE.CylinderGeometry(.1, .18, .4, 10, 1, true), clothM(o.tarha)), 0, 1.18, 0);
        } else {
          const hair = add(new THREE.Mesh(new THREE.SphereGeometry(.119, 10, 6), darkM), 0, 1.445, -.014); hair.scale.set(1, .6, 1);
        }
      };
      // arms hang from a shoulder pivot so they can swing; the sleeve is a full cylinder with a cuff and only the hand shows skin
      const arms = (b, k, o, cm) => {
        const slv = clothM(o.sleeve || new THREE.Color(o.c).multiplyScalar(.86).getHex()), out = [];
        for (const sx of [-1, 1]) {
          const sh = new THREE.Group(); sh.position.set(sx * .255 * k, 1.19 * k, 0); sh.scale.setScalar(k); b.add(sh);
          sh.rotation.z = sx * .17;
          const ua = new THREE.Mesh(new THREE.CylinderGeometry(.074, .064, .3, 8), slv);
          ua.position.set(0, -.15, .01); ua.castShadow = !isTouch; sh.add(ua);
          const el = new THREE.Group(); el.position.set(0, -.3, .01); el.rotation.x = .24; sh.add(el);
          const fa = new THREE.Mesh(new THREE.CylinderGeometry(.066, .056, .28, 8), slv);
          fa.position.set(0, -.14, 0); fa.castShadow = !isTouch; el.add(fa);
          const cu = new THREE.Mesh(new THREE.CylinderGeometry(.06, .056, .05, 8), slv);
          cu.position.set(0, -.27, 0); cu.castShadow = !isTouch; el.add(cu);
          const hn = new THREE.Mesh(new THREE.SphereGeometry(.044, 6, 5), skinM);
          hn.position.set(0, -.315, .012); hn.castShadow = !isTouch; el.add(hn);
          out.push(sh);
        }
        return out;
      };
      const standing = (x, z, ry, o) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
        const b = new THREE.Group(); g.add(b);
        const k = (o.h || 1.72) / 1.72, w = o.w || 1, cm = clothM(o.c);
        const add = (m, px, py, pz) => { m.position.set(px * k, py * k, pz * k); m.castShadow = !isTouch; b.add(m); return m; };
        const robe = add(new THREE.Mesh(new THREE.CylinderGeometry(.2 * w, .29 * w, 1.16, 8, 1, true), cm), 0, .63, 0);
        const yoke = add(new THREE.Mesh(new THREE.SphereGeometry(.225, 8, 6), cm), 0, 1.2, 0); yoke.scale.set(w, .55, .85);
        const [aL, aR] = arms(b, k, o, cm);
        head(b, k, o);
        for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(.115, .07, .23), darkM), sx * .1, .035, .04);
        const f = { g, b, robe, aL, aR, x, z, ph: folk.length * 1.7, sp: .8 + (folk.length % 4) * .13, walk: o.walk || 0, sit: 0 };
        folk.push(f); return f;
      };
      const seated = (x, z, ry, o) => {
        const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
        const b = new THREE.Group(); g.add(b);
        const k = (o.h || 1.7) / 1.72, cm = clothM(o.c);
        const add = (m, px, py, pz) => { m.position.set(px * k, py * k, pz * k); m.castShadow = !isTouch; b.add(m); return m; };
        add(new THREE.Mesh(new THREE.CylinderGeometry(.24, .33, .54, 8, 1, true), cm), 0, .27, .02);
        add(new THREE.Mesh(new THREE.CylinderGeometry(.2, .24, .52, 8, 1, true), cm), 0, .8, 0);
        const yoke = add(new THREE.Mesh(new THREE.SphereGeometry(.225, 8, 6), cm), 0, 1.05, 0); yoke.scale.set(1, .55, .85);
        const [aL, aR] = arms(b, k * .95, o, cm);
        aL.position.y = aR.position.y = 1.03 * k;
        for (const sx of [-1, 1]) {
          add(new THREE.Mesh(new THREE.CylinderGeometry(.105, .095, .42, 7), cm), sx * .12, .52, .24).rotation.x = Math.PI / 2;
          add(new THREE.Mesh(new THREE.CylinderGeometry(.082, .072, .42, 7), cm), sx * .12, .3, .44);
          add(new THREE.Mesh(new THREE.BoxGeometry(.115, .07, .21), darkM), sx * .12, .035, .48);
        }
        head(b, k * .95, o);
        const f = { g, b, robe: null, aL, aR, x, z, ph: 2.4, sp: .7, walk: 0, sit: 1 };
        folk.push(f); return f;
      };
      standing(-2.3, 33.4, .9, { c: 0xe6ddc4, h: 1.74 });
      standing(-3.05, 33.9, -2.2, { c: 0x9fb0bd, h: 1.6, w: 1.06 });
      standing(1.25, 24.2, Math.PI, { c: 0x2f2b36, tarha: 0x2b2733, sleeve: 0x413a4a, h: 1.58, w: 1.03 });
      standing(2.55, 19.4, -1.25, { c: 0xd8cbb0, h: 1.7 });
      standing(-1.4, 21.3, .45, { c: 0xb9a98c, h: 1.55, w: 1.05 });
      standing(3.0, 36.2, 2.2, { c: 0xe2d7bd, h: 1.84, w: .94 });
      seated(3.34, 23.7, -Math.PI / 2, { c: 0xefe7d2 });
      // two of them walk the street instead of standing about
      standing(2.35, 32.4, 0, { c: 0xcfc3a6, h: 1.68, walk: { range: 2.2, speed: .55, dir: 1 } });
      standing(-2.62, 20.4, 0, { c: 0xa8b3a2, h: 1.62, w: 1.04, walk: { range: 1.8, speed: .48, dir: -1 } });
      const vclk = new THREE.Clock();
      let vt = 0;
      const vtick = () => {
        const dt = Math.min(.05, vclk.getDelta()); vt += dt;
        for (const f of folk) {
          const s = Math.sin(vt * f.sp + f.ph);
          if (f.walk) {
            const w = f.walk.speed / f.walk.range, p = vt * w + f.ph;
            f.g.position.z = f.z + Math.sin(p) * f.walk.range;
            const fwd = Math.cos(p) * f.walk.dir >= 0;
            f.g.rotation.y = fwd ? 0 : Math.PI;
            const st = Math.sin(p * 6.2);
            f.b.position.y = Math.abs(st) * .035;
            f.aL.rotation.x = st * .5; f.aR.rotation.x = -st * .5;
            if (f.robe) f.robe.rotation.x = st * .07;
            f.b.rotation.x = .05;
          } else if (f.sit) {
            f.aL.rotation.x = s * .09; f.aR.rotation.x = -s * .06;
            f.b.position.y = Math.sin(vt * 1.1 + f.ph) * .008;
          } else {
            f.aL.rotation.x = s * .1; f.aR.rotation.x = -s * .08;
            f.b.position.y = Math.sin(vt * 1.3 + f.ph) * .012;
            if (f.robe) f.robe.rotation.x = Math.sin(vt * .9 + f.ph) * .012;
          }
        }
        requestAnimationFrame(vtick);
      };
      requestAnimationFrame(vtick);
    }
    // two-wheeled cart with a donkey
    {
      const cart = new THREE.Group(); cart.position.set(-1.5, 0, 28.2); cart.rotation.y = .08; scene.add(cart);
      const woodM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x9a7444, roughness: .88 });
      const woodD = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4f30, roughness: .9 });
      const ropeM = new THREE.MeshStandardMaterial({ color: 0x6a5638, roughness: 1 });
      const rope = (a, b, r) => {
        const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2]);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, va.distanceTo(vb), 6), ropeM);
        m.position.copy(va).add(vb).multiplyScalar(.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
        m.castShadow = !isTouch; cart.add(m); return m;
      };
      const add = (m, x, y, z, rx) => { m.position.set(x, y, z); if (rx) m.rotation.x = rx; m.castShadow = !isTouch; m.receiveShadow = !isTouch; cart.add(m); return m; };
      // bed: deck, low side boards, head and tail boards
      add(new THREE.Mesh(new THREE.BoxGeometry(1.5, .1, 2.4), woodM), 0, .82, 0);
      for (const sx of [-.73, .73]) add(new THREE.Mesh(new THREE.BoxGeometry(.07, .34, 2.4), woodM), sx, .98, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(1.5, .34, .07), woodM), 0, .98, -1.17);
      add(new THREE.Mesh(new THREE.BoxGeometry(1.5, .22, .07), woodM), 0, .92, 1.17);
      // frame under the deck and the axle
      for (const sx of [-.45, .45]) add(new THREE.Mesh(new THREE.BoxGeometry(.1, .1, 2.2), woodD), sx, .72, 0);
      const ax = add(new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, 1.72, 8), woodD), 0, .62, .12); ax.rotation.z = Math.PI / 2;
      // wheels: rim, hub and ten spokes each
      for (const sx of [-.84, .84]) {
        const wh = new THREE.Group(); wh.position.set(sx, .62, .12); cart.add(wh);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(.6, .062, 8, 20), woodM); rim.castShadow = !isTouch; wh.add(rim);
        const fell = new THREE.Mesh(new THREE.TorusGeometry(.555, .028, 6, 20), woodD); wh.add(fell);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .2, 10), woodD); hub.rotation.x = Math.PI / 2; wh.add(hub);
        for (let i = 0; i < 10; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.045, 1.1, .045), woodM); sp.rotation.z = i * Math.PI / 10; sp.castShadow = !isTouch; wh.add(sp); }
      }
      // shafts running forward to the donkey
      for (const sx of [-.5, .5]) { const sh2 = add(new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, 4.2, 8), woodM), sx, .86, 1.75); sh2.rotation.x = Math.PI / 2 - .05; }
      // a full load: sacks, a crate, baskets and a bundle of sugarcane over the tail
      const sackA = new THREE.MeshStandardMaterial({ color: 0xbfa77e, roughness: 1, flatShading: true });
      const sackB = new THREE.MeshStandardMaterial({ color: 0xa78e68, roughness: 1, flatShading: true });
      const sack = (sx, sy, sz, r, m) => { const sa = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m); sa.scale.set(1, .78, .9); sa.position.set(sx, sy, sz); sa.castShadow = !isTouch; cart.add(sa); return sa; };
      sack(-.28, 1.05, -.45, .28, sackA);
      sack(.3, 1.04, -.1, .27, sackB);
      sack(-.3, 1.48, -.46, .26, sackB);
      sack(.34, 1.05, .6, .25, sackA);
      sack(-.34, 1.06, .8, .23, sackB);
      add(new THREE.Mesh(new THREE.BoxGeometry(.56, .4, .5), woodM), .3, 1.07, -.72);
      for (const oy of [.2, -.2]) add(new THREE.Mesh(new THREE.BoxGeometry(.59, .045, .53), woodD), .3, 1.07 + oy, -.72);
      for (const [bx, by, bz] of [[.44, 1.0, 1.02], [.3, 1.32, -.72]]) {
        add(new THREE.Mesh(new THREE.CylinderGeometry(.17, .13, .23, 10), sackB), bx, by, bz);
        const br = add(new THREE.Mesh(new THREE.TorusGeometry(.165, .017, 6, 12), woodD), bx, by + .11, bz); br.rotation.x = Math.PI / 2;
      }
      // bundle of sugarcane lying along the bed, ends over the tail board
      for (let i = 0; i < 6; i++) {
        const cg = new THREE.Mesh(new THREE.CylinderGeometry(.027, .03, 2.45, 6), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x7d8f45 : 0x8a9a4e, roughness: .9, flatShading: true }));
        cg.position.set(-.63 + (i % 2) * .07, 1.09 + Math.floor(i / 2) * .055, -.25);
        cg.rotation.x = Math.PI / 2 + .03; cg.castShadow = !isTouch; cart.add(cg);
      }
      // donkey: body, neck, head, ears, legs, tail
      const dk = new THREE.Group(); dk.position.set(0, 0, 3.5); cart.add(dk);
      const hideM = new THREE.MeshStandardMaterial({ color: 0x8a7660, roughness: .96, flatShading: true });
      const darkM = new THREE.MeshStandardMaterial({ color: 0x3b3229, roughness: .95, flatShading: true });
      const leatherM = new THREE.MeshStandardMaterial({ color: 0x4b3a28, roughness: .95, flatShading: true });
      const dadd = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = !isTouch; dk.add(m); return m; };
      const body = dadd(new THREE.Mesh(new THREE.SphereGeometry(.4, 12, 10), hideM), 0, .82, 0); body.scale.set(.86, .92, 1.55);
      const chest = dadd(new THREE.Mesh(new THREE.SphereGeometry(.34, 10, 8), hideM), 0, .84, .42); chest.scale.set(.8, 1.05, .95);
      const rump = dadd(new THREE.Mesh(new THREE.SphereGeometry(.34, 10, 8), hideM), 0, .84, -.44); rump.scale.set(.88, 1.02, .95);
      const nk = dadd(new THREE.Mesh(new THREE.CylinderGeometry(.125, .2, .95, 8), hideM), 0, 1.15, .58); nk.rotation.x = .52;
      const hd = dadd(new THREE.Mesh(new THREE.BoxGeometry(.13, .15, .3), hideM), 0, 1.56, .98); hd.rotation.x = .12;
      const mz = dadd(new THREE.Mesh(new THREE.BoxGeometry(.088, .088, .13), hideM), 0, 1.5, 1.15); mz.rotation.x = .1;
      dadd(new THREE.Mesh(new THREE.SphereGeometry(.032, 8, 6), darkM), 0, 1.49, 1.22);
      for (const ex of [-.06, .06]) { const er = dadd(new THREE.Mesh(new THREE.ConeGeometry(.036, .17, 6), hideM), ex, 1.66, .88); er.rotation.x = -.14; er.rotation.z = ex > 0 ? -.1 : .1; }
      for (const ex of [-.066, .066]) dadd(new THREE.Mesh(new THREE.SphereGeometry(.024, 6, 6), darkM), ex, 1.57, 1.08);
      for (const [lx, lz] of [[-.17, .42], [.17, .42], [-.17, -.4], [.17, -.4]]) {
        dadd(new THREE.Mesh(new THREE.CylinderGeometry(.093, .073, .8, 7), hideM), lx, .4, lz);
        dadd(new THREE.Mesh(new THREE.CylinderGeometry(.088, .095, .1, 7), darkM), lx, .05, lz);
      }
      const tl2 = dadd(new THREE.Mesh(new THREE.CylinderGeometry(.035, .02, .46, 6), hideM), 0, .82, -.86); tl2.rotation.x = .55;
      dadd(new THREE.Mesh(new THREE.SphereGeometry(.06, 6, 6), darkM), 0, .62, -.98);
      // harness: collar and girth on the donkey, halter straps, reins back to the shaft tips
      const collar = dadd(new THREE.Mesh(new THREE.TorusGeometry(.24, .055, 6, 14), leatherM), 0, 1.05, .5); collar.rotation.x = -1.05;
      const girth = dadd(new THREE.Mesh(new THREE.TorusGeometry(.37, .045, 6, 16), leatherM), 0, .82, .02); girth.scale.set(1, .98, 1);
      dadd(new THREE.Mesh(new THREE.TorusGeometry(.072, .022, 6, 12), leatherM), 0, 1.5, 1.12);
      for (const ex of [-.064, .064]) dadd(new THREE.Mesh(new THREE.BoxGeometry(.02, .1, .26), leatherM), ex, 1.53, 1.03);
      for (const sx of [-1, 1]) rope([sx * .1, 1.45, 4.62], [sx * .5, .99, 3.86], .034);
    }
    // washing lines
    const lineM = new THREE.MeshStandardMaterial({ color: 0x8a7a5e, roughness: 1 });
    const sheet = (x, y, z, w, h, c, ry) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: c, roughness: .95, side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = !isTouch; scene.add(m);
    };
    const cl1 = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 10.4, 6), lineM);
    cl1.rotation.z = Math.PI / 2; cl1.position.set(0, 3.35, 33.5); scene.add(cl1);
    [[-3.6, 0xd8cdb4], [-2.2, 0x9fb0b8], [-.9, 0xd8b48c], [.5, 0xe6e0cc], [2.4, 0xb09a86]].forEach(([lx, c], i) => sheet(lx, 3.0, 33.5 + (i % 2 ? .02 : -.02), .72, .78, c, .02));
    const cl2 = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, 5.6, 6), lineM);
    cl2.rotation.x = Math.PI / 2; cl2.position.set(4.9, 3.0, 20.6); scene.add(cl2);
    [[19.2, 0xd2c6ae], [20.4, 0x8d9aa2], [21.6, 0xd8b48c]].forEach(([lz, c]) => sheet(4.9, 2.62, lz, .7, .72, c, Math.PI / 2));
  }
  // palms
  const trunkM = new THREE.MeshStandardMaterial({ color: 0x6a4b2a, roughness: 1 }), leafM = new THREE.MeshStandardMaterial({ color: 0x3e5a2a, roughness: .9, side: THREE.DoubleSide });
  // real desert trees instead of flat green planes
  [[16, -13, 5.0, .5], [-18, -12, 5.2, 2.1], [26, 15, 4.9, 3.4]].forEach(([x, z, h, r]) => {
    placeModel('assets/props/umbrella-acacia.glb', { size: h, along: 'y', x, y: 0, z, ry: r, name: 'acacia' + Math.round(x) + '_' + Math.round(z) });
  });
  [[13.6, 11.2, 4.2, .9], [-13.8, 11.6, 4.0, 2.6], [17.9, -10.9, 3.9, 1.7], [-14.5, -9.8, 4.1, .4]].forEach(([x, z, h, r]) => {
    placeModel('assets/props/olive-tree.glb', { size: h, along: 'y', x, y: 0, z, ry: r, name: 'olive' + Math.round(x) + '_' + Math.round(z) });
  });
  // the leaf cards are single sided, so the canopy vanished when seen from behind
  const leafFix = gltf => { gltf.scene.traverse(o => { if (!o.isMesh || !o.material) return; const m = o.material; m.side = THREE.DoubleSide; m.needsUpdate = true; }); };
  getGLTF('assets/props/umbrella-acacia.glb').then(leafFix).catch(() => {});
  getGLTF('assets/props/olive-tree.glb').then(leafFix).catch(() => {});
  // old car near the entrance
  const car = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x6b6354, metalness: .35, roughness: .62 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x16202a, metalness: .9, roughness: .12 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .95 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x8d949a, metalness: .85, roughness: .3 });
  { const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, .6, 4.2), bodyMat); body.position.y = .62; car.add(body);
    // greenhouse built from a real side profile: raked windscreen, glass all round, body-coloured roof and pillars
    const prof = new THREE.Shape();
    prof.moveTo(1.18, .90); prof.lineTo(.44, 1.60); prof.lineTo(-.74, 1.60); prof.lineTo(-1.46, .90); prof.lineTo(1.18, .90);
    const cab = new THREE.ExtrudeGeometry(prof, { depth: 1.54, bevelEnabled: false });
    cab.rotateY(-Math.PI / 2); cab.translate(.77, 0, 0);
    car.add(new THREE.Mesh(cab, glassMat));
    const roofP = new THREE.Mesh(new THREE.BoxGeometry(1.5, .1, 1.24), bodyMat); roofP.position.set(0, 1.61, -.15); car.add(roofP);
    for (const x of [-.75, .75]) {
      const aP = new THREE.Mesh(new THREE.BoxGeometry(.08, 1.02, .09), bodyMat); aP.position.set(x, 1.25, .81); aP.rotation.x = -Math.PI / 4; car.add(aP);
      const cP = new THREE.Mesh(new THREE.BoxGeometry(.08, 1.02, .09), bodyMat); cP.position.set(x, 1.25, -1.10); cP.rotation.x = Math.PI / 4; car.add(cP);
      const bP = new THREE.Mesh(new THREE.BoxGeometry(.07, .8, .07), bodyMat); bP.position.set(x, 1.19, -.15); car.add(bP);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .18), bodyMat); mir.position.set(x * 1.28, 1.02, .62); car.add(mir);
    }
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, .18, 1.15), bodyMat); hood.position.set(0, .96, 1.5); car.add(hood);
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.78, .16, .9), bodyMat); trunk.position.set(0, .95, -1.65); car.add(trunk);
    for (const z of [1.98, -1.98]) { const bmp = new THREE.Mesh(new THREE.BoxGeometry(1.86, .16, .2), chromeMat); bmp.position.set(0, .48, z); car.add(bmp); }
    for (const x of [-.62, .62]) { const hl = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a3427, emissive: 0xffe0a0, emissiveIntensity: .5 })); hl.position.set(x, .72, 2.08); car.add(hl); }
    const tailM = new THREE.MeshStandardMaterial({ color: 0x4a0c0c, emissive: 0xb01c1c, emissiveIntensity: .75, roughness: .4 });
    for (const x of [-.68, .68]) { const tl = new THREE.Mesh(new THREE.BoxGeometry(.36, .13, .07), tailM); tl.position.set(x, .75, -2.11); car.add(tl); }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(.44, .17, .04), new THREE.MeshStandardMaterial({ color: 0xd8d2bd, roughness: .8 })); plate.position.set(0, .52, -2.12); car.add(plate);
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .24, 8), chromeMat); exh.rotation.x = Math.PI / 2; exh.position.set(-.58, .3, -2.06); car.add(exh);
    for (const [x, z] of [[-.95, 1.35], [.95, 1.35], [-.95, -1.35], [.95, -1.35]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .26, 16), tyreMat); w.rotation.z = Math.PI / 2; w.position.set(x, .36, z); car.add(w);
      const fender = new THREE.Mesh(new THREE.TorusGeometry(.4, .1, 8, 16), bodyMat); fender.rotation.y = Math.PI / 2; fender.position.set(x, .38, z); car.add(fender);
    } }
  car.position.set(-6.5, 0, 13); car.rotation.y = .35; car.traverse(o => { if (o.isMesh) o.castShadow = !isTouch; }); scene.add(car); walls.push({ minX: -8, maxX: -5, minZ: 11, maxZ: 15, id: 'car' });
}
// auto doors (pivot-hinged leaves)
const autoDoors = [];
function addDoor(hx, hz, len, openAngle) {
  const piv = new THREE.Group(); piv.position.set(hx, 0, hz); scene.add(piv);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(len, 2.5, .08), new THREE.MeshStandardMaterial({ map: woodTex, roughness: .7 })); leaf.position.set(len / 2, 1.25, 0); leaf.castShadow = !isTouch; piv.add(leaf);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: .9, roughness: .3 })); knob.position.set(len - .12, 1.05, .06); piv.add(knob);
  const col = { minX: hx, maxX: hx + len, minZ: hz - .06, maxZ: hz + .06, id: 'door' }; walls.push(col);
  autoDoors.push({ piv, col, cx: hx + len / 2, cz: hz, t: 0, target: 0, openAngle });
}
addDoor(-6.2, 0, 1.4, -Math.PI / 2 * .95); addDoor(3.6, 0, 1.4, Math.PI / 2 * .95);
// doorways that ran along z had no leaf at all: a bare hole in the wall
function addDoorZ(hx, hz, len, dir, openAngle) {
  const piv = new THREE.Group(); piv.position.set(hx, 0, hz); scene.add(piv);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.5, len), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6f4a2c, roughness: .72 }));
  leaf.position.set(0, 1.25, dir * len / 2); leaf.castShadow = !isTouch; piv.add(leaf);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(.03, 1.0, len * .58), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7d5330, roughness: .7 }));
  panel.position.set(dir * .05, 1.62, dir * len / 2); piv.add(panel);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a25a, metalness: .9, roughness: .3 }));
  knob.position.set(dir * .07, 1.05, dir * (len - .12)); piv.add(knob);
  const col = { minX: hx - .06, maxX: hx + .06, minZ: Math.min(hz, hz + dir * len), maxZ: Math.max(hz, hz + dir * len), id: 'door' };
  walls.push(col);
  autoDoors.push({ piv, col, cx: hx, cz: hz + dir * len / 2, t: 0, target: 0, openAngle });
}
addDoorZ(-3, 3.8, 1.6, 1, -Math.PI / 2 * .95);
addDoorZ(-1, -3.2, 1.4, -1, Math.PI / 2 * .95);
// front door frame + rug
{
  const d = new THREE.Mesh(new THREE.BoxGeometry(2.8, .2, .3), doorFrameMat); d.position.set(2, 2.5, 8); scene.add(d);
  // woven kilim carpet: the flat plane rug z-fought with the floor and vanished
  const kilimTex = canvasTex(512, 384, (x, w, h) => {
    x.fillStyle = '#7a2a22'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#2b3f5c'; x.fillRect(8, 8, w - 16, 30); x.fillRect(8, h - 38, w - 16, 30);
    x.fillStyle = '#e8d6b0'; x.fillRect(8, 40, w - 16, 7); x.fillRect(8, h - 47, w - 16, 7);
    x.fillStyle = '#2b3f5c'; x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14); x.fillRect(0, 0, 14, h); x.fillRect(w - 14, 0, 14, h);
    for (const cy of [82, h - 82]) {
      x.fillStyle = '#2b3f5c';
      for (let i = 0; i < 13; i++) { const px = 46 + i * (w - 92) / 12;
        x.beginPath(); x.moveTo(px, cy - 10); x.lineTo(px + 8, cy); x.lineTo(px, cy + 10); x.lineTo(px - 8, cy); x.closePath(); x.fill(); }
    }
    const cx = w / 2, cy = h / 2;
    [[150, '#e8d6b0'], [116, '#2b3f5c'], [78, '#c58b3a'], [42, '#7a2a22']].forEach(([r, c]) => {
      x.fillStyle = c; x.beginPath(); x.moveTo(cx, cy - r * .72); x.lineTo(cx + r * 1.35, cy); x.lineTo(cx, cy + r * .72); x.lineTo(cx - r * 1.35, cy); x.closePath(); x.fill();
    });
    for (const sx of [cx - 176, cx + 176]) {
      x.fillStyle = '#e8d6b0'; x.beginPath(); x.moveTo(sx, cy - 44); x.lineTo(sx + 50, cy); x.lineTo(sx, cy + 44); x.lineTo(sx - 50, cy); x.closePath(); x.fill();
      x.fillStyle = '#2b3f5c'; x.beginPath(); x.moveTo(sx, cy - 20); x.lineTo(sx + 24, cy); x.lineTo(sx, cy + 20); x.lineTo(sx - 24, cy); x.closePath(); x.fill();
    }
    noise(x, w, h, 6000, .1);
  });
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.8), new THREE.MeshStandardMaterial({ map: kilimTex, roughness: .98 }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(1.7, .06, 4.9); carpet.receiveShadow = true; scene.add(carpet);
  // low tea table on the carpet: brass tray, two cups, a pot
  {
    const tg = new THREE.Group(); tg.position.set(.25, 0, 3.25); scene.add(tg);
    const tw = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5b3a22, roughness: .8 });
    const top2 = new THREE.Mesh(new THREE.BoxGeometry(.95, .07, .95), tw); top2.position.y = .34; top2.castShadow = !isTouch; tg.add(top2); (window.__camProps = window.__camProps || []).push(top2);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .34, 8), tw); lg.position.set(a * .4, .17, b * .4); lg.castShadow = !isTouch; tg.add(lg); }
    const brass2 = new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .75, roughness: .3 });
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(.33, .3, .04, 20), brass2); tray.position.y = .4; tg.add(tray);
    const rimT = new THREE.Mesh(new THREE.TorusGeometry(.33, .022, 6, 22), brass2); rimT.rotation.x = Math.PI / 2; rimT.position.y = .42; tg.add(rimT);
    [[-.11, .1], [.12, -.06]].forEach(([dx, dz]) => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.055, .04, .075, 12), new THREE.MeshStandardMaterial({ color: 0xe8e0cc, roughness: .5 })); cup.position.set(dx, .45, dz); tg.add(cup); });
    const pot2 = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.1, .01], [.14, .08], [.12, .18], [.07, .22], [.05, .25]].map(q => new THREE.Vector2(q[0], q[1])), 14), brass2); pot2.position.set(.02, .42, -.02); pot2.castShadow = !isTouch; tg.add(pot2);
    walls.push({ minX: .25 - .48, maxX: .25 + .48, minZ: 3.25 - .48, maxZ: 3.25 + .48, id: 'teatable', lvl: 0 });
  }
  // kilim hanging on the wall beside the door
  {
    const hang = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.15), new THREE.MeshStandardMaterial({ map: kilimTex, roughness: 1, side: THREE.DoubleSide }));
    hang.position.set(.7, 1.78, .16); scene.add(hang);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 1.86, 8), new THREE.MeshStandardMaterial({ color: 0x3f2a18, roughness: .8 }));
    rod.rotation.z = Math.PI / 2; rod.position.set(.7, 2.4, .19); scene.add(rod);
  }
  // hanging brass lamp over the carpet
  {
    const lg = new THREE.Group(); lg.position.set(1.7, 0, 4.6); scene.add(lg);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .55, 6), new THREE.MeshStandardMaterial({ color: 0x1c1610 })); cord.position.y = 2.62; lg.add(cord);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(.14, .34, .3, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x9a7434, metalness: .6, roughness: .45, side: THREE.DoubleSide })); shade.position.y = 2.3; lg.add(shade);
    const bulb2 = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); bulb2.position.y = 2.16; lg.add(bulb2);
    const lampL = new THREE.PointLight(0xffc070, isTouch ? 1.7 : 2.8, 8.5, 1.8); lampL.position.set(1.7, 2.1, 4.6); scene.add(lampL); window.__c1lamp = lampL;
    const fill = new THREE.SpotLight(0xffd9a8, isTouch ? 1.1 : 1.6, 11, .95, .85, 1.4);
    fill.position.set(2.2, 2.92, 4.4); fill.target.position.set(2.2, 0, 4.4);
    fill.castShadow = !isTouch; fill.shadow.mapSize.set(1024, 1024); fill.shadow.bias = -.0006; fill.shadow.normalBias = .03; fill.shadow.radius = 4;
    scene.add(fill, fill.target);
  }
}
// furniture (box props, with collision)
const props = [];
function prop(x, z, w, h, d, mat, solid = true, y0 = 0) {
  y0 += LV * FH; const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = !isTouch; scene.add(m);
  if (solid) walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, id: 'prop', lvl: LV });
  return m;
}
function tableProp(x, z, w, h, d, mat) {
  const baseY = LV * FH, topT = .13, legW = .105;
  const top = new THREE.Mesh(new THREE.BoxGeometry(w, topT, d), mat);
  top.position.set(x, baseY + h - topT / 2, z);
  top.castShadow = top.receiveShadow = !isTouch; scene.add(top);
  const legMat = mat.clone();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(legW * .42, legW * .30, h - topT, 10), legMat);
    leg.position.set(x + sx * (w / 2 - legW), baseY + (h - topT) / 2, z + sz * (d / 2 - legW));
    leg.castShadow = leg.receiveShadow = !isTouch; scene.add(leg);
  }
  walls.push({ minX:x-w/2, maxX:x+w/2, minZ:z-d/2, maxZ:z+d/2, id:'table', lvl:LV });
  return top;
}
// Soft contact shadow: a dark radial gradient on the floor, so furniture sits in
// the light instead of floating on a flat, evenly lit floor.
let contactTex = null;
function contactShadow(x, z, w, d, op = .5, y = 0) {
  if (!contactTex) contactTex = canvasTex(128, 128, (c, ww, hh) => {
    const gr = c.createRadialGradient(ww / 2, hh / 2, 2, ww / 2, hh / 2, ww / 2);
    gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.5, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr; c.fillRect(0, 0, ww, hh);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, .018 + LV * FH + y, z); m.renderOrder = 2; scene.add(m);
  return m;
}
// woven fabric for upholstery: linen weave instead of flat colour
const fabricTex = (base, line, rep = [3, 3]) => canvasTex(128, 128, (x, w, h) => {
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < h; i += 4) { x.globalAlpha = .30; x.fillStyle = line; x.fillRect(0, i, w, 1); }
  for (let i = 0; i < w; i += 4) { x.globalAlpha = .18; x.fillStyle = line; x.fillRect(i, 0, 1, h); }
  x.globalAlpha = 1; noise(x, w, h, 700, .05);
}, rep);
const seatFabricTex = fabricTex('#8a6a4e', '#5d4430'), sofaFabricTex = fabricTex('#3a4a5a', '#26333f'), sofaFabricTex2 = fabricTex('#46586c', '#2f3d4c');
const wood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .7 });
const cloth = c => new THREE.MeshStandardMaterial({ color: c, roughness: 1 });
// Hand-crafted Egyptian household pottery: low-poly silhouettes with glazed
// clay, chipped rims and painted bands. Instanced as a small table arrangement.
function potteryVessel(x,z,scale,variant=0){
  const clay=new THREE.MeshStandardMaterial({color:[0x9b5738,0xb97849,0x806044][variant%3],roughness:.82});
  const glaze=new THREE.MeshStandardMaterial({color:[0x31565a,0x9b3f27,0xc29a54][variant%3],roughness:.42,metalness:.08});
  const pts=variant===2
    ? [[0,0],[.10,0],[.16,.06],[.20,.16],[.17,.25],[.12,.3],[.11,.34],[.14,.36],[.14,.39],[.08,.4],[.07,.36],[.08,.31],[.12,.25],[.13,.16],[.09,.07],[0,.06]]
    : [[0,0],[.08,0],[.14,.04],[.18,.12],[.2,.22],[.17,.31],[.12,.37],[.1,.42],[.13,.44],[.13,.47],[.07,.48],[.07,.44],[.09,.4],[.12,.34],[.14,.24],[.12,.13],[.07,.06],[0,.05]];
  const g=new THREE.Group(); const body=new THREE.Mesh(new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),14),clay); g.add(body);
  const rim=new THREE.Mesh(new THREE.TorusGeometry(.105,.018,6,16),glaze); rim.rotation.x=Math.PI/2; rim.position.y=variant===2?.39:.47; g.add(rim);
  const band=new THREE.Mesh(new THREE.TorusGeometry(.165,.012,5,20),glaze); band.rotation.x=Math.PI/2; band.position.y=variant===2?.17:.22; g.add(band);
  if(variant===1){for(const side of [-1,1]){const h=new THREE.Mesh(new THREE.TorusGeometry(.065,.014,6,12,Math.PI),clay);h.position.set(side*.17,.31,0);h.rotation.z=side*Math.PI/2;g.add(h);}}
  g.position.set(x,1.0,z);g.scale.setScalar(scale);g.traverse(o=>{if(o.isMesh){o.castShadow=!isTouch;o.receiveShadow=!isTouch;}});scene.add(g);return g;
}
potteryVessel(1.85,6.35,.76,0); potteryVessel(2.4,6.28,.64,1); potteryVessel(2.95,6.36,.60,2);
const tableBowl=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.12,0],[.2,.04],[.25,.1],[.23,.14],[.2,.15]].map(p=>new THREE.Vector2(p[0],p[1])),16),new THREE.MeshStandardMaterial({color:0x98704b,roughness:.86}));
tableBowl.position.set(2.45,.95,6.52);tableBowl.scale.setScalar(.6);tableBowl.castShadow=!isTouch;scene.add(tableBowl);
// Wall skirting and carved lintel details make the room read as a lived-in home.
{
 const trimMat=new THREE.MeshStandardMaterial({color:0x6d5036,roughness:.92});
 [[0,7.82,19.4,.12],[-9.82,0,.12,15.5],[9.82,0,.12,15.5]].forEach(([x,z,w,d])=>{
   const trim=new THREE.Mesh(new THREE.BoxGeometry(w,.16,d),trimMat);trim.position.set(x,.16,z);scene.add(trim);
 });
 const beamMat=new THREE.MeshStandardMaterial({color:0x493522,roughness:.9});
 [-5.8,-1.8,2.2,6.2].forEach(x=>{const beam=new THREE.Mesh(new THREE.BoxGeometry(.16,.18,15.6),beamMat);beam.position.set(x,2.88,0);beam.castShadow=!isTouch;scene.add(beam);});
}
// living room
tableProp(2.4, 6.5, 1.75, .92, .82, wood);
// The first room the player sees: real furniture instead of coloured boxes.
{
  const frM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6a4a2c, roughness: .86 });
  const fab = new THREE.MeshStandardMaterial({ color: 0x3a4a5a, map: sofaFabricTex, roughness: .96 }), fab2 = new THREE.MeshStandardMaterial({ color: 0x46586c, map: sofaFabricTex2, roughness: .96 });
  const W = 2.4, D = 1.1, sx0 = 5.4, sz0 = 2.2, g = new THREE.Group(); g.position.set(sx0, 0, sz0); scene.add(g);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .26, 8), frM); l.position.set(a * (W / 2 - .16), .13, b * (D / 2 - .16)); l.castShadow = !isTouch; g.add(l); }
  const base = new THREE.Mesh(new THREE.BoxGeometry(W, .2, D), frM); base.position.y = .36; base.castShadow = !isTouch; g.add(base); (window.__camProps = window.__camProps || []).push(base);
  for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(W / 3 - .06, .17, D - .26), fab); c.position.set(-W / 3 + i * W / 3, .55, 0); c.castShadow = !isTouch; g.add(c); }
  for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(W / 3 - .06, .46, .16), fab2); c.position.set(-W / 3 + i * W / 3, .88, -D / 2 + .1); c.rotation.x = -.1; c.castShadow = !isTouch; g.add(c); }
  for (const a of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(.14, .48, D), frM); arm.position.set(a * (W / 2 - .07), .64, 0); arm.castShadow = !isTouch; g.add(arm); (window.__camProps = window.__camProps || []).push(arm); }
  const throwC = new THREE.Mesh(new THREE.BoxGeometry(.52, .04, .92), new THREE.MeshStandardMaterial({ color: 0x8a2a26, roughness: 1 })); throwC.position.set(-W / 2 + .34, .9, 0); throwC.rotation.z = .05; g.add(throwC);
  walls.push({ minX: sx0 - W / 2, maxX: sx0 + W / 2, minZ: sz0 - D / 2, maxZ: sz0 + D / 2, id: 'sofa', lvl: 0 });
}
{
  const cabM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6a3a2a, roughness: .82 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .7, roughness: .35 });
  const g = new THREE.Group(); g.position.set(-1.9, 0, 3.0); scene.add(g);
  const body = new THREE.Mesh(new THREE.BoxGeometry(.9, 1.3, .86), cabM); body.position.y = .68; body.castShadow = !isTouch; g.add(body); (window.__camProps = window.__camProps || []).push(body);
  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(1.0, .07, .96), cabM); topSlab.position.y = 1.37; topSlab.castShadow = !isTouch; g.add(topSlab);
  for (const a of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(.4, 1.06, .04), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7d4632, roughness: .8 }));
    door.position.set(a * .22, .72, .44); g.add(door);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), brass); kn.position.set(a * .06, .72, .47); g.add(kn);
  }
  const feet = new THREE.Mesh(new THREE.BoxGeometry(.82, .1, .78), cabM); feet.position.y = .05; g.add(feet);
  walls.push({ minX: -2.35, maxX: -1.45, minZ: 2.57, maxZ: 3.43, id: 'cabinet', lvl: 0 });
}
{
  const shM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5e4229, roughness: .9 });
  const g = new THREE.Group(); g.position.set(-1.8, 0, 7.2); scene.add(g);
  for (const a of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(.06, 1.78, 1.34), shM); side.position.set(a * .27, .89, 0); side.castShadow = !isTouch; g.add(side); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(.5, 1.78, .04), shM); back.position.set(0, .89, -.66); g.add(back);
  for (const y of [.12, .56, 1.0, 1.44, 1.76]) { const sh = new THREE.Mesh(new THREE.BoxGeometry(.56, .05, 1.32), shM); sh.position.y = y; sh.castShadow = !isTouch; g.add(sh); }
  const potM = new THREE.MeshStandardMaterial({ color: 0x9b5738, roughness: .85 }), potM2 = new THREE.MeshStandardMaterial({ color: 0x806044, roughness: .85 });
  [[.62, .55, 0], [.62, -.42, 1], [1.06, .2, 1], [1.5, -.3, 0], [1.5, .46, 1]].forEach(([y, z, v]) => {
    const p2 = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.11, .02], [.16, .1], [.15, .2], [.1, .26], [.07, .28]].map(q => new THREE.Vector2(q[0], q[1])), 12), v ? potM2 : potM);
    p2.position.set(0, y + .03, z); p2.castShadow = !isTouch; g.add(p2);
  });
  walls.push({ minX: -2.15, maxX: -1.45, minZ: 6.5, maxZ: 7.9, id: 'shelf2', lvl: 0 });
}
// karim room
// Real timber bed with sprung frame, mattress, stitched quilt, pillow and headboard.
{
 const bed=new THREE.Group(); const timber=new THREE.MeshStandardMaterial({color:0x51351f,map:woodTex,roughness:.78});
 const mattress=new THREE.MeshStandardMaterial({color:0xc8b89b,roughness:1}); const linen=new THREE.MeshStandardMaterial({color:0x6c7771,roughness:1});
 const blanket=new THREE.MeshStandardMaterial({color:0x6f3930,roughness:1});
 const box=(w,h,d,mat,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=!isTouch;bed.add(m);return m;};
 box(2.45,.16,1.35,timber,0,.34,0); box(2.32,.25,1.24,mattress,0,.54,0);
 box(2.34,.045,1.0,blanket,0,.69,.10); box(2.34,.035,.06,linen,0,.72,-.43);
 box(.58,.13,.42,mattress,-.67,.73,-.37); box(.58,.13,.42,mattress,.67,.73,-.37);
 box(2.5,1.18,.13,timber,0,.75,-.69); box(2.5,.12,.13,timber,0,.18,.62);
 for(const x of [-1.08,1.08])for(const z of [-.52,.52])box(.13,.34,.13,timber,x,.17,z);
 for(let i=0;i<7;i++){const seam=box(.012,.012,.88,linen,-1.02+i*.34,.718,.13);}
 bed.position.set(-8.45,0,6.35);scene.add(bed);
 walls.push({minX:-9.75,maxX:-7.15,minZ:5.55,maxZ:7.15,id:'bed',lvl:0});
}
// Karim's room: wardrobe, chest of drawers, rag rug, wall shelf.
{
  const wdM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7a4a26, roughness: .82 });
  const wdD = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x8d5a30, roughness: .8 });
  const brass3 = new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .7, roughness: .35 });
  const g = new THREE.Group(); g.position.set(-5.2, 0, 7.3); scene.add(g);
  const carc = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.0, .62), wdM); carc.position.y = 1.02; carc.castShadow = !isTouch; g.add(carc);
  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.04, .12, .74), wdM); crown.position.y = 2.08; crown.castShadow = !isTouch; g.add(crown);
  for (const a2 of [-1, 1]) {
    const dr = new THREE.Mesh(new THREE.BoxGeometry(.88, 1.7, .05), wdD); dr.position.set(a2 * .45, 1.06, -.33); g.add(dr);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), brass3); kn.position.set(a2 * .06, 1.06, -.37); g.add(kn);
  }
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.86, .14, .56), wdM); plinth.position.y = .07; g.add(plinth);
  (window.__camProps = window.__camProps || []).push(carc);
  walls.push({ minX: -6.15, maxX: -4.25, minZ: 6.99, maxZ: 7.61, id: 'wardrobe', lvl: 0 });
}
{
  const wdM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4326, roughness: .84 });
  const brass4 = new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .7, roughness: .35 });
  const g = new THREE.Group(); g.position.set(-9.05, 0, 2.2); g.rotation.y = Math.PI / 2; scene.add(g);
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, .86, .55), wdM); body.position.y = .5; body.castShadow = !isTouch; g.add(body);
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.18, .06, .6), wdM); top.position.y = .96; top.castShadow = !isTouch; g.add(top);
  for (let i = 0; i < 3; i++) {
    const dr = new THREE.Mesh(new THREE.BoxGeometry(1.94, .22, .04), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7d5029, roughness: .8 }));
    dr.position.set(0, .76 - i * .26, .29); g.add(dr);
    for (const a2 of [-1, 1]) { const kn = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 6), brass4); kn.position.set(a2 * .3, .76 - i * .26, .32); g.add(kn); }
  }
  for (const a2 of [-1, 1]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .18, 8), wdM); lg.position.set(a2 * .92, .09, 0); g.add(lg); }
  (window.__camProps = window.__camProps || []).push(body);
  walls.push({ minX: -9.35, maxX: -8.75, minZ: 1.15, maxZ: 3.25, id: 'dresser', lvl: 0 });
  // brass bowl and a comb on top
  const bowl3 = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.09, .01], [.15, .05], [.16, .1], [.14, .12]].map(q => new THREE.Vector2(q[0], q[1])), 14), brass4);
  bowl3.position.set(-.6, .99, 0); bowl3.scale.setScalar(1.2); g.add(bowl3);
}
{
  // rag rug beside the bed
  const rugT = canvasTex(128, 128, (x, w, h) => {
    const cs = ['#7d3a2c', '#c9a86a', '#4a5a4a', '#8d6a3a'];
    for (let i = 0; i < 10; i++) { x.fillStyle = cs[i % 4]; x.fillRect(0, i * 13, w, 12); }
    noise(x, w, h, 900, .12);
  });
  const rug2 = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.4), new THREE.MeshStandardMaterial({ map: rugT, roughness: 1 }));
  rug2.rotation.x = -Math.PI / 2; rug2.position.set(-7.0, .06, 5.2); scene.add(rug2);
}
// ground the house furniture: soft contact shadows so nothing floats on the floor
[[5.4, 2.2, 3.0, 1.6, .55], [-1.9, 3.0, 1.5, 1.4, .5], [-1.8, 7.2, 1.1, 1.9, .45],
 [2.4, 6.5, 2.2, 1.3, .45], [.25, 3.25, 1.4, 1.4, .4], [-5.2, 7.3, 2.4, 1.2, .5],
 [-9.05, 2.2, 1.1, 2.6, .45], [-8.45, 6.35, 3.0, 1.9, .5]
].forEach(([x, z, w, d, op]) => contactShadow(x, z, w, d, op));
// cushions, a table runner with a bowl, and a framed photograph: the room reads lived in
{
  const cushM = new THREE.MeshStandardMaterial({ color: 0x8a6a4e, map: seatFabricTex, roughness: 1 });
  const cushM2 = new THREE.MeshStandardMaterial({ color: 0x7a2a26, roughness: 1 });
  [[-0.62, 0.02, cushM], [0.58, -0.02, cushM2]].forEach(([dx, dz, m]) => {
    const c = new THREE.Mesh(new THREE.SphereGeometry(.19, 14, 10), m);
    c.scale.set(1.35, .78, 1.15); c.position.set(5.4 + dx, .70, 2.2 + dz); c.castShadow = !isTouch; scene.add(c);
  });
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(1.55, .42), new THREE.MeshStandardMaterial({ color: 0x2b3f5c, roughness: 1 }));
  runner.rotation.x = -Math.PI / 2; runner.position.set(2.4, .925, 6.5); scene.add(runner);
  const bowl = new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.1,.01],[.19,.06],[.23,.13],[.24,.19],[.22,.2]].map(q => new THREE.Vector2(q[0], q[1])), 18),
    new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: .55, roughness: .42 }));
  bowl.position.set(2.4, .925, 6.5); bowl.castShadow = !isTouch; scene.add(bowl);
  // framed photograph: a sepia desert shot, so the wall has a human detail
  const photoTex = canvasTex(256, 192, (x, w, h) => {
    const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#c9a86a'); sky.addColorStop(1, '#e8d6b0');
    x.fillStyle = sky; x.fillRect(0, 0, w, h);
    x.fillStyle = '#b08a4a'; x.beginPath(); x.moveTo(0, h * .62); x.quadraticCurveTo(w * .3, h * .44, w * .62, h * .60); x.quadraticCurveTo(w * .85, h * .70, w, h * .58); x.lineTo(w, h); x.lineTo(0, h); x.fill();
    x.fillStyle = '#5b4227';
    x.fillRect(w * .18, h * .42, 3, h * .3); x.beginPath(); x.moveTo(w * .185, h * .44); x.lineTo(w * .13, h * .52); x.lineTo(w * .24, h * .52); x.fill();
    x.fillRect(w * .30, h * .47, 3, h * .25); x.beginPath(); x.moveTo(w * .305, h * .49); x.lineTo(w * .25, h * .56); x.lineTo(w * .36, h * .56); x.fill();
    noise(x, w, h, 900, .1);
  });
  const fr = new THREE.Mesh(new THREE.BoxGeometry(1.05, .8, .05), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5b3d24, roughness: .8 }));
  fr.position.set(6.6, 1.72, .15); fr.castShadow = !isTouch; scene.add(fr);
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(.9, .66), new THREE.MeshStandardMaterial({ map: photoTex, roughness: .85 }));
  pic.position.set(6.6, 1.72, .185); scene.add(pic);
}
// Painted ceiling: the room was open to the dark roof beams, so the top of every
// frame went black. A plaster soffit with the beams under it reads as a room.
{
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(19.5, 15.5), plasterMat.clone());
  ceil.material.map = plasterTex.clone(); ceil.material.map.repeat.set(6, 5); ceil.material.map.needsUpdate = true;
  ceil.material.color = new THREE.Color(0xcfc3ab); ceil.material.bumpMap = ceil.material.map;
  ceil.material.emissive = new THREE.Color(0x3b3327); ceil.material.emissiveIntensity = 1;
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 2.965, 0); ceil.receiveShadow = !isTouch; scene.add(ceil);
}
// paint any house wall still wearing the desert stone texture
{
  // sweep: any house wall still wearing the desert stone texture gets painted plaster
  scene.traverse(o => {
    if (!o.isMesh || !o.material || !o.material.map || !o.material.map.image) return;
    const p2 = o.getWorldPosition(new THREE.Vector3());
    if (Math.abs(p2.x) > 10.4 || Math.abs(p2.z) > 8.4 || p2.y > 3.3) return;
    const im2 = o.material.map.image, prm2 = o.geometry.parameters || {};
    const isWallish = o.geometry.type === 'BoxGeometry' && (im2.width === 512 || im2.width === 256) && (prm2.height || 0) >= 2.4 &&
      o.material.color && o.material.color.getHexString() === 'ffffff';
    if (o.material.map.image !== wallTex.image && !isWallish) return;
    const m = plasterMat.clone(); m.map = plasterTex.clone();
    m.map.repeat.set(2, 1); m.map.needsUpdate = true; m.bumpMap = m.map; o.material = m;
  });

}

// father room
// father's room: desk with the tape recorder, a full bookcase, a divan
{
  const dM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5b3d24, roughness: .82 });
  const dD = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6f4b2b, roughness: .8 });
  const brass5 = new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .7, roughness: .32 });
  const g = new THREE.Group(); g.position.set(-8.6, 0, -6.9); scene.add(g);
  const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, .1, 1.0), dM); top.position.y = .8; top.castShadow = top.receiveShadow = !isTouch; g.add(top);
  for (const a2 of [-1, 1]) { const sd = new THREE.Mesh(new THREE.BoxGeometry(.08, .78, .94), dM); sd.position.set(a2 * 1.24, .4, 0); sd.castShadow = !isTouch; g.add(sd); }
  const bp = new THREE.Mesh(new THREE.BoxGeometry(2.44, .46, .06), dM); bp.position.set(0, .58, -.44); g.add(bp);
  const drw = new THREE.Mesh(new THREE.BoxGeometry(1.0, .26, .05), dD); drw.position.set(.6, .55, .47); g.add(drw);
  const hnd = new THREE.Mesh(new THREE.TorusGeometry(.06, .012, 6, 12), brass5); hnd.position.set(.6, .55, .5); g.add(hnd);
  // tape recorder: case, two reels, a row of buttons
  const rec = new THREE.Mesh(new THREE.BoxGeometry(.42, .12, .3), new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: .55, metalness: .3 }));
  rec.position.set(.62, .91, -.05); rec.castShadow = !isTouch; g.add(rec);
  for (const dx of [-.1, .1]) { const reel = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .02, 12), new THREE.MeshStandardMaterial({ color: 0x9a9a96, metalness: .7, roughness: .35 })); reel.position.set(.62 + dx, .98, -.05); g.add(reel); }
  for (let i = 0; i < 4; i++) { const btn = new THREE.Mesh(new THREE.BoxGeometry(.035, .02, .03), new THREE.MeshStandardMaterial({ color: i ? 0x8d949a : 0xb04030, metalness: .6, roughness: .4 })); btn.position.set(.48 + i * .055, .98, .1); g.add(btn); }
  // papers, inkwell and an oil lamp
  for (let i = 0; i < 3; i++) { const pp = new THREE.Mesh(new THREE.BoxGeometry(.3, .006, .22), new THREE.MeshStandardMaterial({ color: 0xd8c9a4, roughness: 1 })); pp.position.set(-.9 + i * .06, .856 + i * .006, -.1 + i * .05); pp.rotation.y = .1 * i; g.add(pp); }
  const ink = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .07, 10), new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: .4 })); ink.position.set(-.45, .89, .12); g.add(ink);
  const lampB = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.09, .01], [.12, .05], [.07, .1], [.05, .12]].map(q => new THREE.Vector2(q[0], q[1])), 14), brass5); lampB.position.set(-1.06, .85, -.16); g.add(lampB);
  const glass2 = new THREE.Mesh(new THREE.CylinderGeometry(.055, .07, .14, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffb050, emissiveIntensity: 1.1, roughness: .2, transparent: true, opacity: .8, side: THREE.DoubleSide })); glass2.position.set(-1.06, 1.0, -.16); g.add(glass2);
  (window.__camProps = window.__camProps || []).push(top);
  walls.push({ minX: -9.9, maxX: -7.3, minZ: -7.4, maxZ: -6.4, id: 'fdesk', lvl: 0 });
}
{
  // bookcase with rows of books
  const bM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x4e3520, roughness: .86 });
  const g = new THREE.Group(); g.position.set(-3.2, 0, -7.25); scene.add(g);
  const back = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.2, .06), bM); back.position.set(0, 1.1, -.34); g.add(back);
  for (const a2 of [-1, 1]) { const sd = new THREE.Mesh(new THREE.BoxGeometry(.08, 2.2, .74), bM); sd.position.set(a2 * 1.46, 1.1, 0); sd.castShadow = !isTouch; g.add(sd); }
  const crown2 = new THREE.Mesh(new THREE.BoxGeometry(3.12, .1, .8), bM); crown2.position.y = 2.22; crown2.castShadow = !isTouch; g.add(crown2);
  for (const y of [.06, .52, .98, 1.44, 1.9]) { const sh = new THREE.Mesh(new THREE.BoxGeometry(2.92, .05, .72), bM); sh.position.set(0, y, 0); sh.receiveShadow = !isTouch; g.add(sh); }
  const bookCols = [0x7a2a22, 0x2b3f5c, 0x3e5a2a, 0x6b4a2c, 0x8a6a3a, 0x4a2a3a, 0x2a4a4a, 0x8a3a1a];
  const bkM = bookCols.map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .92 }));
  for (let sh = 0; sh < 4; sh++) {
    let bx = -1.4; const y0 = [.08, .54, 1.0, 1.46][sh];
    while (bx < 1.32) {
      const w = .045 + Math.random() * .07, h = .26 + Math.random() * .12;
      if (Math.random() < .12) { bx += .12; continue; }
      const bk = new THREE.Mesh(new THREE.BoxGeometry(w, h, .2), bkM[(Math.random() * bkM.length) | 0]);
      bk.position.set(bx + w / 2, y0 + h / 2, .04); bk.castShadow = !isTouch;
      if (Math.random() < .1) bk.rotation.z = .16;
      g.add(bk); bx += w + .008;
    }
  }
  (window.__camProps = window.__camProps || []).push(back);
  walls.push({ minX: -4.72, maxX: -1.68, minZ: -7.62, maxZ: -6.88, id: 'bookcase', lvl: 0 });
}
{
  // divan with bolsters
  const fr = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x4a2e1a, roughness: .85 });
  const cu = new THREE.MeshStandardMaterial({ color: 0x5a3a3a, map: seatFabricTex, roughness: .98 });
  const g = new THREE.Group(); g.position.set(-7, 0, -2.2); scene.add(g);
  const base2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, .3, 1.0), fr); base2.position.y = .18; base2.castShadow = !isTouch; g.add(base2);
  const seat2 = new THREE.Mesh(new THREE.BoxGeometry(1.78, .22, .92), cu); seat2.position.y = .44; seat2.castShadow = !isTouch; g.add(seat2);
  const back2 = new THREE.Mesh(new THREE.BoxGeometry(1.78, .5, .18), cu); back2.position.set(0, .72, -.37); back2.rotation.x = -.1; back2.castShadow = !isTouch; g.add(back2);
  for (const a2 of [-1, 1]) { const bol = new THREE.Mesh(new THREE.CylinderGeometry(.14, .14, .5, 12), cu); bol.rotation.z = Math.PI / 2; bol.position.set(a2 * .66, .62, -.18); g.add(bol); }
  (window.__camProps = window.__camProps || []).push(base2);
  walls.push({ minX: -7.95, maxX: -6.05, minZ: -2.7, maxZ: -1.7, id: 'divan', lvl: 0 });
}
// kitchen worktop and cabinets
{
  // Kitchen: base cabinets with doors, a stone worktop, a sink and jars.
  const cM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6f5638, roughness: .86 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x9a9488, roughness: .62, metalness: .05 });
  const g = new THREE.Group(); g.position.set(3, 0, -7.35); scene.add(g);
  const base = new THREE.Mesh(new THREE.BoxGeometry(5.6, .82, .82), cM); base.position.y = .45; base.castShadow = base.receiveShadow = !isTouch; g.add(base);
  const work = new THREE.Mesh(new THREE.BoxGeometry(5.76, .08, .94), stone); work.position.y = .9; work.castShadow = work.receiveShadow = !isTouch; g.add(work);
  for (let i = 0; i < 6; i++) {
    const dr = new THREE.Mesh(new THREE.BoxGeometry(.8, .66, .04), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7d6142, roughness: .8 }));
    dr.position.set(-2.32 + i * .93, .44, .43); g.add(dr);
    const kn = new THREE.Mesh(new THREE.SphereGeometry(.028, 8, 6), new THREE.MeshStandardMaterial({ color: 0xb08a42, metalness: .7, roughness: .35 }));
    kn.position.set(-2.32 + i * .93, .44, .46); g.add(kn);
  }
  const sink = new THREE.Mesh(new THREE.BoxGeometry(.62, .14, .46), new THREE.MeshStandardMaterial({ color: 0x8d949a, metalness: .8, roughness: .3 }));
  sink.position.set(-1.2, .86, 0); g.add(sink);
  const tap = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, .3, 8), new THREE.MeshStandardMaterial({ color: 0x8d949a, metalness: .85, roughness: .25 }));
  tap.position.set(-1.2, 1.06, -.28); g.add(tap);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .18, 8), tap.material); spout.rotation.x = Math.PI / 2; spout.position.set(-1.2, 1.2, -.2); g.add(spout);
  // jars and a pot on the worktop
  [[.4, 0, .16], [.85, .1, .13], [1.9, -.05, .18]].forEach(([dx, dz, sc]) => {
    const jar = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.1, .01], [.14, .08], [.13, .2], [.09, .24], [.1, .26]].map(q => new THREE.Vector2(q[0], q[1])), 12), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: .7 }));
    jar.position.set(dx, .94, dz); jar.scale.setScalar(sc * 4.2); jar.castShadow = !isTouch; g.add(jar);
  });
  const pot3 = new THREE.Mesh(new THREE.CylinderGeometry(.19, .17, .22, 14), new THREE.MeshStandardMaterial({ color: 0x3a3a3c, metalness: .6, roughness: .45 }));
  pot3.position.set(2.1, 1.05, 0); pot3.castShadow = !isTouch; g.add(pot3);
  // tiled splashback
  const splash = new THREE.Mesh(new THREE.PlaneGeometry(5.6, .7), new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (x, w, h) => { x.fillStyle = '#c8bda6'; x.fillRect(0, 0, w, h); x.strokeStyle = '#9d9382'; x.lineWidth = 2; for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(w, i * 32); x.stroke(); x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, h); x.stroke(); } noise(x, w, h, 600, .07); }, [4, 1]), roughness: .5 }));
  splash.position.set(0, 1.3, -.4); g.add(splash);
  (window.__camProps = window.__camProps || []).push(base);
  walls.push({ minX: .2, maxX: 5.8, minZ: -7.76, maxZ: -6.94, id: 'counter', lvl: 0 });
}
{
  // kitchen prep table with a lower shelf and a working top
  const tM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4d2c, roughness: .88 });
  const g = new THREE.Group(); g.position.set(6.7, 0, -3); scene.add(g);
  const top3 = new THREE.Mesh(new THREE.BoxGeometry(1.7, .09, 1.05), tM); top3.position.y = .88; top3.castShadow = top3.receiveShadow = !isTouch; g.add(top3);
  for (const a2 of [-1, 1]) for (const b2 of [-1, 1]) { const lg = new THREE.Mesh(new THREE.BoxGeometry(.09, .84, .09), tM); lg.position.set(a2 * .76, .42, b2 * .44); lg.castShadow = !isTouch; g.add(lg); }
  const shelf2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, .05, .95), tM); shelf2.position.y = .26; shelf2.receiveShadow = !isTouch; g.add(shelf2);
  const board = new THREE.Mesh(new THREE.BoxGeometry(.5, .035, .34), new THREE.MeshStandardMaterial({ color: 0xb08a56, roughness: .9 })); board.position.set(-.3, .94, .05); board.rotation.y = .2; g.add(board);
  const bowl2 = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.1, .01], [.17, .05], [.19, .1], [.17, .12]].map(q => new THREE.Vector2(q[0], q[1])), 14), new THREE.MeshStandardMaterial({ color: 0x98704b, roughness: .85 })); bowl2.position.set(.34, .93, -.1); g.add(bowl2);
  for (const [dx, dz, hh] of [[.62, .3, .26], [-.66, -.3, .2]]) { const jar = new THREE.Mesh(new THREE.CylinderGeometry(.09, .085, hh, 12), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: .7 })); jar.position.set(dx, .93 + hh / 2, dz); jar.castShadow = !isTouch; g.add(jar); }
  const potB = new THREE.Mesh(new THREE.CylinderGeometry(.17, .15, .2, 14), new THREE.MeshStandardMaterial({ color: 0x3f3f42, metalness: .6, roughness: .45 })); potB.position.set(.1, .37, .2); g.add(potB);
  const onion = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0xa8925a, roughness: .95 })); onion.position.set(-.4, .4, -.2); onion.scale.y = .8; g.add(onion);
  (window.__camProps = window.__camProps || []).push(top3);
  walls.push({ minX: 5.85, maxX: 7.55, minZ: -3.53, maxZ: -2.47, id: 'preptable', lvl: 0 });
}
// storeroom crates
// A dim hanging lamp keeps the storeroom readable; without it the ceiling reads as sky.
{
  const lg = new THREE.Group(); lg.position.set(12.5, 0, -5); scene.add(lg);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .5, 6), new THREE.MeshStandardMaterial({ color: 0x1c1610 })); cord.position.y = 2.72; lg.add(cord);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.26, .2, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a6a3c, metalness: .5, roughness: .5, side: THREE.DoubleSide })); shade.position.y = 2.42; lg.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); bulb.position.y = 2.32; lg.add(bulb);
  const l = new THREE.PointLight(0xffc078, isTouch ? 1.9 : 3.0, 9, 1.7); l.position.set(12.5, 2.3, -5); scene.add(l);
  window.__storeLamp = l;
}
// Slatted timber crates with iron bands, plus a barrel and sacks, instead of solid boxes.
function woodCrate(x, z, s, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  const pl = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x8a6236, roughness: .92 });
  const pl2 = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x76522a, roughness: .92 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x4a4640, metalness: .65, roughness: .55 });
  const h = s, t = .045;
  const dark = new THREE.Mesh(new THREE.BoxGeometry(s - .06, s - .06, s - .06), new THREE.MeshStandardMaterial({ color: 0x1e1610, roughness: 1 }));
  dark.position.y = s / 2; g.add(dark);
  for (let i = 0; i < 3; i++) {
    const y = s / 6 + i * s / 3, m = i % 2 ? pl2 : pl;
    for (const [px, pz, w, d] of [[0, s / 2, s, t], [0, -s / 2, s, t], [s / 2, 0, t, s], [-s / 2, 0, t, s]]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w, s / 3 - .06, d), m);
      plank.position.set(px * 1.03, y, pz * 1.03); plank.castShadow = plank.receiveShadow = !isTouch; g.add(plank);
    }
  }
  for (const a2 of [-1, 1]) for (const b2 of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(.06, h, .06), pl2);
    post.position.set(a2 * (s / 2 - .03), h / 2, b2 * (s / 2 - .03)); post.castShadow = !isTouch; g.add(post);
  }
  for (let i = 0; i < 3; i++) {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(s - .04, .04, s / 3 - .03), i % 2 ? pl2 : pl);
    lid.position.set(0, h + .02, -s / 3 + i * s / 3); lid.castShadow = !isTouch; g.add(lid);
  }
  for (const y of [s * .3, s * .72]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(s + .02, .045, s + .02), iron);
    band.position.y = y; g.add(band);
  }
  const label = new THREE.Mesh(new THREE.BoxGeometry(s * .42, s * .26, .012), new THREE.MeshStandardMaterial({ color: 0xc9b58a, roughness: 1 }));
  label.position.set(0, h * .52, s / 2 + .008); g.add(label);
  (window.__camProps = window.__camProps || []).push(g);
  walls.push({ minX: x - s / 2, maxX: x + s / 2, minZ: z - s / 2, maxZ: z + s / 2, id: 'crate', lvl: 0 });
  return g;
}
woodCrate(13.8, -7, 1.3, .12); woodCrate(14.2, -3, 1.0, -.3); woodCrate(11.4, -7.2, 1.1, .5);
{
  // barrel with iron hoops
  const g = new THREE.Group(); g.position.set(12.1, 0, -3.1); scene.add(g);
  const pts = []; for (let i = 0; i <= 10; i++) { const y = i / 10; pts.push(new THREE.Vector2(.36 + Math.sin(y * Math.PI) * .1, y * 1.0)); }
  const bar = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7a5326, roughness: .9 }));
  bar.castShadow = !isTouch; g.add(bar);
  for (const y of [.16, .5, .84]) { const hp = new THREE.Mesh(new THREE.TorusGeometry(.36 + Math.sin((y) * Math.PI) * .1, .022, 6, 18), new THREE.MeshStandardMaterial({ color: 0x4a4640, metalness: .65, roughness: .55 })); hp.rotation.x = Math.PI / 2; hp.position.y = y; g.add(hp); }
  const top2 = new THREE.Mesh(new THREE.CircleGeometry(.34, 16), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6b4a24, roughness: .9 })); top2.rotation.x = -Math.PI / 2; top2.position.y = 1.0; g.add(top2);
  (window.__camProps = window.__camProps || []).push(bar);
  walls.push({ minX: 11.68, maxX: 12.52, minZ: -3.52, maxZ: -2.68, id: 'barrel', lvl: 0 });
}
{
  // stacked grain sacks
  const sm = new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 1 });
  [[11.6, -4.6, .38], [12.2, -4.9, .34], [11.9, -4.5, .3]].forEach(([x, z, sc], i) => {
    const sack = new THREE.Mesh(new THREE.SphereGeometry(.36, 12, 10), sm);
    sack.scale.set(1, .62, .8); sack.position.set(x, .22 + i * .34, z); sack.castShadow = !isTouch; scene.add(sack);
  });
}

// interior lights
const lights = [];
if (window.__c1lamp) lights.push({ l: window.__c1lamp, base: window.__c1lamp.intensity, lvl: 0 });
if (window.__storeLamp) lights.push({ l: window.__storeLamp, base: window.__storeLamp.intensity, lvl: 0 });
function room(x, z, col, int, dist = 12, lvl = 0) { const l = new THREE.PointLight(col, int, dist, 1.6); l.position.set(x, lvl * FH + 2.4, z); scene.add(l); lights.push({ l, base: int, lvl }); const bulb = new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 6), new THREE.MeshBasicMaterial({ color: col })); bulb.position.copy(l.position); scene.add(bulb); return l; }
room(4, 4, 0xffc27a, 10); room(-6.5, 4, 0xffc27a, 9); room(-5.5, -4, 0xffb060, 9); room(4.5, -4, 0xffc27a, 12);
const storeLight = room(12.5, -5, 0x8fb0ff, 0, 8); lights.pop();

// ================= UPPER FLOOR: stairs + library =================
const SX0 = 7.1, SX1 = 9.3, SZ0 = 1.4, SZ1 = 7.6, SZB = 6.4;
const woodDark = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .65, color: 0xcaa07a });
{
  // Individually modeled treads + risers: no stacked solid blocks or hidden overlaps.
  const n = 16, stairW = 2.0, d = (SZB - SZ0) / n;
  const treadMat = woodDark.clone(); treadMat.color.setHex(0x9b7650);
  const riserMat = woodDark.clone(); riserMat.color.setHex(0x765338);
  for (let i = 0; i < n; i++) {
    const top = (i + 1) * FH / n;
    const zc = SZB - (i + .5) * d;
    const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW, .13, d + .015), treadMat);
    tread.position.set(8.2, top - .065, zc);
    tread.castShadow = tread.receiveShadow = !isTouch; scene.add(tread);
    const riser = new THREE.Mesh(new THREE.BoxGeometry(stairW, top, .10), riserMat);
    riser.position.set(8.2, top / 2, SZB - (i + 1) * d);
    riser.castShadow = riser.receiveShadow = !isTouch; scene.add(riser);
  }
  // Wider clear passage prevents the player's collision capsule catching the side walls.
  const sw1 = wall(6.75, SZ0, 6.75, 5.0, 'S'); sw1.lvl = 'S';
  const sw2 = wall(9.65, SZ0, 9.65, SZ1, 'S'); sw2.lvl = 'S';
  LV = 1;
  // outer walls, upper floor (north wall has the annex opening x -5..-2.5)
  wall(-10, -8, -5, -8); wall(-2.5, -8, 10, -8); wall(-10, -8, -10, 8); wall(10, 8, 10, -8); wall(-10, 8, 10, 8);
  wall(5, -8, 5, 0.4); wall(5, 2.0, 5, 8);                       // library door at z .4..2
  wall(6.9, 1.0, 6.9, 7.9, 'rail'); wall(9.5, 1.0, 9.5, 7.9, 'rail'); wall(6.9, 7.9, 9.5, 7.9, 'rail');
  // secret annex
  wall(-5, -8, -5, -10.4); wall(-2.5, -8, -2.5, -10.4); wall(-5, -10.4, -2.5, -10.4);
  const annexRoof = new THREE.Mesh(new THREE.BoxGeometry(2.9, .25, 2.9), roofMat); annexRoof.position.set(-3.75, FH + WALL_H + .1, -9.2); scene.add(annexRoof);
  const annexFloor = new THREE.Mesh(new THREE.BoxGeometry(2.5, .2, 2.4), slabMat); annexFloor.position.set(-3.75, FH - .1 + .001, -9.2); scene.add(annexFloor);
  // library floor rug + furniture
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.4), new THREE.MeshStandardMaterial({ color: 0x5a2a2a, roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(-2.5, FH + .215, 2.2); scene.add(rug);
  tableProp(-2.5, 2.2, 2.6, .8, 1.2, woodDark);                                       // reading table
  {
    const up = LV * FH, lw = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5c3f24, roughness: .85 });
    const leather = new THREE.MeshStandardMaterial({ color: 0x4a2a1a, roughness: .95 });
    for (const lx of [-4.6, -0.4]) {
      const g = new THREE.Group(); g.position.set(lx, up, 4.0); scene.add(g);
      const ped = new THREE.Mesh(new THREE.BoxGeometry(.34, .78, .34), lw); ped.position.y = .39; ped.castShadow = !isTouch; g.add(ped);
      const base3 = new THREE.Mesh(new THREE.BoxGeometry(.62, .07, .5), lw); base3.position.y = .03; g.add(base3);
      const top3 = new THREE.Mesh(new THREE.BoxGeometry(.78, .06, .56), lw); top3.position.set(0, .82, 0); top3.rotation.x = -.28; top3.castShadow = !isTouch; g.add(top3);
      const book3 = new THREE.Mesh(new THREE.BoxGeometry(.44, .05, .32), leather); book3.position.set(0, .87, .02); book3.rotation.x = -.28; g.add(book3);
      const pg = new THREE.Mesh(new THREE.BoxGeometry(.42, .02, .3), new THREE.MeshStandardMaterial({ color: 0xd8c9a4, roughness: 1 })); pg.position.set(0, .895, .02); pg.rotation.x = -.28; g.add(pg);
      (window.__camProps = window.__camProps || []).push(ped);
      walls.push({ minX: lx - .39, maxX: lx + .39, minZ: 3.72, maxZ: 4.28, id: 'lectern', lvl: LV });
    }
    const bg = new THREE.Group(); bg.position.set(-8.5, up, 5.4); scene.add(bg);
    const bm = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x4a3220, roughness: .88 });
    const seat3 = new THREE.Mesh(new THREE.BoxGeometry(1.6, .14, .62), bm); seat3.position.y = .44; seat3.castShadow = !isTouch; bg.add(seat3);
    for (const a2 of [-1, 1]) { const lg2 = new THREE.Mesh(new THREE.BoxGeometry(.12, .44, .12), bm); lg2.position.set(a2 * .68, .22, .22); bg.add(lg2); const lg3 = new THREE.Mesh(new THREE.BoxGeometry(.12, .44, .12), bm); lg3.position.set(a2 * .68, .22, -.22); bg.add(lg3); }
    for (const a2 of [-1, 0, 1]) { const cu = new THREE.Mesh(new THREE.BoxGeometry(.46, .14, .54), new THREE.MeshStandardMaterial({ color: 0x2a3a4a, map: seatFabricTex, roughness: .98 })); cu.position.set(a2 * .52, .58, 0); cu.castShadow = !isTouch; bg.add(cu); }
    (window.__camProps = window.__camProps || []).push(seat3);
    walls.push({ minX: -9.3, maxX: -7.7, minZ: 5.1, maxZ: 5.7, id: 'bench', lvl: LV });
  }
  // books
  const palette = [0x7a1f1f, 0x1f3a5a, 0x2f4a2a, 0x5a3a1a, 0x3a2a4a, 0x8a6a2a, 0x222222, 0x6a2a3a, 0x4a5a5a];
  const bookGeo = new THREE.BoxGeometry(1, 1, 1);
  const bookMat = new THREE.MeshStandardMaterial({ roughness: .8 });
  const boards = [.15, .7, 1.25, 1.8, 2.35];
  function makeUnit(cx, cz, ry, w, withBooks = true) {
    const g = new THREE.Group(); g.position.set(cx, FH, cz); g.rotation.y = ry; scene.add(g);
    const add = (bw, bh, bd, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), woodDark); m.position.set(x, y, z); m.castShadow = !isTouch; m.receiveShadow = !isTouch; g.add(m); };
    add(w, 3.0, .04, 0, 1.5, -.23); add(.06, 3.0, .5, -w / 2 + .03, 1.5, 0); add(.06, 3.0, .5, w / 2 - .03, 1.5, 0); add(w, .08, .5, 0, 2.98, 0);
    boards.forEach(y => add(w - .1, .04, .46, 0, y, 0));
    // books
    let cnt = 0; const items = [];
    boards.forEach((y, bi) => { if (bi === 4) return; let x = -w / 2 + .1; const end = w / 2 - .1; while (x < end - .08) { const bw = .035 + Math.random() * .045, bh = .2 + Math.random() * .14, bd = .26 + Math.random() * .08; if (Math.random() < .07) { x += .15; continue; } items.push([x + bw / 2, y + .02 + bh / 2, -.02 + (Math.random() - .5) * .04, bw, bh, bd, Math.random() < .05 ? (Math.random() - .5) * .35 : 0]); x += bw + .004; } });
    const im = new THREE.InstancedMesh(bookGeo, bookMat, items.length); const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    items.forEach((it, i) => { e.set(0, 0, it[6]); q.setFromEuler(e); mm.compose(new THREE.Vector3(it[0], it[1], it[2]), q, new THREE.Vector3(it[3], it[4], it[5])); im.setMatrixAt(i, mm); im.setColorAt(i, new THREE.Color(palette[(Math.random() * palette.length) | 0]).multiplyScalar(.6 + Math.random() * .5)); });
    im.castShadow = false; g.add(im); return g;
  }
  const coll = (cx, cz, ry, w) => { const hw = (ry === 0 ? w : .5) / 2, hd = (ry === 0 ? .5 : w) / 2; const b = { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd, id: 'shelf', lvl: 1 }; walls.push(b); return b; };
  // north wall units (index 2 is the secret one)
  [-8.75, -6.25, -1.25, 1.25, 3.75].forEach(x => { makeUnit(x, -7.75, 0, 2.5); coll(x, -7.75, 0, 2.5); });
  // west wall
  [-6.25, -3.75, -1.25, 1.25, 3.75, 6.25].forEach(z => { makeUnit(-9.75, z, Math.PI / 2, 2.5); coll(-9.75, z, Math.PI / 2, 2.5); });
  // east (library side of the x=5 wall)
  [-6.25, -3.75, -1.25].forEach(z => { makeUnit(4.75, z, -Math.PI / 2, 2.5); coll(4.75, z, -Math.PI / 2, 2.5); });
  [3.75, 6.25].forEach(z => { makeUnit(4.75, z, -Math.PI / 2, 2.5); coll(4.75, z, -Math.PI / 2, 2.5); });
  // secret unit on a hinge at x=-2.5
  const secretPivot = new THREE.Group(); secretPivot.position.set(-2.5, 0, -7.75); scene.add(secretPivot);
  const su = makeUnit(0, 0, 0, 2.5); scene.remove(su); su.position.set(-1.25, FH, 0); secretPivot.add(su);
  const secretShelf = coll(-3.75, -7.75, 0, 2.5);
  const redBook = new THREE.Mesh(new THREE.BoxGeometry(.06, .3, .3), new THREE.MeshStandardMaterial({ color: 0x8a1010, roughness: .5, emissive: 0x220000 })); redBook.position.set(0, 1.25 + .02 + .15, .02); su.add(redBook);
  const band = new THREE.Mesh(new THREE.BoxGeometry(.065, .03, .31), new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: .8, roughness: .3 })); band.position.set(0, 1.25 + .2, .02); su.add(band); redBook.add(band); band.position.set(0, .08, 0);
  window.__lib = { secretPivot, redBook, secretShelf, su };
}
LV = 0;
const nicheMap = new THREE.Mesh(new THREE.PlaneGeometry(.7, .5), new THREE.MeshStandardMaterial({ color: 0xd8c08a, emissive: 0x4a3510, side: THREE.DoubleSide })); nicheMap.rotation.x = -Math.PI / 2; nicheMap.position.set(-3.75, FH + .95, -9.4); scene.add(nicheMap);
const nicheTable = new THREE.Mesh(new THREE.BoxGeometry(1.2, .9, .8), woodDark); nicheTable.position.set(-3.75, FH + .45, -9.4); scene.add(nicheTable);
const nicheLight = new THREE.PointLight(0xffc070, 0, 6, 1.6); window.__nicheLight = nicheLight; nicheLight.position.set(-3.75, FH + 2, -9.2); scene.add(nicheLight);
// library lights (upper level only)
room(-2.5, 2.2, 0xffc27a, 10, 12, 1); room(-6, -3, 0xffb060, 7, 10, 1); room(1, -3, 0xffb060, 7, 10, 1); room(7.8, -4, 0xffc27a, 6, 9, 1);


// dust motes
const dust = (() => { const n = 260, g = new THREE.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = -9 + Math.random() * 19; a[i * 3 + 1] = Math.random() * 2.8; a[i * 3 + 2] = -7 + Math.random() * 14; } g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd9a0, size: .035, transparent: true, opacity: .5, depthWrite: false })); scene.add(p); return p; })();
// ---------- hero: realistic Egyptian field operative (CC0 rigged human) ----------
const player = new THREE.Group();
const playerContactShadow = new THREE.Mesh(
  new THREE.CircleGeometry(.42, 28),
  new THREE.MeshBasicMaterial({ color: 0x100b07, transparent: true, opacity: .28, depthWrite: false })
);
playerContactShadow.rotation.x = -Math.PI / 2;
playerContactShadow.position.y = .014;
playerContactShadow.scale.set(1.18, 1.55, 1);
playerContactShadow.renderOrder = 1;
player.add(playerContactShadow);
let whipTool = null, whipTimer = 0, whipCooldown = 0;
function attachWhip() {
  if (whipTool) whipTool.removeFromParent();
  whipTool = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({color:0x241811,roughness:.9});
  const brass = new THREE.MeshStandardMaterial({color:0xb88a43,metalness:.78,roughness:.28});
  const turquoise = new THREE.MeshStandardMaterial({color:0x159c9b,metalness:.35,roughness:.22,emissive:0x075b58,emissiveIntensity:.45});
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.032,.042,.34,10),leather);
  handle.position.y=.02; whipTool.add(handle);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(.045,10,8),brass); pommel.position.y=-.16; whipTool.add(pommel);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(.04,.012,6,14),turquoise); collar.position.y=-.1; whipTool.add(collar);
  const links=[];
  for(let i=0;i<15;i++){const link=new THREE.Mesh(new THREE.CylinderGeometry(.009-i*.00035,.010-i*.00035,.085,6),leather);link.position.set(0,-.18-i*.075,0);whipTool.add(link);links.push(link);}
  whipTool.userData.links=links;whipTool.userData.whipPhase=0;
  whipTool.rotation.x=-.25; whipTool.rotation.z=-.18;
  if(handBone){handBone.add(whipTool);whipTool.position.set(0,0,0);whipTool.scale.setScalar(.82);}
  else {player.add(whipTool);whipTool.position.set(.34,1.02,.24);whipTool.scale.setScalar(.72);}
}
let mixer = null; const acts = {}; let curAct = null; let heroVisualRoot = null;
function playAct(name, fade = .25) {
  const a = acts[name]; if (!a || a === curAct) return;
  a.reset().fadeIn(fade).play(); if (curAct) curAct.fadeOut(fade); curAct = a;
}
function configureHero(gltf, sourceName) {
  const m = gltf.scene;
  m.updateMatrixWorld(true);
  const heroH = /boy/i.test(sourceName || '') ? 1.68 : 1.8;
  const before = new THREE.Box3().setFromObject(m), h = before.getSize(new THREE.Vector3()).y || heroH;
  m.scale.setScalar(heroH / h);
  m.position.y -= before.min.y * (heroH / h);
  // Centre the mesh over the player origin so the body sits under the camera
  // and the collision capsule instead of standing off to one side.
  m.updateMatrixWorld(true);
  { const b2 = new THREE.Box3().setFromObject(m), c2 = b2.getCenter(new THREE.Vector3());
    m.position.x -= c2.x; m.position.z -= c2.z; }
  m.traverse(o => {
    o.visible = true;
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.material = Array.isArray(o.material) ? o.material.map(v=>v.clone()) : o.material.clone();
    const uniqueMats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of uniqueMats) {
      if (!mat || !mat.color) continue;
      const tag = (String(o.name||'')+' '+String(mat.name||'')).toLowerCase();
      // Turn the neutral base outfit into a matte-black field uniform while preserving skin.
      if (/hoodie|sweater|shirt|top|cloth|fabric|jacket/i.test(tag)) {
        mat.color.set(0x88785a); mat.roughness = .96; mat.metalness = 0;
      } else if (/jean|trouser|pant|short/i.test(tag)) {
        mat.color.set(0x454a4a); mat.roughness = .94; mat.metalness = 0;
      } else if (/boot|shoe|trainer/i.test(tag)) {
        mat.color.set(0x77756e); mat.roughness = .9; mat.metalness = 0;
      } else if (/skin|face|body|arm|leg/i.test(tag)) {
        mat.color.set(0xb9825e); mat.roughness = .82; mat.metalness = 0;
      }
      mat.envMapIntensity = .9;
    }
  });
  // Replace the previous placeholder/fallback cleanly; keep Kareem at a consistent 1.8m world height.
  if (heroVisualRoot) heroVisualRoot.removeFromParent();
  const visualRoot = new THREE.Group();
  heroVisualRoot = visualRoot;
  captureRest(m);
  heroBones = logicalBones(m);
  window.__heroRest = {}; for (const k in heroBones) { if (heroBones[k] && heroBones[k].quaternion) window.__heroRest[k] = heroBones[k].quaternion.clone(); }
  window.__heroBones = heroBones;
  { const ft = []; m.traverse(o => { if (o.isBone && /foot|toe|ball|ankle/i.test(o.name || '')) ft.push(o); }); window.__heroFeet = ft.length ? ft : null; }
  heroFlex = flexAxesOf(heroBones, THREE);
  visualRoot.visible = true;
  visualRoot.add(m);
  // Keep the reference character's original clothing silhouette; no floating
  // placeholder gear is layered over the skinned body.
  player.add(visualRoot);
  handBone = null;
  m.traverse(o => {
    if (!handBone && (o.isBone || /hand.*r|r.*hand|handslot\.r/i.test(o.name||''))) {
      if (/hand.*r|r.*hand|handslot\.r/i.test(o.name||'')) handBone = o;
    }
  });
  attachWhip();
  // No added backpack, straps, pouches, hair overlays, or cosmetic attachments. Keep the selected boy model clean.
  setTimeout(() => equip(S.weapon), 0);
  // Use the source GLB's authored skeletal animation clips. Avoid hand-written
  // Euler rotations on unknown skeleton axes: they distort the imported bind pose.
  mixer = new THREE.AnimationMixer(m);
  window.__mixer = mixer; window.__acts = acts; window.__bake = bakeRetarget; window.__rt = retargetHumanoid; window.__kkLib = kkLib;
  for (const key of Object.keys(acts)) delete acts[key];
  curAct = null;
  const clips = gltf.animations || [];
  heroNative.clear();
  for (const clip of clips) {
    const action=mixer.clipAction(clip);
    const n=clip.name.toLowerCase();
    if (/idle|stand|breath/.test(n)) acts.Idle=action;
    if (/walk/.test(n)) { acts.Walk=action; heroNative.add('Walk'); }
    if (/run|sprint/.test(n)) { acts.Run=action; heroNative.add('Run'); }
    if (/jump/.test(n)) acts.Jump=action;
  }
  // Karim's Adventurer.glb carries one baked Mixamo cycle named "mixamo.com".
  // Bind it as his own walk, with the hips root motion dropped and the keys
  // normalised, so the stride comes from his own clip instead of a retarget.
  if (!acts.Walk && clips.length === 1 && clips[0]) {
    const c = clips[0];
    // Build a fresh clip from the rotation tracks only: a new clip object gets
    // its own bindings, and with no translation tracks at all the hips can no
    // longer drag the body off the player origin.
    const rotTracks = [];
    for (const t of c.tracks) {
      if (!/\.quaternion$/.test(t.name)) continue;
      const v = t.values;
      for (let i = 0; i < v.length; i += 4) {
        const m = Math.hypot(v[i], v[i+1], v[i+2], v[i+3]) || 1;
        v[i] /= m; v[i+1] /= m; v[i+2] /= m; v[i+3] /= m;
      }
      rotTracks.push(t);
    }
    const own = new THREE.AnimationClip('own_walk', c.duration, rotTracks);
    acts.Walk = mixer.clipAction(own); heroNative.add('Walk');
  }
  if(!acts.Idle && clips[0] && !heroNative.has('Walk')) acts.Idle=mixer.clipAction(clips[0]);
  window.__kareemRig=null;
  window.__heroBoneCount=0;
  window.__charLoaded=clips.length;
  window.__heroLoaded = true;
  try { window.__dbg = { THREE, scene, camera, renderer, player, hero: m, footLock: () => footLockTick(1 / 60), procLegs: () => procLegs(1 / 60), armOverlay: (d) => armOverlay(d), armFix: () => (armFix || []).length, danger: () => dangerLevel(), enemies: () => enemies, setSkill: (id, lvl) => { skillState.levels[id] = lvl; skillFx = effectsFor(skillState); }, fx: () => skillFx, state: () => S, stealthFactor: (spd) => stealthFactor(spd) }; } catch (e) { }
  window.__heroSource = sourceName;
  window.__charLoaded = clips.length;
  console.info('Hero loaded:',sourceName,'animations:',clips.map(c=>c.name));
  buildHeroClips();
  // A natural idle for realistic rigs: the KayKit idle holds its arms away from
  // the body for blocky characters, which reads as a bind pose on a human mesh.
  // Retarget the authored idle/walk from the CC0 tevy Casual Walker instead.
  if (!natSrc) loader.load('assets/char/casual_walker_lod1.glb', g => {
    natSrc = g;
    const n = applyNaturalClips();
    console.info('natural idle loaded:', n, 'clips');
  }, undefined, e => console.warn('natural idle source failed', e));
  applyNaturalClips();
}
let heroPriority = 0;
// KayKit clip library (CC0) loaded once and retargeted onto whatever hero rig wins.
let kkLib = null, heroBones = null;
const heroNative = new Set();
let natSrc = null;
// tevy rig bone names -> logical joints (KayKit's map does not name forearms,
// thighs, calves or toes on this skeleton).
const TEVY_SRC = {
  hips: 'hips', spine: 'spine', chest: 'chest', neck: 'neck', head: 'head',
  upperarm_L: 'upperarm_l', forearm_L: 'forearm_l', hand_L: 'hand_l',
  upperarm_R: 'upperarm_r', forearm_R: 'forearm_r', hand_R: 'hand_r',
  thigh_L: 'thigh_l', calf_L: 'calf_l', foot_L: 'foot_l', toe_L: 'toe_l',
  thigh_R: 'thigh_r', calf_R: 'calf_r', foot_R: 'foot_r', toe_R: 'toe_r'
};
// Re-bake the natural idle/walk onto whichever hero rig is live right now.
let armFix = null;
// Karim's mesh is bound in an A-pose; the CC0 idle is authored from an arms-down
// rest, so the delta retarget leaves his arms out. Measure the gap once at the
// live pose and carry the offset on the upper arms every frame.
function buildArmFix() {
  const L = logicalBones(heroVisualRoot); armFix = [];
  heroVisualRoot.updateMatrixWorld(true);
  for (const [side, up, fore] of [['l', 'upperarm_l', 'forearm_l'], ['r', 'upperarm_r', 'forearm_r']]) {
    const ua = L[up], fa = L[fore]; if (!ua || !fa || !ua.parent) continue;
    const a = new THREE.Vector3().setFromMatrixPosition(ua.matrixWorld);
    const b = new THREE.Vector3().setFromMatrixPosition(fa.matrixWorld);
    const cur = b.sub(a).normalize();
    const sgn = side === 'l' ? 1 : -1;
    const tgt = new THREE.Vector3(0.20 * sgn, -0.97, 0.02).normalize();
    if (cur.dot(tgt) > 0.985) continue;
    const R = new THREE.Quaternion().setFromUnitVectors(cur, tgt);
    const pw = ua.parent.getWorldQuaternion(new THREE.Quaternion());
    armFix.push([ua, pw.clone().invert().multiply(R).multiply(pw)]);
  }
  console.info('arm fix bones:', armFix.length);
  window.__armFix = armFix.length;
}
function applyNaturalClips() {
  if (!natSrc || !heroVisualRoot || !mixer) return 0;
  const pick = re => (natSrc.animations || []).find(c => re.test(c.name));
  let n = 0;
  for (const [key, re] of [['Idle', /^idle$/i], ['Walk', /^walk$/i]]) {
    const clip = pick(re); if (!clip) continue;
    const rt = bakeRetarget(clip, natSrc.scene, heroVisualRoot, 24, TEVY_SRC);
    if (!rt) continue;
    acts[key] = mixer.clipAction(rt); heroNative.add(key); n++;
  }
  if (n) { curAct = null; playAct('Idle', 0); window.__natApplied = n; buildArmFix(); }
  return n;
}
function buildHeroClips() {
  if (!HERO_RETARGET || !kkLib || !heroVisualRoot || !mixer) return 0;
  const find = re => (kkLib.animations || []).find(c => re.test(c.name));
  const map = { Idle: /^Unarmed_Idle$/, Walk: /^Walking_A$/, Run: /^Running_A$/, JumpStart: /^Jump_Start$/,
    JumpAir: /^Jump_Idle$/, JumpLand: /^Jump_Land$/, LieDown: /^Lie_Down$/, LieIdle: /^Lie_Idle$/,
    LieStand: /^Lie_StandUp$/, Dodge: /^Dodge_Backward$/, Interact: /^Interact$/, PickUp: /^PickUp$/,
    Crawl: /(?:Crawl|Crawling|Prone)/i, Sit: /(?:Sitting_Idle|Sit_Chair|SitDown|Sitting)/i,
    Attack: /(?:Melee.*(?:Slice|Attack)|(?:Slice|Attack).*Melee|Unarmed.*Attack|Punch)/i };
  let built = 0;
  for (const key in map) {
    if (heroNative.has(key)) continue;
    const clip = find(map[key]); if (!clip) continue;
    const rt = bakeRetarget(clip, kkLib.scene, heroVisualRoot, 24) || retargetHumanoid(clip, kkLib.scene, heroVisualRoot); if (!rt) continue;
    const a = mixer.clipAction(rt); acts[key] = a; built++;
  }
  for (const k of ['LieDown', 'LieStand', 'Dodge', 'JumpStart', 'JumpLand', 'Interact', 'PickUp', 'Attack']) {
    if (acts[k]) { acts[k].setLoop(THREE.LoopOnce, 1); acts[k].clampWhenFinished = true; }
  }
  // Keep LieIdle as a stationary prone pose; do not alias it as a crawl clip.
  if (ualLib && ualLib.animations[0] && !acts.Swim) {
    const rt = bakeRetarget(ualLib.animations[0], ualLib.scene, heroVisualRoot, 24, UAL_SRC);
    if (rt) { acts.Swim = mixer.clipAction(rt); acts.Crawl = acts.Swim; built++; }
  }
  if (built) { window.__heroClips = Object.keys(acts); console.info('hero clips retargeted:', built, Object.keys(acts).join(',')); }
  applyNaturalClips();
  return built;
}
let ualLib = null;
loader.load('assets/char/ual_swim.glb', g => { g.scene.traverse(o => { if (/^DEF-/.test(o.name)) o.isBone = true; }); ualLib = g; buildHeroClips(); }, undefined, e => console.warn('crawl clip failed', e));
loader.load('assets/char/Rogue_Hooded.glb', g => { kkLib = g; buildHeroClips(); }, undefined, e => console.warn('clip library failed', e));

// Hero selection priority: the user-selected Adventurer Boy is Kareem's primary model.
// The CC0 Casual Walker is retained only as a secondary fallback; KayKit is emergency-only.
let fallbackHeroRequested = false;
function loadFallbackHero() {
  if (fallbackHeroRequested) return;
  fallbackHeroRequested = true;
  loader.load('assets/char/Rogue_Hooded.glb', gltf => {
    if (heroPriority >= 2) return;
    heroPriority = 1;
    configureHero(gltf, 'KayKit emergency fallback (CC0)');
  }, undefined, e => console.warn('Offline fallback character failed', e));
}
const kareemUrls = isTouch
  ? ['assets/char/casual_walker_lod1.glb', 'https://tevy.dev/models/casual-walker/v1/lod1.glb']
  : ['assets/char/casual_walker_lod0.glb', 'https://tevy.dev/models/casual-walker/v1/lod0.glb'];
function loadKareem(i) {
  const url = kareemUrls[i]; if (!url) { loadFallbackHero(); return; }
  loader.load(url, gltf => {
    if (heroPriority >= 3) return;
    try {
      heroPriority = 2;
      configureHero(gltf, 'Tevy Casual Walker CC0 1.0 — secondary fallback');
    } catch (e) {
      heroPriority = Math.min(heroPriority, 1);
      console.warn('CC0 fallback Kareem model setup failed:', e);
      loadFallbackHero();
    }
  }, undefined, e => {
    console.warn('CC0 Kareem source failed, trying next:', url);
    loadKareem(i + 1);
  });
}
// Karim's body. The realistic CC0 young man is the default now; ?hero=boy keeps
// the old Adventurer Boy available for comparison frames.
const HERO_MODEL = /[?&]hero=boy/.test(location.search) ? 'assets/char/Adventurer.glb' : 'assets/char/Karim_man.glb';
loader.load(HERO_MODEL, gltf => {
  try { if (window.__streetNPC) window.__streetNPC.build(gltf); } catch (e) { console.warn('street npc failed', e && e.message); }
  if (heroPriority >= 3) return;
  try {
    heroPriority = 3;
    configureHero(gltf, HERO_MODEL.indexOf('Adventurer') >= 0 ? 'Adventurer Boy — primary Kareem' : 'Grab3D Man base character (CC0 1.0) — primary Kareem');
  } catch (e) {
    heroPriority = Math.min(heroPriority, 2);
    console.warn('Adventurer Boy setup failed:', e);
    loadKareem(0);
  }
}, undefined, e => {
  console.warn('Adventurer Boy failed to load; trying human fallback', e);
  loadKareem(0);
});

// Critical scene attachment: the player group must be in the active Three.js scene.
// Opening shot: stand in the open floor of the hall, facing the room, with the
// camera behind him. The old start put him in the doorway, so the door arch and
// the threshold furniture filled the first frame.
player.position.set(0, 0, 5.5);
player.rotation.y = Math.PI;
player.visible = true;
scene.add(player);

const flash = new THREE.SpotLight(0xfff0c8, 0, 18, .55, .5, 1.2); flash.position.set(0, 1.5, 0); player.add(flash); flash.target.position.set(0, 1.2, 5); player.add(flash.target);
const R = .38;
function resolve(p) {
  // The stairwell uses a dedicated traversal volume. Its overlapping decorative
  // rail colliders were trapping the player capsule at the entrance.
  const inStairwell = p.x > SX0 - .55 && p.x < SX1 + .55 && p.z > SZ0 - .45 && p.z < SZB + .65;
  if (inStairwell) p.x = THREE.MathUtils.clamp(p.x, SX0 + .42, SX1 - .42);
  for (let it = 0; it < 4; it++) for (const w of walls) {
    if (inStairwell && (w.id === 'S' || w.id === 'rail')) continue;
    if (w.open) continue; if ((w.lvl || 0) !== level && w.lvl !== 'S') continue;
    const cx = Math.max(w.minX, Math.min(p.x, w.maxX)), cz = Math.max(w.minZ, Math.min(p.z, w.maxZ));
    let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
    if (d2 < R * R) {
      if (d2 < 1e-8) { const l = Math.min(p.x - w.minX, w.maxX - p.x), r = Math.min(p.z - w.minZ, w.maxZ - p.z); if (l < r) p.x += (p.x - w.minX < w.maxX - p.x ? -1 : 1) * (l + R); else p.z += (p.z - w.minZ < w.maxZ - p.z ? -1 : 1) * (r + R); }
      else { const d = Math.sqrt(d2), k = (R - d) / d; p.x += dx * k; p.z += dz * k; }
    }
  }
}
const camRay = new THREE.Raycaster();

// ---------- input ----------
const keys = {}; let runHeld = false;
addEventListener('keydown', e => { keys[e.code] = true; if (e.code === 'KeyF') toggleFlash(); if (e.code === 'KeyE') interact(); if (e.code === 'Space') { e.preventDefault(); doJump(); } if (e.code === 'KeyJ') attack(); if (e.code === 'KeyK') useWhip(); if (e.code === 'KeyC') toggleProne(); });
addEventListener('keyup', e => keys[e.code] = false);
const look = { yaw: 0, pitch: .26 }; let yaw = 0, pitch = .26, uiOpen = false, started = false;
const lookTouch = {}; const joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
const dom = renderer.domElement; dom.style.touchAction = 'none';
dom.addEventListener('pointerdown', e => {
  if (isTouch && e.clientX < innerWidth * .5 && joy.id === null) { joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; const j = $('joy'); j.style.left = (e.clientX - 60) + 'px'; j.style.top = (e.clientY - 60) + 'px'; j.style.bottom = 'auto'; j.style.opacity = 1; return; }
  lookTouch[e.pointerId] = { x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) { let dx = (e.clientX - joy.ox) / 55, dy = (e.clientY - joy.oy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } const dz = .08; joy.x = Math.abs(dx) < dz ? 0 : dx; joy.y = Math.abs(dy) < dz ? 0 : dy; $('knob').style.transform = `translate(${dx * 35}px,${dy * 35}px)`; return; }
  const t = lookTouch[e.pointerId]; if (!t) return; const k = isTouch ? .0098 : .005;
  look.yaw -= (e.clientX - t.x) * k; look.pitch = Math.max(-.12, Math.min(1.28, look.pitch + (e.clientY - t.y) * k * .7)); t.x = e.clientX; t.y = e.clientY;
});
const upH = e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('knob').style.transform = ''; const j = $('joy'); j.style.left = '24px'; j.style.top = 'auto'; j.style.bottom = '30px'; j.style.opacity = .5; } delete lookTouch[e.pointerId]; };
addEventListener('pointerup', upH); addEventListener('pointercancel', upH);
$('run').addEventListener('pointerdown', e => { e.stopPropagation(); runHeld = true; $('run').style.background = '#e8b85caa'; });
const runUp = () => { runHeld = false; $('run').style.background = ''; }; addEventListener('pointerup', runUp); addEventListener('pointercancel', runUp);
$('fl').addEventListener('pointerdown', e => { e.stopPropagation(); toggleFlash(); });
$('act').addEventListener('pointerdown', e => { e.stopPropagation(); interact(); });
$('jump').addEventListener('pointerdown', e => { e.stopPropagation(); doJump(); });
$('atk').addEventListener('pointerdown', e => { e.stopPropagation(); attack(); });
$('whip').addEventListener('pointerdown', e => { e.stopPropagation(); useWhip(); });
$('prone').addEventListener('pointerdown', e => { e.stopPropagation(); toggleProne(); });
$('dodge').addEventListener('pointerdown', e => { e.stopPropagation(); doDodge(); });

// ---------- audio ----------
let actx, master, droneGain;
function initAudio() {
  try { _initAudio(); } catch (e) { console.warn('audio init failed', e); }
  if (actx && S.muted) { try { master.gain.value = 0; } catch (e) { } }
  if (S.lowQuality) setQuality(true);
}
function _initAudio() {
  if (actx) return; actx = new (window.AudioContext || window.webkitAudioContext)(); master = actx.createGain(); master.gain.value = .6; master.connect(actx.destination);
  droneGain = actx.createGain(); droneGain.gain.value = .05; droneGain.connect(master);
  [55, 82.4, 110.3].forEach((f, i) => { const o = actx.createOscillator(); o.type = i ? 'sine' : 'sawtooth'; o.frequency.value = f; const lf = actx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 220; o.connect(lf); lf.connect(droneGain); o.start(); });
  // wind
  const b = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = actx.createBufferSource(); n.buffer = b; n.loop = true; const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = .6; const wg = actx.createGain(); wg.gain.value = .05; n.connect(bp); bp.connect(wg); wg.connect(master); n.start();
  const lfo = actx.createOscillator(); lfo.frequency.value = .12; const lg = actx.createGain(); lg.gain.value = .04; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
}

// ---------- positional audio ----------
// Every knock, whisper and step used to play dead centre, which makes a room feel
// like a stereo file instead of a place. These route a one-shot sound through a
// panner and a distance gain so it comes from where the thing actually stands.
let sfxOut = null;
const _pFwd = new THREE.Vector3(), _pRight = new THREE.Vector3(), _pUp = new THREE.Vector3(0, 1, 0);
function _camAxes() {
  camera.getWorldDirection(_pFwd); _pFwd.y = 0;
  if (_pFwd.lengthSq() < 1e-6) _pFwd.set(0, 0, -1);
  _pFwd.normalize(); _pRight.crossVectors(_pFwd, _pUp).normalize();
}
function panDist(x, z) {
  _camAxes();
  const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz);
  const side = d > .05 ? (dx * _pRight.x + dz * _pRight.z) / d : 0;
  return { pan: Math.max(-1, Math.min(1, side)), d };
}
function outAt(x, z) {
  if (!actx || !master) return master;
  const r = panDist(x, z), g = actx.createGain();
  g.gain.value = Math.max(.1, 1 / (1 + Math.max(0, r.d - 1.6) * .3));
  if (actx.createStereoPanner) { const pn = actx.createStereoPanner(); pn.pan.value = r.pan * .85; g.connect(pn); pn.connect(master); }
  else g.connect(master);
  return g;
}
function at(x, z, fn) { const prev = sfxOut; sfxOut = outAt(x, z); try { fn(); } catch (e) { } finally { sfxOut = prev; } }
function behindPoint(dist, side) {
  _camAxes();
  const s = side || 0;
  return { x: player.position.x - _pFwd.x * dist + _pRight.x * s, z: player.position.z - _pFwd.z * dist + _pRight.z * s };
}
function atBehind(dist, side, fn) { const p = behindPoint(dist, side); at(p.x, p.z, fn); }
const outNode = () => sfxOut || master;

// ---------- haptics: the phone answers back ----------
// A hit you only hear is easy to miss on a phone in a dark room; the buzz is what
// makes it land. It is one switch away in the pause menu.
function vibe(ms) {
  if (S.vibe === false) return;
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { }
}
function thump(freq = 60, len = .4, vol = .8) { if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.frequency.setValueAtTime(freq, actx.currentTime); o.frequency.exponentialRampToValueAtTime(freq / 3, actx.currentTime + len); g.gain.setValueAtTime(vol, actx.currentTime); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + len); o.connect(g); g.connect(outNode()); o.start(); o.stop(actx.currentTime + len); }
function creak() { if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, actx.currentTime); o.frequency.linearRampToValueAtTime(140, actx.currentTime + .8); f.type = 'bandpass'; f.frequency.value = 300; g.gain.setValueAtTime(.0, actx.currentTime); g.gain.linearRampToValueAtTime(.2, actx.currentTime + .1); g.gain.linearRampToValueAtTime(0, actx.currentTime + .9); o.connect(f); f.connect(g); g.connect(outNode()); o.start(); o.stop(actx.currentTime + 1); }
function beep(f = 660) { if (!actx) return; const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(.001, actx.currentTime + .15); o.connect(g); g.connect(outNode()); o.start(); o.stop(actx.currentTime + .16); }
let stepT = 0;
function noiseBurst(dur, f, q, vol, type = 'bandpass', delay = 0) { if (!actx) return; const n = Math.floor(actx.sampleRate * dur), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2); const src = actx.createBufferSource(); src.buffer = buf; const fl = actx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = actx.createGain(); g.gain.value = vol; src.connect(fl); fl.connect(g); g.connect(outNode()); src.start(actx.currentTime + delay); }
function tone(f, dur, vol = .1, type = 'sine', delay = 0, f2) { if (!actx) return; const t0 = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.001, t0 + dur); o.connect(g); g.connect(outNode()); o.start(t0); o.stop(t0 + dur + .02); }
const indoors = () => { const p = player.position; return (p.x > -10 && p.x < 10 && p.z > -8 && p.z < 8) || (p.x > 10 && p.x < 15 && p.z > -8 && p.z < -2); };
function step(run, vol = 1) { if (!actx) return; const wood = indoors(); const v = (run ? .22 : .13) * (.8 + Math.random() * .4) * vol; if (wood) { noiseBurst(.09, 180 + Math.random() * 60, 1.2, v * 3, 'lowpass'); tone(85 + Math.random() * 15, .07, v * .8, 'triangle'); } else noiseBurst(run ? .16 : .2, 1400 + Math.random() * 500, .5, v * 1.6, 'bandpass'); }
function sfxPickup() { tone(784, .12, .1, 'triangle'); tone(1175, .25, .1, 'triangle', .09); noiseBurst(.08, 3000, 1, .05); }
function sfxInteract() { tone(220, .06, .12, 'square'); noiseBurst(.05, 1200, 2, .08); }
function sfxFlash(on) { noiseBurst(.03, 2500, 3, .12); tone(on ? 900 : 600, .04, .06, 'square'); }
function sfxUI() { tone(520, .06, .06, 'triangle'); }
function sfxWrong() { tone(140, .35, .14, 'sawtooth', 0, 90); tone(150, .35, .1, 'square'); }
function sfxDrawer() { noiseBurst(.35, 500, 1.5, .15, 'lowpass'); tone(110, .3, .1, 'sawtooth', 0, 160); thumpAt(.3); }
function thumpAt(d) { tone(70, .2, .25, 'sine', d, 40); }
function sfxDoorOpen() { // wood door: latch click, long creak, soft thud
  tone(1800, .03, .08, 'square'); noiseBurst(.04, 3200, 4, .1);
  if (!actx) return; const t0 = actx.currentTime + .08, o = actx.createOscillator(), o2 = actx.createOscillator(), g = actx.createGain(), f = actx.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'square'; o.frequency.setValueAtTime(95, t0); o.frequency.linearRampToValueAtTime(190, t0 + 1.4); o2.frequency.setValueAtTime(96.5, t0); o2.frequency.linearRampToValueAtTime(205, t0 + 1.4); f.type = 'bandpass'; f.frequency.setValueAtTime(420, t0); f.frequency.linearRampToValueAtTime(900, t0 + 1.4); f.Q.value = 6; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.16, t0 + .25); g.gain.linearRampToValueAtTime(.1, t0 + 1.0); g.gain.linearRampToValueAtTime(0, t0 + 1.5); o.connect(f); o2.connect(f); f.connect(g); g.connect(outNode()); o.start(t0); o2.start(t0); o.stop(t0 + 1.6); o2.stop(t0 + 1.6);
  thumpAt(1.5); noiseBurst(.4, 300, 1, .12, 'lowpass', 1.5);
}
function sfxStoneDoor() { noiseBurst(1.6, 220, .8, .22, 'lowpass'); tone(55, 1.6, .2, 'sawtooth', 0, 40); thumpAt(1.6); }
function sfxPhone() { tone(660, .08, .08, 'sine'); tone(880, .08, .08, 'sine', .1); }
function sfxWin() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .5, .08, 'triangle', i * .15)); }
function sfxHeartbeat() { thumpAt(0); thumpAt(.28); }

// ---------- heartbeat: a pulse that rises with real danger ----------
// It reads the live distance to every enemy (and the two chasers), plus low hp,
// so it is silent in a safe room and loud when a mummy is two steps away.
let hbT = 0, hbLevel = 0;
// Sneaking shrinks how far the things notice you from; running widens it.
// Level 1 sneak is 1.0, so an untrained walk is exactly what it always was.
function stealthFactor(spd) {
  if (spd > 5.0) return 1.15;
  if (spd > 2.5) return 1.0;
  return skillFx.sneakNoise;
}
function dangerLevel() {
  let d = 0;
  const px = player.position.x, pz = player.position.z;
  const stealth = stealthFactor(window.__kareemWalkSpeed || 0);
  for (const e of enemies) {
    if (e.dead || !e.g || !e.g.visible) continue;
    const k = 1 - Math.hypot(px - e.g.position.x, pz - e.g.position.z) / (14 * stealth);
    if (k > d) d = k;
  }
  for (const o of [nightShadow, typeof shadowFoe !== 'undefined' ? shadowFoe : null]) {
    if (!o || !o.g || !o.g.visible || o.dead) continue;
    const k = 1 - Math.hypot(px - o.g.position.x, pz - o.g.position.z) / (16 * stealth);
    if (k > d) d = k;
  }
  if (S.hp <= 35) d = Math.max(d, (35 - S.hp) / 35 * .85);
  return Math.max(0, Math.min(1, d));
}
function hbBeat(v) {
  if (!actx) return;
  const t0 = actx.currentTime;
  const beat = (at, amp) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(64, t0 + at); o.frequency.exponentialRampToValueAtTime(34, t0 + at + .18);
    g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(amp, t0 + at + .02);
    g.gain.exponentialRampToValueAtTime(.001, t0 + at + .22);
    o.connect(g); g.connect(master); o.start(t0 + at); o.stop(t0 + at + .25);
  };
  beat(0, .32 * v); beat(.19, .19 * v);
}
function hbTick(dt) {
  if (!actx || !started || paused || uiOpen) return;
  const t = dangerLevel();
  hbLevel += (t - hbLevel) * Math.min(1, dt * 1.5);
  if (hbLevel < .1) { hbT = 0; return; }
  hbT -= dt;
  if (hbT <= 0) { hbT = 60 / (54 + hbLevel * 74); hbBeat(.25 + hbLevel * .75); }
}


// ---------- fear vignette: the screen closes in as the danger does ----------
// dangerLevel() already knows how close the thing is; this turns it into a red
// edge that tightens and pulses with the heartbeat instead of a static border.
let fearEl = null, fearV = 0, fearPh = 0;
function fearTick(dt) {
  if (!fearEl) fearEl = $('fear');
  if (!fearEl) return;
  if (!started || paused) { fearEl.style.opacity = '0'; return; }
  const t = Math.max(dangerLevel(), hbLevel * .9);
  fearV += (t - fearV) * Math.min(1, dt * 2);
  fearPh += dt;
  const pulse = .5 + .5 * Math.sin(fearPh * (2.4 + fearV * 4.2));
  fearEl.style.opacity = Math.min(.88, fearV * .78 + fearV * .22 * pulse).toFixed(3);
}
// ---------- horror beats: things that happen, not things that stand there ----------
let scareT = 24, apparition = null, apparT = 0;
function buildApparition() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1, transparent: true, opacity: 0 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.2, .56, 2.6, 10), m); body.position.y = 1.3; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 10), m); head.position.y = 2.72; g.add(head);
  const eyes = [];
  for (const x of [-.11, .11]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(.038, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2a10, transparent: true, opacity: 0 }));
    e.position.set(x, 2.76, .27); g.add(e); eyes.push(e);
  }
  g.visible = false; g.userData = { m, eyes }; scene.add(g); apparition = g;
}
function scareApparition() {
  if (!apparition) buildApparition();
  const v = new THREE.Vector3(); camera.getWorldDirection(v); v.y = 0;
  if (v.lengthSq() < .01) v.set(0, 0, -1); v.normalize();
  const x = player.position.x + v.x * 5.5, z = player.position.z + v.z * 5.5;
  apparition.position.set(x, 0, z);
  apparition.rotation.y = Math.atan2(player.position.x - x, player.position.z - z);
  apparition.visible = true; apparT = 1.5; vibe([40, 60, 40]);
  apparition.userData.m.opacity = 0; apparition.userData.eyes.forEach(e => e.material.opacity = 0);
  voice('shadow', .8);
}
function apparitionTick(dt) {
  if (!apparition || !apparition.visible) return;
  apparT -= dt;
  const k = apparT > 1.1 ? (1.5 - apparT) / .4 : Math.max(0, apparT / 1.1);
  apparition.userData.m.opacity = .92 * Math.min(1, k);
  apparition.userData.eyes.forEach(e => e.material.opacity = Math.min(1, k * 1.4));
  apparition.position.y = Math.sin(clock.elapsedTime * 2) * .06;
  if (apparT <= 0) apparition.visible = false;
}
// ---------- stone guardians: they only move while you are not looking at them ----------
const guardians = [];
function spawnGuardian(x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  propModel('stone-feline-guardian', g, 1.05, 1.05);
  guardians.push({ g, cd: 1.5, hurtCD: 0 });
}
const _gFwd = new THREE.Vector3(), _gDir = new THREE.Vector3();
function guardianSeen(g) {
  if (!flashOn) return false;
  camera.updateMatrixWorld();
  _gDir.set(g.position.x - camera.position.x, 0, g.position.z - camera.position.z);
  const dist = _gDir.length();
  if (dist > 24) return false;
  _gDir.normalize();
  camera.getWorldDirection(_gFwd); _gFwd.y = 0; _gFwd.normalize();
  return _gFwd.dot(_gDir) > .62;
}
function guardianTick(dt) {
  if (!guardians.length || !started || paused) return;
  for (const it of guardians) {
    const g = it.g;
    const d = Math.hypot(player.position.x - g.position.x, player.position.z - g.position.z);
    if (it.hurtCD > 0) it.hurtCD -= dt;
    const seen = guardianSeen(g);
    if (!seen) {
      it.cd -= dt;
      if (it.cd <= 0) { it.cd = 3.6; at(g.position.x, g.position.z, () => noiseBurst(.55, 190, 1.5, .045, 'lowpass')); }
      if (d > 1.45) {
        const k = Math.min(1, .7 * dt / d);
        g.position.x += (player.position.x - g.position.x) * k;
        g.position.z += (player.position.z - g.position.z) * k;
      }
    }
    g.rotation.y = Math.atan2(player.position.x - g.position.x, player.position.z - g.position.z);
    if (!seen && d < 1.5 && it.hurtCD <= 0) { it.hurtCD = 2; hurt(20); at(g.position.x, g.position.z, () => thump(46, .7, .6)); sub('التمثال اتحرك وقرب منك!', 2600); }
  }
}
function whisperName() {
  try {
    if (!window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance('كريم');
    u.lang = 'ar-EG'; u.pitch = .1; u.rate = .45; u.volume = .55;
    speechSynthesis.speak(u);
  } catch (e) { }
  const s = Math.random() < .5 ? -1 : 1, bp = behindPoint(2.4, 1.9 * s);
  at(bp.x, bp.z, () => noiseBurst(.7, 1500, 2.4, .045, 'bandpass'));
}
let flk = 0, flashK = 1;
let catKnockT = 7, crow = null, crowDone = false;
function catKnockTick(dt) {
  if (S.ch !== 3 || S.artifact || paused) return;
  catKnockT -= dt;
  if (catKnockT > 0) return;
  const d = Math.hypot(player.position.x - 204, player.position.z + 1.4);
  catKnockT = 5 + Math.random() * 5;
  if (d > 8) return;
  for (let i = 0; i < 3; i++) setTimeout(() => at(204, -1.4, () => { noiseBurst(.15, 210, 1.5, .085, 'lowpass'); tone(92, .16, .08, 'sine', 0, 58); }), i * 270);
  sub('...في حاجة بتخبط من جوه التابوت.', 2800);
}
function buildCrow() {
  if (crow) return;
  const g = new THREE.Group(); g.position.set(60.4, 3.05, 31); scene.add(g);
  propModel('hooded-crow', g, .55, .55);
  crow = { g, t: 0 };
}
function crowTick(dt) {
  if (!crow || crowDone) return;
  crow.t += dt;
  if (Math.hypot(player.position.x - crow.g.position.x, player.position.z - crow.g.position.z) > 8) return;
  crowDone = true;
  for (let i = 0; i < 3; i++) setTimeout(() => at(crow.g.position.x, crow.g.position.z, () => { tone(880, .3, .07, 'sawtooth', 0, 430); noiseBurst(.25, 1900, 2, .05); }), i * 420);
  sub('الغراب طار... وده معناه إن في حد شافك.', 3200);
  const g = crow.g;
  const fly = setInterval(() => {
    g.position.y += .12; g.position.x += .05; g.position.z -= .06; g.rotation.y += .06;
    if (g.position.y > 24) { clearInterval(fly); g.visible = false; }
  }, 40);
}
let storySlam = false;
function storyTick(dt) {
  if (!started || paused) return;
  // the catacombs: the stone door slams shut the moment you step into the burial chamber
  if (S.ch === 3 && !storySlam && player.position.x > 196.5) {
    storySlam = true;
    at(196.5, player.position.z, () => { thump(36, 1.3, .9); noiseBurst(.7, 170, 1, .12, 'lowpass'); }); vibe(130);
    shakeT = Math.max(shakeT, .5);
    sub('الباب الحجري وراك اتقفل... بصوت رنّ في القاعة كلها.', 4200);
    setTimeout(() => at(196.5, player.position.z, () => creak()), 900);
  }
}
function scareTick(dt) {
  apparitionTick(dt);
  catKnockTick(dt); crowTick(dt); storyTick(dt);
  if (flashOn && !paused && started) {
    flk = Math.max(0, flk - dt);
    if (flk <= 0 && Math.random() < (.45 + hbLevel * 5) * dt) { flk = .3 + Math.random() * .5; noiseBurst(.07, 2600, 3, .025); }
    flashK = flk > 0 ? (Math.random() < .4 ? .1 : .55) : 1;
  } else flashK = 1;
  if (!started || paused || uiOpen || S.ch === 0) return;
  scareT -= dt;
  if (scareT > 0) return;
  scareT = 26 + Math.random() * 32;
  const r = Math.random();
  if (r < .26) scareApparition();
  else if (r < .45) { whisperName(); sub('في حد بينادي عليك باسمك...', 3200); }
  else if (r < .62) { atBehind(1.6, 1.2, () => { thump(38, .9, .5); noiseBurst(.5, 160, 1, .08, 'lowpass'); }); sub('حاجة قفلت باب وراك.', 3000); }
  else if (r < .82) { for (let i = 0; i < 4; i++) { const dd = 5.4 - i * 1.1, sd = (i % 2 ? .9 : -.9); setTimeout(() => atBehind(dd, sd, () => noiseBurst(.12, 1100 + i * 220, 3, .05, 'bandpass')), i * 420); } sub('خطوات وراك... بتقرب.', 3000); }
  else { flickerMul = .25; setTimeout(() => { flickerMul = 1; }, 430); noiseBurst(.3, 900, 2, .05); sub('النور بيتقطع...', 2600); }
}

// ---------- story state ----------
const S = { vibe: true, photo: false, key: false, drawer: false, heard: false, blackout: false, codeOk: false, note: false, book: false, map: false, done: false, ch: 1, d1: false, d2: false, lant: 0, guardOpen: false, talked: false, ch2done: false, advTalked: false, plates: [false, false, false, false], plateIdx: 0, catdone: false, pitCleared: false, sphinxSeen: false, mirrorSolved: false, pyramidDone: false, endings: {} };
let lightsOn = true, flickerMul = 1;
// Which way to walk for the current objective. Without this the player is left
// staring at a dark desert with a text line and no idea which direction to take.
function objTarget() {
  if (S.ch === 8) return { x: 388, z: 0 };
  if (S.ch === 7) return { x: 316, z: 0 };
  if (S.ch === 6) {
    if (!S.sunClue) return { x: 123, z: 51.2 };
    if (!S.sunSolved) return { x: 123, z: 60 };
    if (!S.sunDone) return { x: 123, z: 70.6 };
    return null;
  }
  if (S.ch === 5) {
    if (!S.starClue) return { x: 122, z: 21.2 };
    if (!S.starSolved) return { x: 122, z: 22 };
    if (!S.starDone) return { x: 141.6, z: 30 };
    return { x: 140, z: 30 };
  }
  if (S.ch === 4) {
    if (!S.pitCleared) return { x: 118, z: 0 };
    if (!S.sphinxSeen) return { x: 127, z: 0 };
    if (!S.mirrorSolved) return { x: 131, z: 0 };
    if (!S.pyramidDone) return { x: 141.4, z: 0 };
    return null;
  }
  if (S.ch === 3) {
    if (S.artifact) return { x: 148.8, z: 0 };
    if (!S.catdone) return { x: 204, z: -.2 };
    return null;
  }
  if (S.ch === 2) {
    if (S.catdone) return { x: 77, z: 30 };
    if (S.artifact && !S.sold) return { x: 64, z: 34.6 };
    if (!(S.d1 && S.d2)) {
      const p = player.position, a = Math.hypot(p.x - 46, p.z - 19.2), b = Math.hypot(p.x - 74, p.z - 19.2);
      return a < b ? { x: 46, z: 19.2 } : { x: 74, z: 19.2 };
    }
    if (S.lant < 3) { const L = [[66, 31], [60, 37], [54, 31]][Math.min(S.lant, 2)]; return { x: L[0], z: L[1] }; }
    if (!S.talked) return { x: 72, z: 42 };
    return null;
  }
  if (S.ch === 1) {
    if (!S.photo) return { x: 2.4, z: 6.5 };
    if (!S.key) return { x: -8.8, z: 6.6 };
    if (!S.heard) return { x: -8.6, z: -6.2 };
    if (!S.codeOk) return { x: 9.1, z: -5.4 };
    if (!S.note) return { x: 13.5, z: -5 };
    if (!S.book) return { x: -3.75, z: -6.9 };
    if (!S.map) return { x: -3.75, z: -9.2 };
  }
  return null;
}
function compassWord(dx, dz) {
  const a = Math.atan2(dz, dx) * 180 / Math.PI; // 0 = east, +90 = south
  if (a >= -22.5 && a < 22.5) return 'الشرق';
  if (a >= 22.5 && a < 67.5) return 'الجنوب الشرقي';
  if (a >= 67.5 && a < 112.5) return 'الجنوب';
  if (a >= 112.5 && a < 157.5) return 'الجنوب الغربي';
  if (a >= 157.5 || a < -157.5) return 'الغرب';
  if (a >= -157.5 && a < -112.5) return 'الشمال الغربي';
  if (a >= -112.5 && a < -67.5) return 'الشمال';
  return 'الشمال الشرقي';
}
function objective() {
  let t;
  if (S.ch === 10) {
    t = S.ending ? 'الفصل العاشر: النهاية اتكتبت.' : 'الفصل العاشر: الفجر. قرّب من الظل عند الحجر وقرر.';
  } else if (S.ch === 9) {
    t = S.ending ? 'الفصل التاسع: النهاية اتكتبت.' : 'الفصل التاسع: بئر الأرواح. اوصل لعمود النور في آخر البئر.';
  } else if (S.ch === 8) {
    t = S.ending ? 'الفصل الثامن: النهاية اتكتبت.' : 'الفصل الثامن: المعبد المدفون. الظل مستنيك عند المذبح.';
  } else if (S.ch === 7) {
    t = 'الفصل السابع: الصحرا بالليل. اللي وراك مش بطل. اجري ناحية المعبد.';
  } else if (S.ch === 6) {
    if (!S.sunClue) t = 'الفصل السادس: معبد الشمس. اقرأ <b>قرص الشمس</b> عشان تعرف ترتيب الشعلات.';
    else if (!S.sunSolved) t = 'ولّع <b>الشعلات الأربعة</b> بالترتيب اللي على القرص (٣ - ١ - ٤ - ٢). الغلط بيطفي كل النار.';
    else if (!S.sunDone) t = 'الباب اتفتح. اطلع من معبد الشمس.';
    else t = 'الفصل السادس خلص.';
  } else if (S.ch === 5) {
    if (!S.starClue) t = 'الفصل الخامس: قاعة النجوم. دور على <b>النقش النحاسي</b> اللي فيه ترتيب الأقراص.';
    else if (!S.starSolved) t = 'لف <b>الأقراص التلاتة</b> على الترتيب اللي في النقش (٢ - ١ - ٣).';
    else if (!S.starDone) t = 'البوابة اتفتحت. اطلع من قاعة النجوم.';
    else t = 'الفصل الخامس خلص.';
  } else if (S.ch === 4) {
    if (!S.pitCleared) t = 'الفصل الثاني: داخل الهرم. اعبر <b>الحفرة المتحركة</b> بالقفز فوق الأحجار.';
    else if (!S.sphinxSeen) t = 'اتبع الممر الحجري بحذر. في شيء ضخم بيتحرك داخل الهرم.';
    else if (!S.mirrorSolved) t = 'أبو الهول ظهر! حرّك <b>المرايا الثلاث</b> لتوجيه شعاع الضوء وفتح البوابة.';
    else if (!S.pyramidDone) t = 'البوابة اتفتحت. اعبر الممر الأخير واخرج من الهرم.';
    else t = 'الفصل الثاني انتهى.';
  } else if (S.ch === 3) {
    if (S.artifact) t = 'خدت الجعران! <b>اهرب</b> من السراديب (الفخاخ أسرع) واطلع من البير.';
    else if (!S.catdone) t = 'تحت الأرض. عدّي <b>الفخاخ</b>، وحل <b>بلاطات الوزن</b>، ووصل للتابوت.';
    else t = 'الفصل الرابع خلص. اطلع من <b>البير</b>، وبعدها خد <b>طريق الهضبة</b> ناحية الشرق.';
  } else if (S.ch === 2) {
    if (S.catdone) t = 'الفصل الرابع خلص. خد <b>طريق الهضبة</b> ناحية الشرق (الفصل الخامس: قاعة النجوم).';
    else if (S.artifact && !S.sold) t = 'بيع <b>الجعران الدهب</b> لتاجر الآثار جنب البير.';
    else if (!(S.d1 && S.d2)) t = 'القرية مهجورة. دور على <b>دفتري الحارس</b> حوالين بيوت القرية (' + ((S.d1 ? 1 : 0) + (S.d2 ? 1 : 0)) + '/2).';
    else if (S.lant < 3) t = 'نوّر <b>الفوانيس التلاتة</b> حوالين البير بالترتيب اللي في الدفاتر (' + S.lant + '/3).';
    else if (!S.talked) t = 'افتح باب <b>مبنى الحارس</b> وكلمه.';
    else t = 'الفصل الثالث خلص. انزل من <b>البير</b> (الفصل الرابع: السراديب).';
  } else if (!S.photo) t = 'استكشف البيت. دور على <b>صورة العيلة</b> في الصالة.';
  else if (!S.key) t = 'الصورة فيها سر. دور على <b>المفتاح القديم</b> في أوضتك.';
  else if (!S.heard) t = 'افتح درج المكتب في <b>أوضة أبوك</b> وشغل جهاز التسجيل.';
  else if (!S.codeOk) t = 'في صوت فوق. دور على <b>الباب السري</b> في المطبخ واكتب الكود.';
  else if (!S.note) t = 'ادخل المخزن وخد <b>الورقة الممزقة</b>.';
  else if (!S.book) t = 'اطلع الدور اللي فوق (السلم في الصالة) ودور في <b>المكتبة</b> على الكتاب اللي مش في مكانه.';
  else if (!S.map) t = 'الرف اتفتح. ادخل الغرفة السرية وخد <b>خريطة أبوك</b>.';
  else t = 'تمام. الفصل الأول خلص.';
  let dirLine = '';
  { const tg = objTarget();
    if (tg) { const dx = tg.x - player.position.x, dz = tg.z - player.position.z, dist = Math.hypot(dx, dz);
      dirLine = '<br><span style="color:#8fd0e8;font-size:13px">الاتجاه: ' + compassWord(dx, dz) + ' · ' + (dist < 12 ? 'قريب' : dist < 60 ? 'على بعد شوية' : 'بعيد') + '</span>'; } }
  $('obj').innerHTML = '<span style="color:#e8b85c">المهمة</span><br>' + t + dirLine;
  const L = []; if (S.photo) L.push('📷 صورة العيلة'); if (S.key) L.push('🗝️ مفتاح قديم'); if (S.note) L.push('📜 ورقة ممزقة'); if (S.map) L.push('🗺️ خريطة الأب'); if (S.d1) L.push('📕 دفتر ١'); if (S.d2) L.push('📕 دفتر ٢');
  $('items').style.display = L.length ? 'block' : 'none'; $('items').innerHTML = L.join('<br>');
}
let subTimer;
function sub(text, ms = 4500) { $('sub').innerHTML = '<span>' + text + '</span>'; clearTimeout(subTimer); subTimer = setTimeout(() => $('sub').innerHTML = '', ms); }
function panel(html, buttons) {
  uiOpen = true; $('panel').style.display = 'flex'; $('pbox').innerHTML = html;
  const row = document.createElement('div'); buttons.forEach(([label, fn]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { sfxUI(); fn && fn(); }; row.appendChild(b); }); $('pbox').appendChild(row);
}
function closePanel() { uiOpen = false; $('panel').style.display = 'none'; }

// ---- skills: six disciplines, five levels, paid for with discovery points ----
let skillState = (() => { try { return deserialize(localStorage.getItem('sada.skills') || ''); } catch (e) { return createState(); } })();
function saveSkills() { try { localStorage.setItem('sada.skills', serialize(skillState)); } catch (e) { } skillFx = effectsFor(skillState); }
let skillFx = effectsFor(skillState);
function awardSkillPoints(n) { award(skillState, n); saveSkills(); if (started) sub('+' + n + ' نقطة مهارة — اضغط T'); }
// One readable line per skill: what its current level actually does.
function skillEffectLine(id, lv) {
  switch (id) {
    case 'sneak': return 'المسافة اللي بيلاحظوك منها: ' + Math.round(EFFECTS.sneakNoise(lv) * 100) + '%';
    case 'climb': return 'سرعة التسلق: ×' + EFFECTS.climbSpeed(lv).toFixed(2);
    case 'throw': return 'انتشار الرمية: ' + Math.round(EFFECTS.throwSpread(lv) * 100) + ' سم لكل متر';
    case 'lockpick': return 'وقت فتح القفل: ' + EFFECTS.lockWindow(lv).toFixed(1) + ' ثانية';
    case 'vanish': return 'انتظار الاختفاء: ' + Math.round(EFFECTS.vanishCooldown(lv)) + ' ثانية';
    case 'sprint': return 'استهلاك الستامينا: ×' + (EFFECTS.sprintCost(lv) / 1.25).toFixed(2);
    default: return '';
  }
}
function skillsHTML() {
  const pips = (n) => '\u25cf'.repeat(n) + '\u25cb'.repeat(Math.max(0, MAX_LEVEL - n));
  const rows = SKILL_IDS.map((id) => {
    const lv = skillState.levels[id] || 1, need = LEVEL_COST[lv] || 0;
    const tail = lv >= MAX_LEVEL ? 'أقصى مستوى' : (skillState.xp[id] || 0) + '/' + need;
    return '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;border-bottom:1px solid #c9a25a33;padding:7px 0">'
      + '<div style="text-align:right;flex:1"><b style="color:#e8b85c">' + SKILLS[id].ar + '</b>'
      + '<div style="font-size:12px;opacity:.72;line-height:1.4">' + SKILLS[id].desc + '</div>'
      + '<div style="font-size:12px;color:#c9a25a;line-height:1.4">' + skillEffectLine(id, lv) + '</div></div>'
      + '<div style="white-space:nowrap;text-align:center;min-width:76px"><div style="color:#e8b85c;letter-spacing:2px">' + pips(lv) + '</div>'
      + '<div style="font-size:11px;opacity:.7">' + tail + '</div></div></div>';
  }).join('');
  return '<div style="font-size:20px;color:#e8b85c;margin-bottom:4px">المهارات</div>'
    + '<div style="font-size:14px;margin-bottom:6px">نقاط متاحة: <b style="color:#ffd98a">' + skillState.points + '</b></div>' + rows;
}
function openSkills() {
  const buttons = SKILL_IDS.map((id) => [SKILLS[id].ar + ' +', () => {
    const need = (LEVEL_COST[skillState.levels[id]] || 0) - (skillState.xp[id] || 0);
    const spend = Math.min(skillState.points, Math.max(0, need));
    if (spend > 0) { train(skillState, id, spend); saveSkills(); sfxUI(); }
    openSkills();
  }]);
  buttons.push(['إغلاق', closePanel]);
  panel(skillsHTML(), buttons);
}
window.__skills = () => skillState;
window.__awardSkillPoints = awardSkillPoints;
window.__openSkills = openSkills;

// interactables
const things = [];
function thing(x, z, label, fn, mesh, cond = () => true, lvl = 0) { things.push({ x, z, label, fn, mesh, cond, lvl }); }
// photo
const photoM = new THREE.Group();
{
  const frameMat=new THREE.MeshStandardMaterial({color:0x6a3f20,roughness:.78});
  const goldMat=new THREE.MeshStandardMaterial({color:0xb58a48,metalness:.62,roughness:.32});
  const imageMat=new THREE.MeshStandardMaterial({color:0x9c8061,roughness:1,emissive:0x17100a});
  const back=new THREE.Mesh(new THREE.BoxGeometry(.48,.58,.07),frameMat); back.position.y=1.27; photoM.add(back);
  const image=new THREE.Mesh(new THREE.PlaneGeometry(.37,.46),imageMat); image.position.set(0,1.27,.041); photoM.add(image);
  for(const [x,y,w,h] of [[0,1.56,.52,.045],[0,.98,.52,.045],[-.24,1.27,.045,.62],[.24,1.27,.045,.62]]){
    const trim=new THREE.Mesh(new THREE.BoxGeometry(w,h,.035),goldMat); trim.position.set(x,y,.055); photoM.add(trim);
  }
  const foot=new THREE.Mesh(new THREE.BoxGeometry(.34,.06,.22),frameMat); foot.position.set(0,.96,0); photoM.add(foot);
  const support=new THREE.Mesh(new THREE.BoxGeometry(.06,.3,.05),frameMat); support.position.set(0,1.08,-.04); support.rotation.x=-.22; photoM.add(support);
  photoM.position.set(2.4,-.1,6.5); photoM.rotation.y=.12; photoM.traverse(o=>{if(o.isMesh){o.castShadow=!isTouch;o.receiveShadow=!isTouch;}});
  scene.add(photoM);
}
thing(2.4, 6.5, 'التقط صورة العيلة', () => {
  S.photo = true; photoM.visible = false; objective(); awardSkillPoints(20);
  panel('<h3>صورة العيلة</h3>أبوك وأمك وكريم الصغير قدام البيت. وراها مكتوب بخط أبوك:<br><b>«المفتاح مستني في مكان نمت فيه كتير. والباب بيسمع الأرقام اللي بتفتكرها: <span style="color:#ffd98a;font-size:26px">٧ - ٢ - ٤</span>»</b>', [['تمام', closePanel]]); sfxPickup();
}, photoM, () => !S.photo);
// key
const keyM = new THREE.Group(); { const m = new THREE.MeshStandardMaterial({ color: 0xd4a640, metalness: .8, roughness: .35, emissive: 0x332200 }); const a = new THREE.Mesh(new THREE.TorusGeometry(.07, .02, 8, 16), m), b = new THREE.Mesh(new THREE.BoxGeometry(.04, .04, .22), m); b.position.z = .17; keyM.add(a, b); keyM.position.set(-8.8, 1.0, 6.6); keyM.rotation.x = -Math.PI / 2; scene.add(keyM); }
thing(-8.8, 6.6, 'خد المفتاح القديم من تحت المخدة', () => { S.key = true; keyM.visible = false; objective(); awardSkillPoints(20); sub('مفتاح نحاس قديم. شكله لدرج مكتب.'); sfxPickup(); }, keyM, () => S.photo && !S.key);
// recorder + drawer
const recM = prop(-8.6, -6.9, .5, .15, .3, new THREE.MeshStandardMaterial({ color: 0x222, metalness: .5, roughness: .5 }), false, .8); recM.visible = true;
const recLed = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0x550000 })); recLed.position.set(-8.4, .98, -6.75); scene.add(recLed);
thing(-8.6, -6.2, 'افتح الدرج وشغل جهاز التسجيل', () => {
  if (!S.key) { sub('الدرج مقفول. محتاج مفتاح.'); sfxWrong(); return; }
  S.drawer = true; sfxDrawer(); setTimeout(playMessage, 700);
}, recM, () => !S.heard);
const MSG = 'لو الرسالة دي وصلتلك، يبقى أنا فشلت في إني أقفل الباب... متثقش في أي حد يقولك إنه عارف الحقيقة.';
function playMessage() {
  recLed.material.color.set(0xff2200);
  sub('🎙️ <b>صوت الأب:</b> «' + MSG + '»', 12000);
  try { if ('speechSynthesis' in window) { const u = new SpeechSynthesisUtterance(MSG); u.lang = 'ar-EG'; u.rate = .82; u.pitch = .7; u.volume = .9; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) {}
  if (actx) { droneGain.gain.linearRampToValueAtTime(.12, actx.currentTime + 2); }
  setTimeout(() => { S.heard = true; startBlackout(); }, 11000);
}
function startBlackout() {
  recLed.material.color.set(0x550000); S.blackout = true; objective();
  let n = 0; const iv = setInterval(() => { flickerMul = Math.random() < .5 ? 0 : .6; n++; if (n > 12) { clearInterval(iv); lightsOn = false; flickerMul = 1; thump(50, .6, 1); } }, 110);
  setTimeout(() => { sub('...<b>(صوت خطوات في الطابق العلوي)</b>', 5000); thump(80, .25, .9); setTimeout(() => thump(70, .25, .9), 600); setTimeout(() => thump(65, .3, 1), 1200); setTimeout(houseScare, 900); }, 2500);
  setTimeout(() => { sub('شغل الكشاف (F أو زر «كشاف»). الصوت جاي ناحية المطبخ.', 5000); sfxHeartbeat(); }, 8000);
}
// A figure at the end of the hall, seen once, right after the tape stops.
let houseFigure = null, houseFigureT = 0;
function houseScare() {
  if (houseFigure || !started) return;
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x141110, roughness: .96, emissive: 0x160d07, emissiveIntensity: .5 });
  const eyeM = new THREE.MeshStandardMaterial({ color: 0xff3b18, emissive: 0xff210c, emissiveIntensity: 2.8 });
  const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
  add(new THREE.CylinderGeometry(.22, .46, 1.56, 12), dark, .78);
  add(new THREE.SphereGeometry(.3, 12, 9), dark, 1.53).scale.set(1, .62, .85);
  add(new THREE.SphereGeometry(.155, 12, 9), dark, 1.79).scale.set(1, 1.12, .95);
  for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(.05, .042, .74, 6), dark, 1.1).position.x = sx * .3;
  for (const sx of [-1, 1]) add(new THREE.SphereGeometry(.028, 6, 5), eyeM, 1.81).position.set(sx * .055, 1.81, .125);
  const fx = Math.sin(player.rotation.y), fz = Math.cos(player.rotation.y);
  g.position.set(player.position.x + fx * 4.4, player.position.y, player.position.z + fz * 4.4);
  g.rotation.y = Math.atan2(player.position.x - g.position.x, player.position.z - g.position.z);
  scene.add(g); houseFigure = g; houseFigureT = 2.4;
  thump(45, .7, 1.1); sfxHeartbeat();
}
function houseScareTick(dt) {
  if (!houseFigure) return;
  houseFigureT -= dt;
  if (houseFigureT <= 0) {
    puff(houseFigure.position.x, 1.1, houseFigure.position.z, 14, 0x1a1410);
    scene.remove(houseFigure); houseFigure = null; thump(60, .35, .8);
  }
}
// keypad
const doorThing = { x: 8.9, z: -5.4 };
thing(9.1, -5.4, 'اكتب كود الباب السري', () => {
  if (S.codeOk) return;
  if (!S.blackout) { sub('المطبخ عادي. في حاجة لسه مش واضحة.'); return; }
  keypad();
}, null, () => !S.codeOk && S.heard);
function keypad() {
  let v = '';
  const draw = () => {
    panel('<h3>قفل الباب السري</h3><div id="code">' + v.padEnd(3, '_').split('').join(' ') + '</div><div class="keys" id="kk"></div>', [['إغلاق', closePanel]]);
    const kk = $('kk'); '123456789C0⌫'.split('').forEach(k => { const b = document.createElement('button'); b.textContent = k; b.onclick = () => { sfxUI(); if (k === 'C' || k === '⌫') v = v.slice(0, -1); else if (v.length < 3) v += k; if (v.length === 3) { if (v === '724') { S.codeOk = true; closePanel(); openSecret(); } else { sub('الكود غلط.'); sfxWrong(); v = ''; draw(); return; } } draw(); }; kk.appendChild(b); });
  };
  draw();
}
function animateSecretDoor(target,done){
  if(!secretDoorPivot||secretDoorBusy)return; secretDoorBusy=true;
  const from=secretDoorPivot.rotation.y, to=target, start=performance.now(), duration=1500;
  const tick=now=>{const t=Math.min(1,(now-start)/duration),e=t*t*(3-2*t);secretDoorPivot.rotation.y=from+(to-from)*e;
    if(t<1)requestAnimationFrame(tick);else{secretDoorBusy=false;if(done)done();}};
  requestAnimationFrame(tick);
}
function openSecret() {
  sfxDoorOpen(); sfxStoneDoor(); sub('الباب السري اتفتح... ادخل المخزن، والباب هيقفل وراك.', 4500); secret.open = true;
  const m = secret.mesh; secretDoorPivot = new THREE.Group(); secretDoorPivot.position.set(10, 0, -6.2); scene.add(secretDoorPivot); m.removeFromParent(); secretDoorPivot.add(m); m.position.set(0, WALL_H / 2, .8);
  // Give the hidden door a readable, heavy stone-and-wood construction instead of a flat wall slab.
  const iron=new THREE.MeshStandardMaterial({color:0x292b2a,metalness:.78,roughness:.38});
  const bronze=new THREE.MeshStandardMaterial({color:0x9a713b,metalness:.72,roughness:.3});
  const panelMat=new THREE.MeshStandardMaterial({color:0x4b3020,roughness:.9,map:woodTex});
  for(const z of [.22,1.38]){
    const stile=new THREE.Mesh(new THREE.BoxGeometry(.09,2.48,.12),panelMat);stile.position.set(.17,1.5,z);secretDoorPivot.add(stile);
  }
  for(const y of [.32,1.48,2.62]){
    const rail=new THREE.Mesh(new THREE.BoxGeometry(.1,.12,1.42),panelMat);rail.position.set(.17,y,.8);secretDoorPivot.add(rail);
    const strap=new THREE.Mesh(new THREE.BoxGeometry(.12,.045,1.5),iron);strap.position.set(.23,y+.1,.8);secretDoorPivot.add(strap);
  }
  const central=new THREE.Mesh(new THREE.BoxGeometry(.07,1.05,.62),panelMat);central.position.set(.19,1.48,.8);secretDoorPivot.add(central);
  const seal=new THREE.Mesh(new THREE.TorusGeometry(.19,.035,8,20),new THREE.MeshStandardMaterial({color:0x9b3022,roughness:.72}));
  seal.position.set(.27,1.55,.8);seal.rotation.y=Math.PI/2;secretDoorPivot.add(seal);
  const handle=new THREE.Mesh(new THREE.TorusGeometry(.11,.025,8,16),bronze);handle.position.set(.3,1.05,1.18);handle.rotation.y=Math.PI/2;secretDoorPivot.add(handle);
  for(const z of [.12,1.48])for(const y of [.25,2.72]){
    const rivet=new THREE.Mesh(new THREE.SphereGeometry(.045,8,6),bronze);rivet.position.set(.25,y,z);secretDoorPivot.add(rivet);
  }
  const archStone=new THREE.MeshStandardMaterial({color:0x756047,roughness:1,bumpMap:wallTex,bumpScale:.5});
  for(const z of [-.12,1.72]){
    const jamb=new THREE.Mesh(new THREE.BoxGeometry(.42,3.05,.28),archStone);jamb.position.set(0,1.5,z);scene.add(jamb);
  }
  const lintel=new THREE.Mesh(new THREE.BoxGeometry(.48,.32,2.12),archStone);lintel.position.set(0,3.02,.8);scene.add(lintel);
  animateSecretDoor(Math.PI*.5);
  storeLight.intensity = 10; objective();
  // The heavy hidden door seals itself after Kareem has crossed the threshold.
  const closeCheck=setInterval(()=>{
    if(secretDoorClosed||!secretDoorPivot||S.ch!==1)return;
    if(player.position.x>11.15 && player.position.z>-6.9 && player.position.z<-3.9){
      secretDoorClosed=true; sfxStoneDoor(); thump(48,.7,.7);
      sub('الباب الحجري اتقفل وراك... مفيش رجوع من هنا.',4500);
      animateSecretDoor(0,()=>{secret.open=false;});
      clearInterval(closeCheck);
    }
  },120);
  thing(13.5, -5, 'خد الورقة الممزقة', () => { S.note = true; mapM.visible = false; objective(); awardSkillPoints(20); sfxPickup(); panel('<h3>ورقة ممزقة</h3>بخط أبوك، نص الصفحة مقطوع:<br><b>«...الخريطة مش في المكان اللي بيدوروا عليه. عمرها ما كانت تحت. افتكر مكتبتي اللي فوق... كتاب واحد دايمًا مش في مكانه...»</b>', [['تمام', closePanel]]); }, mapM, () => S.codeOk && !S.note);
}
const mapM = new THREE.Mesh(new THREE.PlaneGeometry(.7, .5), new THREE.MeshStandardMaterial({ color: 0xd8c08a, emissive: 0x4a3510, side: THREE.DoubleSide })); mapM.rotation.x = -Math.PI / 2; mapM.position.set(13.5, 1.0, -5); scene.add(mapM);
const mapMarker = prop(13.5, -5, 1.2, .8, 1.2, wood, false);
function finish() {
  S.done = true; sfxWin();
  panel('<h3>نهاية الفصل الأول: العودة</h3>الخريطة مرسوم عليها طريق للقرية المهجورة وعلامة تحت الهضبة. وفي زاوية الورقة اسم مش بتاعه... «الظل».', [['الفصل الثاني: داخل الهرم', startChapter2], ['كمل استكشاف', closePanel]]);
}
// secret book + library
const lib = window.__lib;
thing(-3.75, -6.9, 'اسحب الكتاب الأحمر', () => {
  S.book = true; objective(); noiseBurst(.4, 900, 2, .15); tone(160, .3, .08, 'sawtooth', 0, 120);
  const z0 = lib.redBook.position.z; let t = 0; const iv = setInterval(() => { t += .06; lib.redBook.position.z = z0 + Math.min(1, t) * .22; lib.redBook.rotation.z = -Math.min(1, t) * .12; if (t >= 1) clearInterval(iv); }, 30);
  setTimeout(() => { sfxStoneDoor(); creak(); sub('حاجة اتحركت ورا الرف...', 4000); let a = 0; const iv2 = setInterval(() => { a += .02; const e = Math.min(1, a / 1.6); lib.secretPivot.rotation.y = (1 - Math.pow(1 - e, 3)) * Math.PI * .52; if (e > .35) lib.secretShelf.open = true; if (e >= 1) { clearInterval(iv2); nicheLight.intensity = 9; objective(); } }, 30); }, 700);
}, null, () => S.note && !S.book, 1);
thing(-3.75, -9.2, 'خد خريطة أبوك', () => { S.map = true; nicheMap.visible = false; objective(); awardSkillPoints(20); sfxPickup(); finish(); }, null, () => S.book && !S.map, 1);
const wallMeshes = walls.filter(w => w.mesh && !w.mesh.userData.noCam).map(w => w.mesh);
if (window.__camProps) { wallMeshes.push(...window.__camProps); window.__camProps = null; }
const camBlockers = wallMeshes;
let near = null, sitting = false;
function interact() { if (!started || uiOpen) return; initAudio(); if (near) { sfxInteract(); const a = acts.Interact || acts.PickUp; if (a) { actionBusy = true; a.reset().setLoop(THREE.LoopOnce).fadeIn(.1).play(); if (curAct && curAct !== a) curAct.fadeOut(.1); curAct = a; setTimeout(() => { actionBusy = false; }, 900); } near.fn(); } }
const bedMarker=new THREE.Group();bedMarker.position.set(-8.45,0,6.35);scene.add(bedMarker);
thing(-8.45,6.35,'نام على السرير واستعد',()=>{if(S.energy>=96&&S.hp>=96){sub('كريم مش محتاج ينام دلوقتي.',2200);return;}panel('<h3>الراحة</h3>هتنام على السرير وتستعيد طاقتك وصحتك؟',[['نام',()=>{S.energy=100;S.hp=Math.min(100,S.hp+45);S.hunger=Math.min(100,Math.max(S.hunger,72));hudRPG();closePanel();sub('كريم صحي بعد ليلة نوم. طاقته رجعت.',3500);sfxWin();}],['إلغاء',closePanel]]);},bedMarker,()=>S.ch!==3,0);

// Hand-built dining chairs: solid timber legs, upholstered seat and shaped back.
const chairs=[];
function makeChair(x,z,ry=0){
 const g=new THREE.Group(),woodC=new THREE.MeshStandardMaterial({color:0x563820,map:woodTex,roughness:.8}),fabric=new THREE.MeshStandardMaterial({color:0x8a6a4e,map:seatFabricTex,roughness:1});
 const add=(geo,mat,px,py,pz)=>{const m=new THREE.Mesh(geo,mat);m.position.set(px,py,pz);m.castShadow=m.receiveShadow=!isTouch;g.add(m);return m;};
 // turned timber legs: a lathe profile so the chair is not four square posts
 const legProf=[[.045,0],[.058,.035],[.040,.11],[.054,.17],[.036,.25],[.050,.33],[.038,.43],[.044,.5]].map(q=>new THREE.Vector2(q[0],q[1]));
 for(const sx of [-1,1])for(const sz of [-1,1])add(new THREE.LatheGeometry(legProf,10),woodC,sx*.29,0,sz*.29);
 add(new THREE.BoxGeometry(.70,.07,.70),woodC,0,.49,0);
 const seatM=add(new THREE.BoxGeometry(.66,.085,.64),fabric,0,.565,.02);camBlockers.push(seatM);
 // back stiles rake back, three shaped slats follow the rake
 for(const sx of [-1,1]){const st=add(new THREE.CylinderGeometry(.034,.046,.80,8),woodC,sx*.29,1.0,-.30);st.rotation.x=.09;}
 for(const [sy,dz] of [[.74,.005],[.93,.02],[1.11,.035]]){const sl=add(new THREE.BoxGeometry(.56,.07,.045),woodC,0,sy,-.30-dz);sl.rotation.x=.09;}
 add(new THREE.BoxGeometry(.63,.075,.055),woodC,0,1.235,-.365).rotation.x=.09;
 g.position.set(x,0,z);g.rotation.y=ry;scene.add(g);
 walls.push({minX:x-.39,maxX:x+.39,minZ:z-.39,maxZ:z+.39,id:'chair',lvl:0});
 const item={x,z,ry,g};chairs.push(item);
 thing(x,z,'اقعد على الكرسي',()=>sitOnChair(item),g,()=>S.ch===1,0);
 return g;
}
function sitOnChair(c){
 if(sitting){sitting=false;playAct('Idle',.14);sub('كريم قام من على الكرسي.',1800);return;}
 sitting=true; player.position.set(c.x,0,c.z+.05); player.rotation.y=c.ry+Math.PI; joy.x=joy.y=0;
 if(acts.Sit)playAct('Sit',.12);else playAct('Idle',.15);
 sub('كريم قاعد. حرّك عصاية الحركة أو اضغط E عشان تقوم.',3000);
}
makeChair(1.1,4.9,0); makeChair(3.65,4.9,0); makeChair(4.9,6.25,Math.PI/2);
// Poly Haven CC0 furniture for the living room: a real sofa along the east wall,
// a plastic monobloc chair by the tea table, and a water jug on it.
placeModel('assets/props/ph/Sofa_01/Sofa_01_2k.gltf', { size: 2.15, x: 7.35, y: 0, z: 5.0, ry: -Math.PI / 2, solid: .75, name: 'phSofa' });
placeModel('assets/props/ph/WoodenTable_01/WoodenTable_01_2k.gltf', { size: 1.35, x: 7.0, y: 0, z: 2.35, ry: -.1, solid: .8, name: 'phHouseTable' });
placeModel('assets/props/ph/painted_wooden_chair_01/painted_wooden_chair_01_2k.gltf', { size: .95, along: 'y', x: 5.55, y: 0, z: 2.5, ry: -Math.PI / 2 - .1, solid: .3, name: 'phHouseChair' });
placeModel('assets/props/ph/plastic_monobloc_chair_01/plastic_monobloc_chair_01_2k.gltf', { size: .92, along: 'y', x: 4.6, y: 0, z: 2.95, ry: Math.PI * .95, solid: .3, name: 'phPlastic' });
placeModel('assets/props/ph/jug_01/jug_01_2k.gltf', { size: .3, along: 'y', x: .62, y: .40, z: 3.62, name: 'phJug2' });

// Working household refrigerator: hinged door, cold interior light and collectible food.
let fridgeOpen=false,fridgeFoodTaken=false;
const fridge=new THREE.Group();
const fridgeBodyMat=new THREE.MeshStandardMaterial({color:0xb8c0c0,metalness:.42,roughness:.34});
const fridgeInnerMat=new THREE.MeshStandardMaterial({color:0x202c30,roughness:.65});
const fridgeBody=new THREE.Group();
const fridgePanel=(w,h,d,x,y,z,mat=fridgeBodyMat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=!isTouch;fridgeBody.add(m);};
fridgePanel(.10,2.05,.98,8.30,1.03,-6.1);fridgePanel(.10,2.05,.98,9.14,1.03,-6.1);
fridgePanel(.92,2.05,.10,8.72,1.03,-6.54);fridgePanel(.92,.10,.88,8.72,.06,-6.1);fridgePanel(.92,.10,.88,8.72,2.0,-6.1);
fridge.add(fridgeBody);
fridgePanel(.72,.045,.74,8.72,.34,-6.1,fridgeInnerMat);
for(const y of [.55,1.05,1.55]){const shelf=new THREE.Mesh(new THREE.BoxGeometry(.68,.035,.72),new THREE.MeshStandardMaterial({color:0x899395,metalness:.6,roughness:.32}));shelf.position.set(8.72,y,-6.1);fridge.add(shelf);}
const fridgePivot=new THREE.Group();fridgePivot.position.set(8.23,0,-6.56);fridge.add(fridgePivot);
const fridgeDoor=new THREE.Mesh(new THREE.BoxGeometry(.10,1.98,.88),fridgeBodyMat);fridgeDoor.position.set(0,1.03,.44);fridgePivot.add(fridgeDoor);
const handle=new THREE.Mesh(new THREE.BoxGeometry(.055,.62,.07),new THREE.MeshStandardMaterial({color:0x687477,metalness:.75,roughness:.25}));handle.position.set(-.07,1.08,.72);fridgePivot.add(handle);
const seal=new THREE.Mesh(new THREE.BoxGeometry(.018,1.82,.025),new THREE.MeshStandardMaterial({color:0x303b3d,roughness:.7}));seal.position.set(.055,1.02,.44);fridgePivot.add(seal);
const foodGroup=new THREE.Group();
const foodMat=new THREE.MeshStandardMaterial({color:0xc47a37,roughness:.8}),greenFood=new THREE.MeshStandardMaterial({color:0x5f873d,roughness:.9});
for(let i=0;i<3;i++){const fruit=new THREE.Mesh(new THREE.SphereGeometry(.12,10,8),i===1?greenFood:foodMat);fruit.position.set(8.55+i*.16,.72,-6.13);foodGroup.add(fruit);}
const juice=new THREE.Mesh(new THREE.CylinderGeometry(.075,.08,.25,10),new THREE.MeshStandardMaterial({color:0xb6d7dc,transparent:true,opacity:.82,roughness:.2}));juice.position.set(8.83,1.3,-6.12);foodGroup.add(juice);
foodGroup.visible=false;fridge.add(foodGroup);scene.add(fridge);
walls.push({minX:8.22,maxX:9.22,minZ:-6.62,maxZ:-5.58,id:'refrigerator',lvl:0});
const fridgeLight=new THREE.PointLight(0xb8e8ff,0,3,1.8);fridgeLight.position.set(8.15,1.4,-6.1);scene.add(fridgeLight);
thing(7.35,-6.1,'افتح التلاجة',()=>{
 if(!fridgeOpen){fridgeOpen=true;fridgePivot.rotation.y=-1.45;foodGroup.visible=!fridgeFoodTaken;fridgeLight.intensity=5;creak();sub('التلاجة اتفتحت... خد اللي محتاجه.',2600);return;}
 if(!fridgeFoodTaken){panel('<h3>أكل في التلاجة</h3>في فاكهة وعصير. تاخد وجبة؟',[['خد الأكل',()=>{fridgeFoodTaken=true;foodGroup.visible=false;S.hunger=Math.min(100,(S.hunger||0)+58);S.energy=Math.min(100,(S.energy||0)+14);hudRPG();closePanel();sfxPickup();sub('كريم خد وجبة من التلاجة. الجوع والطاقة اتحسنوا.',3200);}],['سيبها',closePanel]]);}
 else{sub('التلاجة فاضية من الأكل اللي كان فيها.',2200);}
},fridge,()=>S.ch===1,0);
// Removed the floating placeholder meal; food is now collected from the working refrigerator.


// ================= CHAPTER 2: the silent village =================
const villageLights = []; let campfire = null; let villageBuilt = false, shadowFig = null, guardNPC = null, guardDoor = null, adventurerNPC = null, advAct = null;
const lanterns = [];
function ruin(cx, cz, w, d, model) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const boxes = [wall(x0, z0, x1, z0), wall(x0, z0, x0, z1), wall(x1, z0, x1, z1), wall(x0, z1, cx - .8, z1), wall(cx + .8, z1, x1, z1)];
  if (model) {
    // A real house model instead of box walls. The colliders stay (invisible),
    // so the house still blocks the player exactly where the walls used to be.
    for (const b of boxes) if (b && b.mesh) b.mesh.visible = false;
    const hg = new THREE.Group(); hg.position.set(cx, 0, cz); scene.add(hg);
    propModel(model, hg, w * .98, d * .98);
    for (let i = 0; i < 5; i++) {
      const rubble = new THREE.Mesh(new THREE.DodecahedronGeometry(.18 + Math.random() * .2, 0), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x88765c : 0xc1a77d, roughness: 1 }));
      rubble.position.set(cx + (Math.random() - .5) * w, .16 + Math.random() * .12, cz + (Math.random() - .5) * d);
      rubble.rotation.set(Math.random(), Math.random(), Math.random()); rubble.castShadow = !isTouch; scene.add(rubble);
    }
    return;
  }
  // Partial roofs and deep stone reveals make each ruin read as a real house shell.
  const stone = new THREE.MeshStandardMaterial({color:0x88765c,roughness:1,bumpMap:wallTex,bumpScale:1.1});
  const pale = new THREE.MeshStandardMaterial({color:0xc1a77d,roughness:1});
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w*.58,.22,d*.42),stone);
  slab.position.set(cx-w*.18,2.92,cz-d*.18); slab.rotation.z=(Math.random()-.5)*.035; slab.castShadow=!isTouch; slab.receiveShadow=!isTouch; scene.add(slab);
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.9,.24,.42),pale); lintel.position.set(cx,2.55,z1); lintel.castShadow=!isTouch; scene.add(lintel);
  for(const x of [x0+.22,x1-.22]){
    const pier=new THREE.Mesh(new THREE.BoxGeometry(.42,2.8,.48),stone); pier.position.set(x,1.4,z1); pier.castShadow=!isTouch; scene.add(pier);
    for(let y=.35;y<2.7;y+=.58){const course=new THREE.Mesh(new THREE.BoxGeometry(.48,.07,.53),pale);course.position.set(x,y,z1+.02);scene.add(course);}
  }
  // Broken plaster, exposed masonry and debris at the foot of the walls.
  for(let i=0;i<8;i++){
    const rubble=new THREE.Mesh(new THREE.DodecahedronGeometry(.18+Math.random()*.2,0),i%2?stone:pale);
    rubble.position.set(cx+(Math.random()-.5)*w*.9,.16+Math.random()*.12,cz+(Math.random()-.5)*d*.9);
    rubble.rotation.set(Math.random(),Math.random(),Math.random()); rubble.castShadow=!isTouch; scene.add(rubble);
  }
}
function shadowTick(dt) {
  if (!shadowFig || S.ch !== 2) return;
  const d = Math.hypot(player.position.x - shadowFig.position.x, player.position.z - shadowFig.position.z);
  const phase=performance.now()*.0017; shadowFig.position.y=.08+Math.sin(phase*1.4)*.13; shadowFig.rotation.y+=dt*.06; shadowFig.children.forEach((c,i) => { if (c.userData.eye) c.material.emissiveIntensity = 1.5 + Math.sin(performance.now() * .01) * .8; else if(i===0){c.rotation.z=Math.sin(phase)*.035;c.scale.y=1+Math.sin(phase*2)*.025;} else if(i===1)c.rotation.x=Math.sin(phase*1.2)*.08; });
  if (shadowFig.visible && d < 13) { shadowFig.visible = false; sfxHeartbeat(); setTimeout(sfxHeartbeat, 700); sub('...في حاجة كانت واقفة هناك. اختفت.', 4000); }
}
function buildVillage() {
  if (villageBuilt) return; villageBuilt = true;
  placeModel('assets/props/red-sandstone-arch.glb', { size: 4.4, along: 'y', x: 39.6, y: 0, z: 26, ry: Math.PI / 2, name: 'vArch' });
  walls.push({ minX: 38.2, maxX: 41.0, minZ: 21.6, maxZ: 23.5, id: 'archL', lvl: 0 });
  walls.push({ minX: 38.2, maxX: 41.0, minZ: 28.5, maxZ: 30.4, id: 'archR', lvl: 0 });
  placeModel('assets/props/fallen-doric-column.glb', { size: 4.6, x: 44.5, y: 0, z: 33.4, ry: .9, name: 'vCol1' });
  placeModel('assets/props/unfinished-column-drum.glb', { size: 1.5, x: 52.4, y: 0, z: 35.8, ry: .4, name: 'vDrum1' });
  placeModel('assets/props/weathered-doric-column.glb', { size: 4.4, along: 'y', x: 69.6, y: 0, z: 26.4, ry: .5, name: 'vCol2' });
  ruin(46, 20, 6, 5, 'adobe-house'); ruin(74, 20, 6, 5, 'village-house'); ruin(46, 42, 7, 5, 'adobe-house');
  // Poly Haven street furniture (CC0): a lamp every few metres down the street,
  // so the walk from the arch to the guard's house is lit by real fixtures.
  for (const [lx, lz, lr] of [[44, 29.8, .3], [53, 22.2, -.25], [62, 30.4, .12], [70.4, 23.4, -.1]]) {
    placeModel('assets/props/ph/street_lamp_01/street_lamp_01_2k.gltf', { size: 4.3, along: 'y', x: lx, y: 0, z: lz, ry: lr, solid: .35, name: 'phLamp' + lx });
    const pl = new THREE.PointLight(0xffb066, isTouch ? 1.5 : 2.4, 17, 1.7); pl.position.set(lx, 3.7, lz); scene.add(pl);
  }
  placeModel('assets/props/ph/large_iron_gate/large_iron_gate_2k.gltf', { size: 3.2, along: 'y', x: 78.8, y: 0, z: 26, ry: -Math.PI / 2, name: 'phGate' });
  placeModel('assets/props/ph/brass_diya_lantern/brass_diya_lantern_2k.gltf', { size: .55, x: 69.6, y: 2.5, z: 45.9, name: 'phLantern' });
  placeModel('assets/props/ph/jug_01/jug_01_2k.gltf', { size: .62, along: 'y', x: 75.3, y: 0, z: 45.4, name: 'phJug' });
  // the guard's house: built the same way as the street houses instead of a dropped-in box
  {
    const hb = [wall(68, 41, 76, 41), wall(68, 41, 68, 47), wall(76, 41, 76, 47), wall(68, 47, 71.2, 47), wall(72.8, 47, 76, 47)];
    for (const b of hb) if (b && b.mesh) b.mesh.visible = false;
    const gPl = new THREE.MeshStandardMaterial({ map: plasterTex, bumpMap: plasterTex, bumpScale: .09, roughness: .98, color: 0xefe2c8 });
    const gSt = new THREE.MeshStandardMaterial({ color: 0x9d8b6b, roughness: 1, bumpMap: wallTex, bumpScale: .6 });
    const gWd = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xa87d4a, roughness: .85 });
    const gDk = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 });
    const gGl = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: .5, emissive: 0xffa855, emissiveIntensity: .8 });
    const gb = (m, x, y, z, w2, h2, d2) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !isTouch; scene.add(o); return o; };
    const cx = 72, cz = 44, w = 8, d = 6, h = 3.5, t = .34, zf = 47;
    placeModel('assets/props/ph/WoodenTable_01/WoodenTable_01_2k.gltf', { size: 1.5, x: 72.4, y: 0, z: 43.6, ry: .2, solid: .8, name: 'phTable' });
    placeModel('assets/props/ph/painted_wooden_chair_01/painted_wooden_chair_01_2k.gltf', { size: .95, along: 'y', x: 72.6, y: 0, z: 45.4, ry: Math.PI + .15, solid: .3, name: 'phPChair' });
    gb(gPl, cx, h / 2, 41.17, w, h, t);
    gb(gPl, 68.17, h / 2, cz, t, h, d);
    gb(gPl, 75.83, h / 2, cz, t, h, d);
    gb(gPl, 69.6, h / 2, 46.83, 3.2, h, t);
    gb(gPl, 74.4, h / 2, 46.83, 3.2, h, t);
    gb(gPl, cx, h - .45, 46.83, 1.6, .9, t);
    gb(gSt, cx, h + .11, cz, w + .5, .22, d + .5);
    gb(gSt, cx, h + .48, 47.18, w + .5, .5, .3);
    gb(gSt, cx, h + .48, 40.82, w + .5, .5, .3);
    gb(gSt, 67.82, h + .48, cz, .3, .5, d + .5);
    gb(gSt, 76.18, h + .48, cz, .3, .5, d + .5);
    gb(gSt, cx, .28, cz, w + .28, .56, d + .28);
    gb(gDk, cx, 1.05, 46.5, 1.5, 2.1, .08);
    for (const wx of [69.5, 74.5]) {
      gb(gDk, wx, 1.75, 47.02, 1.3, 1.05, .1);
      gb(gGl, wx, 1.75, 47.06, 1.12, .88, .06);
      for (const sx of [-1, 1]) gb(gWd, wx + sx * .62, 1.75, 47.1, .5, 1.15, .1);
      gb(gWd, wx, 1.75, 47.1, .1, .95, .1);
      gb(gWd, wx, 1.75, 47.1, 1.2, .1, .1);
      gb(gSt, wx, 1.16, 47.16, 1.7, .12, .3);
    }
    for (const [wx2, s2] of [[68.02, -1], [75.98, 1]]) {
      gb(gDk, wx2, 1.8, 44, .1, .95, 1.15);
      gb(gGl, wx2 + s2 * .02, 1.8, 44, .06, .8, 1.0);
      for (const sz2 of [-1, 1]) gb(gWd, wx2 + s2 * .05, 1.8, 44 + sz2 * .58, .1, 1.05, .42);
      gb(gWd, wx2 + s2 * .05, 1.8, 44, .1, .85, .1);
      gb(gWd, wx2 + s2 * .05, 1.8, 44, .1, .1, 1.1);
      gb(gSt, wx2 + s2 * .1, 1.26, 44, .24, .12, 1.6);
    }
    gb(gSt, cx, .09, 47.3, 1.9, .18, .6);
    gb(gSt, cx, .045, 47.62, 1.6, .09, .34);
    const gStripe = canvasTex(64, 64, (x, w2, h2) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#e8dcc0' : '#b4614a'; x.fillRect(i * 8, 0, 8, h2); } x.fillStyle = 'rgba(0,0,0,.1)'; for (let i = 0; i < 30; i++) x.fillRect(Math.random() * 64, Math.random() * 64, 1, 1); });
    const awn = new THREE.Mesh(new THREE.BoxGeometry(2.5, .07, 1.55), new THREE.MeshStandardMaterial({ map: gStripe, roughness: .9, side: THREE.DoubleSide, color: 0xfff2dd, emissive: 0x3a2a18, emissiveIntensity: .5 }));
    awn.position.set(cx, 3.02, 47.7); awn.rotation.x = -.2; awn.castShadow = !isTouch; scene.add(awn);
    const val = new THREE.Mesh(new THREE.BoxGeometry(2.5, .3, .05), new THREE.MeshStandardMaterial({ map: gStripe, roughness: .9, side: THREE.DoubleSide, color: 0xfff2dd }));
    val.position.set(cx, 2.82, 48.36); val.rotation.x = -.06; val.castShadow = !isTouch; scene.add(val);
    for (const bx of [cx - 1.1, cx + 1.1]) { const br = gb(gWd, bx, 2.78, 47.95, .09, .09, 1.15); br.rotation.x = .34; }
    for (const px2 of [cx - 1.15, cx + 1.15]) gb(gWd, px2, 1.5, 48.2, .08, 3.0, .08);
    gb(gSt, cx + 2.7, .2, 47.55, 1.9, .4, .8);
    const lg3 = new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffcf8a, emissive: 0xffa040, emissiveIntensity: 1.1 }));
    lg3.position.set(cx - 1.05, 2.35, 47.1); scene.add(lg3);
    const gl = new THREE.PointLight(0xffa040, 3, 7, 2); gl.position.set(cx - 1.05, 2.3, 47.6); scene.add(gl);
  }
  // well
  // The village well: the tevy well GLB comes out degenerate under meshopt, so the
  // built well stays until a usable model replaces it. It is never missing.
  const wellPh = new THREE.Group(); wellPh.position.set(60, 0, 31);
  { const stoneMat = new THREE.MeshStandardMaterial({ map: wallTex, bumpMap: wallTex, bumpScale: 1.4, color: 0xa89678, roughness: 1 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.26, 1.05, 22), stoneMat); shaft.position.y = .52; shaft.castShadow = !isTouch; wellPh.add(shaft);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.12, .1, 8, 22), stoneMat); rim.rotation.x = Math.PI / 2; rim.position.y = 1.04; rim.castShadow = !isTouch; wellPh.add(rim);
    const holeM = new THREE.Mesh(new THREE.CircleGeometry(.98, 20), new THREE.MeshBasicMaterial({ color: 0x05070a })); holeM.rotation.x = -Math.PI / 2; holeM.position.y = 1.0; wellPh.add(holeM);
    // stone courses so the ring does not read as a plain drum
    for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.TorusGeometry(1.16 - i * .015, .045, 6, 22), stoneMat); c.rotation.x = Math.PI / 2; c.position.y = .18 + i * .24; wellPh.add(c); }
    // timber frame, cross beam, rope and bucket
    const postMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .85, color: 0x8a6a45 });
    for (const sx of [-1.02, 1.02]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(.085, .1, 2.3, 10), postMat); post.position.set(sx, 1.15, 0); post.castShadow = !isTouch; wellPh.add(post); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.075, .075, 2.34, 10), postMat); beam.rotation.z = Math.PI / 2; beam.position.y = 2.26; beam.castShadow = !isTouch; wellPh.add(beam);
    // a small pitched timber roof over the well so it reads as a built well, not a bare frame
    for (const sgn of [-1, 1]) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(2.7, .06, .78), postMat);
      plank.position.set(0, 2.62, sgn * .34); plank.rotation.x = sgn * .42; plank.castShadow = !isTouch; wellPh.add(plank);
    }
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.78, 8), postMat); ridge.rotation.z = Math.PI / 2; ridge.position.set(0, 2.83, 0); ridge.castShadow = !isTouch; wellPh.add(ridge);
    for (const sx of [-1.05, 1.05]) { const rafter = new THREE.Mesh(new THREE.BoxGeometry(.07, .07, 1.55), postMat); rafter.position.set(sx, 2.62, 0); rafter.castShadow = !isTouch; wellPh.add(rafter); }
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(.022, .022, 1.0, 6), new THREE.MeshStandardMaterial({ color: 0x6b5a3c, roughness: 1 })); rope.position.set(0, 1.75, 0); wellPh.add(rope);
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(.17, .13, .24, 12, 1, true), new THREE.MeshStandardMaterial({ map: woodTex, roughness: .9, side: THREE.DoubleSide })); bucket.position.set(0, 1.16, 0); bucket.castShadow = !isTouch; wellPh.add(bucket);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.1, .012, 5, 12), new THREE.MeshStandardMaterial({ color: 0x4a4238, metalness: .6, roughness: .5 })); handle.position.set(0, 1.31, 0); wellPh.add(handle);
    blobShadow(wellPh, 1.7, 1.7, .55); scene.add(wellPh); }
  walls.push({ minX: 58.8, maxX: 61.2, minZ: 29.8, maxZ: 32.2, id: 'well', lvl: 0 });
  thing(60, 33, 'انزل البير', () => { if (S.lant < 3) { sub('البير ضلمة وجواه صوت بعيد. لازم القرية تنور الأول.', 3500); sfxWrong(); return; } enterCatacombs(); }, null, () => S.ch === 2);
  // lanterns E, S, W
  [['الشرق', 66, 31], ['الجنوب', 60, 37], ['الغرب', 54, 31]].forEach(([nm, x, z], i) => {
    placeModel('assets/props/tall-hexagonal-stone-lantern.glb', { size: 2.0, along: 'y', x, y: 0, z, name: 'vLantern' + i });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.15, 12, 10), new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffaa44, emissiveIntensity: 0 }));
    bulb.position.set(x, 1.62, z); scene.add(bulb);
    { const lb = new THREE.Group(); lb.position.set(x, 0, z); scene.add(lb); blobShadow(lb, .75, .75, .5); }
    const l = new THREE.PointLight(0xffaa55, 0, 14, 1.6); l.position.set(x, 1.8, z); scene.add(l); lanterns.push({ bulb, l }); villageLights.push(l);
    thing(x, z, 'نوّر فانوس ' + nm, () => {
      if (S.lant === i) { S.lant++; bulb.material.emissiveIntensity = 3; l.intensity = 14; sfxPickup(); noiseBurst(.3, 800, 1, .1); if (S.lant === 3) { S.guardOpen = true; sub('كل الفوانيس منورة. سمعت صوت قفل بيتفتح ناحية مبنى الحارس.', 6000); thump(60, .5, .8); } else sub('الفانوس نور.', 2500); }
      else if (S.lant < 3 && !(bulb.material.emissiveIntensity > 0)) { S.lant = 0; lanterns.forEach(o => { o.bulb.material.emissiveIntensity = 0; o.l.intensity = 0; }); sfxWrong(); sub('الترتيب غلط. الفوانيس انطفت كلها.', 4000); }
      objective();
    }, null, () => !(bulb.material.emissiveIntensity > 0 && S.lant > i));
  });
  // Second and third stalls so the village reads as a market row, not one table.
  { const st2 = new THREE.Group(); st2.position.set(69.2, 0, 33.4); st2.rotation.y = .85; scene.add(st2); propModel('pottery-stall', st2, 2.2, 1.5);
    walls.push({ minX: 68.2, maxX: 70.2, minZ: 32.7, maxZ: 34.1, id: 'stall2', lvl: 0 });
    for (const a of [[70.9, 34.6, .9], [67.6, 32.0, -.3]]) {
      const j = new THREE.Group(); j.position.set(a[0], 0, a[1]); j.rotation.y = a[2]; scene.add(j); propModel('standing-amphora', j, .52, .52);
    }
    const b1 = new THREE.Group(); b1.position.set(70.4, 0, 31.9); scene.add(b1); propModel('wooden-barrel', b1, .62, .62);
  }
  { const st3 = new THREE.Group(); st3.position.set(56.4, 0, 32.2); st3.rotation.y = -1.1; scene.add(st3); propModel('pottery-stall', st3, 1.9, 1.35);
    walls.push({ minX: 55.5, maxX: 57.3, minZ: 31.6, maxZ: 32.9, id: 'stall3', lvl: 0 });
    const c1 = new THREE.Group(); c1.position.set(55.2, 0, 33.9); c1.rotation.y = .4; scene.add(c1); propModel('wooden-crate', c1, .6, .6);
    const c2 = new THREE.Group(); c2.position.set(56.1, 0, 34.2); c2.rotation.y = -.25; scene.add(c2); propModel('wooden-crate', c2, .5, .5);
    const b2 = new THREE.Group(); b2.position.set(54.6, 0, 31.4); scene.add(b2); propModel('wooden-barrel', b2, .58, .58);
  }
  // A village campfire in the open ground by the well: logs, stones, a hanging pot
  // and a flickering light, so the middle of the market has a warm focal point.
  { const cf = new THREE.Group(); cf.position.set(60, 0, 35.4); scene.add(cf);
    const ash = new THREE.Mesh(new THREE.CircleGeometry(.62, 18), new THREE.MeshStandardMaterial({ color: 0x1c1611, roughness: 1 })); ash.rotation.x = -Math.PI / 2; ash.position.y = .015; cf.add(ash);
    const stoneG = new THREE.DodecahedronGeometry(.17, 0), stoneM = new THREE.MeshStandardMaterial({ color: 0x8b8378, roughness: 1 });
    for (let i = 0; i < 9; i++) { const st = new THREE.Mesh(stoneG, stoneM); const a = i / 9 * Math.PI * 2; st.position.set(Math.cos(a) * .66, .1, Math.sin(a) * .66); st.rotation.set(Math.random(), Math.random(), Math.random()); st.castShadow = !isTouch; cf.add(st); }
    const logM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6a4a2c, roughness: .95 });
    for (let i = 0; i < 4; i++) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(.07, .085, .95, 8), logM); lg.rotation.set(Math.PI / 2, i * Math.PI / 4, 0); lg.position.set(Math.cos(i * Math.PI / 4) * .12, .13 + i * .04, Math.sin(i * Math.PI / 4) * .12); lg.castShadow = !isTouch; cf.add(lg); }
    const flameTex = canvasTex(64, 64, (x, w, h) => {
      const gr = x.createRadialGradient(w / 2, h * .58, 1, w / 2, h * .58, w / 2);
      gr.addColorStop(0, 'rgba(255,246,214,1)'); gr.addColorStop(.32, 'rgba(255,176,60,.95)');
      gr.addColorStop(.62, 'rgba(240,104,20,.55)'); gr.addColorStop(1, 'rgba(180,40,0,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    });
    const flames = [];
    for (const [fx, fz, sc, op] of [[0, 0, 1.5, .95], [.16, .1, 1.05, .8], [-.15, -.09, 1.15, .8], [.05, -.17, .8, .7], [-.06, .18, .7, .65]]) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, fog: false }));
      sp.position.set(fx, sc * .42 + .1, fz); sp.scale.set(sc * .62, sc, 1); sp.userData.baseOp = op; sp.userData.baseSc = sc;
      cf.add(sp); flames.push(sp);
    }
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: .22, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = .03; cf.add(glow);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff9a3c })); ember.position.y = .1; cf.add(ember);
    const cfLight = new THREE.PointLight(0xff8a3a, 9.5, 13, 1.7); cfLight.position.set(60, 1.15, 35.4); scene.add(cfLight); villageLights.push(cfLight);
    // a three legged pot stand over the fire
    const poleM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x5e4227, roughness: .95 });
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const pl = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, 2.05, 6), poleM); pl.position.set(Math.cos(a) * .56, 1.02, Math.sin(a) * .56); pl.rotation.set(Math.sin(a) * .28, 0, -Math.cos(a) * .28); pl.castShadow = !isTouch; cf.add(pl); }
    const pot = new THREE.Mesh(new THREE.SphereGeometry(.21, 14, 10, 0, Math.PI * 2, 0, Math.PI * .62), new THREE.MeshStandardMaterial({ color: 0x4a3a2c, roughness: .85, metalness: .35, side: THREE.DoubleSide })); pot.rotation.x = Math.PI; pot.position.y = 2.06; pot.castShadow = !isTouch; cf.add(pot);
    campfire = { light: cfLight, base: 9.5, flames, ember, tex: flameTex };
    walls.push({ minX: 59.2, maxX: 60.8, minZ: 34.6, maxZ: 36.2, id: 'campfire', lvl: 0 });
  }
  // A rope of small lanterns strung across the market on two poles.
  { const poleM = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6a4a2c, roughness: .95 });
    for (const px of [62.2, 67.8]) {
      const pl = new THREE.Mesh(new THREE.CylinderGeometry(.055, .07, 3.2, 8), poleM); pl.position.set(px, 1.6, 32.4); pl.castShadow = !isTouch; scene.add(pl);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(.08, 8, 6), poleM); cap.position.set(px, 3.22, 32.4); scene.add(cap);
    }
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(62.2, 3.16, 32.4), new THREE.Vector3(65, 2.86, 32.4), new THREE.Vector3(67.8, 3.16, 32.4)]);
    const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, .018, 6, false), new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 1 })); scene.add(rope);
    const bulbM = new THREE.MeshStandardMaterial({ color: 0x554433, emissive: 0xffb060, emissiveIntensity: 2.6, roughness: .6 });
    for (let i = 1; i <= 6; i++) {
      const pt = curve.getPoint(i / 7);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(.085, 10, 8), bulbM); bulb.position.set(pt.x, pt.y - .16, pt.z); scene.add(bulb);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, .06, 8), poleM); cap.position.set(pt.x, pt.y - .07, pt.z); scene.add(cap);
      const hang = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .1, 4), new THREE.MeshStandardMaterial({ color: 0x3a2e1e, roughness: 1 })); hang.position.set(pt.x, pt.y - .09, pt.z); scene.add(hang);
    }
    const strLight = new THREE.PointLight(0xffb060, 3.4, 10, 1.8); strLight.position.set(65, 2.7, 32.4); scene.add(strLight); villageLights.push(strLight);
  }
  // Village furniture: a hand cart, a banner on a pole, a stack of jars and sacks.
  {
    const cw = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x8a6338, roughness: .92 });
    const cw2 = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6f4d28, roughness: .92 });
    const cart = new THREE.Group(); cart.position.set(55.6, 0, 34.4); cart.rotation.y = .7; scene.add(cart);
    for (let i = 0; i < 4; i++) { const plank = new THREE.Mesh(new THREE.BoxGeometry(1.9, .06, .3), i % 2 ? cw2 : cw); plank.position.set(0, .62, -.45 + i * .3); plank.castShadow = plank.receiveShadow = !isTouch; cart.add(plank); }
    for (const a2 of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(1.94, .26, .07), cw); side.position.set(0, .78, a2 * .5); side.castShadow = !isTouch; cart.add(side); }
    for (const a2 of [-1, 1]) {
      const wheel = new THREE.Group(); wheel.position.set(a2 * .72, .42, 0); cart.add(wheel);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(.42, .05, 8, 18), cw2); rim.castShadow = !isTouch; wheel.add(rim);
      for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(.055, .8, .05), cw); sp.rotation.z = i * Math.PI / 6; wheel.add(sp); }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .14, 10), cw2); hub.rotation.x = Math.PI / 2; wheel.add(hub);
      wheel.rotation.y = Math.PI / 2;
    }
    for (const a2 of [-1, 1]) { const hnd = new THREE.Mesh(new THREE.CylinderGeometry(.045, .05, 1.0, 8), cw); hnd.position.set(a2 * .38, .78, 1.18); hnd.rotation.x = -.5; hnd.castShadow = !isTouch; cart.add(hnd); }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, 1.6, 8), cw2); axle.rotation.z = Math.PI / 2; axle.position.set(0, .42, 0); cart.add(axle);
    cart.traverse(o => { if (o.isMesh) o.castShadow = true; });
    blobShadow(cart, 1.35, 1.0, .5);
    walls.push({ minX: 54.6, maxX: 56.6, minZ: 33.4, maxZ: 35.4, id: 'cart', lvl: 0 });
  }
  {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, 3.1, 8), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4c30, roughness: .95 }));
    pole.position.set(52.2, 1.55, 31.6); pole.castShadow = !isTouch; scene.add(pole);
    const bannerTex = canvasTex(128, 192, (x, w, h) => {
      x.fillStyle = '#8a2a24'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#e8d6b0'; x.fillRect(10, 10, w - 20, h - 20);
      x.fillStyle = '#2b3f5c'; x.fillRect(18, 18, w - 36, h - 36);
      x.fillStyle = '#c58b3a'; x.beginPath(); x.moveTo(w / 2, 40); x.lineTo(w - 34, h / 2); x.lineTo(w / 2, h - 40); x.lineTo(34, h / 2); x.closePath(); x.fill();
      noise(x, w, h, 900, .12);
    });
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(.62, .95), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 1, side: THREE.DoubleSide }));
    ban.position.set(52.2, 2.35, 31.24); scene.add(ban);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .8, 6), new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4c30, roughness: .95 }));
    arm.rotation.z = Math.PI / 2; arm.position.set(52.2, 2.86, 31.24); scene.add(arm);
    walls.push({ minX: 52.0, maxX: 52.4, minZ: 31.4, maxZ: 31.8, id: 'banner', lvl: 0 });
  }
  {
    // stack of amphora jars beside the well
    const jarM = new THREE.MeshStandardMaterial({ color: 0x9b6a42, roughness: .85 });
    [[58.2, 34.6, 1.0], [58.9, 34.9, .8], [58.5, 34.2, .75]].forEach(([x, z, sc]) => {
      const jr = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [.14, .01], [.26, .12], [.3, .34], [.24, .56], [.12, .66], [.11, .72], [.15, .74]].map(q => new THREE.Vector2(q[0], q[1])), 14), jarM);
      jr.position.set(x, 0, z); jr.scale.setScalar(sc); jr.castShadow = !isTouch; scene.add(jr);
    });
  }
  {
    // grain sacks stacked by the market
    const sm2 = new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 1 });
    [[66.4, 31.6, .42], [67.0, 31.9, .38], [66.7, 31.4, .34]].forEach(([x, z, sc], i) => {
      const sk = new THREE.Mesh(new THREE.SphereGeometry(.36, 12, 10), sm2); sk.scale.set(1, .62, .8); sk.position.set(x, .22 + i * .34, z); sk.castShadow = !isTouch; scene.add(sk);
    });
  }
  buildDealer();
  buildCrow();
  // Real CC0 market props instead of flat boxes: a pottery stall by the well,
  // two standing jars and a coal brazier that actually lights the ground.
  { const st = new THREE.Group(); st.position.set(64.6, 0, 34.6); st.rotation.y = -.5; scene.add(st); propModel('pottery-stall', st, 2.4, 1.6);
    walls.push({ minX: 63.4, maxX: 65.8, minZ: 33.9, maxZ: 35.3, id: 'stall', lvl: 0 });
    for (const a of [[62.9, 33.3, .4], [66.3, 33.1, -.7]]) {
      const j = new THREE.Group(); j.position.set(a[0], 0, a[1]); j.rotation.y = a[2]; scene.add(j); propModel('standing-amphora', j, .58, .58);
      walls.push({ minX: a[0] - .3, maxX: a[0] + .3, minZ: a[1] - .3, maxZ: a[1] + .3, id: 'jar', lvl: 0 });
    }
    const br = new THREE.Group(); br.position.set(57.6, 0, 34.4); scene.add(br); propModel('iron-coal-brazier', br, .85, .85);
    const bl = new THREE.PointLight(0xff9a45, 2.8, 8.5, 1.8); bl.position.set(57.6, 1.15, 34.4); scene.add(bl); villageLights.push(bl);
  }
  // Route marker: after the catacombs the road east leads up to the plateau, so
  // the story never dead-ends in the village with chapters 5-8 unreachable.
  { placeModel('assets/props/short-stone-lantern-on-rock.glb', { size: 1.7, along: 'y', x: 77, y: 0, z: 30, ry: -.22, name: 'routeLantern' });
    const sl = new THREE.PointLight(0xffc078, 4.2, 9, 1.8); sl.position.set(77, 1.55, 30); scene.add(sl); villageLights.push(sl);
    walls.push({ minX: 76.62, maxX: 77.38, minZ: 29.75, maxZ: 30.25, id: 'stele', lvl: 0 });
    thing(77, 31.4, 'خد طريق الهضبة', () => { startChapter5(); }, null, () => S.ch === 2 && S.catdone, 0);
  }
  // village NPC: the realistic human (Tevy Casual Walker, CC0) walks the boy's
  // old path and carries the same dialogue.
  loader.load('assets/char/casual_walker_lod1.glb', gltf => {
    const m = gltf.scene;
    m.traverse(o => { if (!o.isMesh) return; o.castShadow = !isTouch; o.frustumCulled = false; });
    captureRest(m);
    const g = new THREE.Group(); g.add(m); g.position.copy(ADV_A); scene.add(g); adventurerNPC = g;
    groundChild(g, m, 1.72);
    m.position.y -= .035;
    m.traverse(o => { if (o.isMesh) o.castShadow = true; });
    blobShadow(g, .5, .5, .55);
    { const arms = []; m.traverse(o => { if (o.isBone && /upper_?arm|upperarm/i.test(o.name)) arms.push({ b: o, x: o.rotation.x, z: o.rotation.z, s: /_?[LR]$|left|right/i.test(o.name) && /left|_l$|_L$/i.test(o.name) ? -1 : 1 }); }); window.__boyArms = arms.length ? arms : null; }
    const mx = new THREE.AnimationMixer(m); extraMixers.push(mx);
    const attachWalk = () => {
      if (!kkLib) { setTimeout(attachWalk, 500); return; }
      const c = (kkLib.animations || []).find(x => /^Walking_A$/.test(x.name)); if (!c) return;
      const rt = retargetHumanoid(c, kkLib.scene, m); if (!rt) return;
      advAct = mx.clipAction(rt); advAct.play(); advAct.timeScale = .95;
    };
    attachWalk();
    const glow = new THREE.PointLight(0xffb066, 3.2, 9, 1.8); glow.position.set(0, 1.25, 0); g.add(glow);
  }, undefined, e => console.warn('village npc failed', e));
  // obelisk landmark: model provided by the owner (credit in credits.html), textures downscaled for mobile
  obeliskReady = false;
  loader.load('assets/props/obelisk.glb', gltf => {
    const m = gltf.scene;
    m.traverse(o => { if (!o.isMesh) return; o.castShadow = !isTouch; o.frustumCulled = false;
      if (o.material) { o.material.metalness = .08; o.material.roughness = .92; o.material.metalnessMap = null; o.material.envMapIntensity = .4; o.material.emissive = new THREE.Color(0x3a2415); o.material.emissiveIntensity = 1.15; o.material.needsUpdate = true; } });
    m.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const g = new THREE.Group(); g.add(m); g.position.set(66, .34, 24); g.rotation.y = .42; scene.add(g);
    blobShadow(g, 2.4, 2.4, .55);
    groundChild(g, m, 9);
    const ol = new THREE.PointLight(0xffbb66, 16, 22, 1.8); ol.position.set(1.9, 1.5, 1.9); g.add(ol);
    const otop = new THREE.PointLight(0xffd08a, 18, 24, 1.8); otop.position.set(1.5, 6.2, 2.2); g.add(otop);
    walls.push({ minX: 64.85, maxX: 67.15, minZ: 22.85, maxZ: 25.15, id: 'obelisk', lvl: 0 });
    obeliskReady = true;
  }, undefined, e => { obeliskReady = true; console.warn('obelisk failed', e); });
  // Stepped stone base under the obelisk and a moonlit pool around it, so the
  // landmark reads as built into the square instead of dropped on the sand.
  { const stM = new THREE.MeshStandardMaterial({ map: wallTex, color: 0x9c8a6c, roughness: 1 });
    [[4.7, .11], [4.0, .11], [3.3, .12]].forEach(([w, h], i) => {
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), stM);
      s2.position.set(66, i === 0 ? h / 2 : (i === 1 ? .11 + h / 2 : .22 + h / 2), 24);
      s2.receiveShadow = true; s2.castShadow = !isTouch; scene.add(s2);
    });
    // two warm uplights outside the shaft so the stone reads at night instead of
    // standing there as a black silhouette
    for (const [ux, uz] of [[63.9, 25.9], [68.1, 25.9]]) {
      const ul = new THREE.PointLight(0xffb066, 14, 16, 1.7); ul.position.set(ux, .75, uz); scene.add(ul); villageLights.push(ul);
      const bt = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffcf90 })); bt.position.set(ux, .22, uz); scene.add(bt);
    }
  }
  // Ground light pools: cheap additive decals give the night market depth without
  // adding point lights the phone cannot afford.
  function glowPool(x, z, r, col, op) {
    const tx = canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.42, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    const mm = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: tx, color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
    mm.rotation.x = -Math.PI / 2; mm.position.set(x, .035, z); mm.renderOrder = 1; scene.add(mm); return mm;
  }
  glowPool(60, 35.4, 5.2, 0xff8a3a, .5);
  glowPool(66, 24, 7.0, 0xffbb66, .3);
  [[66, 31], [60, 37], [54, 31]].forEach(([x, z]) => glowPool(x, z, 3.0, 0xffaa55, .3));
  glowPool(77, 30, 2.4, 0xffc078, .3);
  glowPool(57.6, 34.4, 2.2, 0xff9a45, .26);
  // two more lanterns light the west approach from the arch, unlit point lights
  // only, so the path has depth without costing the phone a light
  [[48.6, 26.8], [57.4, 25.4]].forEach(([x, z], i) => {
    placeModel('assets/props/tall-hexagonal-stone-lantern.glb', { size: 2.0, along: 'y', x, y: 0, z, name: 'vPath' + i });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.14, 12, 10), new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffb060, emissiveIntensity: 2.4 }));
    bulb.position.set(x, 1.62, z); scene.add(bulb);
    glowPool(x, z, 2.4, 0xffaa55, .26);
    walls.push({ minX: x - .34, maxX: x + .34, minZ: z - .34, maxZ: z + .34, id: 'pathlantern', lvl: 0 });
  });
  // The matron: the owner's CC-BY horror figure standing at the edge of the
  // market, so walking east past her brings the obelisk into view.
  { loader.load('assets/props/matron.glb', gltf => {
      const m = gltf.scene;
      m.traverse(o => { if (!o.isMesh) return; o.castShadow = !isTouch; o.receiveShadow = !isTouch; o.frustumCulled = false; if (o.material) { o.material.envMapIntensity = .5; } });
      m.updateMatrixWorld(true);
      let bb = new THREE.Box3().setFromObject(m), sz = bb.getSize(new THREE.Vector3());
      if (sz.z > sz.y * 1.4) { m.rotation.x = -Math.PI / 2; m.updateMatrixWorld(true); bb = new THREE.Box3().setFromObject(m); sz = bb.getSize(new THREE.Vector3()); }
      const sc = 2.1 / Math.max(sz.x, sz.y, sz.z); m.scale.setScalar(sc); m.updateMatrixWorld(true);
      bb = new THREE.Box3().setFromObject(m); const cc = bb.getCenter(new THREE.Vector3());
      m.position.set(-cc.x, -bb.min.y, -cc.z);
      m.traverse(o => { if (o.isMesh) o.castShadow = true; });
      const g = new THREE.Group(); g.add(m); g.position.set(63.4, 0, 28.4); g.rotation.y = -Math.PI / 2 - .25; scene.add(g);
      blobShadow(g, .58, .58, .6);
      window.__matron = { g, m, base: g.rotation.y, lvl: 0 };
      walls.push({ minX: 62.95, maxX: 63.85, minZ: 27.95, maxZ: 28.85, id: 'matron', lvl: 0 });
      const ml = new THREE.PointLight(0x9fc6ff, 2.6, 7.5, 1.9); ml.position.set(63.4, 1.7, 28.4); scene.add(ml); villageLights.push(ml);
      glowPool(63.4, 28.4, 2.6, 0x9fc6ff, .22);
    }, undefined, e => console.warn('matron failed', e));
  }
  advThing = { x: ADV_A.x, z: ADV_A.z, label: 'كلّم الغلام', fn: talkAdventurer, cond: () => S.ch === 2 && !S.advTalked, lvl: 0 };
  things.push(advThing);
  // diaries
  const dm = new THREE.MeshStandardMaterial({ color: 0x5a1a14, emissive: 0x220806 });
  [[46, 23.4, 'd1', 'الدفتر الأول', '«الحارس سابلنا ورقة قبل ما يختفي: النور لازم يمشي مع الشمس. يبدأ من الجهة اللي بتطلع منها...»'], [74, 23.4, 'd2', 'الدفتر التاني', '«...وبعدها الجنوب، وفي الآخر الجهة اللي بتغيب فيها. الحارس مش بيفتح لحد ما القرية تنور. والظل بيخاف من النور.»']].forEach(([x, z, k, ttl, txt]) => {
    const crate = new THREE.Group(); crate.position.set(x, 0, z); scene.add(crate); propModel('wooden-crate', crate, .92, .92); walls.push({ minX: x - .42, maxX: x + .42, minZ: z - .42, maxZ: z + .42, id: 'crate', lvl: 0 });
    const book = new THREE.Mesh(new THREE.BoxGeometry(.3, .05, .22), dm); book.position.set(x, .63, z); scene.add(book);
    thing(x, z + .3, 'اقرأ ' + ttl, () => { S[k] = true; book.visible = false; objective(); sfxPickup(); panel('<h3>' + ttl + '</h3>' + txt, [['تمام', closePanel]]); }, null, () => !S[k]);
  });
  // house lights (dim, cold)
  [[46, 20], [74, 20], [46, 42]].forEach(([x, z]) => { const l = new THREE.PointLight(0x6688cc, 3, 9, 1.8); l.position.set(x, 2.2, z); scene.add(l); villageLights.push(l); });
  thing(72, 48.7, 'كلّم الحارس', talkGuard, null, () => !!(guardNPC && guardNPC.visible) && S.guardOpen && guardDoor && guardDoor.opening && !S.talked);
  // guard building door
  { const piv = new THREE.Group(); piv.position.set(71.2, 0, 47); scene.add(piv);
    { const dA = new THREE.MeshStandardMaterial({ color: 0x6f4a2b, roughness: .8 }), dB = new THREE.MeshStandardMaterial({ color: 0x5c3c22, roughness: .82 }), ironM = new THREE.MeshStandardMaterial({ color: 0x3a3630, metalness: .7, roughness: .45 });
      const leafG = new THREE.Group(); leafG.position.set(.8, 1.25, 0); piv.add(leafG);
      for (let i = 0; i < 5; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(.3, 2.44, .08), i % 2 ? dB : dA); b.position.set(-.62 + i * .31, 0, 0); b.castShadow = !isTouch; leafG.add(b); }
      for (const y of [.74, -.74]) { const bt = new THREE.Mesh(new THREE.BoxGeometry(1.54, .17, .1), dB); bt.position.set(0, y, .05); bt.castShadow = !isTouch; leafG.add(bt); }
      for (const [sx, sy] of [[-.62, .74], [.62, .74], [-.62, -.74], [.62, -.74], [0, .74], [0, -.74]]) { const st = new THREE.Mesh(new THREE.SphereGeometry(.032, 6, 6), ironM); st.position.set(sx, sy, .1); leafG.add(st); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.06, .012, 5, 10), ironM); ring.position.set(.6, 0, .1); leafG.add(ring); }
    const col = { minX: 71.2, maxX: 72.8, minZ: 46.94, maxZ: 47.06, id: 'gdoor', lvl: 0 }; walls.push(col); guardDoor = { piv, col, t: 0, opening: false };
    thing(72, 46, 'افتح باب الحارس', () => { if (!S.guardOpen) { sub('الباب مقفول بقفل قديم. القرية لسه مظلمة.', 3500); sfxWrong(); return; } guardDoor.opening = true; col.open = true; sfxDoorOpen();
      if (guardNPC) { guardNPC.visible = true; guardNPC.position.set(72, 0, 48.7); }
      const gt = things.find(t => t.label === 'كلّم الحارس'); if (gt) { gt.x = 72; gt.z = 48.7; }
      sub('الباب اتفتح... والحارس طلع من البيت.', 4000);
    }, null, () => !guardDoor.opening); }
  // guard NPC (KayKit Knight, CC0, rigged)
  loader.load('assets/char/Knight.glb', gltf => {
    const m = gltf.scene; m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (o.material) { o.material = o.material.clone(); o.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float lum = dot(diffuseColor.rgb, vec3(.3,.59,.11)); diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, .25) * vec3(.9,.85,.8) * .8;'); }; } } });
    const bb = new THREE.Box3().setFromObject(m); m.scale.setScalar(1.9 / (bb.getSize(new THREE.Vector3()).y || 1.9)); const g = new THREE.Group(); g.add(m); scene.add(g); guardNPC = g;
    // the house is solid now, so the guard lives at the door once it is opened.
    // If the model arrives after the player already opened it, he must still appear.
    const outNow = !!(S.guardOpen && guardDoor && guardDoor.opening);
    g.position.set(72, 0, outNow ? 48.7 : 42); g.rotation.y = 0; g.visible = outNow;
    const mx = new THREE.AnimationMixer(m); const clip = gltf.animations.find(c => /^Idle$/.test(c.name)) || gltf.animations.find(c => /idle/i.test(c.name)); if (clip) mx.clipAction(clip).play(); extraMixers.push(mx);

  }, undefined, e => console.warn('guard failed', e));
  // the Shadow (procedural, seen once at a distance)
  { const g = new THREE.Group(); const bm = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 1 }); const body = new THREE.Mesh(new THREE.CylinderGeometry(.18, .5, 2.6, 8), bm); body.position.y = 1.3; const head = new THREE.Mesh(new THREE.SphereGeometry(.28, 10, 8), bm); head.position.y = 2.75; g.add(body, head);
    [-.1, .1].forEach(x => { const e = new THREE.Mesh(new THREE.SphereGeometry(.04, 6, 6), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xff1111, emissiveIntensity: 2 })); e.position.set(x, 2.8, .24); e.userData.eye = true; g.add(e); });
    g.position.set(60, 0, 56); g.rotation.y = Math.PI; scene.add(g); shadowFig = g; }
  // dry brush so the sand is not bare
  [[43, 25, 1.1], [56, 22, .9], [67, 36, 1.2], [50, 44, 1.0], [79, 34, .95], [38, 33, 1.05]].forEach(([x, z, k], i) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = i * 1.7; scene.add(g); propModel('dead-thornbush', g, k, k);
  });
  // props: real crates and barrels stacked where the village would keep them
  [[42, 18, .5, 1], [50, 20, 1.4, .8], [56, 29, 2.3, 1.05], [63, 19, .2, .9], [69, 39, 1.1, 1], [45, 38, 2.7, .85], [76, 27, .8, 1], [59, 41, 1.7, .95]].forEach(([x, z, r, k]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r; scene.add(g);
    const barrel = k < .95;
    if (barrel) propModel('wooden-barrel', g, .72, .72); else propModel('wooden-crate', g, .95 * k, .95 * k);
    walls.push({ minX: x - .34, maxX: x + .34, minZ: z - .34, maxZ: z + .34, id: 'vprop', lvl: 0 });
  });
}
function talkGuard() {
  const lines = ['<b>الحارس:</b> «كنت مستنيك يا كريم. أبوك سابلك أمانة.»', '<b>الحارس:</b> «الباب اللي تحت الهضبة بيتفتح بالنور. بس اللي بيتبعك مش بشري... الظل شافك.»', '<b>الحارس:</b> «ما تثقش في أي حد، حتى فيا. روح للهضبة، وأنا هفضل أراقب.»'];
  let i = 0; const show = () => { if (i < lines.length) panel(lines[i], [['التالي', () => { i++; show(); }]]); else { S.talked = true; S.ch2done = true; objective(); sfxWin(); panel('<h3>نهاية الفصل الثالث: القرية الصامتة</h3>الفصل الرابع: <b>السراديب</b>.', [['كمل استكشاف', closePanel], ['ارجع من الأول', () => location.reload()]]); } }; show();
}
function startVillageChapter() {
  // Never open the village before the character model exists: the scene used to
  // come up with an invisible player while the GLB was still downloading.
  if (!heroVisualRoot && (startVillageChapter._t = (startVillageChapter._t || 0) + 1) < 80) { setTimeout(startVillageChapter, 400); return; }
  closePanel(); S.ch = 2; enemies.length = 0; villageEnemyDone = false; const f = $('fade'); f.style.opacity = 1;
  // Warm the mummy model during chapter two so it is already in memory by the
  // time the catacombs open instead of appearing after the door closes.
  if (!mummyGLB && !mummyLoading) { mummyLoading = true; loader.load('assets/char/Mummy.glb', g => { if (!mummyGLB) mummyGLB = g.scene; mummyLoading = false; }, undefined, () => { mummyLoading = false; }); }
  setTimeout(() => {
    lights.forEach(o => { o.l.visible = false; }); if (window.__nicheLight) window.__nicheLight.visible = false; buildVillage(); level = 0; player.position.set(36, 0, 26); player.rotation.y = Math.PI / 2; look.yaw = yaw = -Math.PI / 2; snapCam = true;
    scene.fog.color.set(0x101a2e); scene.fog.density = .0085; setOutdoorSurface(true); ground.material.color.setHex(0x8c8ba0); skyMat.uniforms.n.value = 1; sun.intensity = .10; sun.color.set(0x7788cc); hemi.intensity = .13; hemi.color.set(0x3a4a7a); moonLight.intensity = 2.5; scene.environmentIntensity = .08; renderer.toneMappingExposure = .9;
    // Keep the fade black until the village landmarks are actually in the scene,
    // otherwise the obelisk and the palms pop in a second after the player arrives.
    const t0 = performance.now();
    const reveal = () => {
      if (!obeliskReady && performance.now() - t0 < 7000) { setTimeout(reveal, 120); return; }
      if (!flashOn) toggleFlash(); objective(); f.style.opacity = 0; sub('الفصل التاني: القرية الصامتة. الليل نزل، والقرية ساكتة... شغل الكشاف.', 7000);
    };
    reveal();
  }, 1400);
}

// ---------- loop ----------
let guardiansPlaced = false;
let actionBusy = false, snapCam = false, flashOn = false, wasSt = false, isProne = false, proneBlend = 0; const extraMixers = [];
// Crawl: prone clips only carry a still pose, so the limbs are driven on the
// real skeleton while he moves. Arms and legs alternate, the spine counter-rotates.
let heroFlex = {};
// Hinge axis for each knee and ankle, measured once from the rig itself so the
// bend goes the right way on any skeleton instead of guessing an axis.
let legPh = 0, airTuck = 0; const _wv = new THREE.Vector3();
// scratch for the arm settle pass
const _wv2 = new THREE.Vector3(), _want = new THREE.Vector3(), _axis = new THREE.Vector3();
const _qA = new THREE.Quaternion(), _qP = new THREE.Quaternion(), _qPi = new THREE.Quaternion(), _qC = new THREE.Quaternion();
// Knee and ankle flex on top of the clip: the walk keeps the knees moving and
// the ankles roll with each stride, and the airborne phase tucks the legs
// instead of leaving them straight.

// ---- procedural legs: stance/swing curve driven by the actual ground speed ----
const _pg = { ph: 0, L: .88 };
function procLegs(dt) {
  if (!window.__procLegs || !heroBones || !window.__heroRest || isProne) return;
  const v = window.__kareemWalkSpeed || 0;
  if (v < .05) return;
  const duty = .5;
  advancePhase(_pg, v, dt);
  const th = hipAngleFor(v, _pg.L);
  const legs = [['thigh_l', 'calf_l', 'foot_l', 0], ['thigh_r', 'calf_r', 'foot_r', .5]];
  for (const [tn, cn, fn, off] of legs) {
    const tb = heroBones[tn], cb = heroBones[cn], fb = heroBones[fn];
    if (!tb || !cb) continue;
    const p = (_pg.ph + off) % 1;
    const { hip, knee } = legCurve(p, th, duty);
    const R = window.__heroRest;
    if (R[tn]) tb.quaternion.copy(R[tn]);
    if (R[cn]) cb.quaternion.copy(R[cn]);
    if (R[fn]) fb.quaternion.copy(R[fn]);
    tb.quaternion.multiply(_lkQq.setFromAxisAngle(_lkAx, hip));
    if (heroFlex[cn]) cb.quaternion.multiply(_lkQq.setFromAxisAngle(heroFlex[cn], knee));
    if (fb && heroFlex[fn]) fb.quaternion.multiply(_lkQq.setFromAxisAngle(heroFlex[fn], -(hip + knee) * .85));
  }
}

// ---- foot lock: hold the planted foot at a fixed world point (2-bone descent) ----
const _lkP = new THREE.Vector3(), _lkQ = new THREE.Vector3();
const _lkAx = new THREE.Vector3(1, 0, 0), _lkQq = new THREE.Quaternion();
const _lkAnchor = { L: null, R: null };
function footLockTick(dt) {
  if (!window.__footLock || !heroBones) return;
  const spd = window.__kareemWalkSpeed || 0;
  if (spd < .15) { _lkAnchor.L = null; _lkAnchor.R = null; return; }
  const gy = player.position.y;
  const legs = [['thigh_l', 'calf_l', 'foot_l', 'L'], ['thigh_r', 'calf_r', 'foot_r', 'R']];
  for (const [tn, cn, fn, key] of legs) {
    const tb = heroBones[tn], cb = heroBones[cn], fb = heroBones[fn];
    if (!tb || !fb) continue;
    fb.updateWorldMatrix(true, false); fb.getWorldPosition(_lkP);
    const planted = _lkP.y < gy + .215;
    if (planted && !_lkAnchor[key]) _lkAnchor[key] = _lkP.clone();
    if (!planted) { _lkAnchor[key] = null; continue; }
    const A = _lkAnchor[key];
    if (!A) continue;
    for (let it = 0; it < 5; it++) {
      fb.updateWorldMatrix(true, false); fb.getWorldPosition(_lkP);
      const dx = A.x - _lkP.x, dz = A.z - _lkP.z;
      if (dx * dx + dz * dz < 1e-4) break;
      const E = .05;
      tb.quaternion.multiply(_lkQq.setFromAxisAngle(_lkAx, E));
      fb.updateWorldMatrix(true, false); fb.getWorldPosition(_lkQ);
      const mx = _lkQ.x - _lkP.x, mz = _lkQ.z - _lkP.z;
      tb.quaternion.multiply(_lkQq.setFromAxisAngle(_lkAx, -E));
      const den = mx * mx + mz * mz;
      if (den < 1e-10) break;
      let a = .75 * E * (dx * mx + dz * mz) / den;
      a = Math.max(-.055, Math.min(.055, a));
      tb.quaternion.multiply(_lkQq.setFromAxisAngle(_lkAx, a));
    }
    if (cb && heroFlex[cn] && window.__kneeFix) {
      fb.updateWorldMatrix(true, false); fb.getWorldPosition(_lkP);
      const ey = _lkP.y - gy - .185;
      if (Math.abs(ey) > .015) cb.quaternion.multiply(_lkQq.setFromAxisAngle(heroFlex[cn], Math.max(-.09, Math.min(.09, -ey * .9))));
    }
  }
}

function legOverlay(dt) {
  if (!heroBones || isProne) return;
  const moving = (window.__kareemWalkSpeed || 0) > .05;
  const air = jy > .02;
  airTuck += ((air ? 1 : 0) - airTuck) * Math.min(1, dt * 10);
  legPh += dt * (moving ? (window.__kareemWalkSpeed > 3.4 ? 9.5 : 6.4) : 0);
  const turn = (k, ang) => {
    const o = heroBones[k], ax = heroFlex[k];
    if (!o || !ax) return;
    o.quaternion.multiply(_rq.setFromAxisAngle(ax, ang));
  };
  if (airTuck > .02) {
    const t = airTuck;
    turn('thigh_l', -.55 * t); turn('thigh_r', -.35 * t);
    turn('calf_l', .95 * t); turn('calf_r', .75 * t);
    turn('foot_l', .3 * t); turn('foot_r', .26 * t);
  }
  if (moving) {
    const s = Math.sin(legPh);
    turn('foot_l', -.1 * s); turn('foot_r', .1 * s);
  }
  procLegs(dt);
  footLockTick(dt);
}
// Drive the arms from their own rest pose instead of trusting mismatched
// retargeted arm tracks. This prevents the boy's hands being pulled behind him.
let attackAnimT = 0;
// The shoulder hinge is the body's left-right axis, not whatever axis the rig
// happened to store for the upper arm (that one lies along the bone, so driving
// it only twists the arm). Express the body axis in the bone's rest frame.
const _axP = new THREE.Quaternion(), _axR = new THREE.Quaternion(), _axH = new THREE.Quaternion();
const _armRightW = new THREE.Vector3(1, 0, 0);
function swingAxis(b, worldAxis) {
  const pq = b.parent.getWorldQuaternion(_axP);
  _axR.copy(pq).multiply(b.userData.__rest).invert();
  return worldAxis.clone().applyQuaternion(_axR).normalize();
}
function armOverlay(dt) {
  if (!heroBones || !heroFlex || isProne) return;
  const moving = (window.__kareemWalkSpeed || 0) > .05;
  const v = window.__kareemWalkSpeed || 0;
  const proc = moving && window.__procLegs;
  const phase = proc ? _pg.ph * Math.PI * 2 : legPh;
  const { swing, forearm } = armCurve(v, phase, moving, proc);
  const attack = attackAnimT > 0 ? Math.sin((1 - attackAnimT / .48) * Math.PI) : 0;
  const put = (key, angle) => {
    const b = heroBones[key], axis = heroFlex[key];
    if (!b || !axis || !b.userData.__rest) return;
    b.quaternion.copy(b.userData.__rest).multiply(_rq.setFromAxisAngle(axis, angle));
  };
  const putA = (key, angle) => {
    const b = heroBones[key];
    if (!b || !b.userData.__rest) return;
    b.quaternion.copy(b.userData.__rest).multiply(_rq.setFromAxisAngle(swingAxis(b, _armRightW), angle));
  };
  if (heroVisualRoot) _armRightW.set(1, 0, 0).applyQuaternion(heroVisualRoot.getWorldQuaternion(_axH));
  putA('upperarm_l', -swing);
  putA('upperarm_r', swing - attack * 1.05);
  put('forearm_l', moving ? forearm : .04);
  put('forearm_r', (moving ? forearm : .16) + attack * .48);
}
let crawlPh = 0;
function crawlOverlay(dt) {
  if (playerContactShadow) playerContactShadow.visible = !!heroVisualRoot;
  if (!heroVisualRoot) return;
  // The authored LieDown/LieIdle clips already place the body on the floor.
  // Never rotate the whole character root: that pivots around the feet and
  // makes the torso float or spear into the ground.
  if (isProne && acts.Swim && heroBones && heroBones.hips) {
    // Prone is driven by the CC0 swim-stroke clip (body already horizontal,
    // arms and legs alternating). The whole rig is then settled onto the sand:
    // hips centred over the player, lowest joint just above the ground.
    const ks = 1;
    heroVisualRoot.rotation.x = window.__swimPitch != null ? window.__swimPitch : .5;
    heroVisualRoot.updateMatrixWorld(true);
    let minY = Infinity;
    for (const bn in heroBones) { const b = heroBones[bn]; if (!b) continue; b.getWorldPosition(_wv); if (_wv.y < minY) minY = _wv.y; }
    heroBones.hips.getWorldPosition(_wv);
    const hl = player.worldToLocal(_wv.clone());
    if (isFinite(minY)) {
      heroVisualRoot.position.y += ((player.position.y + .07) - minY) * ks;
      heroVisualRoot.position.x -= hl.x * ks;
      heroVisualRoot.position.z -= hl.z * ks;
    }
    const mv = (window.__kareemWalkSpeed || 0) > .05;
    if (!mv) acts.Swim.timeScale = .12;
    return;
  }
  const k = Math.min(1, dt * 10);
  // Settle the standing character onto the sand using the posed skeleton, not
  // the bind-pose bounding box: a retargeted idle clip can drop the hips, which
  // used to leave the legs rendering under the ground.
  let gy = 0;
  if (window.__heroFeet && window.__heroFeet.length) {
    heroVisualRoot.updateMatrixWorld(true);
    let mn = Infinity;
    for (const b of window.__heroFeet) { b.getWorldPosition(_wv); if (_wv.y < mn) mn = _wv.y; }
    if (isFinite(mn)) gy = Math.max(-.30, Math.min(.35, (player.position.y + .07) - mn));
  }
  heroVisualRoot.position.x += (0 - heroVisualRoot.position.x) * k;
  heroVisualRoot.rotation.x += (0 - heroVisualRoot.rotation.x) * k;
  heroVisualRoot.position.y += (gy - heroVisualRoot.position.y) * k;
  heroVisualRoot.position.z += (0 - heroVisualRoot.position.z) * k;
  // Arms: the retargeted idle leaves them spread out sideways. Rather than guess
  // at bone axes, measure the real upper-arm direction every frame and rotate the
  // shoulder back toward a hanging arm, taking a slice of the error each frame.
  if (!window.__wv3) { window.__wv3 = new THREE.Vector3(); window.__qP2 = new THREE.Quaternion(); }
  const _wv3 = window.__wv3, _qP2 = window.__qP2;
  const actName = curAct ? curAct.getClip().name : '';
  const armActs = /idle|walk|run|stand|breath/i.test(actName);
  if (heroBones && heroBones.upperarm_l && heroBones.upperarm_r && armActs && !isProne && !actionBusy && !(attackAnimT > 0)) {
    heroVisualRoot.updateMatrixWorld(true);
    // Targets live in the body's own frame, so the correction follows the way
    // the character is facing instead of twisting the arms toward one world axis.
    heroVisualRoot.getWorldQuaternion(_qP);
    const lat = _axis.set(1, 0, 0).applyQuaternion(_qP).clone();
    const fwd = _wv2.set(0, 0, 1).applyQuaternion(_qP).clone();
    for (const side of ['l', 'r']) {
      const sgn = side === 'l' ? 1 : -1;
      const up = heroBones['upperarm_' + side], fo = heroBones['forearm_' + side], ha = heroBones['hand_' + side];
      if (!up || !up.parent) continue;
      const aim = (bone, child, tgt, slice) => {
        if (!bone || !child || !bone.parent) return;
        bone.getWorldPosition(_wv); child.getWorldPosition(_wv3);
        const dir = _wv3.clone().sub(_wv);
        if (dir.lengthSq() < 1e-6) return;
        dir.normalize();
        const ang = dir.angleTo(tgt);
        if (ang < .03) return;
        const ax = new THREE.Vector3().crossVectors(dir, tgt);
        if (ax.lengthSq() < 1e-8) return;
        ax.normalize();
        _qA.setFromAxisAngle(ax, ang * slice);
        bone.parent.getWorldQuaternion(_qP2);
        _qPi.copy(_qP2).invert();
        _qC.copy(_qPi).multiply(_qA).multiply(_qP2);
        bone.quaternion.premultiply(_qC);
        bone.updateMatrixWorld(true);
      };
      const tUp = new THREE.Vector3().copy(lat).multiplyScalar(.14 * sgn).addScaledVector(fwd, .03); tUp.y = -.99; tUp.normalize();
      const tFo = new THREE.Vector3().copy(lat).multiplyScalar(.03 * sgn).addScaledVector(fwd, .07); tFo.y = -.99; tFo.normalize();
      aim(up, fo || ha, tUp, .5);
      aim(fo, ha, tFo, .5);
    }
  }
  if (!isProne || !heroBones || acts.Crawl) return;
  // Gentle alternating limb effort on top of the LieIdle pose when the rig
  // has no dedicated crawl clip. Mixer refreshes the base pose each frame.
  const moving = (window.__kareemWalkSpeed || 0) > .05;
  crawlPh += dt * (moving ? 3.8 : .7);
  const s = Math.sin(crawlPh), amp = moving ? .20 : .015;
  const bump = (name, x) => {
    const o = heroBones[name]; if (!o) return;
    _re.set(x, 0, 0); _rq.setFromEuler(_re); o.quaternion.multiply(_rq);
  };
  bump('upperarm_l', s * amp); bump('forearm_l', Math.max(0, s) * .18 * (moving ? 1 : .05));
  bump('upperarm_r', -s * amp); bump('forearm_r', Math.max(0, -s) * .18 * (moving ? 1 : .05));
  bump('thigh_l', -s * .10 * (moving ? 1 : .05)); bump('calf_l', Math.max(0, s) * .13 * (moving ? 1 : .05));
  bump('thigh_r', s * .10 * (moving ? 1 : .05)); bump('calf_r', Math.max(0, -s) * .13 * (moving ? 1 : .05));
}
function toggleFlash() { if (!started || uiOpen) return; initAudio(); flashOn = !flashOn; sfxFlash(flashOn); $('fl').style.background = flashOn ? '#e8b85caa' : ''; }
const STRIDE_WALK = .19, STRIDE_RUN = .40;
const clock = new THREE.Clock(); let walkPhase = 0; let moveSpd = 0, turnRate = 0, bobPh = 0, runT = 0; const camPos = new THREE.Vector3(), camTmp = new THREE.Vector3(); let intro = 0;
function frame(now) {
  requestAnimationFrame(frame);
  now = now || performance.now(); if (capMs && now - lastRender < capMs - 2) return; lastRender = now; qTick(now);
  pauseTick();
  if (paused) { clock.getDelta(); renderer.render(scene, camera); return; }
  const rdt = Math.min(clock.getDelta(), .05); if (slowT > 0) { slowT -= rdt; slowMul = .28 + .72 * (1 - Math.max(0, slowT) / .6); } else slowMul = 1; const dt = rdt * slowMul * (hitStop > 0 ? .12 : 1); if (hitStop > 0) hitStop -= rdt; if (atkCD > 0) atkCD -= rdt; if (attackAnimT > 0) attackAnimT = Math.max(0, attackAnimT - rdt); if (landT > 0) landT -= rdt; if (whipCooldown > 0) whipCooldown -= rdt; if (whipTimer > 0) { whipTimer -= rdt; if (whipTool) { const p = 1 - Math.max(0,whipTimer)/.42; whipTool.rotation.z = -.18 - Math.sin(p*Math.PI)*1.55; whipTool.rotation.x = -.25 + Math.sin(p*Math.PI)*.5; whipTool.userData.whipPhase=p; } } else if (whipTool) { whipTool.rotation.z += (-.18-whipTool.rotation.z)*Math.min(1,rdt*12); whipTool.rotation.x += (-.25-whipTool.rotation.x)*Math.min(1,rdt*12); } if(whipTool && whipTool.userData.links){const phase=whipTimer>0?whipTool.userData.whipPhase:0;whipTool.userData.links.forEach((link,i)=>{const u=(i+1)/15,delay=u*.34,wave=Math.sin((phase-delay)*Math.PI*2)*Math.max(0,1-u)*.48;link.position.x=wave+Math.sin(clock.elapsedTime*5-u*4)*.018*u;link.position.y=-.18-u*1.12;link.position.z=.02+Math.sin(phase*Math.PI*2-u*4)*.10*u;const nextX=Math.sin((phase-((i+2)/15)*.34)*Math.PI*2)*Math.max(0,1-(i+2)/15)*.48;const dir=new THREE.Vector3(nextX-wave,-.075,.01).normalize();link.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir);});} hudRPG(); const t = clock.elapsedTime;
  if (campfire) { const f = .82 + Math.sin(t * 13.7) * .1 + Math.sin(t * 29.3 + 1.7) * .07; campfire.light.intensity = campfire.base * f; campfire.ember.material.color.setRGB(1, .55 + .12 * f, .18);
    campfire.flames.forEach((sp, i) => { const w = Math.sin(t * 8.1 + i * 2.3), w2 = Math.sin(t * 15.3 + i * 1.1);
      const b = sp.userData.baseSc, o = sp.userData.baseOp;
      sp.scale.set(b * .62 * (1 + w2 * .1), b * (1 + w * .2), 1);
      sp.position.y = b * .42 + .1 + w * .05;
      sp.material.opacity = o * (.82 + w2 * .16);
    }); }
  for (const sp of liveFlames) { const u = sp.userData, w1 = Math.sin(t * 7.7 + u.ph), w2 = Math.sin(t * 17.9 + u.ph * 1.7);
    sp.scale.set(u.b * .58 * (1 + w2 * .13), u.b * 1.25 * (1 + w1 * .22), 1);
    sp.position.y = u.b * .58 + w1 * .05 * u.b;
    sp.material.opacity = u.o * (.80 + w2 * .18); }
  if (started && !uiOpen) {
    S.hunger=Math.max(0,S.hunger-rdt*(S.ch<=2?.035:.012)); if(S.hunger<=0) S.hp=Math.max(1,S.hp-rdt*.7); if(!runHeld && S.energy<100) S.energy=Math.min(100,S.energy+rdt*.9);
    let fx = 0, fz = 0;
    if (keys.KeyW || keys.ArrowUp) fz -= 1; if (keys.KeyS || keys.ArrowDown) fz += 1; if (keys.KeyA || keys.ArrowLeft) fx -= 1; if (keys.KeyD || keys.ArrowRight) fx += 1;
    fx += joy.x; fz += joy.y; const L = Math.hypot(fx, fz); if (L > 1) { fx /= L; fz /= L; }
    if(sitting && L>.08){sitting=false;playAct('Idle',.12);}
    let speed = 0;
    window.__kareemWalkSpeed = 0;
    const runNow = keys.ShiftLeft || keys.ShiftRight || runHeld;
    const sprintNow = runNow && S.energy > 8 && runT > .8;
    const wantSpd = (L > .08 && !sitting) ? (isProne ? .72 : (sprintNow ? 7.5 : (runNow ? 5.0 : 2.2))) * Math.min(1, L * 1.15) : 0;
    const acc = wantSpd > moveSpd ? 14 : 18;
    moveSpd += Math.max(-acc * dt, Math.min(acc * dt, wantSpd - moveSpd));
    if (moveSpd < .02) moveSpd = 0;
    if (moveSpd > .02 && !sitting) {
      const run = runNow;
      speed = moveSpd;
      if(run && S.energy>0 && !isProne) S.energy=Math.max(0,S.energy-dt*2.4*(skillFx.sprintCost/1.25));
      window.__kareemWalkSpeed = speed;
      const dx = (fx * Math.cos(yaw) + fz * Math.sin(yaw)) / Math.max(L, .001), dz = (-fx * Math.sin(yaw) + fz * Math.cos(yaw)) / Math.max(L, .001);
      const moveDist=speed*dt,steps=Math.max(1,Math.ceil(moveDist/.16));for(let si=0;si<steps;si++){const p={x:player.position.x+dx*moveDist/steps,z:player.position.z+dz*moveDist/steps};resolve(p);player.position.x=p.x;player.position.z=p.z;}
      const target = Math.atan2(dx, dz); let diff = target - player.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const maxTurn = 9.0 * dt; player.rotation.y += Math.max(-maxTurn, Math.min(maxTurn, diff * Math.min(1, dt * 12)));
      turnRate += (diff - turnRate) * Math.min(1, dt * 6);
      const stepInt = (run ? .848 : .771) / Math.max(.6, speed);
      runT = run ? runT + dt : 0;
      stepT += dt; if (stepT > stepInt) { stepT -= stepInt; step(run, run ? 1 : skillFx.sneakNoise); }
      if (!actionBusy) {
        if (isProne) playAct(acts.Crawl ? 'Crawl' : (acts.LieIdle ? 'LieIdle' : 'Idle'), .16);
        else playAct((run || speed > 3.0) ? 'Run' : 'Walk', .16);
      }
      if (acts.Walk) acts.Walk.timeScale = Math.min(2.2, Math.max(.7, speed / 1.80));
      if (acts.Run) acts.Run.timeScale = Math.min(2.8, Math.max(.85, speed / 2.88));
      if (acts.Crawl && acts.Crawl !== acts.LieIdle) acts.Crawl.timeScale = Math.max(.78, speed / .72);
    } else if (!actionBusy) playAct(sitting && acts.Sit ? 'Sit' : (isProne ? (acts.Crawl ? 'Crawl' : (acts.LieIdle ? 'LieIdle' : 'Idle')) : 'Idle'), .22);
    player.position.y -= lastJy;
    { const px = player.position.x, pz = player.position.z;
      // One continuous stair volume from the lower landing (SZB) to the upper landing (SZ0).
      // The previous trigger extended beyond the actual flight and snapped the player to the wrong floor.
      const onSt = px > SX0 - .42 && px < SX1 + .42 && pz > SZ0 - .08 && pz < SZB + .62;
      if (onSt) {
        const progress = THREE.MathUtils.clamp((SZB - pz) / (SZB - SZ0), 0, 1);
        const targetY = progress * FH;
        player.position.y += (targetY - player.position.y) * Math.min(1, dt * 18);
        wasSt = true;
      } else {
        if (wasSt) { level = pz < SZ0 ? 1 : 0; wasSt = false; }
        player.position.y += (level * FH - player.position.y) * Math.min(1, dt * 15);
      } }
    if (jy > 0 || jv > 0) { jv -= 14 * dt; jy += jv * dt; if (jy <= 0) { jy = 0; jv = 0; landT = .34; noiseBurst(.08, 300, 1, .1); playAct(acts.JumpLand ? 'JumpLand' : 'Jump', .07); } else if (jv < .5) playAct(acts.JumpAir ? 'JumpAir' : 'Jump', .12); }
    player.position.y += jy; lastJy = jy;
    enemyTick(dt);
    const CXMIN = (S.ch === 5 || S.ch === 6) ? 104 : (S.ch === 4 ? 104 : (S.ch === 3 ? 144 : (S.ch === 7 ? 238 : (S.ch === 8 ? 338 : (S.ch === 9 ? 408 : (S.ch === 10 ? 512 : -100)))))), CXMAX = (S.ch === 5 || S.ch === 6) ? 142 : (S.ch === 4 ? 142 : (S.ch === 3 ? 214 : (S.ch === 7 ? 322 : (S.ch === 8 ? 402 : (S.ch === 9 ? 508 : (S.ch === 10 ? 606 : 100)))))); player.position.x = Math.max(CXMIN, Math.min(CXMAX, player.position.x)); player.position.z = Math.max(-60, Math.min(75, player.position.z));
    // interact prompt
    near = null; let bd = 1.9;
    for (const th of things) { if (!th.cond() || (th.lvl || 0) !== level) continue; const d = Math.hypot(th.x - player.position.x, th.z - player.position.z); if (d < bd) { bd = d; near = th; } }
    $('prompt').textContent = near ? (isTouch ? '' : '[E] ') + near.label : '';
  }
  flash.intensity = flashOn ? (S.blackout ? 45 : 22) * flashK : 0;
  if (!S.blackout || S.codeOk) { /* lights normal */ }
  for (const d of autoDoors) { const dist = Math.hypot(player.position.x - d.cx, player.position.z - d.cz); const want = dist < 2.9 ? 1 : 0; if (want !== d.target) { d.target = want; if (started) { sfxDoorOpen(); } } d.t += (d.target - d.t) * Math.min(1, dt * 4); d.piv.rotation.y = d.t * d.openAngle; d.col.open = d.t > .5; }
  // camera: smoothed angles, wall-aware distance
  const k = 1 - Math.pow(.0008, dt); yaw += (look.yaw - yaw) * k; pitch += (look.pitch - pitch) * k;
  if (keys.KeyQ) look.yaw += 1.8 * dt; if (keys.KeyZ) look.yaw -= 1.8 * dt;
  if (mixer) mixer.update(dt);
  for (const mx of extraMixers) mx.update(dt);
  armOverlay(dt);
  // armOverlay rewrites the upper arms from the A-pose rest every frame, so the
  // arms-down offset has to land after it, on top of the overlay's swing.
  // The A-pose correction is measured in world axes once, at the pose the hero
  // was in when it was built. Carried into a walk it rotates about the wrong
  // axis and throws the arm forward like a zombie, so it is only for standing.
  if (armFix && (window.__kareemWalkSpeed || 0) <= .05 && (curAct === acts.Idle || curAct === acts.Walk)) {
    for (const [b, q] of armFix) b.quaternion.premultiply(q);
  }
  crawlOverlay(dt);
  legOverlay(dt);
  for (const o of lights) o.l.intensity = lightsOn ? o.base * flickerMul * (o.lvl === level ? 1 : 0) : 0;
  shadowTick(dt); pyramidTick(dt); starTick(dt); sunTick(dt); catTick(dt); npcTick(dt); nightShadowTick(dt); shadowBossTick(dt); templeTick(dt); puffTick(dt); houseScareTick(dt); healTick(dt); foodTick(dt); ambTick(rdt); hbTick(rdt); scareTick(rdt); guardianTick(rdt); fearTick(rdt);
  if(guardNPC && S.ch===2){guardNPC.position.y=.025+Math.sin(t*1.7)*.025;guardNPC.rotation.y=Math.sin(t*.42)*.035;}
  if(window.__dealer && S.ch===2){
    const D=window.__dealer, dg=D.g;
    const ddx=player.position.x-dg.position.x, ddz=player.position.z-dg.position.z, dd=Math.hypot(ddx,ddz);
    const face=dd<7.5?Math.atan2(ddx,ddz):Math.PI;
    let diff=face-dg.rotation.y; while(diff>Math.PI)diff-=Math.PI*2; while(diff<-Math.PI)diff+=Math.PI*2;
    dg.rotation.y+=diff*Math.min(1,dt*1.4);
    dg.position.y=D.baseY+Math.sin(t*1.15)*.014;
    D.armR.rotation.z=-.22+Math.sin(t*1.9)*.09;
    D.armL.rotation.z=.22-Math.sin(t*1.6+1.1)*.06;
    D.head.rotation.y=Math.sin(t*.55)*.16; D.hood.rotation.y=D.head.rotation.y;
  }
  if(S.ch===2){ moonLight.position.set(player.position.x - 138, 62, player.position.z - 228); moonLight.target.position.set(player.position.x, 0, player.position.z); moonLight.target.updateMatrixWorld(); }
  if(window.__matron && S.ch===2){
    const M=window.__matron, mg=M.g;
    const mdx=player.position.x-mg.position.x, mdz=player.position.z-mg.position.z, md=Math.hypot(mdx,mdz);
    let mwant=M.base;
    if(md<8.5){ mwant=Math.atan2(mdx,mdz); }
    let mdf=mwant-mg.rotation.y; while(mdf>Math.PI)mdf-=Math.PI*2; while(mdf<-Math.PI)mdf+=Math.PI*2;
    mg.rotation.y+=mdf*Math.min(1,dt*(md<8.5?1.1:.35));
    mg.rotation.y+=Math.sin(t*.7)*.012;
    M.m.position.y=Math.sin(t*.9)*.012;
  }
  { const a = dust.geometry.attributes.position; for (let i = 0; i < a.count; i++) { a.array[i * 3 + 1] += Math.sin(t * .5 + i) * .0015 + .0008; if (a.array[i * 3 + 1] > 2.8) a.array[i * 3 + 1] = 0; } a.needsUpdate = true; }
  const head = new THREE.Vector3(player.position.x, player.position.y + (isProne ? .62 : 1.25), player.position.z);
  // True third-person follow camera: keep the whole 1.8m avatar visible.
  let dist = isTouch ? 5.0 : 5.6;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch) * .38 + .045, Math.cos(yaw) * Math.cos(pitch)).normalize();
  camRay.set(head, dir); camRay.far = dist + .4; const hits = camRay.intersectObjects(wallMeshes, false); if (hits.length) dist = Math.max(.55, hits[0].distance - .35);
  const want = head.clone().addScaledVector(dir, dist); want.y = Math.max(.35, want.y); { const inH = (want.x > -10.5 && want.x < 10.5 && want.z > -8.5 && want.z < 8.5) || (want.x > 9.5 && want.x < 15.5 && want.z > -8.5 && want.z < -1.5); if (inH) want.y = Math.min(want.y, (player.position.y > 1.6 ? FH : 0) + 2.75); }
  camPos.lerp(want, snapCam ? 1 : 1 - Math.pow(.00002, dt)); snapCam = false;
  // The smoothed camera can lag behind a wall in tight rooms, so clamp the final
  // position too: no camera point may sit behind the first wall from the head.
  { const d2 = camPos.distanceTo(head); if (d2 > .06) { camTmp.copy(camPos).sub(head).multiplyScalar(1 / d2); camRay.set(head, camTmp); camRay.far = d2 + .25; const h2 = camRay.intersectObjects(wallMeshes, false); if (h2.length && h2[0].distance < d2) camPos.copy(head).addScaledVector(camTmp, Math.max(.5, h2[0].distance - .3)); } }
  { const bs = Math.min(1, (window.__kareemWalkSpeed || 0) / 4.0);
    bobPh += dt * ((window.__kareemWalkSpeed || 0) / 1.542) * Math.PI * 2;
    camPos.y += Math.sin(bobPh * 2) * .032 * bs;
    camPos.x += Math.cos(bobPh) * .022 * bs * Math.cos(yaw);
    camPos.z -= Math.cos(bobPh) * .022 * bs * Math.sin(yaw); }
  camera.position.copy(camPos);
  if (shakeT > 0) { shakeT -= rdt; const sk = Math.max(0, shakeT) / .2; camera.position.x += Math.sin(t * 88) * .1 * sk; camera.position.y += Math.sin(t * 67) * .08 * sk; }
  camera.lookAt(head.x, head.y - (isProne ? .05 : .18), head.z);
  camera.rotation.z += Math.max(-.05, Math.min(.05, -turnRate * .028));
  if (window.__sideCam) { const sc = window.__sideCam; camera.position.set(player.position.x + sc.dx, player.position.y + sc.h, player.position.z + sc.dz); camera.lookAt(player.position.x, player.position.y + .95, player.position.z); camera.rotation.z = 0; }
  // flashlight direction follows facing
  flash.target.position.set(0, 1.2, 6);
  if (composer) composer.render(); else renderer.render(scene, camera);
}
camPos.set(0, 2.7, 11.2);
objective(); requestAnimationFrame(frame);

// ---- progress save -------------------------------------------------------
// A phone player closes the app constantly, so remember the chapter, the money,
// the weapon and the story flags, and offer to continue from the title screen.
const SAVE_KEY = 'sada_save_v2';
const SAVE_FLAGS = ['done', 'ch2done', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved',
  'pyramidDone', 'starSolved', 'starDone', 'sunSolved', 'sunDone', 'artifact', 'sold', 'talked', 'ending', 'shadowDown', 'muted', 'lowQuality', 'endings', 'charm'];
const STORY_CH = { 1: 1, 4: 2, 2: 3, 3: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10 };
let resuming = false, jumping = false;
function saveGame() {
  if (!started || resuming || jumping) return;
  // Nothing worth remembering until the first chapter is behind him.
  if (S.ch === 1 && !S.done && !S.ch2done) return;
  try {
    const flags = {}; for (const k of SAVE_FLAGS) if (S[k] !== undefined) flags[k] = S[k];
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, ch: S.ch, money: S.money, hp: S.hp,
      hunger: S.hunger, energy: S.energy, weapon: S.weapon, weapons: S.weapons,
      plates: S.plates, plateIdx: S.plateIdx, flags, ts: Date.now() }));
  } catch (e) { }
}
function readSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); return s && s.v === 2 ? s : null; } catch (e) { return null; }
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
function applySave(s) {
  if (STORY_CH[s.ch]) S.ch = s.ch;
  if (typeof s.money === 'number') S.money = s.money;
  if (typeof s.hp === 'number') S.hp = s.hp;
  if (typeof s.hunger === 'number') S.hunger = s.hunger;
  if (typeof s.energy === 'number') S.energy = s.energy;
  if (s.weapons) S.weapons = s.weapons;
  if (s.weapon) S.weapon = s.weapon;
  if (s.plates) S.plates = s.plates;
  if (typeof s.plateIdx === 'number') S.plateIdx = s.plateIdx;
  for (const k in (s.flags || {})) S[k] = s.flags[k];
  try { hudRPG(); } catch (e) { }
  try { equip(S.weapon); } catch (e) { }
}
function resumeGame() {
  let s = null; try { s = readSave(); } catch (e) { }
  if (!s) return false;
  try { applySave(s); } catch (e) { console.warn('apply failed', e); }
  resuming = false;
  const go = { 4: startChapter2, 2: startVillageChapter, 3: enterCatacombs, 5: startChapter5, 6: startChapter6, 7: startChapter7, 8: startChapter8, 9: startChapter9, 10: startChapter10 }[s.ch];
  // the world keeps loading for a few seconds after the click and its finishing
  // pass puts the player back at the house; jumping into a chapter before that
  // landed him at x 0, where the chapter clamp dragged him to the chapter edge.
  if (go) setTimeout(() => { try { go(); } catch (e) { console.warn('resume failed', e); } }, 5600);
  sub('رجعنا من حيث ما وقفت: الفصل ' + String(STORY_CH[s.ch] || 1).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), 4200);
  return true;
}
window.addEventListener('pagehide', saveGame);
setInterval(saveGame, 10000);

$('go').textContent = 'ابدأ اللعب'; window.__ready = true;
{
  const sv = readSave();
  if (sv && STORY_CH[sv.ch]) {
    $('go').textContent = 'كمّل من الفصل ' + String(STORY_CH[sv.ch]).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    $('go').dataset.resume = '1';
    const fresh = document.createElement('button');
    fresh.textContent = 'من الأول';
    fresh.style.cssText = 'margin-top:10px;background:#0000;border:1px solid #e8b85c66;color:#e8b85c;border-radius:8px;padding:6px 14px;font-size:14px';
    fresh.onclick = (ev) => { ev.stopPropagation(); clearSave(); delete $('go').dataset.resume; $('go').textContent = 'ابدأ اللعب'; fresh.remove(); };
    $('go').after(fresh);
  }
}
// ---- intro cards: the premise a first-time player never got told ----
const INTRO_KEY = 'sada_intro_v1';
const INTRO_CARDS = [
  ['بعد ما أبوك اختفى', 'القرية كلها بقت ساكتة. مفيش حد بيتكلم، ومفيش حد بيرد على التليفون. الناس بتقول إنه ساب البيت ومشي، بس إنت عارف إنه عمره ما يمشي من غير ما يقولك.'],
  ['وصلت البيت بعد المغرب', 'الباب مفتوح، والنور اللي جوه مش نور بيت مهجور. في حاجة مستنياك جوه، وفي حاجة تانية مشيت وراك طول الطريق.'],
  ['قبل ما تبدأ', 'اللعبة بتحفظ لوحدها، ولو متّ بترجع لآخر نقطة أمان. على الموبايل: العصا للحركة، اسحب الشاشة تبص حواليك، «تفاعل» تفتح وتاخد، «ضرب» تقاتل، و«كشاف» ينوّر الضلمة. ولو حسيت إن في حد وراك، متبصش.']
];
let introIdx = 0;
function drawIntro() {
  const c = INTRO_CARDS[introIdx], last = introIdx === INTRO_CARDS.length - 1;
  $('ibox').innerHTML = '<h3>' + c[0] + '</h3><div>' + c[1] + '</div>' +
    '<div class="dots">' + INTRO_CARDS.map((_, i) => i === introIdx ? '●' : '○').join(' ') + '</div>' +
    '<div><button id="inext">' + (last ? 'ابدأ' : 'كمّل') + '</button><button class="ghost" id="iskip">عدّي المقدمة</button></div>';
  $('inext').onclick = () => { sfxUI(); if (last) endIntro(); else { introIdx++; drawIntro(); } };
  $('iskip').onclick = () => { sfxUI(); endIntro(); };
}
function showIntro() { introIdx = 0; $('intro').classList.add('on'); drawIntro(); }
function endIntro() { $('intro').classList.remove('on'); try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) { } }
$('go').onclick = () => {
  initAudio(); $('start').style.display = 'none'; started = true;
  const doResume = $('go').dataset.resume === '1';
  if (doResume) { delete $('go').dataset.resume; resuming = true; setTimeout(resumeGame, 1200); }
  else { let seen = '1'; try { seen = localStorage.getItem(INTRO_KEY); } catch (e) { } if (!seen) showIntro(); } try { if (!window.__noWorld) { loadWorld(); } loadModels(); } catch (e) { console.warn(e); }
  sub('بعد المغرب. العربية وقفت قدام بيت أبوك، والريح بتصفّر...', 6000);
  if (isTouch) { try { const p = (document.documentElement.requestFullscreen ? document.documentElement.requestFullscreen() : null); (p && p.then ? p : Promise.resolve()).then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null)).catch(() => {}); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
};
// debug hook for testing

// ================= DECOR: statues, obelisks, urns =================
const decoMat = () => new THREE.MeshStandardMaterial({ color: 0xa8967a, roughness: .95 });
function obelisk(x, z, h = 3.2, s = 1) {
  const m = decoMat(), g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(.30 * s, .44 * s, h, 4), m); b.position.y = h / 2; b.rotation.y = Math.PI / 4;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(.31 * s, .5 * s, 4), m); cap.position.y = h + .24; cap.rotation.y = Math.PI / 4;
  g.add(b, cap); g.position.set(x, 0, z); g.traverse(o => { if (o.isMesh) o.castShadow = !isTouch; }); scene.add(g);
  walls.push({ minX: x - .45 * s, maxX: x + .45 * s, minZ: z - .45 * s, maxZ: z + .45 * s, id: 'obelisk', lvl: 0 });
}
function urn(x, z, s = 1) {
  const m = decoMat(), g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(.34 * s, 14, 12), m); body.position.y = .42 * s; body.scale.y = 1.15;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.14 * s, .2 * s, .22 * s, 12), m); neck.position.y = .82 * s;
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(.22 * s, .16 * s, .08 * s, 12), m); lip.position.y = .95 * s;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.18 * s, .22 * s, .16 * s, 12), m); foot.position.y = .08 * s;
  g.add(body, neck, lip, foot); g.position.set(x, 0, z); g.traverse(o => { if (o.isMesh) o.castShadow = !isTouch; }); scene.add(g);
  const ucol = { minX: x - .3 * s, maxX: x + .3 * s, minZ: z - .3 * s, maxZ: z + .3 * s, id: 'urn', lvl: 0 }; walls.push(ucol); urns.push({ g, x, z, col: ucol, hit: false });
}
function decorHouse() {
  placeModel('assets/cat/scene.glb', { size: 1.7, along: 'y', x: -2.4, y: 0, z: 8.75, ry: Math.PI, solid: .45, name: 'catL' });
  placeModel('assets/cat/scene.glb', { size: 1.7, along: 'y', x: 6.4, y: 0, z: 8.75, ry: Math.PI, solid: .45, name: 'catR' });
  obelisk(-4.6, 9.6, 3.4); obelisk(8.4, 9.6, 3.4);
  urn(-1.2, 8.9); urn(5.2, 8.9);

  // Architectural pass: layered sandstone plinths, pilasters, carved lintels and weathered stone courses.
  const limestone = new THREE.MeshStandardMaterial({ color: 0xd2b98f, roughness: .96, bumpMap: wallTex, bumpScale: .8 });
  const wornStone = new THREE.MeshStandardMaterial({ color: 0x927b5c, roughness: 1, bumpMap: wallTex, bumpScale: 1.4 });
  const bronzeTrim = new THREE.MeshStandardMaterial({ color: 0x8d6734, metalness: .62, roughness: .48 });
  const detail = (geo, mat, x, y, z, rx=0, ry=0, rz=0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x,y,z); m.rotation.set(rx,ry,rz);
    m.castShadow = !isTouch; m.receiveShadow = !isTouch; scene.add(m); return m;
  };
  // Front elevation is deliberately layered instead of one flat wall.
  detail(new THREE.BoxGeometry(20.35,.32,.48), limestone, 0,.28,8.12);
  detail(new THREE.BoxGeometry(20.45,.22,.42), wornStone, 0,3.02,8.12);
  detail(new THREE.BoxGeometry(20.55,.12,.5), limestone, 0,3.18,8.12);
  [-9.35,-3.35,3.45,9.35].forEach((x,i)=>{
    detail(new THREE.BoxGeometry(.42,2.85,.38), wornStone,x,1.5,8.18);
    detail(new THREE.BoxGeometry(.5,.16,.48),limestone,x,2.92,8.18);
    detail(new THREE.BoxGeometry(.5,.14,.48),limestone,x,.42,8.18);
    for(let k=0;k<5;k++) detail(new THREE.BoxGeometry(.045,.34,.405),bronzeTrim,x-.12+k*.06,1.48,8.405);
  });
  // A recessed carved entrance surround with a worn semicircular crown.
  detail(new THREE.BoxGeometry(3.25,.18,.42),limestone,2,2.78,8.2);
  detail(new THREE.BoxGeometry(.2,2.5,.42),wornStone,.38,1.28,8.2);
  detail(new THREE.BoxGeometry(.2,2.5,.42),wornStone,3.62,1.28,8.2);
  // the bronze crown over the door: rotation.z = PI flipped the half torus into a
  // hoop hanging across the doorway, so it read as a broken ring.
  const arch = detail(new THREE.TorusGeometry(1.35,.09,8,28,Math.PI),bronzeTrim,2,2.58,8.28);
  arch.scale.y = .5;
  // Deep-set front windows with timber lattice and chipped limestone surrounds.
  const darkWindow = new THREE.MeshStandardMaterial({ color: 0x21180f, roughness: 1 });
  const shutterWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x765438, roughness: .92 });
  for (const x of [-6.8, 7.0]) {
    detail(new THREE.BoxGeometry(1.62,1.22,.2), wornStone, x,1.82,8.31);
    detail(new THREE.BoxGeometry(1.22,.82,.11), darkWindow, x,1.82,8.43);
    detail(new THREE.BoxGeometry(1.34,.10,.18), limestone, x,2.32,8.46);
    detail(new THREE.BoxGeometry(1.34,.10,.18), limestone, x,1.32,8.46);
    for (let k=0;k<5;k++) detail(new THREE.BoxGeometry(.055,.82,.13), shutterWood, x-.48+k*.24,1.82,8.49);
    detail(new THREE.BoxGeometry(.08,.94,.2), wornStone, x-.73,1.82,8.43);
    detail(new THREE.BoxGeometry(.08,.94,.2), wornStone, x+.73,1.82,8.43);
  }
  // Worn limestone threshold and two shallow entry slabs give the doorway real depth.
  detail(new THREE.BoxGeometry(2.95,.14,.72), wornStone,2,.08,8.48);
  detail(new THREE.BoxGeometry(2.55,.08,.48), limestone,2,.19,8.40);
  // Carved courses and irregular repairs break up the large plaster surfaces.
  for(let row=0;row<3;row++) for(let col=0;col<15;col++){
    const x=-9.3+col*1.32+(row%2)*.25;
    if(x>-.1&&x<4.1) continue;
    const b=detail(new THREE.BoxGeometry(.92,.16,.055),row%2?limestone:wornStone,x,.62+row*.2,8.28);
    b.rotation.y=(Math.random()-.5)*.04; b.rotation.z=(Math.random()-.5)*.025;
  }
  // Interior beams, hanging fabric, wall lamps and lived-in clutter.
  for(const x of [-7.5,-2.2,3.1]){
    const beam=detail(new THREE.BoxGeometry(.16,.18,15.2),woodDark,x,2.83,0);
    beam.castShadow=!isTouch;
  }
  // Keep the stairwell completely clear: split the ceiling beam on both sides
  // of the stair run (z=1.4..7.6) so no lintel crosses the player's head.
  for(const [z,len] of [[-3.0,9.0],[8.05,.9]]){
    const beam=detail(new THREE.BoxGeometry(.16,.18,len),woodDark,8.2,2.83,z);
    beam.castShadow=!isTouch;
  }
  const fabric = new THREE.MeshStandardMaterial({color:0x6b3c2e,roughness:1,side:THREE.DoubleSide});
  // one narrow panel dead centre made every window look half shut: hang a pair of
  // side curtains and a brass rod instead.
  for(const [x,z,ry] of [[-7,7.78,0],[-1.6,7.78,0],[7,7.78,0],[-9.78,4,Math.PI/2]]){
    for(const sd of [-1,1]){
      const cx = x + (ry ? 0 : sd*.64), cz = z + (ry ? sd*.64 : 0);
      const curtain=detail(new THREE.PlaneGeometry(.52,1.2),fabric,cx,1.62,cz);
      curtain.rotation.y=ry+sd*.14;
      for(let k=0;k<3;k++){
        const fx = ry ? cx : cx-.15+k*.15, fz = ry ? cz-.15+k*.15 : cz+.025;
        detail(new THREE.BoxGeometry(ry?.035:.025,.98,ry?.025:.035),bronzeTrim,fx,1.62,fz);
      }
    }
    const rod=detail(new THREE.CylinderGeometry(.022,.022,1.72,6),bronzeTrim,x,2.31,z);
    rod.rotation.z=Math.PI/2; if(ry) rod.rotation.y=Math.PI/2;
  }
  // Tabletop pottery, scattered scrolls and a hanging lamp create scale and domestic detail.
  const clay=new THREE.MeshStandardMaterial({color:0x8a4d2d,roughness:.9});
  for(const [x,z,s] of [[4.2,6.7,.28],[5.7,6.5,.2],[-7.8,2.3,.24],[11.8,-6.2,.3]]){
    const pot=new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0,0),new THREE.Vector2(s*.65,s*.08),new THREE.Vector2(s,s*.42),new THREE.Vector2(s*.78,s*.82),new THREE.Vector2(s*.42,s)],10),clay);
    pot.position.set(x,.92,z); pot.castShadow=!isTouch; scene.add(pot);
  }
  const lamp=detail(new THREE.CylinderGeometry(.12,.2,.3,8),bronzeTrim,4.8,2.65,4.1);
  detail(new THREE.SphereGeometry(.09,8,6),new THREE.MeshBasicMaterial({color:0xffb65c}),4.8,2.42,4.1);
  // Rubble and cracked plaster along the exterior walls.
  for(let i=0;i<18;i++){
    const x=-10+Math.random()*20, z=9.1+Math.random()*.9, s=.12+Math.random()*.22;
    const stone=detail(new THREE.DodecahedronGeometry(s,0),wornStone,x,s*.45,z);
    stone.rotation.set(Math.random(),Math.random(),Math.random());
  }
}

// ================= CHAPTER 3: the catacombs =================
const CB = { x0: 146, x1: 212, z0: -9, z1: 9 };
let catBuilt = false, catDoor = null;
const catSpikes = [], catBlades = [], catLights = [], catPlates = [], catPool = [], catCull = ['catC1', 'catC2', 'catC3', 'catC4', 'catPil1', 'catPil2'];
// one shadow-casting spot that rides the nearest brazier: a real, flickering shadow
// on the floor instead of a painted-on patch.
const catSpot = new THREE.SpotLight(0xff8a3a, 0, 9.5, 1.05, .92, 1.5);
catSpot.castShadow = !isTouch; catSpot.shadow.mapSize.set(512, 512); catSpot.shadow.bias = -.0009; catSpot.shadow.normalBias = .03; catSpot.shadow.radius = 3;
catSpot.position.set(0, 3, 0); scene.add(catSpot, catSpot.target);
window.__catSpikes = catSpikes;
let catPoolT = 0;
const CAT_ORDER = [2, 0, 3, 1]; // III, I, IV, II
function catStone() { return new THREE.MeshStandardMaterial({ map: sandTex, color: 0x8f8676, bumpMap: sandTex, bumpScale: 1.2, roughness: 1 }); }
function blockWallTex() {
  return canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#4b4335'; c.fillRect(0, 0, w, h);
    const rows = 4, bh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * .5, cols = 3;
      for (let i = -1; i < cols; i++) {
        const bw = w / cols, x = (i + off) * bw, y = r * bh;
        const t = .84 + Math.random() * .3;
        const R = Math.round(126 * t), G = Math.round(114 * t), B = Math.round(92 * t);
        c.fillStyle = `rgb(${R},${G},${B})`;
        c.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        c.strokeStyle = 'rgba(96,86,68,.5)'; c.lineWidth = 3; c.strokeRect(x + 3, y + 3, bw - 6, bh - 6);
        c.fillStyle = 'rgba(255,240,210,.05)'; c.fillRect(x + 5, y + 5, bw - 10, 4);
        c.fillStyle = 'rgba(0,0,0,.10)'; c.fillRect(x + 5, y + bh - 11, bw - 10, 5);
      }
    }
    noise(c, w, h, 4200, .09);
  }, [1, 1]);
}
const catWallMat = catStone();
function cw(x1, z1, x2, z2, h = 3.4, noCam = false) {
  const cx = (x1 + x2) / 2, cz = (z1 + z2) / 2, w = Math.abs(x2 - x1) + (x1 === x2 ? .45 : 0), d = Math.abs(z2 - z1) + (z1 === z2 ? .45 : 0);
  const bt = blockWallTex().clone(); bt.needsUpdate = true; bt.wrapS = bt.wrapT = THREE.RepeatWrapping;
  bt.repeat.set(Math.max(1, w / 3.6), Math.max(1, h / 2.6));
  const wm = new THREE.MeshStandardMaterial({ map: bt, color: 0xbdb29c, bumpMap: bt, bumpScale: .9, roughness: 1 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wm); m.position.set(cx, h / 2, cz); m.castShadow = !isTouch; m.receiveShadow = !isTouch; scene.add(m);
  walls.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, id: 'cat', lvl: 0 });
  if (!noCam) wallMeshes.push(m);
  return m;
}
// Real fire: the braziers and torches were a stretched glowing sphere, which read
// as an egg. Layered additive sprites drawn as a teardrop flicker instead.
let catFlameTexCache = null;
function catFlameTex() {
  if (catFlameTexCache) return catFlameTexCache;
  catFlameTexCache = canvasTex(64, 128, (x, w, h) => {
    const gr = x.createRadialGradient(w / 2, h * .72, 2, w / 2, h * .72, w * .70);
    gr.addColorStop(0, 'rgba(255,250,226,1)');
    gr.addColorStop(.24, 'rgba(255,208,112,.96)');
    gr.addColorStop(.52, 'rgba(255,126,30,.62)');
    gr.addColorStop(1, 'rgba(180,40,0,0)');
    x.fillStyle = gr;
    x.beginPath(); x.moveTo(w / 2, 2);
    x.bezierCurveTo(w * .80, h * .32, w * .98, h * .60, w * .78, h * .84);
    x.bezierCurveTo(w * .66, h * .99, w * .34, h * .99, w * .22, h * .84);
    x.bezierCurveTo(w * .02, h * .60, w * .20, h * .32, w / 2, 2);
    x.closePath(); x.fill();
  });
  return catFlameTexCache;
}
const liveFlames = [];
function fireGroup(scale) {
  const g = new THREE.Group(), tex = catFlameTex();
  [[1, .95, 0], [.60, .8, -.05], [.40, .7, .05]].forEach(([k, op, ox], i) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i ? 0xfff0c8 : 0xffffff, blending: THREE.AdditiveBlending, transparent: true, opacity: op, depthWrite: false, fog: false }));
    const b = scale * k;
    sp.scale.set(b * .58, b * 1.25, 1); sp.position.set(ox * scale, b * .58, 0);
    sp.userData = { b, o: op, ph: Math.random() * 6.3 };
    g.add(sp); liveFlames.push(sp);
  });
  return g;
}
// One real torch head shared by every chapter: iron basket, bars, cloth wrap and flame.
function torchHead(scale) {
  const g = new THREE.Group(), s = scale || 1;
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3530, metalness: .65, roughness: .5 });
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(.14 * s, .1 * s, .17 * s, 10), iron);
  cup.position.y = .085 * s; cup.castShadow = !isTouch; g.add(cup);
  for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.max(.05, .14 * s - i * .012), .013 * s, 5, 12), iron); ring.rotation.x = Math.PI / 2; ring.position.y = (.03 + i * .07) * s; g.add(ring); }
  for (let i = 0; i < 4; i++) { const bar = new THREE.Mesh(new THREE.BoxGeometry(.018 * s, .21 * s, .018 * s), iron); const a = i * Math.PI / 2 + .4; bar.position.set(Math.cos(a) * .12 * s, .13 * s, Math.sin(a) * .12 * s); g.add(bar); }
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(.075 * s, .055 * s, .15 * s, 8), new THREE.MeshStandardMaterial({ color: 0x6b5a44, roughness: 1 }));
  cloth.position.y = .18 * s; cloth.castShadow = !isTouch; g.add(cloth);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(.1 * s, 8, 7), new THREE.MeshBasicMaterial({ color: 0xffa344 }));
  flame.scale.y = 1.6; flame.position.y = .31 * s; g.add(flame);
  const fire = fireGroup(.32 * s); fire.position.y = .3 * s; g.add(fire);
  return { g, flame };
}
function torch(x, z, y = 2.3) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(.28, .36, .1), new THREE.MeshStandardMaterial({ color: 0x6a5a44, roughness: 1, map: wallTex, bumpMap: wallTex, bumpScale: .4 }));
  plate.position.set(0, -.06, -.13); plate.castShadow = !isTouch; g.add(plate);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.028, .034, .34, 6), new THREE.MeshStandardMaterial({ color: 0x2f2b26, metalness: .6, roughness: .5 }));
  arm.rotation.x = Math.PI / 2; arm.position.set(0, -.14, .02); g.add(arm);
  const hd = torchHead(.85); hd.g.position.y = -.06; g.add(hd.g);
  catLights.push({ pos: new THREE.Vector3(x, y + .2, z), flame: null, base: 4.4 });
}
// Real downloaded trap models (tevy, CC0-1.0). Each loads once, then clones into
// every trap of that kind, fitted to the collider footprint.
const trapProto = {}, trapGroups = [];
function fitTrapModel(g, name, fitW, fitD) {
  const p = trapProto[name]; if (!p) return false;
  const o = p.src.clone(true);
  o.scale.setScalar(p.s);
  o.position.set(-p.c.x * p.s, -p.minY * p.s, -p.c.z * p.s);
  o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  g.add(o); g.userData.__model = name;
  return true;
}
function fitHangModel(piv, name, scale) {
  const p = trapProto[name]; if (!p) return false;
  const o = p.src.clone(true); o.scale.setScalar(scale);
  o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  piv.add(o); piv.userData.__model = name;
  return true;
}
function loadTrapModel(name, fitW, fitD) {
  if (trapProto[name]) return;
  loader.load('assets/traps/' + name + '.glb', g => {
    const src = g.scene; src.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(src), size = bb.getSize(new THREE.Vector3());
    const s = Math.min(fitW / (size.x || 1), fitD / (size.z || 1));
    trapProto[name] = { src, s, minY: bb.min.y, c: bb.getCenter(new THREE.Vector3()) };
    for (const rec of trapGroups) if (rec.model === name && !rec.g.userData.__model) rec.fit();
    console.info('trap model ready:', name, 'scale', s.toFixed(3));
  }, undefined, e => console.warn('trap model failed', name, e));
}
// A downloaded CC0 prop dropped into an existing group, so it inherits that
// group's animation and collision without new bookkeeping.
function propModel(name, group, fitW, fitD) {
  const rec = { g: group, model: name };
  rec.fit = () => fitTrapModel(group, name, fitW, fitD);
  trapGroups.push(rec);
  loadTrapModel(name, fitW, fitD);
  return rec.fit();
}
function propHang(name, group, scale) {
  const rec = { g: group, model: name };
  rec.fit = () => fitHangModel(group, name, scale);
  trapGroups.push(rec);
  loadTrapModel(name, 1, 1);
  return rec.fit();
}
function spikeTrap(x, z, off = 0) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x8d8d8d, metalness: .75, roughness: .35 });
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const c = new THREE.Mesh(new THREE.ConeGeometry(.085, .62, 6), m); c.position.set(-.45 + i * .3, .3, -.4 + j * .4); g.add(c); }
  g.position.set(x, 0, z); scene.add(g);
  const col = { minX: x - .6, maxX: x + .6, minZ: z - .75, maxZ: z + .75, id: 'spike', lvl: 0 }; walls.push(col);
  const rec = { g, col, off, model: 'dungeon-spike-trap' }; trapGroups.push(rec); catSpikes.push(rec);
  rec.fit = () => {
    const ok = fitTrapModel(g, 'dungeon-spike-trap', 1.35, 1.55);
    if (ok) g.children.forEach(c => { if (c.geometry && c.geometry.type === 'ConeGeometry') c.visible = false; });
    return ok;
  };
  loadTrapModel('dungeon-spike-trap', 1.35, 1.55);
  rec.fit();
}
const catDarts = [];
window.__catDarts = catDarts;
const dartGeo = new THREE.CylinderGeometry(.018, .018, .52, 5);
const dartMat = new THREE.MeshStandardMaterial({ color: 0x6b5334, metalness: .35, roughness: .7 });
// Wall-mounted dart trap: the CC0 plate from tevy sits flush on a wall and fires
// a dart straight out across the corridor on a fixed cycle.
function dartTrap(x, y, z, ry) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  const rec = { g, model: 'dungeon-dart-trap-plate' };
  rec.fit = () => {
    const p = trapProto['dungeon-dart-trap-plate']; if (!p) return false;
    const o = p.src.clone(true); o.scale.setScalar(1.45);
    o.traverse(n => { if (n.isMesh) { n.castShadow = !isTouch; n.receiveShadow = !isTouch; } });
    g.add(o); g.userData.__model = 'dungeon-dart-trap-plate'; return true;
  };
  trapGroups.push(rec);
  loadTrapModel('dungeon-dart-trap-plate', 1, 1);
  rec.fit();
  catDarts.push({ g, x, y, z, ry, t: .6 + Math.random() * 1.6, shots: [] });
}
function catDartTick(dt) {
  for (const d of catDarts) {
    d.t -= dt;
    if (d.t <= 0) {
      d.t = 2.2;
      const dx = Math.sin(d.ry), dz = Math.cos(d.ry);
      const m = new THREE.Mesh(dartGeo, dartMat);
      m.position.set(d.x + dx * .22, d.y, d.z + dz * .22);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, 0, dz));
      scene.add(m);
      d.shots.push({ m, dx, dz, life: .85 });
    }
    for (let i = d.shots.length - 1; i >= 0; i--) {
      const s = d.shots[i];
      const px0 = s.m.position.x, pz0 = s.m.position.z;
      s.m.position.x += s.dx * 9 * dt; s.m.position.z += s.dz * 9 * dt; s.life -= dt;
      // Swept test: at a low frame rate one step can cross the whole corridor.
      const xa = Math.min(px0, s.m.position.x) - .45, xb = Math.max(px0, s.m.position.x) + .45;
      const za = Math.min(pz0, s.m.position.z) - .45, zb = Math.max(pz0, s.m.position.z) + .45;
      if (player.position.x > xa && player.position.x < xb && player.position.z > za && player.position.z < zb && jy < 1.7) { hurt(12); s.life = 0; }
      if (s.life <= 0) { scene.remove(s.m); d.shots.splice(i, 1); }
    }
  }
}
function bladeTrap(x, off = 0) {
  const piv = new THREE.Group(); piv.position.set(x, 3.35, 0); scene.add(piv);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(.10, 2.0, .10), new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: .7, roughness: .5 })); arm.position.y = -1.0; piv.add(arm);
  const bl = new THREE.Mesh(new THREE.BoxGeometry(1.3, .70, .06), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: .85, roughness: .3 })); bl.position.y = -1.85; bl.rotation.z = Math.PI / 2; piv.add(bl);
  const col = { minX: x - 1.3, maxX: x + 1.3, minZ: -.3, maxZ: .3, id: 'blade', lvl: 0 }; walls.push(col);
  const rec = { g: piv, piv, col, off, model: 'dungeon-pendulum-blade' };
  rec.fit = () => fitHangModel(piv, 'dungeon-pendulum-blade', 0.74);
  trapGroups.push(rec); catBlades.push(rec);
  loadTrapModel('dungeon-pendulum-blade', 1, 1);
  if (rec.fit()) { arm.visible = false; bl.visible = false; }
}
function pressurePlate(x, z, idx) {
  const m = new THREE.MeshStandardMaterial({ color: 0x7d7362, roughness: .9, emissive: 0x000000 });
  const p = new THREE.Mesh(new THREE.BoxGeometry(.95, .08, .95), m); p.position.set(x, .05, z); scene.add(p);
  const gold = new THREE.MeshStandardMaterial({color:0xb58a48,metalness:.62,roughness:.42,emissive:0x1d1004});
  const glyph = new THREE.Group(); glyph.position.set(x,.105,z); scene.add(glyph);
  if(idx===0){ // Eye of Horus
    const eye=new THREE.Mesh(new THREE.TorusGeometry(.23,.045,6,16),gold); eye.scale.y=.58; glyph.add(eye);
    const pupil=new THREE.Mesh(new THREE.SphereGeometry(.075,8,6),gold); pupil.position.z=.045; glyph.add(pupil);
    const tail=new THREE.Mesh(new THREE.BoxGeometry(.055,.3,.04),gold); tail.position.set(.2,-.15,.02); tail.rotation.z=-.5; glyph.add(tail);
  }else if(idx===1){ // Solar disc and rays
    const sun=new THREE.Mesh(new THREE.TorusGeometry(.19,.055,6,16),gold); glyph.add(sun);
    for(let k=0;k<8;k++){const ray=new THREE.Mesh(new THREE.BoxGeometry(.045,.14,.035),gold);const a=k*Math.PI/4;ray.position.set(Math.sin(a)*.34,Math.cos(a)*.34,0);ray.rotation.z=-a;glyph.add(ray);}
  }else if(idx===2){ // Scarab
    const body=new THREE.Mesh(new THREE.SphereGeometry(.16,9,7),gold);body.scale.set(.72,1.35,.45);glyph.add(body);
    for(const side of [-1,1]){const wing=new THREE.Mesh(new THREE.BoxGeometry(.19,.3,.035),gold);wing.position.x=side*.17;wing.rotation.z=side*.28;glyph.add(wing);}
    const head=new THREE.Mesh(new THREE.SphereGeometry(.075,8,6),gold);head.position.y=.22;glyph.add(head);
  }else{ // Feather of Ma'at
    const feather=new THREE.Mesh(new THREE.ConeGeometry(.15,.5,5),gold);feather.rotation.z=-.25;glyph.add(feather);
    const stem=new THREE.Mesh(new THREE.BoxGeometry(.035,.58,.035),gold);stem.rotation.z=-.25;glyph.add(stem);
  }
  catPlates.push({ p, m, idx, glyph });
  const names=['عين حورس','قرص الشمس','الجعران','ريشة ماعت'];
  thing(x, z, 'تفاعل مع رمز ' + names[idx], () => {
    if (S.plates[idx]) return;
    if (CAT_ORDER[S.plateIdx] === idx) {
      S.plates[idx] = true; S.plateIdx++; m.emissive.setHex(0xffaa33); m.emissiveIntensity = 1.2; glyph.scale.setScalar(1.14); sfxPickup(); sub('استجاب النقش الحجري... (' + S.plateIdx + '/4)', 2500);
      if (S.plateIdx === 4) { catDoor.open = true; sfxStoneDoor(); sub('اتزنت الرموز الأربعة. الباب الحجري نزل في الأرض.', 5000); }
    } else { S.plates = [false, false, false, false]; S.plateIdx = 0; catPlates.forEach(o => { o.m.emissive.setHex(0x000000); o.m.emissiveIntensity = 0; o.glyph.scale.setScalar(1); }); sfxWrong(); sub('اهتزت الأرض ورفضت الرموز. لازم تعيد المحاولة.', 3000); }
    objective();
  }, null, () => S.ch === 3 && !S.plates[idx]);
}
function catTick(dt) {
  if (!catBuilt || S.ch !== 3) return;
  const t = clock.elapsedTime; if (hurtT > 0) hurtT -= dt;
  for (const s of catSpikes) {
    const ph = (t * (catAlarm ? .9 : .55) + s.off) % 1, up = ph < .5;
    const y = up ? 0 : -.95; s.g.position.y += (y - s.g.position.y) * Math.min(1, dt * 9);
    s.col.open = true; const sx = s.g.position.x, sz = s.g.position.z; if (s.g.position.y > -.35 && Math.abs(player.position.x - sx) < .75 && Math.abs(player.position.z - sz) < .85 && jy < .45) hurt(25);
  }
  for (const b of catBlades) {
    b.piv.rotation.x = Math.sin(t * (catAlarm ? 2.2 : 1.5) + b.off) * 1.0;
    b.col.open = true; { const bm = b.piv.children[1], wp = bm.getWorldPosition(new THREE.Vector3()); if (Math.abs(player.position.x - wp.x) < .95 && Math.abs(player.position.z - wp.z) < .6 && jy < .7) hurt(20); }
  }
  catDartTick(dt);
  if (catDoor) { catDoor.t += ((catDoor.open ? 1 : 0) - catDoor.t) * Math.min(1, dt * 2); catDoor.piv.position.y = -catDoor.t * 3.2; catDoor.col.open = catDoor.t > .5; }
  catPoolT -= dt;
  if (catPoolT <= 0) { catPoolT = .25; const px = player.position.x, pz = player.position.z;
    for (const o of catLights) o.d = Math.hypot(o.pos.x - px, o.pos.z - pz);
    const near = catLights.slice().sort((a, b) => a.d - b.d); catPool.forEach((l, i) => { l.userData.src = near[i] || null; });
    for (const k of catCull) { const m = models[k]; if (m) m.visible = Math.hypot(m.position.x - px, m.position.z - pz) < 30; } }
  if (catSpot && catPool[0]) { const o = catPool[0].userData.src;
    if (o) { const wob = Math.sin(t * 6.3) * .12;
      catSpot.position.set(o.pos.x + wob, o.pos.y + 2.4, o.pos.z + Math.cos(t * 5.1) * .12);
      catSpot.target.position.set(o.pos.x, 0, o.pos.z); catSpot.target.updateMatrixWorld();
      catSpot.intensity = 4.2 * (.86 + Math.sin(t * 11.3) * .1 + Math.sin(t * 23.7) * .06); }
    else catSpot.intensity = 0; }
  catPool.forEach(l => { const o = l.userData.src; if (!o) { l.intensity = 0; return; } const f = .85 + Math.sin(t * 9 + o.pos.x) * .1 + Math.sin(t * 23 + o.pos.z) * .05; l.position.copy(o.pos); l.intensity = o.base * f; });
  for (const o of catLights) { const f = .85 + Math.sin(t * 9 + o.pos.x) * .1; if (o.flame) o.flame.material.emissiveIntensity = 2.6 * f; }
}
// Braziers, side sarcophagi and stelae: the catacombs walls were bare boxes, and a
// mummy needs something to be seen against. Braziers feed the existing light pool.
function brazier(x, z, y = 0) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x3a342b, roughness: .95 });
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.32, .36, .12, 10), stone); foot.position.y = .06; g.add(foot);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.085, .13, .82, 8), stone); stem.position.y = .47; g.add(stem);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.36, .2, .3, 10), stone); bowl.position.y = .99; g.add(bowl);
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(.30, .30, .07, 16), new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 1 })); coals.position.y = 1.1; g.add(coals);
  const emberM = new THREE.MeshStandardMaterial({ color: 0xff8a30, emissive: 0xff5a12, emissiveIntensity: 1.05, roughness: 1 });
  for (let i = 0; i < 12; i++) { const ea = i * 2.1 + Math.random(), er = Math.random() * .23;
    const em = new THREE.Mesh(new THREE.SphereGeometry(.026 + Math.random() * .022, 6, 5), emberM);
    em.position.set(Math.cos(ea) * er, 1.13 + Math.random() * .015, Math.sin(ea) * er); g.add(em); }
  const flame = fireGroup(.60); flame.position.y = 1.13; g.add(flame);
  g.traverse(o => { if (o.isMesh) o.castShadow = !isTouch; });
  g.position.set(x, y, z); scene.add(g);
  catLights.push({ pos: new THREE.Vector3(x, 1.45, z), flame: null, base: 5.4 });
  return g;
}
// Hieroglyph painting: canvas paths that read as Egyptian signs (eye, ankh,
// falcon, scarab, snake, boat, water, feather, sun, owl, djed, lotus, reed),
// laid out in columns and registers like a tomb wall, so the hall does not
// read as geometric symbols.
function hg(c, k, x, y, s) {
  const P = (pts, close, fill) => { c.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? c.lineTo(x + pts[i] * s, y + pts[i + 1] * s) : c.moveTo(x + pts[i] * s, y + pts[i + 1] * s); if (close) c.closePath(); fill ? c.fill() : c.stroke(); };
  const A = (cx, cy, r, a0, a1, fill) => { c.beginPath(); c.arc(x + cx * s, y + cy * s, r * s, a0, a1); fill ? c.fill() : c.stroke(); };
  switch (k) {
    case 0: // wedjat eye
      c.beginPath(); c.moveTo(x + .06 * s, y + .5 * s); c.quadraticCurveTo(x + .5 * s, y + .2 * s, x + .94 * s, y + .48 * s); c.quadraticCurveTo(x + .5 * s, y + .8 * s, x + .06 * s, y + .5 * s); c.stroke();
      A(.5, .5, .12, 0, 6.3, true);
      P([.08, .3, .9, .24], false, false);
      c.beginPath(); c.moveTo(x + .9 * s, y + .6 * s); c.quadraticCurveTo(x + 1.02 * s, y + .82 * s, x + .82 * s, y + .92 * s); c.stroke();
      P([.5, .78, .5, .98], false, false); break;
    case 1: // ankh
      A(.5, .24, .17, 0, 6.3, false); P([.5, .41, .5, 1], false, false); P([.24, .55, .76, .55], false, false); break;
    case 2: // falcon
      c.beginPath(); c.ellipse(x + .45 * s, y + .58 * s, .24 * s, .3 * s, -.15, 0, 6.3); c.stroke();
      A(.62, .22, .13, 0, 6.3, false); P([.73, .22, .92, .28, .73, .34], true, true);
      c.beginPath(); c.moveTo(x + .3 * s, y + .45 * s); c.quadraticCurveTo(x + .52 * s, y + .5 * s, x + .62 * s, y + .72 * s); c.stroke();
      P([.38, .86, .38, 1, .5, .86, .5, 1], false, false); P([.28, .62, .12, .8], false, false); break;
    case 3: // scarab
      c.beginPath(); c.ellipse(x + .5 * s, y + .56 * s, .25 * s, .29 * s, 0, 0, 6.3); c.stroke();
      A(.5, .22, .14, Math.PI, 2 * Math.PI, false); P([.5, .42, .5, .84], false, false);
      P([.28, .4, .1, .26, .28, .56, .06, .5, .28, .7, .1, .84], false, false);
      P([.72, .4, .9, .26, .72, .56, .94, .5, .72, .7, .9, .84], false, false); break;
    case 4: // uraeus snake
      c.beginPath(); c.moveTo(x + .2 * s, y + .95 * s); c.bezierCurveTo(x + .55 * s, y + .85 * s, x + .2 * s, y + .5 * s, x + .55 * s, y + .38 * s); c.bezierCurveTo(x + .78 * s, y + .3 * s, x + .78 * s, y + .2 * s, x + .62 * s, y + .16 * s); c.stroke();
      A(.6, .16, .1, 0, 6.3, false); P([.52, .16, .3, .08], false, false); break;
    case 5: // boat
      c.beginPath(); c.moveTo(x + .04 * s, y + .58 * s); c.quadraticCurveTo(x + .5 * s, y + .95 * s, x + .96 * s, y + .56 * s); c.stroke();
      P([.1, .6, .1, .3, .3, .3, .3, .6], false, false); P([.4, .6, .4, .26, .62, .26, .62, .6], false, false);
      P([.72, .6, .72, .34], false, false); P([.2, .78, .2, .92], false, false); P([.55, .8, .55, .94], false, false); break;
    case 6: // water
      for (let r = 0; r < 3; r++) { const yy = .28 + r * .24; let d = ''; for (let i = 0; i <= 6; i++) d += (i ? 'L' : 'M') + (x + (.06 + i * .145) * s) + ' ' + (y + (yy + (i % 2 ? -.06 : .06)) * s) + ' '; c.beginPath(); c.stroke(new Path2D(d)); } break;
    case 7: // maat feather
      c.beginPath(); c.moveTo(x + .5 * s, y + .04 * s); c.quadraticCurveTo(x + .84 * s, y + .5 * s, x + .5 * s, y + .98 * s); c.quadraticCurveTo(x + .16 * s, y + .5 * s, x + .5 * s, y + .04 * s); c.stroke();
      P([.5, .14, .5, .92], false, false); P([.5, .34, .68, .26], false, false); P([.5, .52, .7, .44], false, false); break;
    case 8: // sun disk
      A(.5, .5, .27, 0, 6.3, false); A(.5, .5, .1, 0, 6.3, true); P([.5, .2, .5, .04], false, false); P([.5, .8, .5, .96], false, false); break;
    case 9: // owl
      c.beginPath(); c.ellipse(x + .5 * s, y + .6 * s, .26 * s, .32 * s, 0, 0, 6.3); c.stroke();
      A(.36, .3, .1, 0, 6.3, false); A(.64, .3, .1, 0, 6.3, false); A(.36, .3, .035, 0, 6.3, true); A(.64, .3, .035, 0, 6.3, true);
      P([.5, .34, .5, .44, .58, .42], false, false); P([.36, .9, .36, .98], false, false); P([.64, .9, .64, .98], false, false); break;
    case 10: // djed pillar
      P([.3, .14, .7, .14, .7, .98, .3, .98], true, false);
      for (let i = 0; i < 4; i++) P([.3, .3 + i * .14, .7, .3 + i * .14], false, false); break;
    case 11: // lotus
      P([.5, .98, .5, .5], false, false);
      c.beginPath(); c.moveTo(x + .5 * s, y + .52 * s); c.quadraticCurveTo(x + .16 * s, y + .34 * s, x + .3 * s, y + .06 * s); c.quadraticCurveTo(x + .5 * s, y + .3 * s, x + .5 * s, y + .52 * s); c.stroke();
      c.beginPath(); c.moveTo(x + .5 * s, y + .52 * s); c.quadraticCurveTo(x + .84 * s, y + .34 * s, x + .7 * s, y + .06 * s); c.quadraticCurveTo(x + .5 * s, y + .3 * s, x + .5 * s, y + .52 * s); c.stroke();
      P([.18, .52, .5, .38, .82, .52], false, false); break;
    default: // reed leaf
      c.beginPath(); c.moveTo(x + .42 * s, y + .98 * s); c.quadraticCurveTo(x + .3 * s, y + .4 * s, x + .62 * s, y + .04 * s); c.quadraticCurveTo(x + .7 * s, y + .5 * s, x + .58 * s, y + .98 * s); c.stroke();
      P([.5, .9, .5, .2], false, false);
  }
}
let hieroWallCache = null;
const EGY_PAL = ['#1d4a8a', '#2f6b4f', '#b8792e', '#8a3b28', '#243b63'];
function hieroWallTex() {
  if (hieroWallCache) return hieroWallCache;
  hieroWallCache = canvasTex(512, 768, (c, w, h) => {
    c.fillStyle = '#8a8168'; c.fillRect(0, 0, w, h);
    noise(c, w, h, 2600, .07);
    // kheker frieze, painted in the Egyptian palette
    for (let i = 0; i < 10; i++) {
      c.fillStyle = i % 2 ? '#b8792e' : '#1d4a8a';
      c.fillRect(6 + i * 51, 8, 40, 26);
      c.fillStyle = i % 2 ? '#8a3b28' : '#2f6b4f';
      c.fillRect(16 + i * 51, 14, 20, 14);
    }
    c.strokeStyle = '#3f3a2e'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 44); c.lineTo(w, 44); c.stroke();
    const cols = 4, cw2 = w / cols;
    c.strokeStyle = '#6a6150'; c.lineWidth = 4;
    for (let i = 1; i < cols; i++) { c.beginPath(); c.moveTo(i * cw2, 44); c.lineTo(i * cw2, h - 74); c.stroke(); }
    c.strokeStyle = '#4a4436'; c.lineWidth = 3;
    for (let r = 0; r < 6; r++) { const y = 54 + r * 108; c.beginPath(); c.moveTo(0, y + 100); c.lineTo(w, y + 100); c.stroke(); }
    for (let col = 0; col < cols; col++) for (let r = 0; r < 6; r++) {
      const k = (col * 5 + r * 3) % 13, s = 72, x = col * cw2 + (cw2 - s) / 2, y = 54 + r * 108 + 12;
      c.strokeStyle = EGY_PAL[(col + r) % EGY_PAL.length]; c.lineWidth = 4; c.fillStyle = EGY_PAL[(col + r + 2) % EGY_PAL.length];
      // a cartouche around one sign per column, the way a royal name is ringed
      if (r === 2 && (col === 1 || col === 3)) {
        c.strokeStyle = '#8a3b28'; c.lineWidth = 4;
        c.beginPath(); c.ellipse(x + s / 2, y + s / 2, s * .52, s * .62, 0, 0, 6.3); c.stroke();
        c.beginPath(); c.moveTo(x + s * .04, y + s * 1.06); c.lineTo(x + s * .96, y + s * 1.06); c.stroke();
      }
      hg(c, k, x, y, s);
    }
    // painted dado: three colour bands along the floor line
    const bands = ['#1d4a8a', '#b8792e', '#8a3b28'];
    bands.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, h - 62 + i * 18, w, 14); });
    noise(c, w, h, 1100, .05);
  }, [1, 1]);
  return hieroWallCache;
}
let hieroSceneCache = null;
function hieroSceneTex() {
  if (hieroSceneCache) return hieroSceneCache;
  hieroSceneCache = canvasTex(512, 768, (c, w, h) => {
    c.fillStyle = '#8a8168'; c.fillRect(0, 0, w, h);
    noise(c, w, h, 2400, .07);
    for (let i = 0; i < 10; i++) { c.fillStyle = i % 2 ? '#b8792e' : '#1d4a8a'; c.fillRect(6 + i * 51, 8, 40, 24); }
    c.strokeStyle = '#4a4436'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 42); c.lineTo(w, 42); c.stroke();
    c.beginPath(); c.moveTo(0, h - 96); c.lineTo(w, h - 96); c.stroke();
    // a royal cartouche under a winged sun disk, the way a tomb wall names its owner
    const ink = '#243b63', warm = '#8a3b28', cx = 256, cy = 300;
    c.strokeStyle = warm; c.lineWidth = 6;
    c.beginPath(); c.ellipse(cx, cy, 92, 210, 0, 0, 6.3); c.stroke();
    c.beginPath(); c.moveTo(cx - 108, cy + 218); c.lineTo(cx + 108, cy + 218); c.stroke();
    for (let r = 0; r < 4; r++) {
      c.strokeStyle = EGY_PAL[r % EGY_PAL.length]; c.lineWidth = 5; c.fillStyle = EGY_PAL[(r + 2) % EGY_PAL.length];
      hg(c, (r * 3 + 2) % 13, cx - 40, cy - 178 + r * 100, 82);
    }
    // winged disk above the cartouche
    c.strokeStyle = '#b8792e'; c.fillStyle = '#b8792e'; c.lineWidth = 5;
    c.beginPath(); c.arc(cx, 118, 26, 0, 6.3); c.stroke();
    for (const sg of [-1, 1]) for (let f = 0; f < 4; f++) {
      c.beginPath(); c.moveTo(cx + sg * 30, 100 + f * 9); c.quadraticCurveTo(cx + sg * 90, 96 + f * 9, cx + sg * 150, 112 + f * 9); c.stroke();
    }
    // columns of signs either side of the cartouche
    for (let r = 0; r < 5; r++) {
      c.strokeStyle = EGY_PAL[(r + 1) % EGY_PAL.length]; c.lineWidth = 4; c.fillStyle = EGY_PAL[(r + 3) % EGY_PAL.length];
      hg(c, (r * 4 + 1) % 13, 396, 66 + r * 128, 84);
      c.strokeStyle = EGY_PAL[(r + 2) % EGY_PAL.length]; c.fillStyle = EGY_PAL[(r + 4) % EGY_PAL.length];
      hg(c, (r * 5 + 3) % 13, 30, 66 + r * 128, 84);
    }
    c.strokeStyle = '#4a4436'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(126, 56); c.lineTo(126, h - 100); c.stroke();
    c.beginPath(); c.moveTo(382, 56); c.lineTo(382, h - 100); c.stroke();
    c.strokeStyle = '#4a4436'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(372, 60); c.lineTo(372, h - 96); c.stroke();
    const bands = ['#1d4a8a', '#b8792e', '#8a3b28'];
    bands.forEach((col, i) => { c.fillStyle = col; c.fillRect(0, h - 92 + i * 26, w, 20); });
    noise(c, w, h, 900, .05);
  }, [1, 1]);
  return hieroSceneCache;
}
let ceilBandCache = null;
function ceilingBandTex() {
  if (ceilBandCache) return ceilBandCache;
  ceilBandCache = canvasTex(1024, 256, (c, w, h) => {
    c.fillStyle = '#1d2a46'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d8b45a';
    for (let i = 0; i < 12; i++) { c.fillRect(20 + i * 84, 12, 6, 6); c.fillRect(20 + i * 84, h - 18, 6, 6); }
    // winged sun disk with two cartouches
    const cx = w / 2, cy = h / 2;
    c.strokeStyle = '#c8a24a'; c.fillStyle = '#c8a24a'; c.lineWidth = 5;
    c.beginPath(); c.arc(cx, cy, 34, 0, 6.3); c.stroke();
    c.beginPath(); c.arc(cx, cy, 16, 0, 6.3); c.fill();
    for (const sg of [-1, 1]) {
      for (let f = 0; f < 5; f++) {
        const len = 190 - f * 26, yy = cy - 26 + f * 12;
        c.beginPath(); c.moveTo(cx + sg * 40, yy); c.quadraticCurveTo(cx + sg * (40 + len * .6), yy - 14, cx + sg * (40 + len), yy + 6); c.stroke();
      }
      c.beginPath(); c.ellipse(cx + sg * 250, cy, 26, 40, 0, 0, 6.3); c.stroke();
      c.beginPath(); c.moveTo(cx + sg * 224, cy + 44); c.lineTo(cx + sg * 276, cy + 44); c.stroke();
    }
    noise(c, w, h, 1200, .06);
  }, [1, 1]);
  return ceilBandCache;
}
const glyphTex = hieroWallTex;
function ceilPaintTex(rx, rz) {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#1d2a46'; c.fillRect(0, 0, w, h);
    noise(c, w, h, 1400, .07);
    c.fillStyle = '#d8b45a';
    for (let ry2 = 0; ry2 < 5; ry2++) for (let cx = 0; cx < 5; cx++) {
      const x = 26 + cx * 51 + (ry2 % 2 ? 25 : 0), y = 26 + ry2 * 51;
      c.beginPath();
      for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * .8, r2 = k % 2 ? 4 : 10; const px = x + Math.cos(a) * r2, py = y + Math.sin(a) * r2; k ? c.lineTo(px, py) : c.moveTo(px, py); }
      c.closePath(); c.fill();
    }
    c.strokeStyle = 'rgba(200,170,90,.35)'; c.lineWidth = 2;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, i * 64 + 32); c.lineTo(w, i * 64 + 32); c.stroke(); }
  }, [rx, rz]);
}
function ceilingBand(x0, x1, z, wid, y) {
  const t = ceilingBandTex().clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, (x1 - x0) / 7), 1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, wid), new THREE.MeshStandardMaterial({ map: t, color: 0xc8cfe0, roughness: 1, side: THREE.DoubleSide }));
  m.rotation.x = Math.PI / 2; m.position.set((x0 + x1) / 2, y, z); scene.add(m); return m;
}
function paintedCeiling(x0, x1, z0, z1, y) {
  // The ceiling is lit from the floor, so on its own it reads as a black hole.
  // A faint self-lit copy of the same painting keeps the stars readable without
  // adding a single light to the phone's shader.
  const ct = ceilPaintTex(Math.max(1, Math.round((x1 - x0) / 3)), Math.max(1, Math.round((z1 - z0) / 3)));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map: ct, emissiveMap: ct, emissive: 0xffffff, emissiveIntensity: .34, color: 0xa9b4c6, roughness: 1, side: THREE.DoubleSide }));
  m.rotation.x = Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); scene.add(m); return m;
}
let friezeCache = null;
let stoneFloorCache = null;
function stoneFloorTex() {
  if (stoneFloorCache) return stoneFloorCache;
  stoneFloorCache = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#5f584a'; c.fillRect(0, 0, w, h);
    noise(c, w, h, 9000, .10);
    const cols = 4, rows = 4, sw = w / cols, sh = h / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * sw * .5;
      for (let q = 0; q < cols; q++) {
        const x0 = (q * sw + off) % w, y0 = r * sh;
        const g = 96 + Math.floor(Math.random() * 26);
        c.fillStyle = 'rgb(' + (g + 20) + ',' + (g + 9) + ',' + (g - 14) + ')';
        c.fillRect(x0 + 3, y0 + 3, sw - 6, sh - 6);
        if (x0 + sw > w) c.fillRect(x0 - w + 3, y0 + 3, sw - 6, sh - 6);
        c.fillStyle = 'rgba(40,34,26,.26)';
        for (let k = 0; k < 5; k++) c.fillRect(x0 + 6 + Math.random() * (sw - 20), y0 + 6 + Math.random() * (sh - 20), 3 + Math.random() * 7, 2 + Math.random() * 4);
        c.strokeStyle = 'rgba(52,44,34,.32)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(x0 + 8, y0 + sh * .5); c.lineTo(x0 + sw - 10, y0 + sh * .5 + (Math.random() * 10 - 5)); c.stroke();
      }
    }
    c.strokeStyle = 'rgba(30,25,19,.7)'; c.lineWidth = 2;
    for (let r = 0; r <= rows; r++) { c.beginPath(); c.moveTo(0, r * sh); c.lineTo(w, r * sh); c.stroke(); }
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * sw * .5;
      for (let q = 0; q <= cols; q++) { const x0 = (q * sw + off) % w; c.beginPath(); c.moveTo(x0, r * sh); c.lineTo(x0, (r + 1) * sh); c.stroke(); }
    }
  }, [12, 4]);
  return stoneFloorCache;
}
function friezeTex() {
  if (friezeCache) return friezeCache;
  friezeCache = canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = '#8a8168'; c.fillRect(0, 0, w, h);
    noise(c, w, h, 900, .06);
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#1d4a8a' : '#b8792e';
      c.fillRect(i * 32 + 2, 8, 26, 30);
      c.fillStyle = i % 2 ? '#8a3b28' : '#2f6b4f';
      c.fillRect(i * 32 + 7, 14, 16, 18);
    }
    c.strokeStyle = '#4a4436'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(0, 42); c.lineTo(w, 42); c.stroke();
    c.beginPath(); c.moveTo(0, h - 12); c.lineTo(w, h - 12); c.stroke();
    for (let i = 0; i < 8; i++) {
      c.strokeStyle = EGY_PAL[i % EGY_PAL.length]; c.fillStyle = EGY_PAL[(i + 2) % EGY_PAL.length]; c.lineWidth = 3;
      hg(c, (i * 5 + 1) % 13, i * 64 + 14, 50, 44);
    }
  }, [1, 1]);
  return friezeCache;
}
function wallBand(x0, x1, z, y, h, ry, tex, repX) {
  const t = tex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, repX), 1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, h), new THREE.MeshStandardMaterial({ map: t, color: 0xf0e6cf, roughness: 1, side: THREE.DoubleSide }));
  m.position.set((x0 + x1) / 2, y, z); m.rotation.y = ry; m.receiveShadow = !isTouch; scene.add(m); return m;
}
function wallBandZ(x, z0, z1, y, h, ry, tex, repX) {
  const t = tex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, repX), 1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, h), new THREE.MeshStandardMaterial({ map: t, color: 0xf0e6cf, roughness: 1, side: THREE.DoubleSide }));
  m.position.set(x, y, (z0 + z1) / 2); m.rotation.y = ry; m.receiveShadow = !isTouch; scene.add(m); return m;
}
function reliefPanel(x, y, z, ry, w = 1.5, h = 2.2, tex = null) {
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + .12, h + .12, .1), new THREE.MeshStandardMaterial({ map: sandTex, color: 0x8d846f, roughness: 1 }));
  frame.position.set(x, y, z); frame.rotation.y = ry;
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex || hieroWallTex(), color: 0xffffff, roughness: 1, side: THREE.DoubleSide }));
  inner.position.set(0, 0, .06); frame.add(inner);
  // the frame is rotated to face either way, so the painted face is put on both
  // sides; otherwise a panel on the far wall shows only the back of its box
  const inner2 = inner.clone(); inner2.position.set(0, 0, -.06); frame.add(inner2);
  frame.traverse(o => { if (o.isMesh) { o.castShadow = !isTouch; o.receiveShadow = !isTouch; } });
  scene.add(frame); return frame;
}
function egyptCoffin(x, z, ry) {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ map: sandTex, color: 0xc2b79c, roughness: .92 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: .62, roughness: .42, emissive: 0x140e03 });
  const lapis = new THREE.MeshStandardMaterial({ color: 0x1b2f52, roughness: .6, metalness: .18 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x241f16, roughness: .85 });
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(.92, .16, .52), stone); plinth.position.y = .08; g.add(plinth);
  // upright case, narrow at the feet and wide at the shoulders
  const H = 1.78, geo = new THREE.BoxGeometry(.84, H, .5, 1, 10, 1);
  const pa = geo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const t = (pa.getY(i) + H / 2) / H;
    pa.setX(i, pa.getX(i) * (.58 + .42 * Math.pow(t, .85)));
    pa.setZ(i, pa.getZ(i) * (.86 + .14 * t));
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, stone); body.position.y = .16 + H / 2; g.add(body);
  // painted register down the front, gold bands at the shoulders and feet
  const front = new THREE.Mesh(new THREE.PlaneGeometry(.42, 1.28), new THREE.MeshStandardMaterial({ map: hieroWallTex(), color: 0xf2e8d0, roughness: 1 }));
  front.position.set(0, .16 + H * .46, .255); g.add(front);
  const bandT = new THREE.Mesh(new THREE.BoxGeometry(.86, .1, .54), gold); bandT.position.y = .16 + H - .1; g.add(bandT);
  const bandB = new THREE.Mesh(new THREE.BoxGeometry(.6, .09, .52), gold); bandB.position.y = .2; g.add(bandB);
  // registers on the flanks too, so the case is dressed from every angle
  [-1, 1].forEach(sg => {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(.3, 1.24), new THREE.MeshStandardMaterial({ map: hieroWallTex(), color: 0xe8dcc4, roughness: 1 }));
    side.position.set(sg * .38, .16 + H * .46, 0); side.rotation.y = sg > 0 ? Math.PI / 2 : -Math.PI / 2; g.add(side);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(.02, 1.4, .3), gold); rib.position.set(sg * .395, .16 + H * .46, 0); g.add(rib);
  });
  // mask: face, nemes headdress, forehead band, eyes, nose, beard
  const nemes = new THREE.Mesh(new THREE.BoxGeometry(.5, .4, .36), lapis); nemes.position.set(0, .16 + H + .1, -.03); g.add(nemes);
  [-1, 1].forEach(sg => { const fl = new THREE.Mesh(new THREE.BoxGeometry(.12, .42, .2), lapis); fl.position.set(sg * .23, .16 + H - .1, .04); g.add(fl); });
  [-1, 1].forEach(sg => { for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(.51, .022, .37), gold); st.position.set(0, .16 + H + .24 - i * .11, -.03); g.add(st); } });
  // carved mask: one lathed head profile, smooth from crown to chin, no stacked boxes
  const y0 = .16 + H + .1, fg = new THREE.Group();
  const headProf = [[.016,-.170],[.050,-.154],[.078,-.124],[.099,-.084],[.113,-.042],[.117,0],[.111,.046],[.099,.082],[.075,.112],[.045,.134],[0,.148]]
    .map(q => new THREE.Vector2(q[0], q[1]));
  const skull = new THREE.Mesh(new THREE.LatheGeometry(headProf, 26), stone);
  skull.scale.set(1, 1, 1.06); skull.position.set(0, y0, .095); fg.add(skull);
  const browRidge = new THREE.Mesh(new THREE.CapsuleGeometry(.024, .16, 3, 8), stone);
  browRidge.rotation.z = Math.PI / 2; browRidge.position.set(0, y0 + .082, .196); fg.add(browRidge);
  [-1, 1].forEach(sg => {
    const socket = new THREE.Mesh(new THREE.BoxGeometry(.082, .046, .03), dark); socket.position.set(sg * .06, y0 + .05, .206); fg.add(socket);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(.058, .028, .02), new THREE.MeshStandardMaterial({ color: 0xe6ddc6, roughness: .8 })); eye.position.set(sg * .06, y0 + .05, .216); fg.add(eye);
    const pupil = new THREE.Mesh(new THREE.BoxGeometry(.024, .022, .012), dark); pupil.position.set(sg * .06, y0 + .05, .223); fg.add(pupil);
    const kohl = new THREE.Mesh(new THREE.BoxGeometry(.115, .013, .014), lapis); kohl.position.set(sg * .075, y0 + .05, .222); kohl.rotation.z = sg * .06; fg.add(kohl);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(.09, .016, .02), lapis); brow.position.set(sg * .06, y0 + .078, .225); brow.rotation.z = sg * -.14; fg.add(brow);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(.037, 12, 10), stone); ear.scale.set(.62, 1, .85); ear.position.set(sg * .112, y0 - .012, .118); fg.add(ear);
  });
  const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(.019, .085, 3, 8), stone); noseBridge.position.set(0, y0 + .012, .212); fg.add(noseBridge);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(.034, 12, 10), stone); noseTip.scale.set(1, .85, 1.05); noseTip.position.set(0, y0 - .046, .218); fg.add(noseTip);
  const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(.015, .07, 3, 8), stone); upperLip.rotation.z = Math.PI / 2; upperLip.position.set(0, y0 - .086, .206); fg.add(upperLip);
  const lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(.014, .062, 3, 8), stone); lowerLip.rotation.z = Math.PI / 2; lowerLip.position.set(0, y0 - .112, .204); fg.add(lowerLip);
  const mouthLine = new THREE.Mesh(new THREE.BoxGeometry(.078, .011, .018), dark); mouthLine.position.set(0, y0 - .099, .212); fg.add(mouthLine);
  g.add(fg);
  const head = new THREE.Mesh(new THREE.BoxGeometry(.4, .1, .34), gold); head.position.set(0, .16 + H + .26, .02); g.add(head);
  [-1, 1].forEach(sg => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(.42, .02, .31), gold); stripe.position.set(0, .16 + H + .03 - sg * .09, -.02); g.add(stripe);
  });
  [-1, 1].forEach(sg => { for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(.13, .022, .21), gold); st.position.set(sg * .23, .16 + H - i * .09 - .04, .04); g.add(st); } });
  const collar2 = new THREE.Mesh(new THREE.TorusGeometry(.21, .022, 6, 16, Math.PI), lapis); collar2.position.set(0, .16 + H - .17, .16); collar2.rotation.z = Math.PI; g.add(collar2);
  const uraeus = new THREE.Mesh(new THREE.ConeGeometry(.04, .12, 6), gold); uraeus.position.set(0, .16 + H + .33, .12); g.add(uraeus);
  const beard = new THREE.Mesh(new THREE.BoxGeometry(.07, .2, .05), lapis); beard.position.set(0, .16 + H - .1, .255); g.add(beard);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(.15, .028, 6, 14, Math.PI), gold); collar.position.set(0, .16 + H - .12, .16); collar.rotation.z = Math.PI; g.add(collar);
  [-1, 1].forEach(sg => { const arm = new THREE.Mesh(new THREE.BoxGeometry(.22, .06, .07), gold); arm.position.set(sg * .09, .16 + H - .3, .19); arm.rotation.z = sg * .3; g.add(arm); });
  g.position.set(x, 0, z); g.rotation.y = ry || 0; g.rotation.x = -.05;
  g.traverse(o => { if (o.isMesh) { o.castShadow = !isTouch; o.receiveShadow = !isTouch; } });
  scene.add(g); return g;
}
function dressTomb() {
  // painted plaster between and around the framed panels, so no wall is left bare
  wallBand(197.1, 202.95, -4.30, 1.62, 1.62, Math.PI, hieroWallTex(), 5);
  wallBand(204.75, 211.7, -4.30, 1.62, 1.62, Math.PI, hieroWallTex(), 5);
  wallBand(197.1, 202.95, -4.29, .34, .58, Math.PI, friezeTex(), 4);
  wallBand(204.75, 211.7, -4.29, .34, .58, Math.PI, friezeTex(), 4);
  wallBand(197.1, 202.95, -4.29, 2.94, .6, Math.PI, friezeTex(), 4);
  wallBand(204.75, 211.7, -4.29, 2.94, .6, Math.PI, friezeTex(), 4);
  wallBand(197.1, 211.7, -8.74, 1.52, 2.62, 0, hieroWallTex(), 9);
  wallBand(197.1, 211.7, -8.73, 2.98, .56, 0, friezeTex(), 7);
  wallBand(197.1, 211.7, -8.73, .34, .5, 0, friezeTex(), 7);
  [198.6, 202.1, 205.6, 209.1, 210.8].forEach((x, i) => reliefPanel(x, 1.55, -4.24, Math.PI, 1.5, 2.2, i % 2 ? hieroSceneTex() : null));
  [198.9, 202.8, 206.7, 210.6].forEach(x => egyptCoffin(x, -8.52, 0));
  [[197.4, -5.1], [210.6, -5.1], [197.4, -8.2], [210.6, -8.2]].forEach(([x, z]) => brazier(x, z));
  [[186.5, -1.3], [190.5, 1.3], [194.5, -1.3]].forEach(([x, z]) => brazier(x, z));
  [188, 192.5].forEach(x => reliefPanel(x, 1.4, 1.55, 0, 1.2, 1.9));
  [188, 192.5].forEach(x => reliefPanel(x, 1.4, -1.55, Math.PI, 1.2, 1.9));
  [197.6, 211.4].forEach(x => reliefPanel(x, 1.35, -4.5, Math.PI, 1.1, 1.8));
  // the approach: the same painted language along the corridors and the plate chamber
  wallBand(160.6, 195.5, -3.77, 1.52, 2.5, 0, hieroWallTex(), 12);
  wallBand(160.6, 195.5, -3.76, 2.94, .58, 0, friezeTex(), 20);
  wallBand(160.6, 195.5, -3.76, .34, .52, 0, friezeTex(), 20);
  wallBand(160.6, 195.5, 3.77, 1.52, 2.5, Math.PI, hieroWallTex(), 12);
  // the east chamber where the chapter ends: the last room on the player's
  // route was the only one still left in plain stone
  wallBand(196.4, 202.95, -3.77, 1.52, 2.5, 0, hieroWallTex(), 5);
  wallBand(204.75, 211.6, -3.77, 1.52, 2.5, 0, hieroWallTex(), 5);
  wallBand(196.4, 211.6, 3.77, 1.52, 2.5, Math.PI, hieroWallTex(), 10);
  wallBandZ(211.58, -3.8, 3.8, 1.52, 2.5, -Math.PI / 2, hieroWallTex(), 6);
  [[-3.8, -1.2], [1.2, 3.8]].forEach(([za, zb]) => wallBandZ(196.42, za, zb, 1.52, 2.5, Math.PI / 2, hieroWallTex(), 3));
  wallBand(196.4, 202.95, -3.76, 2.94, .56, 0, friezeTex(), 4);
  wallBand(204.75, 211.6, -3.76, 2.94, .56, 0, friezeTex(), 4);
  wallBand(196.4, 211.6, 3.76, 2.94, .56, Math.PI, friezeTex(), 9);
  wallBandZ(211.57, -3.8, 3.8, 2.94, .56, -Math.PI / 2, friezeTex(), 5);
  wallBand(196.4, 202.95, -3.76, .3, .5, 0, friezeTex(), 4);
  wallBand(204.75, 211.6, -3.76, .3, .5, 0, friezeTex(), 4);
  wallBand(196.4, 211.6, 3.76, .3, .5, Math.PI, friezeTex(), 9);
  ceilingCornice(196, -4, 212, -4, 0, 1);
  ceilingCornice(196, 4, 212, 4, 0, -1);
  ceilingCornice(212, -4, 212, 4, -1, 0);
  ceilingCornice(196, -4, 196, 4, 1, 0);
  // the coffin room's own side walls, which were left bare
  wallBandZ(196.42, -8.8, -4.2, 1.52, 2.5, Math.PI / 2, hieroWallTex(), 4);
  wallBandZ(211.58, -8.8, -4.2, 1.52, 2.5, -Math.PI / 2, hieroWallTex(), 4);
  wallBandZ(196.43, -8.8, -4.2, 2.94, .56, Math.PI / 2, friezeTex(), 3);
  wallBandZ(211.57, -8.8, -4.2, 2.94, .56, -Math.PI / 2, friezeTex(), 3);
  wallBandZ(196.43, -8.8, -4.2, .3, .5, Math.PI / 2, friezeTex(), 3);
  wallBandZ(211.57, -8.8, -4.2, .3, .5, -Math.PI / 2, friezeTex(), 3);
  ceilingCornice(196, -9, 196, -4, 1, 0);
  ceilingCornice(212, -9, 212, -4, -1, 0);
  // the two rooms south of the halls
  [[146.4, 174.9], [177.1, 188.9], [191.1, 211.6]].forEach(([a, b]) => {
    wallBand(a, b, 4.23, 1.52, 2.5, 0, hieroWallTex(), Math.max(2, Math.round((b - a) / 3)));
    wallBand(a, b, 4.24, 2.94, .56, 0, friezeTex(), Math.max(2, Math.round((b - a) / 4)));
    wallBand(a, b, 4.24, .3, .5, 0, friezeTex(), Math.max(2, Math.round((b - a) / 4)));
  });
  wallBand(146.4, 211.6, 8.77, 1.52, 2.5, Math.PI, hieroWallTex(), 22);
  wallBand(146.4, 211.6, 8.76, 2.94, .56, Math.PI, friezeTex(), 18);
  wallBand(146.4, 211.6, 8.76, .3, .5, Math.PI, friezeTex(), 18);
  wallBandZ(146.42, 4.2, 8.8, 1.52, 2.5, Math.PI / 2, hieroWallTex(), 2);
  wallBandZ(211.58, 4.2, 8.8, 1.52, 2.5, -Math.PI / 2, hieroWallTex(), 2);
  ceilingCornice(146, 4, 212, 4, 0, 1);
  ceilingCornice(146, 9, 212, 9, 0, -1);
  ceilingCornice(146, 4, 146, 9, 1, 0);
  ceilingCornice(212, 4, 212, 9, -1, 0);
  // the two rooms south of the halls: furnished and lit, so they are rooms and
  // not painted empty boxes
  {
    egyptCoffin(179.6, 8.2, Math.PI);
    urn(178.3, 4.95); urn(187.7, 5.15, 1.15); urn(180.6, 5.0, .82); urn(186.4, 8.5, .9);
    brazier(183.4, 6.5); brazier(186.9, 4.9); urn(181.4, 8.5, .95); urn(184.9, 4.85, .8);
    torch(177.7, 8.6); torch(188.4, 8.6);
    reliefPanel(183.5, 1.5, 8.74, Math.PI, 1.5, 2.2, hieroSceneTex());
    egyptCoffin(196.4, 8.2, Math.PI);
    urn(193.1, 5.0); urn(209.9, 5.2, 1.1); urn(211.3, 8.5, .9); urn(192.2, 8.4, .85);
    brazier(197.6, 5.6); brazier(205.6, 5.6); brazier(209.4, 4.9); egyptCoffin(207.2, 8.2, Math.PI); urn(199.4, 8.5, .95); urn(204.9, 4.85, .8); urn(206.6, 4.9, .9);
    torch(192.0, 8.6); torch(211.0, 8.6);
    reliefPanel(201.2, 1.5, 8.74, Math.PI, 1.6, 2.2, hieroSceneTex());
    // a cartouche on a stand, small enough to carry
    const cart = new THREE.Group();
    const stoneM = new THREE.MeshStandardMaterial({ color: 0x6f6656, roughness: .95 });
    const goldM = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: .7, roughness: .3, emissive: 0x2a1c05 });
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(.2, .27, .92, 10), stoneM); ped.position.y = .46; ped.castShadow = !isTouch; cart.add(ped);
    const plq = new THREE.Mesh(new THREE.CapsuleGeometry(.15, .34, 4, 10), goldM); plq.position.y = 1.16; plq.scale.z = .3; cart.add(plq);
    cart.position.set(203.6, 0, 6.3); scene.add(cart);
    thing(203.6, 6.3, 'خد الخرطوش', () => {
      if (!cart.visible) { sub('مكانه فاضي، خدت اللي فيه خلاص.', 3500); return; }
      cart.visible = false; S.money += 180; hudRPG(); sfxPickup();
      sub('خرطوش دهب صغير. ١٨٠ جنيه.', 4500);
    }, null, () => S.ch === 3);
  }
  // something worth walking into the coffin room for
  {
    let tombLooted = false;
    thing(202.8, -8.08, 'افتح التابوت', () => {
      if (tombLooted) { sub('التابوت فاضي. اللي كان جواه خرج من زمان.', 4000); return; }
      tombLooted = true; S.money += 250; hudRPG(); sfxWin(); sfxDrawer();
      sub('جوه التابوت خرطوش دهب و٢٥٠ جنيه.', 5200);
    }, null, () => S.ch === 3);
  }
  // the well shaft at the bottom of the entrance: same registers as the halls,
  // so the chapter stops changing material at the first doorway
  wallBand(146.4, 159.4, -3.77, 1.52, 2.5, 0, hieroWallTex(), 10);
  wallBand(146.4, 159.4, 3.77, 1.52, 2.5, Math.PI, hieroWallTex(), 10);
  wallBandZ(146.42, -3.8, 3.8, 1.52, 2.5, Math.PI / 2, hieroWallTex(), 6);
  wallBand(146.4, 159.4, -3.76, 2.94, .56, 0, friezeTex(), 9);
  wallBand(146.4, 159.4, 3.76, 2.94, .56, Math.PI, friezeTex(), 9);
  wallBandZ(146.43, -3.8, 3.8, 2.94, .56, Math.PI / 2, friezeTex(), 5);
  wallBand(146.4, 159.4, -3.76, .3, .5, 0, friezeTex(), 9);
  wallBand(146.4, 159.4, 3.76, .3, .5, Math.PI, friezeTex(), 9);
  // the wall the player walks towards, either side of its doorway
  [[-3.9, -1.72], [1.72, 3.9]].forEach(([za, zb]) => {
    wallBandZ(159.62, za, zb, 1.52, 2.5, -Math.PI / 2, hieroWallTex(), 3);
    wallBandZ(159.63, za, zb, 2.94, .56, -Math.PI / 2, friezeTex(), 2);
    wallBandZ(159.63, za, zb, .3, .5, -Math.PI / 2, friezeTex(), 2);
  });
  wallBand(160.6, 195.5, 3.76, 2.94, .58, Math.PI, friezeTex(), 20);
  wallBand(160.6, 195.5, 3.76, .34, .52, Math.PI, friezeTex(), 20);
  // the cross walls the player walks past, so no bare face is left at a doorway
  [[195.77, -Math.PI / 2], [184.23, Math.PI / 2]].forEach(([bx, ry]) => {
    [[-8.8, -1.2], [1.2, 8.8]].forEach(([z0, z1]) => {
      wallBandZ(bx, z0, z1, 1.52, 2.5, ry, hieroWallTex(), 4);
      wallBandZ(bx, z0, z1, 2.94, .58, ry, friezeTex(), 6);
      wallBandZ(bx, z0, z1, .34, .52, ry, friezeTex(), 6);
    });
  });
  paintedCeiling(CB.x0 + .2, CB.x1 - .2, CB.z0 + .2, CB.z1 - .2, 3.32);
  // cornice along the burial hall and the corridor, so the wall tops meet the ceiling
  ceilingCornice(196, -9, 212, -9, 0, 1);
  ceilingCornice(196, -4, 212, -4, 0, -1);
  ceilingCornice(196, -9, 196, -4, 1, 0);
  ceilingCornice(212, -9, 212, -4, -1, 0);
  ceilingCornice(160, -1.5, 184, -1.5, 0, 1);
  ceilingCornice(160, 1.5, 184, 1.5, 0, -1);
  // the entrance chamber and the spike hall get the same cornice
  ceilingCornice(148, -4, 148, 4, 1, 0);
  ceilingCornice(148, -4, 160, -4, 0, -1);
  ceilingCornice(148, 4, 160, 4, 0, 1);
  ceilingCornice(160, -4, 160, -1.5, -1, 0);
  ceilingCornice(160, 1.5, 160, 4, -1, 0);
  ceilingCornice(172, -4, 184, -4, 0, -1);
  ceilingCornice(172, 4, 184, 4, 0, 1);
  ceilingCornice(172, -4, 172, -1.5, 1, 0);
  ceilingCornice(172, 1.5, 172, 4, 1, 0);
  ceilingCornice(184, -4, 184, -1.5, -1, 0);
  ceilingCornice(184, 1.5, 184, 4, -1, 0);
  ceilingBand(197.2, 211.4, -6.6, 1.7, 3.3);
  ceilingBand(161.0, 183.6, 0, 1.7, 3.3);
}
// Dressed stone doorway: pilasters either side of a gap, a lintel and a painted
// band above it, so the passages read as built doorways instead of a hole
// between two blocks of wall.
function doorFrame(x, z0, z1) {
  const stone = new THREE.MeshStandardMaterial({ map: sandTex, color: 0xa79c85, roughness: .95 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xa8823a, metalness: .55, roughness: .46 });
  const mid = (z0 + z1) / 2, span = Math.abs(z1 - z0);
  const bt = friezeTex().clone(); bt.wrapS = THREE.RepeatWrapping; bt.repeat.set(Math.max(1, Math.round(span / 1.6)), 1);
  [z0, z1].forEach(z => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(.9, 2.6, .36), stone);
    p.position.set(x, 1.3, z); p.castShadow = !isTouch; p.receiveShadow = !isTouch; scene.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.0, .09, .44), gold);
    cap.position.set(x, 2.65, z); scene.add(cap);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.0, .14, .44), stone);
    foot.position.set(x, .07, z); scene.add(foot);
  });
  const lin = new THREE.Mesh(new THREE.BoxGeometry(.9, .3, span + .34), stone);
  lin.position.set(x, 2.85, mid); lin.castShadow = !isTouch; scene.add(lin);
  const band = new THREE.Mesh(new THREE.BoxGeometry(.94, .26, span + .12), new THREE.MeshStandardMaterial({ map: bt, color: 0xd6c6a4, roughness: .9 }));
  band.position.set(x, 3.06, mid); scene.add(band);
}
// The same dressed doorway, for a wall that runs along x with a gap in it.
function doorFrameZ(z, x0, x1) {
  const stone = new THREE.MeshStandardMaterial({ map: sandTex, color: 0xa79c85, roughness: .95 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xa8823a, metalness: .55, roughness: .46 });
  const mid = (x0 + x1) / 2, span = Math.abs(x1 - x0);
  const bt = friezeTex().clone(); bt.wrapS = THREE.RepeatWrapping; bt.repeat.set(Math.max(1, Math.round(span / 1.6)), 1);
  [x0, x1].forEach(x => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(.36, 2.6, .9), stone);
    p.position.set(x, 1.3, z); p.castShadow = !isTouch; p.receiveShadow = !isTouch; scene.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(.44, .09, 1.0), gold);
    cap.position.set(x, 2.65, z); scene.add(cap);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(.44, .14, 1.0), stone);
    foot.position.set(x, .07, z); scene.add(foot);
  });
  const lin = new THREE.Mesh(new THREE.BoxGeometry(span + .34, .3, .9), stone);
  lin.position.set(mid, 2.85, z); lin.castShadow = !isTouch; scene.add(lin);
  const band = new THREE.Mesh(new THREE.BoxGeometry(span + .12, .26, .94), new THREE.MeshStandardMaterial({ map: bt, color: 0xd6c6a4, roughness: .9 }));
  band.position.set(mid, 3.06, z); scene.add(band);
}
// Painted cornice where the wall meets the ceiling. It sits above door height,
// so it can run the full length of a wall without closing anything off.
function ceilingCornice(x0, z0, x1, z1, nx, nz) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
  const g = new THREE.Group();
  const bt = friezeTex().clone(); bt.wrapS = THREE.RepeatWrapping; bt.repeat.set(Math.max(1, Math.round(len / 2.4)), 1);
  const band = new THREE.Mesh(new THREE.BoxGeometry(len, .2, .3), new THREE.MeshStandardMaterial({ map: bt, color: 0xc9bb9c, roughness: .92 }));
  g.add(band);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(len, .07, .42), new THREE.MeshStandardMaterial({ color: 0x2a2318, roughness: .95 }));
  lip.position.set(0, -.13, .05); g.add(lip);
  const shadow = new THREE.Mesh(new THREE.BoxGeometry(len, .34, .07), new THREE.MeshStandardMaterial({ color: 0x191510, roughness: 1 }));
  shadow.position.set(0, .17, -.12); g.add(shadow);
  g.position.set((x0 + x1) / 2 + nx * .16, 3.17, (z0 + z1) / 2 + nz * .16);
  g.rotation.y = -ang; scene.add(g);
}
function buildCatacombs() {
  if (catBuilt) return; catBuilt = true;
  for (let i = 0; i < (isTouch ? 4 : 8); i++) { const l = new THREE.PointLight(0xff9a44, 0, 9, 2.1); scene.add(l); catPool.push(l); }
  // floor + ceiling
  const fm = new THREE.MeshStandardMaterial({ map: stoneFloorTex(), color: 0x9c9284, roughness: 1 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(CB.x1 - CB.x0, CB.z1 - CB.z0), fm); fl.rotation.x = -Math.PI / 2; fl.position.set((CB.x0 + CB.x1) / 2, .03, 0); fl.receiveShadow = !isTouch; scene.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(CB.x1 - CB.x0, CB.z1 - CB.z0), new THREE.MeshStandardMaterial({ color: 0x2a251e, roughness: 1, side: THREE.DoubleSide })); ce.rotation.x = Math.PI / 2; ce.position.set((CB.x0 + CB.x1) / 2, 3.35, 0); scene.add(ce);
  // outer shell
  // the burial hall is on the player's route: one dressed doorway through the
  // wall between it and the east chamber, cut in the gap between two panels
  cw(CB.x0, -4, 202.95, -4); cw(204.75, -4, CB.x1, -4);
  // the two rooms south of the halls are on the route as well: one door from the
  // spike hall, one from the disc room, so no room is built and never entered
  cw(CB.x0, 4, 174.9, 4); cw(177.1, 4, 188.9, 4); cw(191.1, 4, CB.x1, 4);
  cw(CB.x0, -4, CB.x0, 4); cw(CB.x1, -4, CB.x1, 4);
  doorFrameZ(4, 174.9, 177.1); doorFrameZ(4, 188.9, 191.1);
  doorFrameZ(-4, 202.95, 204.75);
  cw(CB.x0, -9, CB.x1, -9); cw(CB.x0, 9, CB.x1, 9); cw(CB.x0, -9, CB.x0, -4); cw(CB.x0, 4, CB.x0, 9); cw(CB.x1, -9, CB.x1, -4); cw(CB.x1, 4, CB.x1, 9);
  // corridor walls (z -1.5..1.5) splitting the big halls
  cw(160, -4, 160, -1.5); cw(160, 1.5, 160, 4);
  cw(184, -9, 184, -1.5); cw(184, 1.5, 184, 9);
  cw(196, -9, 196, -1); cw(196, 1, 196, 9);
  // dressed doorways at the passages between the halls
  doorFrame(160, -1.5, 1.5); doorFrame(172, -1.5, 1.5); doorFrame(184, -1.5, 1.5); doorFrame(196, -1, 1);
  // entrance chamber decorations
  torch(148.6, -3.2); torch(148.6, 3.2);
  // the old cat-scene prop dropped a black panel and a beam floating in the room:
  // a carved sarcophagus against the wall and an amphora do the same job and stay put
  placeModel('assets/props/carved-limestone-sarcophagus.glb', { size: 2.2, x: 153.2, y: 0, z: -3.15, ry: 0, solid: .6, name: 'catSarc' });
  placeModel('assets/props/standing-amphora.glb', { size: 1.1, along: 'y', x: 154.2, y: 0, z: 2.9, ry: 0, solid: .4, name: 'catAmp' });
  urn(150, -1.6); urn(150, 1.6);
  thing(148.8, 0, 'اطلع من البير', exitCatacombs, null, () => S.ch === 3);
  // blade corridor
  torch(163, -1.2); torch(167, 1.2); torch(171, -1.2);
  bladeTrap(164, 0); bladeTrap(168, 1.1);
  // spike hall
  cw(172, -4, 172, -1.5); cw(172, 1.5, 172, 4);
  spikeTrap(176, 0, 0); spikeTrap(179.5, 0, .5);
  dartTrap(176.8, 1.45, -3.62, 0); dartTrap(180.4, 1.45, -3.62, 0);
  torch(174, 3); torch(182, -3);
  // plate chamber
  torch(186, -3.5); torch(186, 3.5); torch(192, -3.5); torch(192, 3.5);
  // stele with the order
  { placeModel('assets/props/carved-clay-tablet.glb', { size: 1.35, x: 185, y: 0, z: 3.5, ry: -Math.PI / 2, name: 'catTablet' });
    walls.push({ minX: 184.8, maxX: 185.2, minZ: 2.9, maxZ: 4.1, id: 'stele', lvl: 0 }); }
  thing(185, 2.6, 'اقرأ اللوحة الحجرية', () => { sfxPickup(); panel('<h3>اللوحة الحجرية</h3>«بيت الوزن لا يسمع أسماء الأرقام. ابدأ بالجعران الذي يحمل الحياة، ثم العين التي تحرس الطريق، وبعدها ريشة ماعت، واختم بقرص الشمس. إذا أخطأت، ستغضب الأرض.»', [['تمام', closePanel]]); }, null, () => S.ch === 3);
  pressurePlate(188, -3, 0); pressurePlate(190, 3, 1); pressurePlate(189, -1, 2); pressurePlate(191.5, 1, 3);
  // Mechanical alignment puzzle replaces the old memorize-and-whip sequence.
  {
    const dialPositions=[[187.2,-3.72],[190,-3.72],[192.8,-3.72]];
    const required=[1,2,3]; // east, south, west
    const dialNames=['قرص الشمس','قرص الهلال','قرص الجعران'];
    const brass=new THREE.MeshStandardMaterial({color:0xb98a42,metalness:.78,roughness:.28,emissive:0x2a1705});
    const stone=new THREE.MeshStandardMaterial({color:0x38352e,roughness:.92});
    const turquoise=new THREE.MeshStandardMaterial({color:0x1a7774,metalness:.45,roughness:.3,emissive:0x063b38});
    const chest=new THREE.Group();
    const base=new THREE.Mesh(new THREE.BoxGeometry(1.25,.62,.82),stone); base.position.y=.32; chest.add(base);
    const lid=new THREE.Mesh(new THREE.BoxGeometry(1.3,.2,.88),brass); lid.position.set(0,.72,0); chest.add(lid);
    const lock=new THREE.Mesh(new THREE.BoxGeometry(.16,.24,.08),brass); lock.position.set(0,.53,.45); chest.add(lock);
    chest.position.set(194.2,0,2.8); scene.add(chest);
    const dials=[];
    dialPositions.forEach(([x,z],i)=>{
      const stand=new THREE.Mesh(new THREE.CylinderGeometry(.34,.42,.78,10),stone); stand.position.set(x,.39,z); stand.castShadow=!isTouch; scene.add(stand);
      const pivot=new THREE.Group(); pivot.position.set(x,1.28,z); scene.add(pivot);
      const disc=new THREE.Mesh(new THREE.CylinderGeometry(.56,.56,.16,12),brass); disc.rotation.x=Math.PI/2; pivot.add(disc);
      const face=new THREE.Mesh(new THREE.CircleGeometry(.47,12),stone); face.position.z=.09; pivot.add(face);
      const needle=new THREE.Group(); pivot.add(needle);
      const shaft=new THREE.Mesh(new THREE.BoxGeometry(.075,.64,.07),turquoise); shaft.position.y=.04; needle.add(shaft);
      const tip=new THREE.Mesh(new THREE.ConeGeometry(.12,.22,5),brass); tip.position.y=.46; needle.add(tip);
      for(let k=0;k<4;k++){
        const bead=new THREE.Mesh(new THREE.SphereGeometry(.065,7,6),k===i?brass:turquoise);
        bead.position.set(Math.sin(k*Math.PI/2)*.39,Math.cos(k*Math.PI/2)*.39,.15); pivot.add(bead);
      }
      const data={x,z,i,state:0,pivot,needle};
      dials.push(data);
      thing(x,z,'دوّر '+dialNames[i],()=>{
        if(dialPuzzleSolved)return;
        data.state=(data.state+1)%4;
        data.needle.rotation.z=data.state*Math.PI/2;
        data.pivot.rotation.z=.025*Math.sin(data.state*Math.PI/2);
        sfxDrawer();
        const solved=dials.every((d,j)=>d.state===required[j]);
        if(solved){
          dialPuzzleSolved=true; chest.children[1].rotation.x=-1.05; chest.children[1].position.y=.92;
          S.money+=350; hudRPG(); sfxWin(); sub('اتزنت الأقراص وفتح الصندوق الحجري: 350 جنيه وقطعة أثرية!',4800);
        }else{
          const right=dials.filter((d,j)=>d.state===required[j]).length;
          sub('آلية الأقراص تحركت... '+right+'/3 اتجاهات صحيحة',1900);
        }
      },null,()=>S.ch===3&&!dialPuzzleSolved);
    });
    thing(185.4,-2.6,'افحص لوحة اتجاهات الأقراص',()=>{
      panel('<h3>نقش ميزان الجهات</h3>«الشمس لا تستقر إلا عند مطلعها، والهلال يتجه إلى موضع الظلال، والجعران يحرس جهة الغروب. أدر كل قرص حتى يشير سهمه إلى الجهة التي تخص رمزه.»<br><br>كل تفاعل يدوّر القرص ربع دورة. راقب العلامات الأربع حول كل قرص، ويمكنك إعادة ضبطه بالدوران مرة أخرى.',[['فهمت',closePanel]]);
    },null,()=>S.ch===3&&!dialPuzzleSolved);
  }
  // the stone door
  { const piv = new THREE.Group(); piv.position.set(196, 0, 0); scene.add(piv);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(.5, 3.1, 2.0), catStone()); leaf.position.y = 1.55; piv.add(leaf);
    catDoor = { piv, leaf, open: false, t: 0 }; walls.push({ minX: 195.7, maxX: 196.3, minZ: -1.05, maxZ: 1.05, id: 'catdoor', lvl: 0 }); catDoor.col = walls[walls.length - 1]; }
  // burial chamber
  torch(199, -3.5); torch(199, 3.5); torch(207, -3.5); torch(207, 3.5); torch(201.5, -3.5); torch(201.5, 3.5);
  { const sl = new THREE.PointLight(0xffbb66, 9, 14, 1.8); sl.position.set(204, 2.8, -1.2); scene.add(sl); }
  placeModel('assets/cat/scene.glb', { size: 2.3, along: 'y', x: 199.5, y: 0, z: -2.6, ry: Math.PI / 2, solid: .6, name: 'catC3' });
  placeModel('assets/cat/scene.glb', { size: 2.3, along: 'y', x: 199.5, y: 0, z: 2.6, ry: -Math.PI / 2, solid: .6, name: 'catC4' });
  placeModel('assets/props/stone-serpent-head.glb', { size: 1.15, x: 197.4, y: 0, z: -3.35, ry: .5, name: 'catSerp1' });
  placeModel('assets/props/stone-serpent-head.glb', { size: 1.15, x: 197.4, y: 0, z: 3.35, ry: -0.5, name: 'catSerp2' });
  placeModel('assets/pillars/scene.glb', { size: 3.1, along: 'y', x: 203, y: 0, z: -3.2, ry: 0, solid: .8, name: 'catPil1' });
  placeModel('assets/pillars/scene.glb', { size: 3.1, along: 'y', x: 203, y: 0, z: 3.2, ry: 0, solid: .8, name: 'catPil2' });
  // sarcophagus
  { placeModel('assets/props/carved-limestone-sarcophagus.glb', { size: 2.55, x: 204, y: 0, z: -1.4, ry: 0, name: 'catSarc' });
    walls.push({ minX: 202.7, maxX: 205.3, minZ: -2.1, maxZ: -.7, id: 'sarc', lvl: 0 });
    placeModel('assets/scarab/scene.glb', { size: .5, x: 204, y: 1.22, z: -1.4, name: 'catScarab' }); }
  thing(204, -2.9, 'خد الجعران الدهب من التابوت', stealArtifact, null, () => S.ch === 3 && !S.artifact && !S.sold);
  [[156, 3], [156, -3], [166, 3], [166, -3], [208, -3], [208, 3]].forEach(([x, z]) => urn(x, z));
  thing(204, -.2, 'اقرأ نقش التابوت', () => {
    if (S.catdone) return; S.catdone = true; objective(); sfxWin();
    panel('<h3>نقش التابوت</h3>«اللي بيوصل هنا بيبقى شاف الظل. والظل مش بيمشي لوحده... الظل كان اسم أبوك قبل ما يتولد.»<br><br>وفي الناحية التانية محفور كلام أحدث، بإيد بشرية: <b>«كريم، أنا لسه عايش. اطلع من هنا قبل الفجر.»</b>', [['تمام', closePanel]]);
    setTimeout(() => { panel('<h3>نهاية الفصل الرابع: تحت الرمال</h3>لسه فاضل أربع فصول. اللي بعده: <b>هضبة الجيزة وقاعة النجوم</b>.', [['الفصل الخامس: الهضبة', startChapter5], ['كمل استكشاف', closePanel]]); }, 1500);
  }, null, () => S.ch === 3 && !S.catdone);
  dressTomb();
}
function exitCatacombs() {
  const f = $('fade'); f.style.opacity = 1;
  villageLights.forEach(l => l.visible = true);
  setTimeout(() => { S.ch = 2; player.position.set(60, 0, 33.5); player.rotation.y = Math.PI; look.yaw = yaw = Math.PI; snapCam = true;
    scene.fog.color.set(0x0a1020); scene.fog.density = .018; sun.intensity = .12; sun.color.set(0x7788cc); hemi.intensity = .16; hemi.color.set(0x3a4a7a); scene.environmentIntensity = .08; renderer.toneMappingExposure = .85;
    objective(); f.style.opacity = 0; sub('رجعت للقرية.', 3000); }, 1200);
}
function enterCatacombs() {
  closePanel(); S.ch = 3; enemies.length = 0; villageEnemyDone = false; const f = $('fade'); f.style.opacity = 1;
  // Warm the real mummy on the way in, so the first priest that walks out of the dark
  // is the wrapped body and not the stand-in built from code.
  if (!mummyGLB && !mummyLoading) { mummyLoading = true; loader.load('assets/char/Mummy.glb', g => { if (!mummyGLB) mummyGLB = g.scene; mummyLoading = false; }, undefined, () => { mummyLoading = false; }); }
  setTimeout(() => {
    villageLights.forEach(l => l.visible = false); setOutdoorSurface(false); buildCatacombs(); level = 0; player.position.set(148.5, 0, 0); player.rotation.y = Math.PI / 2; look.yaw = yaw = Math.PI / 2; snapCam = true;
    scene.fog.color.set(0x0b0906); scene.fog.density = .055; skyMat.uniforms.n.value = 1; sun.intensity = .04; hemi.intensity = .10; hemi.color.set(0x6a5a44); scene.environmentIntensity = .03; renderer.toneMappingExposure = .88;
    if (!flashOn) toggleFlash();
    spawnHeal(153, 0); spawnFood(157, 4);
    if (!guardiansPlaced) { guardiansPlaced = true; spawnGuardian(200.6, 2.9); spawnGuardian(207.3, -2.9); spawnGuardian(170.5, 2.6); }
    objective(); f.style.opacity = 0; sub('تحت البير. سلم حجر، هوا ساقع، وريحة تراب قديم...', 7000);
  }, 1300);
}


// ================= CHAPTER 2: the pyramid interior =================
// The pyramid is a new playable chapter; the existing village and catacombs
// remain intact and become chapters three and four in the story.
const PYR = { x0: 104, x1: 144, z0: -9.2, z1: 9.2 };
let pyramidBuilt = false, pyramidGate = null, pyramidSphinx = null, pyramidSphinxRise = 0;
let pyramidEnemiesSpawned = false, pyramidHazardCD = 0, pyramidBladeT = 0;
const pyramidMirrors = [], pyramidStones = [], pyramidSnakes = [], pyramidBlades = [], pyramidCrushers = [], pyramidLights = [];
let pyramidMirrorSolved = false;
// Real photo-scanned sandstone (Poly Haven, CC0) instead of the flat canvas texture.
const texL = new THREE.TextureLoader();
function pbrTex(url, srgb, rx, ry) {
  const t = texL.load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.repeat.set(rx, ry);
  return t;
}
const stoneMap = pbrTex('assets/tex/wall_diff.jpg', true, 2, 2);
const stoneNor = pbrTex('assets/tex/wall_nor.jpg', false, 2, 2);
const stoneRgh = pbrTex('assets/tex/wall_rough.jpg', false, 2, 2);
const pyrStoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: stoneMap, normalMap: stoneNor, roughnessMap: stoneRgh, roughness: 1 });
const pyrGoldMat = new THREE.MeshStandardMaterial({ color: 0xb18a4c, metalness: .55, roughness: .42 });
const pyrFloorMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: pbrTex('assets/tex/floor_diff.jpg', true, 12, 8), normalMap: pbrTex('assets/tex/floor_nor.jpg', false, 12, 8), roughnessMap: pbrTex('assets/tex/floor_rough.jpg', false, 12, 8), roughness: 1 });
function pyrBox(x,y,z,w,h,d,mat=pyrStoneMat,solid=false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z); m.castShadow=!isTouch; m.receiveShadow=!isTouch; scene.add(m);
  if (solid) {
    const col={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,id:'pyramid-wall',lvl:0};
    walls.push(col); wallMeshes.push(m);
  }
  return m;
}
function pyrTorch(x,z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.24, .3, .2, 10), pyrStoneMat); base.position.y = .1; base.castShadow = !isTouch; g.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.05, .082, 2.0, 8), woodDark); post.position.y = 1.15; post.castShadow = !isTouch; g.add(post);
  const hd = torchHead(1.05); hd.g.position.y = 2.1; g.add(hd.g);
  const l=new THREE.PointLight(0xff9a45,isTouch?2.3:4.2,10,1.8); l.position.set(x,2.55,z); scene.add(l);
  pyramidLights.push({l,flame:hd.flame,base:l.intensity,phase:Math.random()*8});
}
function buildPyramidSnake(x,z,phase=0) {
  const g=new THREE.Group(), segs=[];
  const skin=new THREE.MeshStandardMaterial({color:0x5b6b3a,roughness:.86});
  const belly=new THREE.MeshStandardMaterial({color:0xb49b68,roughness:1});
  for(let i=0;i<13;i++){
    const s=new THREE.Mesh(new THREE.SphereGeometry(.16-i*.006,8,7),i%3===0?belly:skin);
    s.scale.set(1,.82,1.35); g.add(s); segs.push(s);
  }
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,10,8),skin); head.scale.set(1,.8,1.3); g.add(head);
  const eyes=new THREE.Mesh(new THREE.SphereGeometry(.045,6,5),new THREE.MeshBasicMaterial({color:0xff2b12}));
  eyes.position.set(.12,.08,.15); head.add(eyes);
  const eye2=eyes.clone(); eye2.position.x=-.12; head.add(eye2);
  g.position.set(x,0,z); scene.add(g);
  pyramidSnakes.push({g,segs,head,x,z,phase,cd:0});
}
function buildPyramidSphinx() {
  const g=new THREE.Group();
  const dark=new THREE.MeshStandardMaterial({color:0x766044,roughness:.95,bumpMap:wallTex,bumpScale:1.3});
  const gold=new THREE.MeshStandardMaterial({color:0xb58b4f,metalness:.12,roughness:.8});
  const eye=new THREE.MeshStandardMaterial({color:0x160d08,emissive:0xff2b0c,emissiveIntensity:2.4});
  const body=new THREE.Mesh(new THREE.SphereGeometry(1,18,14),dark); body.scale.set(2.4,.72,1.05); body.position.set(0,1.05,0); g.add(body);
  for(const z of [-.62,.62]){
    const haunch=new THREE.Mesh(new THREE.SphereGeometry(.62,12,10),dark); haunch.scale.set(.9,1.15,.72); haunch.position.set(-1.15,.78,z); g.add(haunch);
    const leg=new THREE.Mesh(new THREE.CylinderGeometry(.22,.29,1.15,10),dark); leg.position.set(.65,.55,z); leg.rotation.z=-.08; g.add(leg);
    const paw=new THREE.Mesh(new THREE.BoxGeometry(.68,.22,.55),gold); paw.position.set(.9,.12,z); g.add(paw);
  }
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(.48,.62,.85,12),dark); neck.position.set(1.55,1.45,0); neck.rotation.z=-.3; g.add(neck);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.63,16,12),gold); head.scale.set(.83,1.16,.78); head.position.set(1.92,2.12,0); g.add(head);
  const nemes=new THREE.Mesh(new THREE.SphereGeometry(.73,14,10),new THREE.MeshStandardMaterial({color:0x26394a,roughness:.8}));
  nemes.scale.set(1.05,1.15,1.05); nemes.position.set(1.88,2.28,0); g.add(nemes);
  for(const z of [-.42,.42]){
    const flap=new THREE.Mesh(new THREE.BoxGeometry(.32,1.15,.18),new THREE.MeshStandardMaterial({color:0x253b4c,roughness:.9}));
    flap.position.set(1.58,1.55,z); flap.rotation.z=-.18; g.add(flap);
    const e=new THREE.Mesh(new THREE.SphereGeometry(.075,8,6),eye); e.position.set(2.43,2.18,z*.75); g.add(e);
  }
  const muzzle=new THREE.Mesh(new THREE.BoxGeometry(.48,.34,.58),gold); muzzle.position.set(2.37,1.87,0); g.add(muzzle);
  g.traverse(o=>{if(o.isMesh){o.castShadow=!isTouch;o.receiveShadow=!isTouch;}});
  g.position.set(138.2,-3.8,0); g.rotation.y=Math.PI; g.visible=false; scene.add(g); pyramidSphinx=g;
  const glow=new THREE.PointLight(0xff4a19,0,16,1.6); glow.position.set(138.2,2.3,0); scene.add(glow);
  pyramidLights.push({l:glow,flame:null,base:5,phase:1.3,triggered:true});
}
function buildPyramidEnemies() {
  if(pyramidEnemiesSpawned)return;
  pyramidEnemiesSpawned=true;
  spawnEnemy('priest',128.2,-5.4);
  spawnEnemy('priest',132.1,5.2);
  sub('المومياوات خرجت من تجاويف الجدران! استخدم السلاح أو الكرباج وواصل بحذر.',5200);
}
function buildPyramidChapter() {
  if(pyramidBuilt)return; pyramidBuilt=true;
  const floorMap = pbrTex('assets/tex/tile_diff.jpg', true, 14, 7);
  const floorNor = pbrTex('assets/tex/tile_nor.jpg', false, 14, 7);
  const floorRgh = pbrTex('assets/tex/tile_rough.jpg', false, 14, 7);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(40,18.4),new THREE.MeshStandardMaterial({color:0xffffff,map:floorMap,normalMap:floorNor,roughnessMap:floorRgh,roughness:1}));
  floor.rotation.x=-Math.PI/2; floor.position.set(124,.025,0); floor.receiveShadow=!isTouch; scene.add(floor);
  const ceiling=new THREE.Mesh(new THREE.PlaneGeometry(40,18.4),new THREE.MeshStandardMaterial({color:0x6a5c48,map:pbrTex('assets/tex/wall_diff.jpg',true,8,4),normalMap:pbrTex('assets/tex/wall_nor.jpg',false,8,4),roughness:1,side:THREE.DoubleSide}));
  ceiling.rotation.x=Math.PI/2; ceiling.position.set(124,4.08,0); scene.add(ceiling);
  pyrBox(124,2.05,-9.35,40,4.1,.5,pyrStoneMat,true);
  pyrBox(124,2.05,9.35,40,4.1,.5,pyrStoneMat,true);
  pyrBox(103.75,2.05,0,.5,4.1,18.4,pyrStoneMat,true);
  // The inner divider has a narrow doorway; the side walls force a deliberate route.
  pyrBox(120.4,2.0,-6.0,.5,4,6.4,pyrStoneMat,true);
  pyrBox(120.4,2.0,6.0,.5,4,6.4,pyrStoneMat,true);
  for(const x of [124,136])for(const z of [-7,7]){
    const col=new THREE.Mesh(new THREE.CylinderGeometry(.48,.62,3.8,10),pyrStoneMat);
    col.position.set(x,1.9,z); col.castShadow=!isTouch; col.receiveShadow=!isTouch; scene.add(col);
    walls.push({minX:x-.62,maxX:x+.62,minZ:z-.62,maxZ:z+.62,id:'pyramid-column',lvl:0});
  }
  for(const x of [108,112,122,127,135,140]){pyrTorch(x,-8.55);pyrTorch(x,8.55);}
  pyrTorch(123,-2.6);pyrTorch(123,2.6);pyrTorch(133,-2.8);pyrTorch(133,2.8);
  // Recessed hieroglyph bands and relief panels along the corridor.
  const pyrFrameMat = new THREE.MeshStandardMaterial({ color: 0x4b4136, roughness: 1, map: wallTex, bumpMap: wallTex, bumpScale: .8 });
  for(const z of [-9.02,9.02])for(let i=0;i<12;i++){
    const x=106+i*3.2;
    // a framed relief set into the wall, so the carved panel never floats in the dark
    pyrBox(x,2.15,z+(z<0?.03:-.03),1.12,1.82,.1,pyrFrameMat,false);
    pyrBox(x,2.15,z+(z<0?-.02:.02),1.0,1.7,.07,pyrStoneMat,false);
    const panelMesh=pyrBox(x,2.15,z+(z<0?-.06:.06),.82,1.5,.06,i%2?pyrGoldMat:pyrStoneMat,false);
    panelMesh.rotation.y=z<0?0:Math.PI;
    for(const gx of [-.5,.5])pyrBox(x+gx,2.15,z+(z<0?-.05:.05),.06,1.7,.09,pyrGoldMat,false);
    pyrBox(x,2.95,z+(z<0?-.05:.05),1.06,.06,.09,pyrGoldMat,false);
    pyrBox(x,1.35,z+(z<0?-.05:.05),1.06,.06,.09,pyrGoldMat,false);
    for(let k=0;k<3;k++){const glyph=pyrBox(x-.22+k*.22,2.1,z+(z<0?-.09:.09),.055,.72,.035,pyrGoldMat,false);glyph.rotation.z=(k-1)*.22;}
  }
  // two dim fill lamps so the corridor walls read as walls instead of black voids
  for(const fx of [112,132]){ const fl=new THREE.PointLight(0xa88a5e, isTouch?1.1:1.7, 13, 1.7); fl.position.set(fx,3.1,0); scene.add(fl); }
  // First traversal challenge: a deep-looking pit with three moving stepping stones.
  const pit=new THREE.Mesh(new THREE.BoxGeometry(2.65,.08,8.1),new THREE.MeshStandardMaterial({color:0x050403,roughness:1}));
  pit.position.set(114.5,-.025,0); scene.add(pit);
  for(const z of [-4.15,4.15])pyrBox(114.5,.16,z,3.1,.32,.55,pyrGoldMat,false);
  for(let i=0;i<3;i++){
    const stone=new THREE.Mesh(new THREE.BoxGeometry(.72,.28,1.18),pyrStoneMat);
    stone.position.set(113.65+i*.82,.13,(i-1)*1.75); stone.castShadow=!isTouch; scene.add(stone);
    // hide only this box: pyrStoneMat is shared by every stone wall in the game,
    // so flipping its .visible blanked the pyramid hall and the village walls too.
    stone.material = new THREE.MeshStandardMaterial({ visible: false });
    { const sg = new THREE.Group(); sg.position.y = -.13; stone.add(sg);
      propModel(i % 2 ? 'granite-stepping-stone-2' : 'granite-stepping-stone-1', sg, 1.0, 1.35); }
    pyramidStones.push({mesh:stone,baseZ:stone.position.z,phase:i*1.9});
  }
  // A timed swinging blade guards the second corridor.
  const bladePivot=new THREE.Group(); bladePivot.position.set(123.2,3.5,0); scene.add(bladePivot);
  const chain=new THREE.Mesh(new THREE.CylinderGeometry(.035,.035,1.7,7),woodDark); chain.position.y=-.85; bladePivot.add(chain);
  const blade=new THREE.Mesh(new THREE.BoxGeometry(2.15,.16,.38),new THREE.MeshStandardMaterial({color:0x9da1a1,metalness:.88,roughness:.25}));
  blade.position.set(0,-1.72,0); blade.rotation.z=.08; bladePivot.add(blade);
  chain.material.visible = false; blade.material.visible = false;
  { const bg = new THREE.Group(); bladePivot.add(bg); propHang('dungeon-pendulum-blade', bg, .72); }
  pyramidBlades.push({pivot:bladePivot,blade,phase:.4});
  // Paired ceiling crushers: heavy stone slabs rise and slam down in alternating rhythm.
  // Their warning shake gives the player a readable timing window before crossing.
  [[129.2,0.2],[136.1,2.0]].forEach(([x,phase],i)=>{
    const rig=new THREE.Group(); rig.position.set(x,4.35,0); scene.add(rig);
    const chainMat=new THREE.MeshStandardMaterial({color:0x42372a,metalness:.35,roughness:.82});
    for(const z of [-7.7,-4.6,-1.5,1.5,4.6,7.7]){
      const chain=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,1.05,6),chainMat);
      chain.position.set(0,-.52,z); rig.add(chain);
    }
    const slab=new THREE.Mesh(new THREE.BoxGeometry(2.25,.72,17.2),pyrStoneMat);
    slab.position.y=-1.35; slab.castShadow=!isTouch; slab.receiveShadow=!isTouch; rig.add(slab);
    const teeth=new THREE.Mesh(new THREE.BoxGeometry(2.3,.18,16.8),pyrGoldMat);
    teeth.position.set(0,-1.79,0); rig.add(teeth);
    pyramidCrushers.push({rig,slab,x,phase,warning:0,down:0});
  });
  // Swinging mace trap (CC-BY-4.0, Ryukuza): hangs in the narrow entry passage
  // and sweeps across it, so the player has to time a run past the ball.
  if (!window.__maceTrapLoaded) {
    window.__maceTrapLoaded = true;
    new GLTFLoader().load('assets/props/mace_trap/scene.gltf', gltf => {
      const m = gltf.scene;
      m.name = 'maceTrap';
      m.traverse(o => { if (o.isMesh) { o.castShadow = !isTouch; o.frustumCulled = false;
        if (o.material) { o.material.emissive = new THREE.Color(0x6b4a20); o.material.emissiveIntensity = .35; } } });
      const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3());
      const k = 1.2 / (size.x || 1);           // widest part is the ball: about 1.2m across
      m.scale.setScalar(k); m.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(m);
      m.position.set(108.5 - (b2.min.x + b2.max.x) / 2, .6 - b2.min.y, 1.9 - (b2.min.z + b2.max.z) / 2);
      scene.add(m);
      const mesh = m.getObjectByProperty('isMesh', true);
      if (mesh) {
        mesh.geometry.computeBoundingBox();
        const glow = new THREE.PointLight(0xffc070, 2.2, 6, 2);
        glow.position.copy(mesh.geometry.boundingBox.getCenter(new THREE.Vector3()));
        mesh.add(glow);
      }
      // Visible ceiling chain and mount, so the trap never reads as a floating ball.
      const maceChainMat = new THREE.MeshStandardMaterial({color:0x7a6f5c, metalness:.6, roughness:.55});
      for (let y = 4.45, i = 0; y > m.position.y + .05; y -= .24, i++) {
        const link = new THREE.Mesh(new THREE.TorusGeometry(.085, .026, 6, 10), maceChainMat);
        link.position.set(m.position.x, y, m.position.z);
        link.rotation.y = i % 2 ? Math.PI / 2 : 0;
        link.castShadow = !isTouch; scene.add(link);
      }
      const maceMount = new THREE.Mesh(new THREE.BoxGeometry(1.0, .26, 1.0), pyrStoneMat);
      maceMount.position.set(m.position.x, 4.58, m.position.z);
      maceMount.castShadow = !isTouch; scene.add(maceMount);
      if (gltf.animations && gltf.animations.length) {
        const mx = new THREE.AnimationMixer(m);
        const a = mx.clipAction(gltf.animations[0]); a.play();
        extraMixers.push(mx);
      }
    }, undefined, e => console.warn('mace trap failed', e));
  }
  // Two live snakes move across the floor and strike when approached.
  buildPyramidSnake(118.7,-5.3,.2); buildPyramidSnake(126.0,5.4,2.2);
  // Three rotating mirrors: each interaction physically turns a heavy bronze panel.
  const spots=[[128.1,-3.0],[131.0,0],[133.6,3.0]], target=[1,3,2];
  spots.forEach(([x,z],i)=>{
    const stand=new THREE.Mesh(new THREE.CylinderGeometry(.34,.48,1.1,10),pyrStoneMat);stand.position.set(x,.55,z);stand.castShadow=!isTouch;scene.add(stand);
    const pivot=new THREE.Group();pivot.position.set(x,1.55,z);scene.add(pivot);
    const frame=new THREE.Mesh(new THREE.BoxGeometry(.18,1.25,.9),pyrGoldMat);pivot.add(frame);
    const mirror=new THREE.Mesh(new THREE.BoxGeometry(.08,1.05,.68),new THREE.MeshStandardMaterial({color:0x7eaaa5,metalness:.92,roughness:.14,emissive:0x173c38,emissiveIntensity:.25}));
    mirror.position.x=.13;pivot.add(mirror);
    const data={x,z,i,state:0,pivot,mirror,target:target[i]};pyramidMirrors.push(data);
    thing(x,z,'أدر مرآة '+(i+1),()=>{
      if(S.mirrorSolved)return;
      data.state=(data.state+1)%4;
      data.pivot.rotation.y=data.state*Math.PI/2;
      sfxDrawer(); tone(190+data.state*55,.12,.08,'triangle');
      const good=pyramidMirrors.filter(m=>m.state===m.target).length;
      sub('المرايا اتحركت... '+good+'/3 في الاتجاه الصحيح',1700);
      if(good===3){
        S.mirrorSolved=true;pyramidMirrorSolved=true;
        if(pyramidGate){pyramidGate.open=true;}
        sfxStoneDoor();thump(48,.8,1);
        sub('انعكس الضوء على عين أبو الهول! البوابة الحجرية بدأت تفتح.',5000);
        objective();
      }
    },null,()=>S.ch===4&&!S.mirrorSolved);
  });
  const clue=pyrBox(126.1,1.0,-1.25,.18,1.9,.9,pyrGoldMat,false);
  thing(126.1,-2.0,'اقرأ نقش المرايا',()=>{
    panel('<h3>نقش انعكاس الشمس</h3>«المرآة الأولى تدور ربع دورة مع عقارب الساعة، والثانية ثلاثة أرباع دورة عكس عقارب الساعة، والثالثة نصف دورة».<br><br>ابدأ من وضعها الحالي، وكل تفاعل يدوّر المرآة ربع دورة. راقب انعكاس الضوء على العين الحجرية.',[['فهمت',closePanel]]);
  },clue,()=>S.ch===4&&!S.mirrorSolved);
  // The Sphinx is hidden in the final chamber until Kareem crosses the threshold.
  buildPyramidSphinx();
  const gatePivot=new THREE.Group();gatePivot.position.set(140.3,0,0);scene.add(gatePivot);
  const gateLeaf=new THREE.Mesh(new THREE.BoxGeometry(.8,3.7,5.4),pyrStoneMat);gateLeaf.position.y=1.85;gatePivot.add(gateLeaf);
  const gateCol={minX:139.85,maxX:140.75,minZ:-2.8,maxZ:2.8,id:'pyramid-gate',lvl:0};walls.push(gateCol);
  pyramidGate={pivot:gatePivot,leaf:gateLeaf,col:gateCol,open:false,t:0};
  thing(141.4,0,'اخرج من الهرم',()=>{
    if(!S.mirrorSolved){sub('البوابة لا تزال مغلقة. وجّه المرايا أولاً.',2500);return;}
    S.pyramidDone=true;objective();sfxWin();
    panel('<h3>نهاية الفصل الثاني: لعنة الهرم</h3>كريم خرج من الهرم، لكن آثار أقدام المومياوات ظهرت خلفه في الرمل. الطريق التالي يقود إلى القرية الصامتة.',[['الفصل الثالث: القرية الصامتة',startVillageChapter]]);
  },null,()=>S.ch===4&&S.mirrorSolved&&!S.pyramidDone);
  thing(141.4,2,'انزل لقاعة النجوم',()=>{ if(!S.pyramidDone){sub('لازم تخرج من الهرم الأول.',2200);return;} startChapter5(); },null,()=>S.ch===4&&S.pyramidDone,0);
}
function pyramidTick(dt) {
  if(S.ch!==4||!pyramidBuilt)return;
  if(hurtT>0)hurtT=Math.max(0,hurtT-dt);
  const t=clock.elapsedTime;
  pyramidHazardCD=Math.max(0,pyramidHazardCD-dt);
  // Sphinx reveal: it rises from the dark chamber and its eyes ignite.
  if(!S.sphinxSeen&&player.position.x>124.8){
    S.sphinxSeen=true;
    if(pyramidSphinx){pyramidSphinx.visible=true;pyramidSphinxRise=0;}
    thump(42,1.1,1);noiseBurst(.8,95,1,.35,'lowpass');sfxHeartbeat();
    setTimeout(()=>{if(S.ch===4)sub('صوت عميق يهز الهرم: «ابن صاحب الظل... رجعت أخيراً».',6000);},700);
    buildPyramidEnemies();objective();
  }
  if(pyramidSphinx&&pyramidSphinx.visible){
    pyramidSphinxRise=Math.min(1,pyramidSphinxRise+dt*.32);
    pyramidSphinx.position.y=-3.8+3.8*(1-Math.pow(1-pyramidSphinxRise,3));
    pyramidSphinx.rotation.y=Math.sin(t*.55)*.035;
  }
  pyramidStones.forEach((s,i)=>{s.mesh.position.z=s.baseZ+Math.sin(t*1.35+s.phase)*.52; s.mesh.rotation.y=Math.sin(t+s.phase)*.035;});
  pyramidBlades.forEach(b=>{
    b.pivot.rotation.z=Math.sin(t*1.8+b.phase)*.62;
    const p=b.blade.getWorldPosition(new THREE.Vector3());
    if(Math.abs(player.position.x-p.x)<.75&&Math.abs(player.position.z-p.z)<.95&&jy<.65&&pyramidHazardCD<=0){pyramidHazardCD=1.1;hurt(18);}
  });
  // Alternating crushers: a metallic rattle and visible lift warn before each slam.
  pyramidCrushers.forEach((c,i)=>{
    const cycle=(t*0.62+c.phase)%(Math.PI*2);
    const wave=(Math.sin(cycle)+1)*.5;
    const targetY=wave>.38?4.35:0.72;
    c.rig.position.y+= (targetY-c.rig.position.y)*Math.min(1,dt*7);
    c.warning=(cycle>2.62 && cycle<3.48)?1:0;
    c.down=targetY<1.2?1:0;
    if(c.down && Math.abs(player.position.x-c.x)<1.65 && Math.abs(player.position.z)<8.4 && jy<.55 && pyramidHazardCD<=0){
      pyramidHazardCD=1.05; hurt(20);
      player.position.x=Math.max(124,player.position.x-.85);
      sub('السقف الحجري سحق الممر! راقب اهتزاز السلاسل واعبر وقت ارتفاعه.',3000);
      noiseBurst(.35,180,.9,.2,'lowpass'); thump(52,.45,.9);
    }
    if(c.warning>.5 && Math.abs(player.position.x-c.x)<5.2 && Math.abs(player.position.z)<8.5 && !c.warned){
      c.warned=true; sub('السلاسل بتتهز... فخ السقف هينزل!',1800);
    }
    if(c.warning<.25)c.warned=false;
  });
  pyramidSnakes.forEach(s=>{
    s.cd=Math.max(0,s.cd-dt);
    const ph=t*2.1+s.phase;
    s.segs.forEach((seg,i)=>{
      const u=i/(s.segs.length-1);
      seg.position.set(Math.sin(ph-u*1.8)*.24,.19+Math.sin(ph-u*2)*.035,s.z+Math.cos(ph-u*1.8)*.13);
      seg.position.x=s.x-u*1.28;
    });
    s.head.position.set(s.x+.08+Math.sin(ph)*.26,.28+Math.sin(ph*1.4)*.08,s.z+Math.cos(ph)*.18);
    const d=Math.hypot(player.position.x-s.head.getWorldPosition(new THREE.Vector3()).x,player.position.z-s.head.getWorldPosition(new THREE.Vector3()).z);
    if(d<.9&&s.cd<=0&&pyramidHazardCD<=0){s.cd=2.2;pyramidHazardCD=1.0;hurt(12);sub('ثعبان محنط اندفع من بين الحجارة! ابعد عنه.',2300);sfxHurt();}
  });
  // The pit is passable only by jumping or landing on a moving stone.
  if(player.position.x>113.0&&player.position.x<116.0&&Math.abs(player.position.z)<4.0&&jy<.35){
    const onStone=pyramidStones.some(s=>Math.abs(player.position.x-s.mesh.position.x)<.58&&Math.abs(player.position.z-s.mesh.position.z)<.72);
    if(!onStone&&pyramidHazardCD<=0){pyramidHazardCD=1.2;hurt(22);player.position.x=112.45;sub('كريم وقع في الحفرة! ارجع وخد قفزة محسوبة.',2800);}
  }
  if(!S.pitCleared&&player.position.x>117.2){S.pitCleared=true;objective();sfxPickup();}
  if(pyramidGate){
    pyramidGate.t+=((pyramidGate.open?1:0)-pyramidGate.t)*Math.min(1,dt*1.6);
    pyramidGate.pivot.position.y=-pyramidGate.t*3.9;
    pyramidGate.col.open=pyramidGate.t>.72;
  }
  pyramidLights.forEach(o=>{
    const f=.82+Math.sin(t*8+o.phase)*.1+Math.sin(t*17+o.phase)*.05;
    o.l.intensity=o.triggered?o.base*Math.max(0,pyramidSphinxRise):o.base*f;
    if(o.flame)o.flame.material.color.setHex(Math.sin(t*10+o.phase)>0?0xffbd65:0xff8c32);
  });
}
function startPyramidChapter() {
  closePanel();S.ch=4;S.pitCleared=false;S.sphinxSeen=false;S.mirrorSolved=false;S.pyramidDone=false;
  pyramidMirrorSolved=false;pyramidEnemiesSpawned=false;pyramidHazardCD=0; pyramidCrushers.forEach(c=>{c.rig.position.y=4.35;c.warned=false;});
  const f=$('fade');f.style.opacity=1;
  setTimeout(()=>{
    lights.forEach(o=>{o.l.visible=false;});
    setOutdoorSurface(false);
    buildPyramidChapter();level=0;
    player.position.set(106,0,0);player.rotation.y=Math.PI/2;look.yaw=yaw=Math.PI/2;look.pitch=pitch=.12;snapCam=true;
    scene.fog.color.set(0x100c08);scene.fog.density=.045;skyMat.uniforms.n.value=1;
    sun.intensity=.025;hemi.intensity=.12;hemi.color.set(0x8b6745);scene.environmentIntensity=.035;renderer.toneMappingExposure=.92;
    if(!flashOn)toggleFlash();
    spawnHeal(117.5, 6.2); spawnHeal(133.2, -5.6); spawnFood(126.6, 5.8);
    objective();f.style.opacity=0;
    sub('الفصل الثاني: داخل الهرم. باب حجري أغلق خلف كريم... والغبار بيتحرك من غير هوا.',6500);
  },1200);
}
function startChapter2(){startPyramidChapter();}


// ================= CHAPTER 5: the star hall =================
// A second underground hall under the pyramid: a star-map ceiling and three
// brass star discs that must be turned into the order carved on the plaque.
const STAR = { x0: 104, x1: 142, z0: 20, z1: 40 };
let starBuilt = false, starGate = null, starLights = [], starHazardCD = 0;
const starDiscs = [], starCode = [2, 1, 3];
function starBox(x, y, z, w, h, d, solid) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pyrStoneMat);
  m.position.set(x, y, z); m.castShadow = !isTouch; m.receiveShadow = !isTouch; scene.add(m);
  if (solid) {
    const col = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, id: 'star-wall', lvl: 0 };
    walls.push(col); wallMeshes.push(m);
  }
  return m;
}
function starTorch(x, z, inten) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.22, .28, .18, 10), pyrStoneMat); base.position.y = .09; base.castShadow = !isTouch; g.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, 2.0, 8), woodDark); post.position.y = 1.12; post.castShadow = !isTouch; g.add(post);
  const hd = torchHead(1.0); hd.g.position.y = 2.05; g.add(hd.g);
  const l = new THREE.PointLight(0xff9a45, inten != null ? inten : (isTouch ? 2.4 : 4.0), 11, 1.8); l.position.set(x, 2.55, z); scene.add(l);
  starLights.push({ l, flame: hd.flame, base: l.intensity, phase: Math.random() * 8 });
}
function starTick(dt) {
  if (S.ch !== 5 || !starBuilt) return;
  const t = clock.elapsedTime;
  starLights.forEach(o => {
    o.l.intensity = o.base * (.86 + Math.sin(t * 7 + o.phase) * .1);
    if (o.flame) o.flame.material.color.setHex(Math.sin(t * 9 + o.phase) > 0 ? 0xffc070 : 0xff8a30);
  });
  if (starGate) {
    starGate.t += ((starGate.open ? 1 : 0) - starGate.t) * Math.min(1, dt * 1.4);
    starGate.pivot.position.y = -starGate.t * 4.2;
    starGate.col.open = starGate.t > .7;
  }
}
function checkStarPuzzle() {
  if (S.starSolved) return;
  const ok = starDiscs.length === 3 && starDiscs.every((d, i) => d.v + 1 === starCode[i]);
  if (!ok) return;
  S.starSolved = true; objective(); sfxWin();
  if (starGate) starGate.open = true;
  sub('التلات أقراص اتظبطوا. حجر البوابة اتحرك ونزل.', 3800);
}
function buildStarHall() {
  if (starBuilt) return;
  starBuilt = true;
  starBox(123, -.15, 30, 39, .3, 21);                       // floor
  starBox(123, 2.6, 19.4, 39, 5.4, .9, true);               // north wall
  starBox(123, 2.6, 40.6, 39, 5.4, .9, true);               // south wall
  starBox(103.4, 2.6, 30, .9, 5.4, 21.4, true);             // west wall
  starBox(142.6, 2.6, 30, .9, 5.4, 21.4, true);             // east wall
  for (const x of [109, 117, 125, 133]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.58, .72, 5.2, 10), pyrStoneMat);
    c.position.set(x, 2.6, 37.4); c.castShadow = !isTouch; scene.add(c);
    // columns are solid: without this the hero walks straight through them
    walls.push({ minX: x - .62, maxX: x + .62, minZ: 36.78, maxZ: 38.02, id: 'star-column', lvl: 0 });
  }
  // pilasters flat against the north wall: architecture without hiding the discs
  for (const x of [110, 118, 126, 134]) {
    const pl = new THREE.Mesh(new THREE.BoxGeometry(.9, 4.6, .34), pyrStoneMat);
    pl.position.set(x, 2.3, 19.95); pl.castShadow = !isTouch; scene.add(pl);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.2, .26, .5), pyrStoneMat);
    cap.position.set(x, 4.6, 20.05); scene.add(cap);
  }
  // star-map ceiling
  const sm = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
  for (let i = 0; i < 90; i++) {
    const st = new THREE.Mesh(new THREE.SphereGeometry(.05 + Math.random() * .03, 5, 4), sm);
    st.position.set(105 + Math.random() * 36, 5.0 + Math.random() * .45, 21 + Math.random() * 18); scene.add(st);
  }
  for (const p of [[107, 21.6], [139, 21.6], [107, 38.4], [139, 38.4]]) starTorch(p[0], p[1]);
  // The north wall carries the puzzle, so it cannot be the dark side of the
  // room: two wall torches beside the discs plus one lamp over the aisle.
  // Two soft lamps hung over the aisle light the whole north wall evenly. Wall
  // torches this close to the discs blew them out to white.
  for (const x of [116, 130]) {
    const lamp = new THREE.PointLight(0xffd9a0, isTouch ? 2.0 : 3.4, 15, 1.4);
    lamp.position.set(x, 4.6, 23.2); scene.add(lamp);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe2b0 }));
    glow.position.copy(lamp.position); scene.add(glow);
    starLights.push({ l: lamp, flame: null, base: lamp.intensity, phase: Math.random() * 8 });
  }

  // three brass discs on the north wall
  for (let i = 0; i < 3; i++) {
    const x = 114 + i * 8;
    const g = new THREE.Group(); g.position.set(x, 2.1, 20.1); scene.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.85, .85, .16, 20), pyrGoldMat);
    base.rotation.x = Math.PI / 2; g.add(base);
    const needle = new THREE.Mesh(new THREE.BoxGeometry(.11, .72, .11), pyrGoldMat);
    needle.position.set(0, .28, .12); g.add(needle);
    const d = { g, v: 0, x };
    starDiscs.push(d);
    thing(x, 21.3, 'لف القرص ' + (i + 1), () => {
      if (S.starSolved) { sub('القرص مثبت. البوابة اتفتحت خلاص.', 2200); return; }
      d.v = (d.v + 1) % 3; d.g.rotation.z = -d.v * 2.0944; sfxPickup();
      sub('القرص ' + (i + 1) + ' على ' + (d.v + 1) + '.', 1400);
      checkStarPuzzle();
    }, null, () => S.ch === 5 && !S.starSolved, 0);
  }
  // plaque with the carved order
  const plaque = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.1, .12), pyrGoldMat);
  plaque.position.set(122, 1.5, 19.9); scene.add(plaque);
  thing(122, 21.2, 'اقرأ النقش النحاسي', () => {
    S.starClue = true; objective();
    panel('<h3>النقش النحاسي</h3>تلات نجوم، وتحتهم أرقام محفورة: <b>٢ — ١ — ٣</b>. القرص الشمالي الأول، وبعده الغربي، وبعده الشرقي.', [['تمام', closePanel]]);
    sfxPickup();
  }, null, () => S.ch === 5, 0);
  // gate out of the hall
  const pivot = new THREE.Group(); pivot.position.set(140.6, 0, 30); scene.add(pivot);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(.7, 4.0, 4.6), pyrStoneMat); leaf.position.y = 2.0; pivot.add(leaf);
  const col = { minX: 140.25, maxX: 140.95, minZ: 27.7, maxZ: 32.3, id: 'star-gate', lvl: 0 }; walls.push(col);
  starGate = { pivot, leaf, col, open: false, t: 0 };
  thing(141.6, 30, 'اطلع من قاعة النجوم', () => {
    if (!S.starSolved) { sub('البوابة مقفولة. ظبط الأقراص التلاتة الأول.', 2600); return; }
    S.starDone = true; objective(); sfxWin();
    panel('<h3>نهاية الفصل الخامس: قاعة النجوم</h3>كريم طلع من تحت الهرم، والسما فوقه مليانة نجوم بتتحرك. أول مرة يشوف الصحرا ساكتة كده.', [['تمام', closePanel]]);
  }, null, () => S.ch === 5 && S.starSolved && !S.starDone, 0);
  thing(140, 30, 'اطلع لمعبد الشمس', () => { startChapter6(); }, null, () => S.ch === 5 && S.starDone, 0);
}
function startChapter5() {
  closePanel(); S.ch = 5; S.starSolved = false; S.starDone = false; starHazardCD = 0;
  starDiscs.forEach(d => { d.v = 0; d.g.rotation.z = 0; });
  if (starGate) { starGate.open = false; starGate.t = 0; starGate.pivot.position.y = 0; starGate.col.open = false; }
  const f = $('fade'); f.style.opacity = 1;
  // Warm the mummy model during chapter two so it is already in memory by the
  // time the catacombs open instead of appearing after the door closes.
  if (!mummyGLB && !mummyLoading) { mummyLoading = true; loader.load('assets/char/Mummy.glb', g => { if (!mummyGLB) mummyGLB = g.scene; mummyLoading = false; }, undefined, () => { mummyLoading = false; }); }
  setTimeout(() => {
    lights.forEach(o => { o.l.visible = false; });
    buildStarHall(); level = 0;
    player.position.set(107, 0, 30); player.rotation.y = Math.PI / 2;
    look.yaw = yaw = Math.PI / 2; look.pitch = pitch = .1; snapCam = true;
    scene.fog.color.set(0x0a0b14); scene.fog.density = .028; skyMat.uniforms.n.value = 1;
    sun.intensity = .07; hemi.intensity = .34; hemi.color.set(0x9a96b8);
    scene.environmentIntensity = .07; renderer.toneMappingExposure = 1.06;
    if (!flashOn) toggleFlash();
    spawnHeal(111, 30); spawnFood(121, 26);
    objective(); f.style.opacity = 0;
    sub('الفصل الخامس: قاعة النجوم. سقفها خريطة سما، وتلات أقراص نحاس مستنية الترتيب الصح.', 7000);
  }, 1200);
}


// ================= CHAPTER 6: the sun temple =================
// An open courtyard above the star hall: a sun altar ringed by four braziers
// that have to be lit in the order carved on the sun disc, while two Anubis
// guardians walk the yard. Lighting them wrong puts every flame out.
const SUN = { x0: 106, x1: 140, z0: 50, z1: 72 };
let sunBuilt = false, sunLamp = null, sunHazardCD = 0, sunSolved = false, sunDone = false, sunClue = false;
let sunIdx = 0, sunEnemiesSpawned = false;
const sunBraziers = [], sunOrder = [3, 1, 4, 2], sunFlames = [];
function sunBox(x, y, z, w, h, d, solid, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || pyrStoneMat);
  m.position.set(x, y, z); m.castShadow = !isTouch; m.receiveShadow = !isTouch; scene.add(m);
  if (solid) {
    walls.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, id: 'sun-wall', lvl: 0 });
    wallMeshes.push(m);
  }
  return m;
}
function buildSunTemple() {
  if (sunBuilt) return;
  sunBuilt = true;
  sunBox(123, -.15, 61, 36, .3, 24, false, pyrFloorMat);    // courtyard floor
  sunBox(123, 2.2, 49.6, 36, 4.4, .9, true);                // north wall
  sunBox(123, 2.2, 72.4, 36, 4.4, .9, true);                // south wall
  sunBox(105.4, 2.2, 61, .9, 4.4, 23.6, true);              // west wall
  sunBox(140.6, 2.2, 61, .9, 4.4, 23.6, true);              // east wall
  // colonnade along both long sides
  for (const x of [110, 118, 126, 134]) for (const z of [52.4, 69.6]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(.5, .62, 4.4, 10), pyrStoneMat);
    c.position.set(x, 2.2, z); c.castShadow = !isTouch; scene.add(c);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, .3, 1.5), pyrStoneMat);
    cap.position.set(x, 4.45, z); scene.add(cap);
    walls.push({ minX: x - .55, maxX: x + .55, minZ: z - .55, maxZ: z + .55, id: 'sun-column', lvl: 0 });
  }
  // sun altar in the middle, with a carved disc facing the player
  sunBox(123, .45, 61, 5.2, .9, 5.2, true);
  sunBox(123, 1.0, 61, 3.6, .25, 3.6);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, .16, 24), pyrGoldMat);
  disc.rotation.x = Math.PI / 2; disc.position.set(123, 2.0, 58.5); scene.add(disc);
  for (let i = 0; i < 12; i++) {
    const ray = new THREE.Mesh(new THREE.BoxGeometry(.1, .42, .1), pyrGoldMat);
    const a = i / 12 * Math.PI * 2;
    ray.position.set(123 + Math.cos(a) * 1.42, 2.0 + Math.sin(a) * 1.42, 58.5); ray.rotation.z = -a; scene.add(ray);
  }
  sunLamp = new THREE.PointLight(0xffd07a, isTouch ? 2.4 : 4.2, 20, 1.4);
  sunLamp.position.set(123, 4.2, 61); scene.add(sunLamp);
  // wall torches for the yard
  for (const p of [[108, 51.2], [138, 51.2], [108, 70.8], [138, 70.8]]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(.045, .075, .7, 7), woodDark);
    stem.position.set(p[0], 2.15, p[1]); scene.add(stem);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 7), new THREE.MeshBasicMaterial({ color: 0xffa344 }));
    flame.scale.y = 1.5; flame.position.set(p[0], 2.58, p[1]); scene.add(flame);
    sunFlames.push({ mesh: flame, phase: Math.random() * 8 });
  }
  // the clue: a sun disc tablet with the order carved on it
  const tablet = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, .14), pyrGoldMat);
  tablet.position.set(123, 1.7, 49.95); scene.add(tablet);
  thing(123, 51.2, 'اقرأ قرص الشمس', () => {
    sunClue = true; S.sunClue = true; objective(); sfxPickup();
    panel('<h3>قرص الشمس</h3>أربع شعلات حوالين المذبح، وتحتها الترتيب محفور: <b>٣ — ١ — ٤ — ٢</b>. الشعلة اللي على الرقم ٣ الأول، وبعدها ١، وبعدها ٤، وبعدها ٢. لو غلطت، كل النار بتنطفي.', [['تمام', closePanel]]);
  }, null, () => S.ch === 6 && !sunSolved, 0);
  // four braziers round the altar
  const spots = [[119.6, 57.6], [126.4, 57.6], [119.6, 64.4], [126.4, 64.4]];
  spots.forEach((sp, i) => {
    const g = new THREE.Group(); g.position.set(sp[0], 0, sp[1]); scene.add(g);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.12, .2, 1.0, 8), pyrStoneMat); leg.position.y = .5; g.add(leg);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.46, .28, .38, 12), pyrGoldMat); bowl.position.y = 1.12; g.add(bowl);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(.2, 8, 7), new THREE.MeshBasicMaterial({ color: 0xffb055 }));
    flame.scale.y = 1.7; flame.position.y = 1.45; flame.visible = false; g.add(flame);
    const num = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .06), pyrGoldMat);
    num.position.set(0, .78, .24); g.add(num);
    walls.push({ minX: sp[0] - .5, maxX: sp[0] + .5, minZ: sp[1] - .5, maxZ: sp[1] + .5, id: 'sun-brazier', lvl: 0 });
    sunBraziers.push({ g, flame, n: i + 1, lit: false });
    thing(sp[0], sp[1] + 1.0, 'ولّع الشعلة ' + (i + 1), () => {
      if (sunSolved) { sub('الشعلات الأربعة ولعوا خلاص.', 2000); return; }
      if (sunOrder[sunIdx] !== i + 1) {
        sunBraziers.forEach(b => { b.lit = false; b.flame.visible = false; });
        sunIdx = 0; sfxWrong();
        sub('الشعلة ' + (i + 1) + ' مش التالية. الترتيب من الأول: ٣ — ١ — ٤ — ٢.', 3200);
        return;
      }
      sunBraziers[i].lit = true; sunBraziers[i].flame.visible = true; sunIdx++;
      tone(430 + sunIdx * 90, .18, .1, 'triangle');
      if (sunIdx === 4) {
        sunSolved = true; S.sunSolved = true; objective(); sfxWin();
        if (sunLamp) sunLamp.intensity = isTouch ? 4.6 : 7.4;
        sub('الشعلات الأربعة ولعوا بالترتيب. باب المعبد اتفتح.', 4000);
        setTimeout(() => { whisperName(); sub('...المعبد كله سكت. مفيش ولا صوت غير نفسك.', 4200); }, 1600);
      } else sub('الشعلة ' + (i + 1) + ' ولعت (' + sunIdx + '/4).', 1800);
    }, null, () => S.ch === 6 && !sunSolved, 0);
  });
  // exit gate in the south wall
  const pivot = new THREE.Group(); pivot.position.set(123, 0, 71.9); scene.add(pivot);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.2, .7), pyrStoneMat); leaf.position.y = 2.1; pivot.add(leaf);
  const col = { minX: 120.8, maxX: 125.2, minZ: 71.5, maxZ: 72.3, id: 'sun-gate', lvl: 0 }; walls.push(col);
  sunGate = { pivot, leaf, col, open: false, t: 0 };
  thing(123, 70.6, 'اطلع من معبد الشمس', () => {
    if (!sunSolved) { sub('الباب مقفول. ولّع الشعلات الأربعة بالترتيب اللي على القرص.', 2800); return; }
    sunDone = true; S.sunDone = true; objective(); sfxWin();
    panel('<h3>نهاية الفصل السادس: معبد الشمس</h3>كريم طلع من المعبد، والشمس بتطلع على الرمل. بس اللي كان ماشي وراه لسه ما وصلش...', [['الفصل السابع: الصحرا بالليل', startChapter7], ['تمام', closePanel]]);
  }, null, () => S.ch === 6 && sunSolved && !sunDone, 0);
}
let sunGate = null;
function buildSunEnemies() {
  if (sunEnemiesSpawned) return;
  sunEnemiesSpawned = true;
  spawnEnemy('anubis', 112, 56); spawnEnemy('anubis', 134, 66); spawnEnemy('sand', 122, 60); spawnEnemy('priest', 126, 63);
}
function sunTick(dt) {
  if (S.ch !== 6 || !sunBuilt) return;
  const t = clock.elapsedTime;
  for (const f of sunFlames) f.mesh.material.color.setHex(Math.sin(t * 9 + f.phase) > 0 ? 0xffc070 : 0xff8a30);
  sunBraziers.forEach((b, i) => {
    if (b.lit) { const k = 1 + Math.sin(t * 11 + i) * .12; b.flame.scale.set(k, 1.7 * k, k); }
  });
  if (sunLamp) sunLamp.intensity = (sunSolved ? (isTouch ? 4.6 : 7.4) : (isTouch ? 2.4 : 4.2)) * (.94 + Math.sin(t * 6.2) * .06);
  if (sunGate) {
    sunGate.open = sunSolved;
    sunGate.t += ((sunGate.open ? 1 : 0) - sunGate.t) * Math.min(1, dt * 1.5);
    sunGate.pivot.position.y = -sunGate.t * 4.3;
    sunGate.col.open = sunGate.t > .7;
  }
}
function startChapter6() {
  closePanel(); S.ch = 6; S.sunSolved = false; S.sunDone = false;
  sunSolved = false; sunDone = false; sunIdx = 0; sunEnemiesSpawned = false;
  sunBraziers.forEach(b => { b.lit = false; b.flame.visible = false; });
  if (sunGate) { sunGate.open = false; sunGate.t = 0; sunGate.pivot.position.y = 0; sunGate.col.open = false; }
  enemies.length = 0;
  const f = $('fade'); f.style.opacity = 1;
  // Warm the mummy model during chapter two so it is already in memory by the
  // time the catacombs open instead of appearing after the door closes.
  if (!mummyGLB && !mummyLoading) { mummyLoading = true; loader.load('assets/char/Mummy.glb', g => { if (!mummyGLB) mummyGLB = g.scene; mummyLoading = false; }, undefined, () => { mummyLoading = false; }); }
  setTimeout(() => {
    lights.forEach(o => { o.l.visible = false; });
    buildSunTemple(); level = 0;
    player.position.set(123, 0, 68); player.rotation.y = Math.PI;
    look.yaw = yaw = Math.PI; look.pitch = pitch = .16; snapCam = true;
    scene.fog.color.set(0x2a2233); scene.fog.density = .012; skyMat.uniforms.n.value = 1;
    sun.intensity = .55; hemi.intensity = .6; hemi.color.set(0x9b93c0);
    scene.environmentIntensity = .18; renderer.toneMappingExposure = 1.08;
    spawnFood(129, 62); spawnHeal(110.5, 61); spawnHeal(135.5, 61); spawnFood(120, 69);
    objective(); f.style.opacity = 0;
    sub('الفصل السادس: معبد الشمس. ساحة مفتوحة وأربع شعلات حوالين المذبح. في حاجة بتتحرك بين العمد.', 7500);
  }, 1200);
}

// ================= RPG: health, jump, loot, dealer, weapons =================
let jy = 0, jv = 0, lastJy = 0, slowT = 0, slowMul = 1, hurtT = 0, catAlarm = false, atkCD = 0, handBone = null, weaponMesh = null, landT = 0;
const whipTargets = []; let dialPuzzleSolved = false;
const urns = [];
const WEAPONS = {
  dagger: { name: 'خنجر صدئ', price: 0, dmg: 1 },
  sword: { name: 'سيف برونزي', price: 300, dmg: 2 },
  axe: { name: 'فأس المعركة', price: 550, dmg: 3 },
  khopesh: { name: 'خوبش الشمس', price: 900, dmg: 4 }
};
S.hp = 100; S.hunger = 100; S.energy = 100; S.money = 0; S.artifact = false; S.sold = false; S.weapons = { dagger: true }; S.weapon = 'dagger';
{
  const h = document.createElement('div'); h.id = 'hpwrap'; h.style.cssText = 'position:absolute;left:8px;top:8px;width:150px;direction:rtl;font-size:13px;color:#fff;text-shadow:0 1px 3px #000';
  h.innerHTML = '<div style="width:150px;height:12px;border:1px solid #e8b85c;background:#2a0a0a;border-radius:6px;overflow:hidden"><div id="hpbar" style="height:100%;width:100%;background:linear-gradient(#e0483a,#a01a14)"></div></div><div id="moneyline" style="margin-top:3px"></div>';
  $('hud').appendChild(h); 
  const hu = document.createElement('div'); hu.id = 'hurt'; hu.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:radial-gradient(transparent 35%,#b00000cc);opacity:0;transition:opacity .35s;z-index:5'; document.body.appendChild(hu);
}
function hudRPG() {
  $('hpbar').style.width = Math.max(0, S.hp) + '%';
  $('moneyline').textContent = '💰 ' + S.money + '   🗡️ ' + WEAPONS[S.weapon].name + '   🍖 ' + Math.round(S.hunger) + '%   ⚡ ' + Math.round(S.energy) + '%';
}
function sfxJump() { tone(300, .12, .08, 'sine', 0, 520); noiseBurst(.1, 900, 1, .05); }
function sfxHurt() { noiseBurst(.25, 400, 1, .25, 'lowpass'); tone(110, .3, .2, 'sawtooth', 0, 55); }
function toggleProne(){
  if(!started||uiOpen||jy>0)return;
  isProne=!isProne;$('prone').textContent=isProne?'قيام':'انبطاح';
  actionBusy=true;
  if(isProne && acts.Swim){ playAct('Swim',.3); setTimeout(()=>{actionBusy=false;},500); }
  else if(isProne){ if(acts.LieDown) playAct('LieDown',.12); setTimeout(()=>{actionBusy=false; if(isProne) playAct(acts.LieIdle?'LieIdle':'Idle',.25);},760); }
  else if(acts.Swim){ playAct('Idle',.3); setTimeout(()=>{actionBusy=false;},400); }
  else { if(acts.LieStand) playAct('LieStand',.12); setTimeout(()=>{actionBusy=false; playAct('Idle',.25);},760); }
  sub(isProne?'كريم انبطح ويمكنه الزحف ببطء.':'كريم رجع للوقوف.',1800);
}
function doDodge(){
  if(!started||uiOpen||jy>0||isProne)return;
  if(acts.Dodge) playAct('Dodge',.06);
  actionBusy=true; setTimeout(()=>{actionBusy=false;},480);
  const p={x:player.position.x-Math.sin(player.rotation.y)*1.7,z:player.position.z-Math.cos(player.rotation.y)*1.7};
  resolve(p); player.position.x=p.x; player.position.z=p.z; noiseBurst(.06,700,.6,.08);
}
addEventListener('keydown',e=>{if(e.code==='KeyT'&&started&&!uiOpen)openSkills(); if(e.code==='KeyV')doDodge(); if((e.code==='Escape'||e.code==='KeyP')&&started&&!uiOpen)openPause();});
function doJump() {
  if (!started || uiOpen || jy > 0 || wasSt || isProne) return;
  initAudio(); jv = 7.1; jy = .001; slowT = .28; landT = 0; sfxJump();
  if (acts.JumpStart) playAct('JumpStart', .06);
}
function hurt(n) {
  if (hurtT > 0 || S.hp <= 0) return; hurtT = 1.2; S.hp -= n; sfxHurt(); vibe(n >= 15 ? [45, 35, 70] : 55);
  const hu = $('hurt'); hu.style.opacity = 1; setTimeout(() => hu.style.opacity = 0, 250);
  if (S.hp <= 0) die();
}
function die() {
  const f = $('fade'); f.style.opacity = 1; uiOpen = true;
  setTimeout(() => {
    const x = player.position.x; const sp = S.ch === 7 ? [244, 0] : S.ch === 8 ? [344, 0] : S.ch === 4 ? [106, 0] : (x >= 184 ? [186, 0] : x >= 172 ? [173.5, 0] : x >= 160 ? [161.5, 0] : [148.5, 0]);
    S.hp = 100; hurtT = 2; resetEnemies(); vibe([90, 60, 140]); jy = jv = lastJy = 0; level = 0; player.position.set(sp[0], 0, sp[1]); snapCam = true; if (S.ch === 7 && nightShadow) { nightShadow.position.set(240.5, 0, 0); } if (S.ch === 8) unsealTemple();
    uiOpen = false; f.style.opacity = 0; sub('وقعت... رجعت لآخر نقطة أمان.', 3500);
  }, 1300);
}
function equip(k) {
  S.weapon=k;if(weaponMesh&&weaponMesh.parent)weaponMesh.parent.remove(weaponMesh);
  const g=new THREE.Group();
  const steel=new THREE.MeshStandardMaterial({color:k==='khopesh'?0xc6a45c:k==='axe'?0x9aa4a8:0xb9c0c2,metalness:.88,roughness:.24});
  const darkSteel=new THREE.MeshStandardMaterial({color:0x4c514f,metalness:.82,roughness:.3});
  const grip=new THREE.MeshStandardMaterial({color:0x49301e,roughness:.9});
  const gold=new THREE.MeshStandardMaterial({color:0xa77b38,metalness:.78,roughness:.25});
  const makeBlade=(points,mat,thick)=>{
    const sh=new THREE.Shape();sh.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)sh.lineTo(points[i][0],points[i][1]);sh.closePath();
    const geo=new THREE.ExtrudeGeometry(sh,{depth:thick,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.012,bevelThickness:.009});geo.translate(0,0,-thick/2);return new THREE.Mesh(geo,mat);
  };
  const shaft=(len,rad,mat)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(rad*.82,rad,len,12),mat);m.position.y=len*.5;return m;};
  if(k==='dagger'||k==='sword'){
    const len=k==='dagger'?.34:.66,wide=k==='dagger'?.055:.085;
    const blade=makeBlade([[-wide*.5,0],[-wide*.42,len*.66],[-wide*.18,len*.9],[0,len],[wide*.28,len*.88],[wide*.5,0]],steel,.018);blade.position.y=.12;g.add(blade);
    const fuller=makeBlade([[-.006,.15],[0,len*.78],[.006,.15]],darkSteel,.004);fuller.position.set(0,.12,.012);g.add(fuller);
    const guard=new THREE.Mesh(new THREE.CapsuleGeometry(.018,k==='dagger'?.09:.16,4,8),gold);guard.rotation.z=Math.PI/2;guard.position.y=.105;g.add(guard);
    const h=shaft(k==='dagger'?.13:.18,.019,grip);h.position.y=-.035;g.add(h);
    const pom=new THREE.Mesh(new THREE.SphereGeometry(.026,10,8),gold);pom.position.y=-.13;g.add(pom);
    for(let i=0;i<3;i++){const ring=new THREE.Mesh(new THREE.TorusGeometry(.02,.004,5,10),gold);ring.position.y=-.015-i*.035;g.add(ring);}
  } else if(k==='axe'){
    const haft=shaft(.72,.022,grip);haft.position.y=.03;g.add(haft);
    const head=makeBlade([[0,.42],[.11,.54],[.24,.51],[.31,.37],[.29,.13],[.20,.04],[.08,.12],[0,.2]],steel,.045);head.position.set(.015,0,0);g.add(head);
    const socket=new THREE.Mesh(new THREE.CylinderGeometry(.045,.035,.12,12),gold);socket.position.set(0,.48,0);g.add(socket);
    const wrap=new THREE.Mesh(new THREE.TorusGeometry(.025,.006,5,12),grip);wrap.position.y=.2;g.add(wrap);
  } else {
    const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(.0,.12,0),new THREE.Vector3(-.12,.3,0),new THREE.Vector3(-.27,.43,0),new THREE.Vector3(-.32,.62,0),new THREE.Vector3(-.22,.79,0)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve,32,.024,10,false),steel));
    const gripMesh=shaft(.18,.019,grip);gripMesh.position.y=-.03;g.add(gripMesh);
    const guard=new THREE.Mesh(new THREE.TorusGeometry(.045,.009,6,14),gold);guard.position.y=.12;g.add(guard);
  }
  g.traverse(o=>{if(o.isMesh)o.castShadow=true;});weaponMesh=g;
  g.scale.setScalar(k==='dagger'?.84:.78); // Keep weapons proportionate to Kareem's 1.8m character rig.
  if(handBone)handBone.add(g);else player.add(g);hudRPG();
}
function attack() {
  if (!started || uiOpen || atkCD > 0) return; initAudio(); atkCD = .5; attackAnimT = .48;
  const a = acts.Attack || acts.MeleeAttack || acts.Slash;
  if (a) { actionBusy = true; a.reset().setLoop(THREE.LoopOnce, 1).fadeIn(.07).play(); a.clampWhenFinished = true; a.timeScale = 1.12; if (curAct && curAct !== a) curAct.fadeOut(.09); curAct = a; setTimeout(() => { actionBusy = false; if (curAct === a) playAct('Idle', .12); }, 720); }
  noiseBurst(.12, 2200, 1, .12); tone(420, .1, .06, 'sawtooth', 0, 200);
  const d = WEAPONS[S.weapon].dmg;
  { const fx = Math.sin(player.rotation.y), fz = Math.cos(player.rotation.y); for (const e of enemies) { if (e.dead) continue; const ex = e.x - player.position.x, ez = e.z - player.position.z, dist = Math.hypot(ex, ez); if (dist < 2.8 && (ex * fx + ez * fz) / (dist || 1) > .1) { hitEnemy(e, d); vibe(18); } } }
  for (const u of urns) { if (u.hit) continue; if (Math.hypot(u.x - player.position.x, u.z - player.position.z) < 1.9 && (level === 0)) { u.hit = true; u.g.visible = false; u.col.open = true; const c = 10 * d; S.money += c; noiseBurst(.3, 1500, 1, .2); sfxPickup(); sub('الفخارة اتكسرت. لقيت ' + c + ' جنيه.', 2200); hudRPG(); break; } }
}
function useWhip() {
  if (!started || uiOpen || whipCooldown > 0) return;
  initAudio(); whipCooldown = .72; whipTimer = .42;
  if (whipTool) { whipTool.rotation.z = -1.7; whipTool.userData.whipPhase=0; }
  noiseBurst(.16, 1250, 2, .16); tone(260,.09,.09,'sawtooth',0,90);
  const px=player.position.x,pz=player.position.z;
  let target=null, best=6.2;
  for(const t of whipTargets){ if(t.used || (t.chapter && t.chapter!==S.ch)) continue;
    const d=Math.hypot(t.x-px,t.z-pz); if(d<best){best=d;target=t;}
  }
  if(target){ target.hit(); return; }
  let struck=false;
  for(const e of enemies){ if(e.dead) continue; const d=Math.hypot(e.x-px,e.z-pz);
    if(d<5.2){ e.flash=.18; e.cd=Math.max(e.cd,.7); e.x += (e.x-px)/(d||1)*.75; e.z += (e.z-pz)/(d||1)*.75; puff(e.x,1.1,e.z,6,0xd8c9a0); struck=true; }
  }
  if (struck) { flashWord('صدّ!'); shakeT = .18; }
  sub(struck?'الكرباج صدّ الحارس وأبعده!':'الكرباج مش واصل لحاجة. قرّب ووجّه الضربة.',1800);
}
function openDealer() {
  const html = () => {
    let h = '<h3>تاجر الآثار</h3><div style="margin-bottom:6px">فلوسك: <b style="color:#ffd98a">' + S.money + '</b> جنيه</div>';
    return h;
  };
  const show = () => {
    let h = html(); const btns = [];
    if (S.artifact && !S.sold) { h += '«إيه ده؟! جعران دهب... هديك 600 جنيه ومن غير أسئلة.»'; btns.push(['بيع الجعران (600)', () => { S.sold = true; S.artifact = false; S.money += 600; sfxWin(); objective(); hudRPG(); show(); }]); }
    else h += '«الأسلحة اللي معايا مفيش زيها في السوق. اللي معاه فلوس يشتري.»';
    for (const k of ['sword', 'axe', 'khopesh']) { const w = WEAPONS[k]; if (S.weapons[k]) btns.push([S.weapon === k ? '✔ ' + w.name : 'استخدم ' + w.name, () => { equip(k); sfxUI(); show(); }]); else btns.push(['اشتري ' + w.name + ' (' + w.price + ')', () => { if (S.money >= w.price) { S.money -= w.price; S.weapons[k] = true; equip(k); sfxPickup(); hudRPG(); show(); } else { sfxWrong(); sub('معاكش فلوس كفاية.', 2500); } }]); }
    if (S.weapon !== 'dagger') btns.push(['استخدم الخنجر', () => { equip('dagger'); show(); }]);
    // Money has to buy survival, not only weapons.
    btns.push([S.hp >= 100 ? 'باندج (60) — صحتك كاملة' : 'باندج (60) — يرجّع 45 صحة', () => {
      if (S.hp >= 100) { sub('صحتك كاملة، مش محتاج باندج.', 2200); return; }
      if (S.money < 60) { sfxWrong(); sub('معاكش فلوس كفاية.', 2500); return; }
      S.money -= 60; S.hp = Math.min(100, S.hp + 45); hudRPG(); sfxPickup(); show();
    }]);
    btns.push(['مع السلامة', closePanel]); panel(h, btns);
  };
  show();
}
function buildDealer() {
  const g = new THREE.Group(), robe = new THREE.MeshStandardMaterial({ color: 0x3c2a34, roughness: .95 }), skin = new THREE.MeshStandardMaterial({ color: 0xb98a63, roughness: .8 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x352a38, roughness: .98 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x7a4a22, roughness: .92 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.24, .44, 1.42, 12), robe); body.position.y = .71;
  const sash = new THREE.Mesh(new THREE.CylinderGeometry(.265, .275, .12, 12), trim); sash.position.y = .98;
  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(.3, 14, 10), cloth); shoulders.scale.set(1.18, .55, .78); shoulders.position.y = 1.36;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.2, 14, 10), skin); head.position.set(0, 1.6, .03);
  const hood = new THREE.Mesh(new THREE.SphereGeometry(.27, 16, 12), cloth); hood.scale.set(1, 1.06, 1.02); hood.position.set(0, 1.62, -.02);
  const face = new THREE.Mesh(new THREE.SphereGeometry(.175, 14, 10), skin); face.position.set(0, 1.58, .1); face.scale.set(1, 1, .55);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 1 })); beard.scale.set(.85, 1.15, .6); beard.position.set(0, 1.45, .11);
  const hoodBack = new THREE.Mesh(new THREE.ConeGeometry(.24, .34, 12, 1, true), cloth); hoodBack.position.set(0, 1.78, -.04);
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(.07, .42, 4, 8), robe); armL.position.set(-.3, 1.08, .04); armL.rotation.z = .22;
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(.07, .42, 4, 8), robe); armR.position.set(.3, 1.08, .04); armR.rotation.z = -.22;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), skin); handL.position.set(-.36, .86, .06);
  const handR = new THREE.Mesh(new THREE.SphereGeometry(.075, 10, 8), skin); handR.position.set(.36, .86, .06);
  g.add(body, sash, shoulders, head, hood, face, beard, hoodBack, armL, armR, handL, handR); g.position.set(64, 0, 37.2); g.rotation.y = Math.PI; g.traverse(o => { if (o.isMesh) o.castShadow = !isTouch; }); scene.add(g);
  window.__dealer = { g, armR, armL, head, hood, face, beard, baseY: 0 };
  { const dl = new THREE.PointLight(0xffb066, 2.6, 7, 1.8); dl.position.set(64, 1.7, 36.4); scene.add(dl); villageLights.push(dl); }
  // A proper market counter: wooden top on turned legs, a cloth across the front
  // and a cloth awning on two poles, so the stall is not a plain dark box.
  const counterWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x9a7048, roughness: .9 });
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.2, .09, .9), counterWood); tableTop.position.set(64, .78, 35.8); tableTop.castShadow = !isTouch; scene.add(tableTop);
  const legWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x7a5636, roughness: .92 });
  for (const lx of [63.08, 64.92]) for (const lz of [35.44, 36.16]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.05, .07, .78, 8), legWood); leg.position.set(lx, .39, lz); leg.castShadow = !isTouch; scene.add(leg);
  }
  walls.push({ minX: 62.9, maxX: 65.1, minZ: 35.3, maxZ: 36.3, id: 'dealer', lvl: 0 });
  const cloth2 = new THREE.Mesh(new THREE.BoxGeometry(2.24, .52, .05), new THREE.MeshStandardMaterial({ color: 0x7d2a26, roughness: .96 })); cloth2.position.set(64, .53, 35.35); cloth2.castShadow = !isTouch; scene.add(cloth2);
  const poleWood = new THREE.MeshStandardMaterial({ map: woodTex, color: 0x6d4c30, roughness: .95 });
  for (const px of [62.85, 65.15]) { const pl = new THREE.Mesh(new THREE.CylinderGeometry(.05, .065, 2.5, 8), poleWood); pl.position.set(px, 1.25, 35.95); pl.castShadow = !isTouch; scene.add(pl); }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.72, .05, 1.55), new THREE.MeshStandardMaterial({ color: 0x8a5a34, roughness: .97, side: THREE.DoubleSide }));
  canopy.position.set(64, 2.42, 35.8); canopy.rotation.x = -.13; canopy.castShadow = !isTouch; scene.add(canopy);
  for (let i = 0; i < 6; i++) { const fr = new THREE.Mesh(new THREE.BoxGeometry(.28, .17, .025), new THREE.MeshStandardMaterial({ color: 0x74442a, roughness: 1 })); fr.position.set(62.95 + i * .42, 2.25, 35.06); scene.add(fr); }
  // Display properly shaped miniature weapons on the dealer's table instead of flat cuboid placeholders.
  [[63.3,'sword'],[64,'axe'],[64.7,'khopesh']].forEach(([x,k])=>{
    const sample=new THREE.Group();
    const metal=new THREE.MeshStandardMaterial({color:k==='khopesh'?0xc49a4c:0x9ca7aa,metalness:.86,roughness:.28});
    const wood=new THREE.MeshStandardMaterial({color:0x49301e,roughness:.88});
    const brass=new THREE.MeshStandardMaterial({color:0xb88b43,metalness:.72,roughness:.32});
    const handle=new THREE.Mesh(new THREE.CylinderGeometry(.018,.023,.27,9),wood);handle.position.y=-.06;sample.add(handle);
    const pom=new THREE.Mesh(new THREE.SphereGeometry(.03,8,6),brass);pom.position.y=-.205;sample.add(pom);
    if(k==='axe'){
      const sh=new THREE.Shape();sh.moveTo(0,.12);sh.lineTo(.10,.22);sh.lineTo(.22,.18);sh.lineTo(.25,.04);sh.lineTo(.17,-.03);sh.lineTo(.07,.02);sh.closePath();
      const head=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:.035,bevelEnabled:true,bevelSegments:2,bevelSize:.012,bevelThickness:.008}),metal);head.position.set(-.015,.12,-.017);sample.add(head);
      const socket=new THREE.Mesh(new THREE.CylinderGeometry(.04,.035,.09,10),brass);socket.position.y=.12;sample.add(socket);
    }else if(k==='khopesh'){
      const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,.08,0),new THREE.Vector3(-.08,.18,0),new THREE.Vector3(-.18,.28,0),new THREE.Vector3(-.2,.42,0),new THREE.Vector3(-.1,.51,0)]);
      sample.add(new THREE.Mesh(new THREE.TubeGeometry(curve,20,.018,8,false),metal));
    }else{
      const sh=new THREE.Shape();sh.moveTo(-.045,.06);sh.lineTo(-.032,.28);sh.lineTo(-.012,.39);sh.lineTo(.015,.42);sh.lineTo(.045,.34);sh.lineTo(.04,.06);sh.closePath();
      const blade=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:.025,bevelEnabled:true,bevelSegments:2,bevelSize:.009,bevelThickness:.006}),metal);blade.position.z=-.012;sample.add(blade);
      const guard=new THREE.Mesh(new THREE.CapsuleGeometry(.014,.12,3,7),brass);guard.rotation.z=Math.PI/2;guard.position.y=.055;sample.add(guard);
    }
    sample.position.set(x,.88,35.8);sample.rotation.set(Math.PI/2,.3,0);sample.scale.setScalar(.82);sample.traverse(o=>{if(o.isMesh)o.castShadow=!isTouch;});scene.add(sample);
  });
  const l = new THREE.PointLight(0xffaa55, 7, 12, 1.8); l.position.set(64, 2.4, 35); scene.add(l);
  thing(64, 34.6, 'كلّم تاجر الآثار', openDealer, null, () => S.ch === 2);
}
function stealArtifact() {
  S.artifact = true; if (models.catScarab) models.catScarab.visible = false; catAlarm = true; objective(); sfxWrong(); sfxStoneDoor(); thump(60, .5, .8);
  sub('خدت الجعران الدهب! الفخاخ اتنشطت وبقت أسرع. اهرب!', 6000);
  setTimeout(() => { creak(); thump(34, 1.4, .8); shakeT = Math.max(shakeT, .4); }, 1200);
  setTimeout(() => { scareApparition(); sub('التابوت... اتقفل لوحده. وفي حاجة واقفة جنبه.', 4200); }, 2600);
}


// ================= Quality: auto tiers for weak phones =================
const QNAMES = ['تلقائي', 'عالي', 'متوسط', 'منخفض'], QKEYS = ['auto', 'high', 'mid', 'low'];
let qMode = 0; try { qMode = Math.max(0, QKEYS.indexOf(localStorage.getItem('sada_q') || 'auto')); } catch (e) { }
let qTier = qMode >= 1 ? qMode - 1 : 0, capMs = 0, lastRender = 0, fpsN = 0, fpsT0 = 0, qCool = 0;
const qBase = isTouch ? 1 : Math.min(devicePixelRatio, 2);
function applyTier() {
  const pr = qBase * [1, .75, .55][qTier]; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight);
  capMs = qTier >= 2 ? 1000 / 30 : 0; dust.visible = qTier < 2; if (!isTouch) { sun.castShadow = qTier === 0; }
  const b = $('qbtn'); if (b) b.textContent = 'جودة: ' + QNAMES[qMode] + (qMode === 0 ? ' (' + ['١', '٢', '٣'][qTier] + ')' : '');
}
function qTick(now) {
  if (!fpsT0) fpsT0 = now; fpsN++;
  if (now - fpsT0 > 2500) { const fps = fpsN * 1000 / (now - fpsT0); fpsN = 0; fpsT0 = now; window.__fps = fps;
    if (qMode === 0 && started && now > qCool && fps < 40 && qTier < 2) { qTier++; qCool = now + 3000; applyTier(); } }
}
{
  const b = document.createElement('div'); b.id = 'qbtn'; b.style.cssText = 'pointer-events:auto;position:absolute;left:8px;top:58px;direction:rtl;font-size:11px;color:#fff;background:#0008;border:1px solid #e8b85c88;border-radius:10px;padding:2px 8px;z-index:4'; $('hud').appendChild(b);
  b.addEventListener('pointerdown', e => { e.stopPropagation(); qMode = (qMode + 1) % 4; qTier = qMode >= 1 ? qMode - 1 : 0; qCool = performance.now() + 4000; try { localStorage.setItem('sada_q', QKEYS[qMode]); } catch (er) { } applyTier(); });
  $('items').style.top = '84px';
  if (isTouch) { const g = $('grain'); if (g) g.style.display = 'none'; }
  applyTier();
}


// ================= ENEMIES: Anubis guardian + Black Priest =================
const enemies = []; let priestSpawned = false;
const eMat = (c, e = 0, ec = 0x000000, m = .3) => { const x = new THREE.MeshStandardMaterial({ color: c, roughness: .7, metalness: m, emissive: ec, emissiveIntensity: e }); x.userData.e = ec; x.userData.i = e; return x; };
function makeAnubis() {
  return createAnubisGuardian(THREE);
}
function makePriest() {
  return createMummyGuardian(THREE);
}
// ---------- pause menu: sound and drawing quality where a phone player needs them ----------
let paused = false, pauseBtn = null;
function setMuted(v) {
  S.muted = !!v;
  if (actx) { try { master.gain.linearRampToValueAtTime(S.muted ? 0 : .6, actx.currentTime + .15); } catch (e) { } }
  try { saveGame(); } catch (e) { }
}
function setQuality(low) {
  S.lowQuality = !!low;
  try {
    renderer.setPixelRatio(S.lowQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !S.lowQuality;
    if (sun) sun.castShadow = !S.lowQuality;
    scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } });
  } catch (e) { }
  try { saveGame(); } catch (e) { }
}
// ---------- chapter select ----------
// Same starters the resume path uses, so a jump lands in a chapter that was
// built from scratch instead of a half-torn-down one.
const CHAPTER_MENU = [
  [1, 'الفصل ١: البيت'],
  [4, 'الفصل ٢: هرم خوفو'],
  [2, 'الفصل ٣: القرية الصامتة'],
  [3, 'الفصل ٤: السراديب'],
  [5, 'الفصل ٥: الهضبة'],
  [6, 'الفصل ٦: معبد الشمس'],
  [7, 'الفصل ٧: الصحرا بالليل'],
  [8, 'الفصل ٨: المعبد المدفون'],
  [9, 'الفصل ٩: بئر الأرواح'],
  [10, 'الفصل ١٠: الفجر']
];
const CH_PRIOR = {
  4: ['done'],
  2: ['done', 'ch2done', 'pyramidDone'],
  3: ['done', 'ch2done', 'pyramidDone'],
  5: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved'],
  6: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved', 'starSolved', 'starDone'],
  7: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved', 'starSolved', 'starDone', 'sunSolved', 'sunDone'],
  8: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved', 'starSolved', 'starDone', 'sunSolved', 'sunDone'],
  9: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved', 'starSolved', 'starDone', 'sunSolved', 'sunDone', 'shadowDown'],
  10: ['done', 'ch2done', 'pyramidDone', 'catdone', 'pitCleared', 'sphinxSeen', 'mirrorSolved', 'starSolved', 'starDone', 'sunSolved', 'sunDone', 'shadowDown']
};
function renderChapters() {
  const btns = CHAPTER_MENU.map(([ch, label]) => [label, () => jumpToChapter(ch)]);
  btns.push(['رجوع', renderPause]);
  panel('<h3>الفصول</h3>اختار فصل وابدأ منه على طول. فلوسك وسلاحك هيفضلوا معاك.', btns);
}
function jumpToChapter(ch) {
  jumping = true;
  try {
    if (ch === 1) { clearSave(); paused = false; closePanel(); location.reload(); return; }
    const flags = {};
    for (const k of SAVE_FLAGS) if (S[k] !== undefined) flags[k] = S[k];
    for (const k of (CH_PRIOR[ch] || [])) flags[k] = true;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 2, ch, money: S.money, hp: Math.max(S.hp, 70),
      hunger: S.hunger, energy: S.energy, weapon: S.weapon, weapons: S.weapons,
      plates: S.plates, plateIdx: S.plateIdx, flags, ts: Date.now() }));
  } catch (e) { }
  paused = false; closePanel(); location.reload();
}
function renderPause() {
  panel('<h3>وقفة</h3>اللعبة واقفة. مش هتحصل حاجة لحد ما ترجع.<br><br>' +
    'الصوت: <b>' + (S.muted ? 'مقفول' : 'مفتوح') + '</b><br>' +
    'جودة الرسم: <b>' + (S.lowQuality ? 'خفيفة (أسرع على الموبايل)' : 'عالية') + '</b><br>' +
    'الاهتزاز: <b>' + (S.vibe === false ? 'مقفول' : 'مفتوح') + '</b>',
    [
      ['كمّل', () => { paused = false; closePanel(); }],
      [S.muted ? 'افتح الصوت' : 'اقفل الصوت', () => { setMuted(!S.muted); renderPause(); }],
      [S.lowQuality ? 'جودة عالية' : 'جودة خفيفة', () => { setQuality(!S.lowQuality); renderPause(); }],
      [S.vibe === false ? 'افتح الاهتزاز' : 'اقفل الاهتزاز', () => { S.vibe = S.vibe === false; renderPause(); }],
      ['الحكاية', renderStory],
      ['الأزرار', renderControls],
      ['الفصول', renderChapters],
      ['حفظ وخروج من اللعبة', () => { try { saveGame(); } catch (e) { } paused = false; closePanel(); location.reload(); }]
    ]);
}
const STORY_SO_FAR = {
  1: ['بيت أبوك', 'رجعت البيت بعد المغرب. لقيت صورة العيلة والكود اللي وراها، والمفتاح تحت المخدة، وشغّلت تسجيل أبوك اللي بيقول «متثقش في حد». بعدها النور قطع، وشفت حاجة واقفة في آخر الطرقة، وطلعت من الباب السري ومعاك خريطة أبوك.'],
  2: ['القرية', 'القرية كانت مطفية وساكتة. قريت دفاتر الحارس، ونورت الفوانيس التلاتة بالترتيب، وفتحت بيت الحارس وكلمته، ونزلت البير.'],
  3: ['السراديب', 'تحت الأرض عديت الفخاخ وبلاطات الوزن، وخدت الجعران الدهب من التابوت، وطلعت وانت مجري والجعران في إيدك.'],
  4: ['الهرم', 'في هضبة الجيزة عديت الحفرة المتحركة، وأبو الهول ظهر ليك، ولفّيت المرايا التلاتة لحد ما البوابة اتفتحت.'],
  5: ['قاعة النجوم', 'لفّيت الأقراص التلاتة على الترتيب اللي في النقش النحاسي، والبوابة اتفتحت.'],
  6: ['معبد الشمس', 'ولّعت الشعلات الأربعة على الترتيب ٣ - ١ - ٤ - ٢، وباب المعبد اتفتح وطلعت للصحرا.'],
  7: ['الصحرا بالليل', 'الظل كان بيمشي وراك في الصحرا. جريت لحد المعبد المدفون ودخلت.'],
  8: ['المعبد المدفون', 'دخلت المعبد، والحجر قفل الباب وراك، وقاتلت الظل. دلوقتي هو على ركبة واحدة ومستني قرارك.']
};
function renderStory() {
  const ch = Math.min(8, Math.max(1, S.ch || 1));
  let html = '<h3>الحكاية لحد دلوقتي</h3><div style="text-align:right;font-size:15px;line-height:1.85;max-height:52vh;overflow-y:auto;padding-left:6px">';
  for (let i = 1; i <= ch; i++) {
    const e = STORY_SO_FAR[i]; if (!e) continue;
    html += '<div style="margin-bottom:10px"><b style="color:#e8b85c">' + i + '. ' + e[0] + '</b><br>' + e[1] + '</div>';
  }
  html += '</div>';
  if (S.ending) html += '<div style="margin-top:6px;font-size:14px;color:#9c8f70">خلصت اللعبة بنهاية: ' + ({ mercy: 'الرحمة', crown: 'التاج', fire: 'النار' }[S.ending] || '') + '</div>';
  panel(html, [['رجوع', renderPause]]);
}
function renderControls() {
  panel('<h3>الأزرار</h3>' +
    '<div style="text-align:right;line-height:2">' +
    '🕹️ <b>العصا</b> تحت الشمال: المشي.<br>' +
    '✋ <b>سحب</b> على نص الشاشة: تلف الكاميرا.<br>' +
    '🗡️ <b>ضرب</b>: تضرب اللي قدامك.<br>' +
    '✋ <b>تفاعل</b>: تفتح صناديق وتكلم الناس وتقرا.<br>' +
    '⚡ <b>جري</b>: تجري وتستهلك طاقة.<br>' +
    '<b>قفز</b> و<b>مراوغة</b> و<b>انبطاح</b>: حركة أسرع أو تنام على الأرض.<br>' +
    '<b>كشاف</b>: تشغّل النور في الضلمة.<br>' +
    '⏸ <b>الوقفة</b>: الصوت، جودة الرسم، واختيار الفصل.' +
    '</div>',
    [['رجوع', renderPause]]);
}
function openPause() {
  if (!started || S.hp <= 0) return;
  paused = true; renderPause();
}
function pauseTick() {
  if (!pauseBtn) {
    pauseBtn = document.createElement('div');
    pauseBtn.id = 'pauseBtn';
    pauseBtn.textContent = '⏸';
    pauseBtn.style.cssText = 'position:fixed;left:10px;top:64px;width:44px;height:44px;border-radius:12px;background:#00000088;border:1px solid #e8b85c55;color:#e8b85c;font-size:20px;line-height:42px;text-align:center;z-index:30;display:none;user-select:none;cursor:pointer';
    pauseBtn.onclick = (e) => { e.stopPropagation(); openPause(); };
    document.body.appendChild(pauseBtn);
  }
  pauseBtn.style.display = started && !uiOpen && S.hp > 0 ? 'block' : 'none';
}
// ---------- per-chapter ambience and monster voices ----------
let amb = null, ambCh = 0, ambOneShotT = 6;
function buildAmbience() {
  if (!actx || amb) return;
  amb = {};
  const mk = (v) => { const n = actx.createGain(); n.gain.value = v; n.connect(master); return n; };
  const nb = actx.createBuffer(1, actx.sampleRate * 3, actx.sampleRate), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const ns = actx.createBufferSource(); ns.buffer = nb; ns.loop = true;
  const nf = actx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 480; nf.Q.value = .55;
  amb.windG = mk(.0001); ns.connect(nf); nf.connect(amb.windG); ns.start(); amb.windF = nf;
  amb.deepG = mk(.0001); amb.deepOsc = [];
  [41, 55, 73.4].forEach((f, i) => {
    const o = actx.createOscillator(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = f;
    const lf = actx.createBiquadFilter(); lf.type = 'lowpass'; lf.frequency.value = 190;
    o.connect(lf); lf.connect(amb.deepG); o.start(); amb.deepOsc.push(o);
  });
  amb.shimG = mk(.0001); amb.shimOsc = [];
  [1174, 1568, 2093].forEach((f, i) => {
    const o = actx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const gg = actx.createGain(); gg.gain.value = .3 / (i + 1);
    o.connect(gg); gg.connect(amb.shimG); o.start(); amb.shimOsc.push(o);
  });
  try { droneGain.gain.linearRampToValueAtTime(.03, actx.currentTime + 1.5); } catch (e) { }
  amb.an = actx.createAnalyser(); amb.an.fftSize = 2048; master.connect(amb.an); amb.buf = new Float32Array(amb.an.fftSize);
}
const AMB_TABLE = {
  1: { wind: .035, wf: 380, deep: .05, df: [41, 55, 73.4], shim: 0 },
  2: { wind: .055, wf: 520, deep: .03, df: [49, 73, 98], shim: 0 },
  3: { wind: .012, wf: 300, deep: .095, df: [36, 54, 72], shim: 0 },
  4: { wind: .022, wf: 340, deep: .075, df: [43, 58, 87], shim: 0 },
  5: { wind: .010, wf: 420, deep: .045, df: [55, 82, 110], shim: .028 },
  6: { wind: .032, wf: 600, deep: .05, df: [49, 65, 98], shim: .012 },
  7: { wind: .08, wf: 700, deep: .06, df: [38, 52, 78], shim: 0 },
  8: { wind: .015, wf: 260, deep: .10, df: [33, 49, 66], shim: 0 }
};
function setAmbience(ch) {
  if (!actx) return; buildAmbience(); if (!amb) return;
  const a = AMB_TABLE[ch] || AMB_TABLE[1], t = actx.currentTime;
  try {
    amb.windG.gain.linearRampToValueAtTime(a.wind, t + 2.2);
    amb.windF.frequency.linearRampToValueAtTime(a.wf, t + 2.2);
    amb.deepG.gain.linearRampToValueAtTime(a.deep, t + 2.2);
    amb.shimG.gain.linearRampToValueAtTime(a.shim, t + 2.2);
    amb.deepOsc.forEach((o, i) => o.frequency.linearRampToValueAtTime(a.df[i], t + 2.2));
  } catch (e) { }
}
function ambOneShot() {
  const ch = S.ch;
  if (ch === 3) { tone(1500 + Math.random() * 400, .2, .028, 'sine', 0, 900); noiseBurst(.12, 2200, 3, .018); }
  else if (ch === 7) { noiseBurst(1.7, 320, .8, .05); tone(180, 1.9, .028, 'sine', 0, 118); }
  else if (ch === 8) { thump(38, 1.5, .1); }
  else if (ch === 4) { noiseBurst(.9, 260, .7, .032, 'lowpass'); }
  else if (ch === 1) { creak(); }
  else if (ch === 5) { tone(880, 1.3, .018, 'sine', 0, 1320); }
  else if (ch === 6) { noiseBurst(1.2, 700, .6, .028); }
  else { noiseBurst(.8, 500, .6, .022); }
}
function voice(kind, vol = 1) {
  if (!actx) return;
  if (kind === 'anubis') { tone(92, .55, .11 * vol, 'sawtooth', 0, 54); noiseBurst(.38, 220, 1, .09 * vol, 'lowpass'); }
  else if (kind === 'priest') { noiseBurst(.55, 900, 2.2, .06 * vol); tone(210, .5, .045 * vol, 'sine', 0, 138); }
  else if (kind === 'sand') { noiseBurst(.32, 2600, 1.6, .08 * vol); tone(430, .26, .035 * vol, 'sawtooth', 0, 250); }
  else if (kind === 'scarab') { noiseBurst(.14, 5200, 2.6, .05 * vol); tone(880, .12, .018 * vol, 'square', 0, 700); }
  else if (kind === 'shadow') { thump(42, 1.2, .28 * vol); noiseBurst(.75, 140, 1, .11 * vol, 'lowpass'); }
}
function ambTick(dt) {
  if (!actx) return;
  buildAmbience();
  if (S.ch !== ambCh) { ambCh = S.ch; setAmbience(S.ch); }
  ambOneShotT -= dt;
  if (ambOneShotT <= 0) { ambOneShotT = 9 + Math.random() * 13; ambOneShot(); }
}
// ---------- combat feel: hit-stop, camera kick, sand puffs, push flash ----------
let hitStop = 0, shakeT = 0, puffs = [], pwEl = null, pwT = 0;
const puffGeo = new THREE.SphereGeometry(1, 6, 5);
function puff(x, y, z, n = 9, color = 0xc9a86a) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, depthWrite: false }));
    m.position.set(x + (Math.random() - .5) * .3, y + (Math.random() - .5) * .3, z + (Math.random() - .5) * .3);
    m.scale.setScalar(.05 + Math.random() * .07); scene.add(m);
    puffs.push({ m, vx: (Math.random() - .5) * 2.4, vy: .7 + Math.random() * 1.8, vz: (Math.random() - .5) * 2.4, life: .5 });
  }
}
function puffTick(dt) {
  for (let i = puffs.length - 1; i >= 0; i--) {
    const p = puffs[i]; p.life -= dt;
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); puffs.splice(i, 1); continue; }
    p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
    p.vy -= 3.4 * dt; p.m.material.opacity = Math.max(0, p.life * 1.7); p.m.scale.multiplyScalar(1 + dt * .7);
  }
}
function flashWord(txt, color = '#ffe9a8') {
  if (!pwEl) {
    pwEl = document.createElement('div');
    pwEl.style.cssText = 'position:fixed;left:50%;top:36%;transform:translate(-50%,-50%) scale(1);font:800 42px/1 system-ui,-apple-system,sans-serif;text-shadow:0 0 20px rgba(0,0,0,.85);pointer-events:none;opacity:0;transition:opacity .16s ease-out, transform .16s ease-out;z-index:40;letter-spacing:2px';
    document.body.appendChild(pwEl);
  }
  pwEl.textContent = txt; pwEl.style.color = color; pwEl.style.opacity = '1';
  pwEl.style.transform = 'translate(-50%,-50%) scale(1.14)';
  clearTimeout(pwT);
  pwT = setTimeout(() => { pwEl.style.opacity = '0'; pwEl.style.transform = 'translate(-50%,-50%) scale(.9)'; }, 240);
}
function makeSand() {
  const g = new THREE.Group();
  const sand = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 1, emissive: 0x2a2010, emissiveIntensity: .5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x8a7040, roughness: 1, emissive: 0x1a1408, emissiveIntensity: .5 });
  const base = new THREE.Mesh(new THREE.ConeGeometry(.5, 1.3, 9), sand); base.position.y = .65; g.add(base);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(.62, .7, .34), dark); torso.position.y = 1.45; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), sand); head.position.y = 1.98; g.add(head);
  for (const sx of [-.09, .09]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(.038, 6, 5), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffbb44, emissiveIntensity: 2.4 })); eye.position.set(sx, 2.02, .19); g.add(eye); }
  const arm = (sx) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.14, .62, .14), sand); m.position.set(sx * .42, 1.5, 0); m.geometry.translate(0, -.31, 0); m.position.y = 1.75; g.add(m); return m; };
  g.userData.arm1 = arm(-1); g.userData.arm2 = arm(1);
  const leg = (sx) => { const m = new THREE.Mesh(new THREE.BoxGeometry(.16, .5, .16), dark); m.position.set(sx * .16, .5, 0); m.geometry.translate(0, -.25, 0); g.add(m); return m; };
  g.userData.leg1 = leg(-1); g.userData.leg2 = leg(1);
  return g;
}
// A swarm of small scarabs: weak, fast, and they come in numbers.
function makeScarab() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x2f3a2a, roughness: .42, metalness: .6, emissive: 0x0a1206, emissiveIntensity: .7 });
  const glow = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb347, emissiveIntensity: 2.4 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.26, 12, 9), shell); body.scale.set(1, .68, 1.34); body.position.y = .3; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.13, 10, 8), shell); head.position.set(0, .3, .3); g.add(head);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(.034, 6, 5), glow); e.position.set(sx * .06, .35, .38); g.add(e); }
  for (const [sx, sz] of [[-1, -.15], [1, -.15], [-1, .02], [1, .02], [-1, .19], [1, .19]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.022, .016, .3, 5), shell);
    leg.position.set(sx * .23, .17, sz); leg.rotation.z = sx * .75; g.add(leg);
  }
  return g;
}
function spawnEnemy(kind, x, z) {
  const a = kind === 'anubis', sd = kind === 'sand', sc = kind === 'scarab';
  const g = a ? makeAnubis() : (sd ? makeSand() : (sc ? makeScarab() : makePriest())); g.position.set(x, 0, z); scene.add(g);
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, .09), new THREE.MeshBasicMaterial({ color: 0xd8321e, depthTest: false, transparent: true })); bar.renderOrder = 9; bar.position.y = a ? 2.7 : sc ? .85 : 2.5; bar.visible = false; g.add(bar);
  if (kind === 'priest') loadMummyModel(g, bar);
  const e = { kind, g, bar, x, z, hx: x, hz: z, hp: a ? 4 : sd ? 3 : sc ? 1 : 5, max: a ? 4 : sd ? 3 : sc ? 1 : 5, dmg: a ? 16 : sd ? 11 : sc ? 5 : 13, speed: a ? 1.5 : sd ? 3.0 : sc ? 3.5 : 2.6, aggro: a ? 9 : sd ? 17 : sc ? 16 : 13, cd: 0, dead: false, flash: 0, t: Math.random() * 6, orbit: Math.random() * 6.28, reward: a ? 200 : sd ? 280 : sc ? 40 : 350, name: a ? 'حارس أنوبيس' : sd ? 'خادم الرمل' : sc ? 'جعران أسود' : 'مومياء الكاهن الأسود', R: a ? .6 : sd ? .42 : sc ? .22 : .45 };
  enemies.push(e); voice(kind, .9); return e;
}
// The village is the one chapter with no threat at all, so the moment the third
// lantern is lit the sand outside the well wakes up and one servant hunts you.
let villageEnemyDone = false;
function buildVillageEnemies() {
  if (villageEnemyDone) return;
  villageEnemyDone = true;
  const e = spawnEnemy('sand', 48, 30.5);
  e.hp = e.max = 2; e.dmg = 9; e.speed = 2.15; e.aggro = 26; e.reward = 120;
  sub('حاجة اتحركت في الضلمة ورا البيوت... <b>اجري</b>!', 6000);
  noiseBurst(.8, 110, 1, .38, 'lowpass'); sfxHeartbeat();
}
function buildStarEnemies() { if (enemies.length) return; spawnEnemy('scarab', 112, 26); spawnEnemy('scarab', 118, 33); spawnEnemy('sand', 128, 24.5); }
function buildEnemies() { if (enemies.length) return; spawnEnemy('scarab', 155, 2); spawnEnemy('scarab', 157, -2.6); spawnEnemy('scarab', 159.5, .8); spawnEnemy('anubis', 172, -5.5); spawnEnemy('anubis', 190, 4.5); spawnEnemy('sand', 182, 2.5); spawnEnemy('priest', 199, -4); }
let kills = 0;
// ---- water skins: past the village there is no shop, so this is the only healing ----
const heals = [];
function makeHeal() {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: 0x9a7a4e, roughness: .85 });
  const water = new THREE.MeshStandardMaterial({ color: 0x6fb2c8, emissive: 0x2a6f88, emissiveIntensity: 1.2, roughness: .3 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.28, 14, 12), clay); body.scale.set(1, .82, 1); body.position.y = .3; g.add(body);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.08, .12, .16, 8), clay); neck.position.y = .56; g.add(neck);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.42, .02, 6, 22), water); ring.rotation.x = Math.PI / 2; ring.position.y = .05; g.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.13, .2, 1.1, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fe4f7, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = .6; g.add(beam);
  g.userData.ring = ring; g.userData.beam = beam;
  return g;
}
function spawnHeal(x, z) {
  const g = makeHeal(); g.position.set(x, 0, z); scene.add(g);
  heals.push({ g, x, z, taken: false });
}
// ---- dates: the only food past the house, so the hunger bar is not a slow death ----
const foods = [];
function makeFood() {
  const g = new THREE.Group();
  const clay = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: .9 });
  const date = new THREE.MeshStandardMaterial({ color: 0x4a2a12, roughness: .7, emissive: 0x2a1405, emissiveIntensity: .6 });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(.26, .17, .13, 14), clay); bowl.position.y = .07; g.add(bowl);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2, r = i === 6 ? 0 : .11;
    const d = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6), date);
    d.scale.set(1, 1.25, 1); d.position.set(Math.cos(a) * r, .17, Math.sin(a) * r); g.add(d);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.36, .018, 6, 20), new THREE.MeshStandardMaterial({ color: 0xe8a24a, emissive: 0x8a4a10, emissiveIntensity: 1.1, roughness: .35 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = .03; g.add(ring);
  g.userData.ring = ring;
  return g;
}
function spawnFood(x, z) {
  const g = makeFood(); g.position.set(x, 0, z); scene.add(g);
  foods.push({ g, x, z, taken: false });
}
function foodTick(dt) {
  for (const f of foods) {
    if (f.taken) continue;
    f.g.rotation.y += dt * .9;
    const r = f.g.userData.ring.material; r.emissiveIntensity = .9 + Math.sin(clock.elapsedTime * 2.6 + 1) * .4;
    if (S.hunger < 92 && Math.hypot(player.position.x - f.x, player.position.z - f.z) < 1.35) {
      f.taken = true; scene.remove(f.g);
      S.hunger = Math.min(100, S.hunger + 38); hudRPG(); sfxPickup();
      sub('كريم لقي تمر في طبق. أكل، وجوعه رجع تاني.', 2800);
    }
  }
}
function healTick(dt) {
  for (const h of heals) {
    if (h.taken) continue;
    h.g.rotation.y += dt * 1.1;
    const r = h.g.userData.ring.material; r.emissiveIntensity = 1.0 + Math.sin(clock.elapsedTime * 3) * .45;
    const bm = h.g.userData.beam; if (bm) bm.material.opacity = .12 + (Math.sin(clock.elapsedTime * 2.2) * .5 + .5) * .12;
    if (S.hp < 100 && Math.hypot(player.position.x - h.x, player.position.z - h.z) < 1.35) {
      h.taken = true; scene.remove(h.g);
      S.hp = Math.min(100, S.hp + 30); hudRPG(); sfxPickup();
      sub('لقيت جراب مية. شربت، وصحتك رجعت 30.', 2800);
    }
  }
}
function hitEnemy(e, d) {
  e.hp -= d; e.flash = .2; noiseBurst(.15, 700, 1, .15);
  hitStop = .055; shakeT = .2;
  puff(e.x, 1.15, e.z, 10, e.kind === 'sand' ? 0xd8b878 : 0xb9a184); const dx = e.x - player.position.x, dz = e.z - player.position.z, l = Math.hypot(dx, dz) || 1; e.x += dx / l * .7; e.z += dz / l * .7;
  e.bar.visible = true; e.bar.scale.x = Math.max(.01, e.hp / e.max);
  if (e.hp <= 0) { e.dead = true; e.deadT = 1.2; kills++; if (Math.random() < .45) spawnHeal(e.x, e.z); if (e.kind === 'shadow') { onShadowDown(); return; } S.money += e.reward; hudRPG(); sfxPickup(); sub(e.name + ' وقع! +' + e.reward + ' جنيه', 3500); }
}
function enemyTick(dt) {
  if (S.ch === 3) { if (!catBuilt) return; buildEnemies(); }
  else if (S.ch === 4) { if (!S.sphinxSeen) return; buildPyramidEnemies(); }
  else if (S.ch === 6) { if (!sunBuilt) return; buildSunEnemies(); }
  else if (S.ch === 8) { if (!templeBuilt) return; }
  else if (S.ch === 2) { if (S.lant < 3) return; buildVillageEnemies(); }
  else if (S.ch === 5) { if (!starBuilt) return; buildStarEnemies(); }
  else return;
  if (S.artifact && !priestSpawned) { priestSpawned = true; const p = spawnEnemy('priest', 199, 0); sub('الكاهن الأسود ظهر في الضلمة... «حط الجعران مكانه».', 6000); noiseBurst(.6, 150, 1, .3, 'lowpass'); }
  for (const e of enemies) {
    const g = e.g; e.t += dt;
    if (e.dead) { if (e.deadT > 0) { e.deadT -= dt; g.position.y -= dt * 1.4; g.rotation.z += dt * .8; if (e.deadT <= 0) g.visible = false; } continue; }
    if (e.cd > 0) e.cd -= dt; if (e.flash > 0) { e.flash -= dt; g.traverse(o => { const m = o.material; if (o.isMesh && m && m.userData && m.userData.i !== undefined && o !== e.bar) { if (e.flash > 0) { m.emissive.setHex(0xaa2200); m.emissiveIntensity = 1.5; } else { m.emissive.setHex(m.userData.e); m.emissiveIntensity = m.userData.i; } } }); }
    const dx = player.position.x - e.x, dz = player.position.z - e.z, d = Math.hypot(dx, dz);
    const home = Math.hypot(e.hx - e.x, e.hz - e.z);
    let tx = null;
    if (S.hp > 0 && d < e.aggro && level === 0) {
      if (e.kind === 'sand') {
        // circles you for a few seconds, then darts straight in
        const cycle = e.t % 4.6;
        if (cycle < 1.1) tx = [player.position.x, player.position.z];
        else { const ang = (e.orbit || 0) + e.t * .85; tx = [player.position.x + Math.cos(ang) * 3.1, player.position.z + Math.sin(ang) * 3.1]; }
      } else tx = [player.position.x, player.position.z];
    } else if (home > .5) tx = [e.hx, e.hz];
    if (tx && d > 1.5) { const ex = tx[0] - e.x, ez = tx[1] - e.z, l = Math.hypot(ex, ez) || 1; const sp = e.speed * dt; e.x += ex / l * sp; e.z += ez / l * sp; resolve(e); g.rotation.y = Math.atan2(ex, ez); g.position.y = Math.abs(Math.sin(e.t * 5)) * .035; e.moving = true; } else e.moving = false;
    if (d < 1.9 && S.hp > 0) {
      g.rotation.y = Math.atan2(dx, dz);
      if (e.cd <= 0) { e.cd = e.kind === 'anubis' ? 1.8 : e.kind === 'sand' ? 1.6 : 1.2; voice(e.kind, .55); hurt(e.dmg); noiseBurst(.1, 300, 1, .15); e.lunge = .25; e.attackT = .48; }
    }
    if (e.lunge > 0) { e.lunge -= dt; g.scale.setScalar(1 + e.lunge * .5); } else g.scale.setScalar(1);
    // Procedural locomotion: alternating arm swing, torso counter-rotation, breathing and a committed attack wind-up.
    const gait = e.moving ? Math.sin(e.t * (e.kind === 'anubis' ? 7.2 : 8.5)) : Math.sin(e.t * 1.8) * .07;
    if (e.attackT > 0) e.attackT -= dt;
    if (g.userData.arm1) {
      const attackPose = e.attackT > 0 ? Math.sin((.48-e.attackT)/.48*Math.PI) : 0;
      g.userData.arm1.rotation.x = -gait*.72 - attackPose*.95;
      g.userData.arm2.rotation.x = gait*.72 - attackPose*.55;
      g.userData.arm1.rotation.z = -.08 - attackPose*.18;
      g.userData.arm2.rotation.z = .08 + attackPose*.12;
      if(g.userData.leg1) g.userData.leg1.rotation.x = gait*.52;
      if(g.userData.leg2) g.userData.leg2.rotation.x = -gait*.52;
    }
    if (g.userData.rig) { e.ph = (e.ph || 0) + dt * (e.moving ? 4.4 : 1.2); poseRig(g.userData.rig, e.ph, e.moving ? .5 : .13); }
    g.rotation.z = THREE.MathUtils.lerp(g.rotation.z, e.moving ? -.035 : Math.sin(e.t*1.7)*.012, Math.min(1,dt*7));
    g.position.y += (Math.sin(e.t*2.1)*.012 - g.position.y) * Math.min(1,dt*5);
    g.position.x = e.x; g.position.z = e.z;
    if (e.bar.visible) e.bar.quaternion.copy(camera.quaternion);
  }
}
function resetEnemies() { for (const e of enemies) if (!e.dead) { e.x = e.hx; e.z = e.hz; e.hp = e.max; e.bar.visible = false; } }

// ================= CHAPTER 7: the night desert =================
// A straight run between fallen ruins with the Shadow walking behind him. The
// only way out is the buried temple at the far end.
let nightBuilt = false, nightShadow = null, nightCD = 0;
function buildNightDesert() {
  if (nightBuilt) return; nightBuilt = true;
  const X0 = 240, X1 = 320;
  const fm = new THREE.MeshStandardMaterial({ map: sandTex, color: 0x5d5a63, roughness: 1 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 46), fm);
  fl.rotation.x = -Math.PI / 2; fl.position.set((X0 + X1) / 2, .02, 0); fl.receiveShadow = !isTouch; scene.add(fl);
  pyrBox((X0 + X1) / 2, 1.5, -22.6, X1 - X0 + 4, 3, 1, pyrStoneMat, true);
  pyrBox((X0 + X1) / 2, 1.5, 22.6, X1 - X0 + 4, 3, 1, pyrStoneMat, true);
  pyrBox(X0 - 1.5, 1.5, 0, 1, 3, 46, pyrStoneMat, true);
  for (let i = 0; i < 9; i++) {
    const x = X0 + 6 + i * 9;
    pyrBox(x, 1.7, -16.5, 1.2, 3.4, 1.2, pyrStoneMat, true);
    if (i % 2) pyrBox(x, .8, 16.5, 1.2, 1.6, 1.2, pyrStoneMat, true);
    if (i % 3 === 0) pyrBox(x + 2.5, .45, -12.4, 2.6, .9, 1.1, pyrStoneMat, true);
    if (i % 4 === 1) pyrBox(x + 4.5, .35, 13.2, 3.4, .7, 1.4, pyrStoneMat, true);
  }
  for (const x of [X0 + 10, X0 + 30, X0 + 50, X0 + 68]) torch(x, -10);
  // The chase needs somewhere to happen: dunes along the flanks, boulders to
  // break line of sight, broken mud-brick runs and bare trees. All of it is
  // off the centre line so the run east stays clear.
  const duneMat = new THREE.MeshStandardMaterial({ map: sandTex, color: 0x6a6472, roughness: 1 });
  const duneGeo = new THREE.SphereGeometry(1, 14, 10);
  const rnd = (a, b) => a + Math.random() * (b - a);
  for (let i = 0; i < 26; i++) {
    const dx = rnd(X0 + 4, X1 - 6), dz = rnd(-20, 20);
    if (Math.abs(dz) < 6) continue;
    const d = new THREE.Mesh(duneGeo, duneMat);
    d.scale.set(rnd(4, 9), rnd(.7, 1.5), rnd(3.5, 7));
    d.position.set(dx, -.35, dz); d.receiveShadow = !isTouch; scene.add(d);
  }
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4d4a45, roughness: 1, flatShading: true });
  for (let i = 0; i < 22; i++) {
    const bx = rnd(X0 + 5, X1 - 8), bz = rnd(-19, 19);
    if (Math.abs(bz) < 3.4) continue;
    const sz = rnd(.7, 1.9);
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(sz, 0), rockMat);
    r.position.set(bx, sz * .45, bz); r.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
    r.castShadow = !isTouch; r.receiveShadow = !isTouch; scene.add(r);
    if (sz > 1.25) walls.push({ minX: bx - sz * .7, maxX: bx + sz * .7, minZ: bz - sz * .7, maxZ: bz + sz * .7, id: 'rock', lvl: 0 });
  }
  const mudMat = new THREE.MeshStandardMaterial({ color: 0x6b5a45, roughness: 1, map: wallTex, bumpMap: wallTex, bumpScale: .9 });
  for (const [wx, wz, ww, wh, wd] of [[258, -9, 9, 1.5, .8], [272, 8.5, 7, 1.9, .8], [288, -7.5, 11, 1.2, .8], [300, 7.5, 6, 1.6, .8], [262, 4.5, 4.5, 1.0, .8]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), mudMat);
    m.position.set(wx, wh / 2, wz); m.castShadow = !isTouch; m.receiveShadow = !isTouch; scene.add(m);
    walls.push({ minX: wx - ww / 2, maxX: wx + ww / 2, minZ: wz - wd / 2, maxZ: wz + wd / 2, id: 'mudwall', lvl: 0 });
    for (let k = 0; k < 4; k++) {
      const br = new THREE.Mesh(new THREE.BoxGeometry(.42, .18, .3), mudMat);
      br.position.set(wx - ww / 2 + rnd(.4, ww - .4), .09, wz + rnd(-1.6, 1.6)); br.rotation.y = rnd(0, 3); scene.add(br);
    }
  }
  for (const [tx, tz, th] of [[250, -14, 4.6], [280, 14.5, 3.9], [306, -13.5, 4.2], [266, 12.5, 3.4]]) {
    placeModel('assets/props/umbrella-acacia.glb', { size: th, along: 'y', x: tx, y: 0, z: tz, ry: rnd(0, 6.2), solid: .5, name: 'deadTree' + tx });
  }
  pyrBox(X1 - 2.2, 3, -4.4, 2.2, 6, 2.2, pyrStoneMat, true);
  pyrBox(X1 - 2.2, 3, 4.4, 2.2, 6, 2.2, pyrStoneMat, true);
  pyrBox(X1 - 2.2, 6.2, 0, 2.6, 1.2, 11, pyrStoneMat, false);
  thing(X1 - 3.2, 0, 'ادخل المعبد المدفون', () => startChapter8(), null, () => S.ch === 7, 0);
  const g = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(.62, 2.1, 10), new THREE.MeshStandardMaterial({ color: 0x14121e, emissive: 0x241436, emissiveIntensity: .85, roughness: 1 }));
  robe.position.y = 1.05; g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.26, 12, 10), new THREE.MeshStandardMaterial({ color: 0x0d0d16, roughness: 1 }));
  head.position.y = 2.15; g.add(head);
  for (const sx of [-.1, .1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(.045, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff5522, emissive: 0xff4411, emissiveIntensity: 2.2 })); eye.position.set(sx, 2.2, .22); eye.userData.eye = 1; g.add(eye); }
  g.position.set(X0 + 3, 0, 0); scene.add(g);
  nightShadow = g;
}
function nightShadowTick(dt) {
  if (S.ch !== 7 || !nightShadow) return;
  nightCD = Math.max(0, nightCD - dt);
  const px = player.position.x, pz = player.position.z;
  const dx = px - nightShadow.position.x, dz = pz - nightShadow.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const speed = 2.35 + (S.hp < 45 ? .35 : 0);
  nightShadow.position.x += (dx / d) * speed * dt;
  nightShadow.position.z += (dz / d) * speed * dt;
  nightShadow.rotation.y = Math.atan2(dx, dz);
  const t = clock.elapsedTime;
  nightShadow.position.y = Math.abs(Math.sin(t * 3.1)) * .12;
  nightShadow.children.forEach(c => { if (c.userData.eye) c.material.emissiveIntensity = 1.6 + Math.sin(t * 9) * .7; });
  if (d < 1.25 && nightCD <= 0) {
    nightCD = 1.6; hurt(16); sfxHurt();
    sub('إيد الظل لمست كتفك. الجري بس هو اللي هينجيك.', 2400);
    nightShadow.position.x -= (dx / d) * 1.4; nightShadow.position.z -= (dz / d) * 1.4;
  }
}
function startChapter7() {
  closePanel(); S.ch = 7; S.ending = null;
  const f = $('fade'); f.style.opacity = 1;
  setTimeout(() => {
    buildNightDesert(); level = 0;
    player.position.set(244, 0, 0); player.rotation.y = Math.PI / 2;
    look.yaw = yaw = Math.PI / 2; look.pitch = pitch = .1; snapCam = true;
    scene.fog.color.set(0x101425); scene.fog.density = .022; skyMat.uniforms.n.value = 1;
    sun.intensity = .10; hemi.intensity = .22; hemi.color.set(0x4a5a86);
    scene.environmentIntensity = .12; renderer.toneMappingExposure = 1.1;
    if (nightShadow) { nightShadow.position.set(240.5, 0, 0); nightShadow.visible = true; }
    spawnHeal(252, 3); spawnFood(263, -4);
    pruneShadowCasters(); objective(); f.style.opacity = 0;
    sub('الفصل السابع: الصحرا بالليل. مفيش نجوم، ومفيش ريح، وفي حاجة بتمشي وراك على الرمل.', 7000);
  }, 1300);
}

// ================= CHAPTER 8: the buried temple =================
let templeBuilt = false, templeShadow = null, templeSlab = null, templeSealed = false, templeBeats = 0;
function buildBuriedTemple() {
  if (templeBuilt) return; templeBuilt = true;
  const X0 = 340, X1 = 400;
  const fm = new THREE.MeshStandardMaterial({ map: floorTex, color: 0x6f6552, roughness: 1 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0, 24), fm);
  fl.rotation.x = -Math.PI / 2; fl.position.set((X0 + X1) / 2, .02, 0); fl.receiveShadow = !isTouch; scene.add(fl);
  pyrBox((X0 + X1) / 2, 3.6, -12.2, X1 - X0 + 4, 7.2, 1, pyrStoneMat, true);
  pyrBox((X0 + X1) / 2, 3.6, 12.2, X1 - X0 + 4, 7.2, 1, pyrStoneMat, true);
  // The west end is a doorway, not a wall: two jambs with a lintel over the gap,
  // so the player walks into the temple instead of facing a flat slab.
  pyrBox(X0 - 1.5, 3.6, -7.4, 1, 7.2, 10.2, pyrStoneMat, true);
  pyrBox(X0 - 1.5, 3.6, 7.4, 1, 7.2, 10.2, pyrStoneMat, true);
  pyrBox(X0 - 1.5, 6.0, 0, 1.1, 2.4, 5.4, pyrStoneMat, false);
  pyrBox(X0 - 1.5, 7.3, 0, 1.5, .5, 6.2, pyrGoldMat, false);
  // battered pylons either side of the entrance, built in courses so the face
  // steps back like real pylon masonry rather than one tall box
  for (const pz of [-1, 1]) {
    for (let c = 0; c < 5; c++) {
      const w = 3.2 - c * .22, hh = 1.35;
      pyrBox(X0 - 3.4 - c * .18, .675 + c * hh, pz * 7.6, w, hh, 5.2 - c * .2, pyrStoneMat, c === 0);
    }
  }
  // a paved forecourt and two rows of columns on the approach
  const fore = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshStandardMaterial({ map: floorTex, color: 0x8d8069, roughness: 1 }));
  fore.rotation.x = -Math.PI / 2; fore.position.set(X0 - 11, .03, 0); fore.receiveShadow = !isTouch; scene.add(fore);
  // the desert floor is sunk indoors, so the approach needs its own sand or the
  // doorway opens onto the sky
  const approach = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ map: sandTex, color: 0x8a8070, roughness: 1 }));
  approach.rotation.x = -Math.PI / 2; approach.position.set(X0 - 45, .01, 0); approach.receiveShadow = !isTouch; scene.add(approach);
  for (const cx of [X0 - 16.5, X0 - 11]) for (const cz of [-8.5, -5.2, 5.2, 8.5]) {
    placeModel('assets/props/weathered-doric-column.glb', { size: 5.4, along: 'y', x: cx, y: 0, z: cz, ry: (cx + cz) * .07, solid: .55, name: 'tfCol' + Math.round(cx) + '_' + Math.round(cz) });
  }
  placeModel('assets/props/fallen-doric-column.glb', { size: 4.8, x: X0 - 20, y: 0, z: -6.5, ry: 1.1, name: 'tfFallen1' });
  placeModel('assets/props/unfinished-column-drum.glb', { size: 1.5, x: X0 - 13.5, y: 0, z: 3.2, ry: .5, name: 'tfDrum1' });
  placeModel('assets/props/unfinished-column-drum.glb', { size: 1.3, x: X0 - 18.5, y: 0, z: 9.4, ry: 1.7, name: 'tfDrum2' });
  obelisk(X0 - 22, -10.5, 3.2); obelisk(X0 - 22, 10.5, 3.2);
  pyrBox(X1 + 1.5, 3.6, 0, 1, 7.2, 25, pyrStoneMat, true);
  pyrBox((X0 + X1) / 2, 7.3, 0, X1 - X0 + 4, .4, 25, pyrStoneMat, false);
  for (let i = 0; i < 7; i++) {
    const x = X0 + 6 + i * 8;
    pyrBox(x, 2.7, -8.6, 1.5, 5.4, 1.5, pyrStoneMat, true);
    pyrBox(x, 2.7, 8.6, 1.5, 5.4, 1.5, pyrStoneMat, true);
  }
  for (const x of [X0 + 8, X0 + 24, X0 + 40]) { torch(x, -6.6); torch(x, 6.6); }
  pyrBox(392, .35, 0, 5, .7, 5, pyrStoneMat, false);
  pyrBox(392, 1.1, 0, 1.4, 1.1, 1.4, pyrGoldMat, false);
  const g = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(.85, 2.9, 14), new THREE.MeshStandardMaterial({ color: 0x16131f, emissive: 0x2c1a44, emissiveIntensity: 1, roughness: 1 }));
  robe.position.y = 1.45; g.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.34, 14, 12), new THREE.MeshStandardMaterial({ color: 0x16131f, emissive: 0x2c1a44, emissiveIntensity: 1, roughness: 1 }));
  head.position.y = 3; g.add(head);
  const aura = new THREE.PointLight(0x8a4ae0, 3.2, 11, 2); aura.position.y = 1.9; g.add(aura);
  for (const sx of [-.12, .12]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(.055, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffcc66, emissive: 0xffaa33, emissiveIntensity: 3 })); eye.position.set(sx, 3.05, .28); g.add(eye); }
  g.position.set(392, .7, 0); scene.add(g); templeShadow = g;
  // a trader who is somehow already inside, sitting in the dark
  {
    const stall = new THREE.Group();
    const rugM = new THREE.MeshStandardMaterial({ color: 0x5a2320, roughness: 1 });
    const rug = new THREE.Mesh(new THREE.BoxGeometry(2.6, .04, 2.0), rugM); rug.position.set(0, .03, 0); stall.add(rug);
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(.55, 1.15, 12), new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 1 }));
    cloak.position.set(0, .58, -.35); stall.add(cloak);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.19, 12, 10), new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: .95 }));
    head.position.set(0, 1.24, -.35); stall.add(head);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.1, 8, 7), new THREE.MeshBasicMaterial({ color: 0xffb055 }));
    lamp.position.set(.85, .3, .3); stall.add(lamp);
    const lampL = new THREE.PointLight(0xffa850, 1.6, 7, 2); lampL.position.set(.85, .4, .3); stall.add(lampL);
    stall.position.set(350, 0, -6.5); scene.add(stall);
    for (const a of [[348.3, -7.5, .5], [351.5, -7.7, -.6]]) {
      const j = new THREE.Group(); j.position.set(a[0], 0, a[1]); j.rotation.y = a[2]; scene.add(j); propModel('standing-amphora', j, .6, .6);
    }
  }
  thing(351.2, -6.5, 'كلّم التاجر الغريب', () => openTrader(), null, () => S.ch === 8, 0);
  // the slab that drops behind the player once he is deep enough in the hall
  templeSlab = new THREE.Mesh(new THREE.BoxGeometry(.9, 7.2, 24.2), pyrStoneMat);
  templeSlab.position.set(345.2, 14, 0); templeSlab.castShadow = !isTouch; scene.add(templeSlab);
  thing(388.5, 0, 'انزل البئر', () => startChapter9(), null, () => S.ch === 8 && !S.ending && S.shadowDown, 0);
}
// money had nothing to buy after the village, so the last hall has a trader
function openTrader() {
  const money = S.money || 0;
  const charm = !!S.charm;
  const html = '<h3>التاجر الغريب</h3><div style="text-align:right;font-size:15px;line-height:1.8">' +
    '«أنا ببيع للحي واللي مش حي. اللي في جيبك ده مش فلوس عندي، ده عمر.»<br><br>' +
    'معاك: <b>' + money + '</b> جنيه.</div>';
  const btns = [
    ['جراب مية (' + 60 + ')', () => {
      if (money < 60) { sfxWrong(); sub('مش معاك كفاية. قال لك: «روح هات عمر الأول.»', 3000); return; }
      S.money -= 60; S.hp = 100; hudRPG(); sfxPickup(); openTrader();
      sub('شربت من جراب التاجر. صحتك رجعت كاملة.', 3000);
    }],
    ['تمر (' + 40 + ')', () => {
      if (money < 40) { sfxWrong(); sub('مش معاك كفاية.', 2500); return; }
      S.money -= 40; S.hunger = Math.min(100, (S.hunger || 0) + 50); hudRPG(); sfxPickup(); openTrader();
      sub('أكلت تمر التاجر. جوعك رجع.', 3000);
    }],
    [charm ? 'الطلسم (اشتريته)' : 'طلسم ضد الظل (150)', () => {
      if (charm) { sub('الطلسم في جيبك خلاص.', 2200); return; }
      if (money < 150) { sfxWrong(); sub('مش معاك كفاية. الطلسم غالي.', 3000); return; }
      S.money -= 150; S.charm = true; hudRPG(); sfxWin(); openTrader();
      sub('خدت الطلسم. ضربات الظل بقت أخف.', 3500);
    }],
    ['امشي', closePanel]
  ];
  panel(html, btns);
}
function unsealTemple() {
  templeSealed = false; templeBeats = 0;
  if (templeSlab) templeSlab.position.y = 14;
  for (let i = walls.length - 1; i >= 0; i--) if (walls[i].id === 'temple-slab') walls.splice(i, 1);
}
// the walk to the Shadow: the hall seals behind you, and he talks you in
function templeTick(dt) {
  if (S.ch !== 8 || !templeBuilt) return;
  const px = player.position.x;
  if (!templeSealed && px > 352) {
    templeSealed = true;
    if (templeSlab) templeSlab.position.y = 3.6;
    walls.push({ minX: 344.75, maxX: 345.65, minZ: -12.2, maxZ: 12.2, id: 'temple-slab', lvl: 0 });
    at(345, player.position.z, () => { noiseBurst(.85, 85, 1, .45, 'lowpass'); thump(42, .9, .55); }); shakeT = .4;
    sub('حجر نزل من السقف وقفل الباب وراك. مفيش رجوع من هنا.', 4500);
  }
  if (templeBeats === 0 && px > 358) {
    templeBeats = 1; thump(55, .5, .35);
    sub('الظل: «كنت فاكر إنك هتوصل؟ أنا اللي كنت ماشي وراك من أول يوم.»', 5200);
  } else if (templeBeats === 1 && px > 366) {
    templeBeats = 2; thump(50, .5, .4);
    sub('الظل: «كل حاجة خدتها، خدتها من حد. حتى اللي في إيدك ده.»', 5200);
  } else if (templeBeats === 2 && px > 371) {
    templeBeats = 3;
    sub('الظل: «تعالى بقى. خلينا نشوف آخرتها.»', 3600);
  }
}
// Each ending gets a short beat in the world before the card comes up: the
// Shadow dissolving, the crown's gold light, the temple burning. The card used
// to appear the instant you tapped a choice, which made the three endings read
// as three paragraphs instead of three different things happening.
let endingBeatOn = false;
function endingBeat(kind, done) {
  if (endingBeatOn) { done(); return; }
  endingBeatOn = true;
  const sh = templeShadow;
  const mats = [];
  if (sh) sh.traverse(o => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.transparent = true; mats.push(o.material); } });
  const light = new THREE.PointLight(kind === 'crown' ? 0xffcf6a : kind === 'fire' ? 0xff7a1e : 0xbfd8ff, 0, 34, 1.6);
  light.position.set(562, 2.4, 0); scene.add(light);
  const flames = [];
  if (kind === 'fire') {
    for (let i = 0; i < 12; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(.45 + Math.random() * .5, 1.2 + Math.random() * 1.4, 7),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0xff8a2a : 0xffd25a, transparent: true, opacity: 0, depthWrite: false }));
      f.position.set(556 + Math.random() * 12, .5, -7 + Math.random() * 14);
      scene.add(f); flames.push(f);
    }
  }
  const t0 = performance.now();
  const step = () => {
    const e = Math.min(1, (performance.now() - t0) / 1900);
    if (kind === 'mercy') {
      for (const m of mats) m.opacity = 1 - e;
      light.intensity = .8 * e;
      if (Math.random() < .25) puff(561.5 + Math.random() * 2.5, .5, (Math.random() - .5) * 2, 4, 0x9a8a68);
    } else if (kind === 'crown') {
      light.intensity = 7 * e;
      if (sh) sh.scale.setScalar(1 - e * .92);
      for (const m of mats) m.opacity = 1 - e;
    } else {
      light.intensity = 8 * e;
      for (const f of flames) { f.scale.y = .35 + e * 1.5; f.material.opacity = .8 * e; }
      for (const m of mats) m.opacity = 1 - e * .75;
    }
    if (e < 1) requestAnimationFrame(step);
    else {
      for (const f of flames) scene.remove(f);
      scene.remove(light);
      if (kind !== 'fire') { for (const m of mats) m.opacity = 1; if (sh) sh.scale.setScalar(1); }
      endingBeatOn = false;
      done();
    }
  };
  requestAnimationFrame(step);
}
function endingPanel(kind) {
  const money = S.money || 0;
  const hasScarab = !!S.artifact;
  const texts = {
    mercy: ['<h3>النهاية الأولى: الرحمة</h3>كريم حط الكرباج على الأرض وقال للظل: «أنا مش هاخد منك حاجة». الظل وقف لحظة، وبعدين داب في الهوا زي تراب. الصحرا رجعت تتنفس، وكريم خرج منها وقرية أبوه وراه بتصحى. من يومها مفيش حد شاف الظل تاني، والناس بتقول إن اللي ساب حقه هو اللي كسبه.',
      '<h3>النهاية الأولى: الرحمة</h3>كريم حط الكرباج على الأرض وقال للظل: «أنا مش هاخد منك حاجة». الظل داب في الهوا، بس الجعران اللي في جيبه فضل تقيل. رجع البلد غني، وقعد يفكر كل ليلة في وش الظل.'],
    crown: ['<h3>النهاية الثانية: التاج</h3>كريم مد إيده وخد اللي الظل كان بيحرسه. القاعة كلها ولعت دهب، والظل صرخ صوت مليان رمل. كريم خرج من المعبد ومعاه ' + money + ' جنيه وجعران مش بتاع أي حد، لكن الصحرا بقت بتلف حواليه هو كمان.',
      '<h3>النهاية الثانية: التاج</h3>كريم خد اللي الظل كان بيحرسه. الظل انسحب في الضلمة من غير صوت. كريم خرج ومعاه ' + money + ' جنيه، وقعد يعد فلوسه كل ليلة لحد ما نسى ليه دخل المعبد أصلاً.'],
    fire: ['<h3>النهاية الثالثة: النار</h3>كريم ولّع المشعل ورماه على المذبح. النار مشيت على الحجر زي المية، والظل ابتسم لأول مرة. «كده أحسن»، قال، وداب في الدخان. كريم طلع من المعبد والصحرا ورا منه بتولّع، وقعد يتفرج لحد ما الشمس طلعت على رماد.',
      '<h3>النهاية الثالثة: النار</h3>كريم ولّع المشعل ورماه على المذبح. المعبد كله ولع، والظل داب في الدخان وهو بيضحك. كريم خرج من غير فلوس ومن غير جعران، بس أول مرة من أسبوعين نام من غير ما يسمع خطوات وراه.']
  };
  const pick = texts[kind][hasScarab ? 1 : 0];
  const owned = Object.keys(S.weapons || {}).filter(k => S.weapons[k] && k !== S.weapon).map(k => WEAPONS[k].name).join('، ');
  const arNum = n => n === 0 ? 'ولا واحد' : n === 1 ? 'واحد' : n === 2 ? 'اتنين' : n <= 10 ? ['تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة'][n - 3] : String(n);
  const killed = kills === 0 ? 'ولا واحد وقع قدامك' : kills === 1 ? 'واحد وقع قدامك' : arNum(kills) + ' وقعوا قدامك';
  const recap = '<div style="margin-top:10px;font-size:14px;color:#c8b78d">اللي سيبته وراك: <b>' + killed + '</b>، ' +
    '<b>' + money + '</b> جنيه في جيبك، وسلاحك <b>' + (WEAPONS[S.weapon] ? WEAPONS[S.weapon].name : 'الخنجر') + '</b>' +
    (owned ? ' (وفي الخزانة كمان: ' + owned + ')' : '') + '.</div>';
  S.endings = S.endings || {}; S.endings[kind] = 1;
  const seen = Object.keys(S.endings).length;
  const seenTxt = seen === 1 ? 'شوفت <b>نهاية واحدة</b> من تلاتة. فيه تاني.'
    : seen === 2 ? 'شوفت <b>اتنين</b> من التلاتة. فاضل واحدة.'
    : 'شوفت <b>التلاتة كلهم</b>. مفيش حاجة تانية في اللعبة.';
  const seenLine = '<div style="margin-top:6px;font-size:13px;color:#9c8f70">' + seenTxt + '</div>';
  const btns = [];
  if (seen < 3) btns.push(['جرّب نهاية تانية', () => {
    S.ending = null; S.artifact = !!endingArtifact0; closePanel();
    if (S.ch === 10) { player.position.set(556, 0, 0); } else { player.position.set(386.5, 0, 0); }
    snapCam = true; objective();
    if (templeShadow) { templeShadow.visible = true; templeShadow.scale.setScalar(1); }
    sub('الظل لسه واقف عند المسلة. اختار تاني، بس المرة دي فكر الأول.', 4200);
  }]);
  btns.push(['العب من الأول', () => { clearSave(); location.reload(); }]);
  btns.push(['اقفل', closePanel]);
  panel(pick + recap + seenLine, btns);
  sfxWin();
}
let endingArtifact0 = false;
function showFinale() {
  const money = S.money || 0;
  endingArtifact0 = !!S.artifact;
  const h = '<h3>الظل</h3>«وصلت. أنا اللي كنت ماشي وراك من أول يوم، وأنا اللي حافظ على اللي في إيدك ده.»<br><br>' +
    'معاك <b>' + money + '</b> جنيه' + (S.artifact ? ' والجعران اللي لقيته في الهرم' : '، من غير الجعران') + '.<br><br>قرر إنت عايز تكون مين.';
  panel(h, [
    ['سيب اللي في إيدك وامشي', () => { S.ending = 'mercy'; objective(); closePanel(); endingBeat('mercy', () => endingPanel('mercy')); }],
    ['خد اللي الظل بيحرسه', () => { S.ending = 'crown'; S.artifact = true; objective(); closePanel(); endingBeat('crown', () => endingPanel('crown')); }],
    ['ولّع المعبد', () => { S.ending = 'fire'; objective(); closePanel(); endingBeat('fire', () => endingPanel('fire')); }]
  ]);
}
// The Shadow is the one real fight in the game: he walks you down, throws sand
// and gets faster when he is hurt. Beat him and the three endings open up.
let shadowFoe = null, shadowOrbs = [], shadowPhase2 = false;
function spawnShadowBoss() {
  if (!templeShadow || shadowFoe) return;
  const g = templeShadow;
  g.position.set(392, 0, 0);
  const e = { kind: 'shadow', g, bar: null, x: 392, z: 0, hx: 392, hz: 0, hp: 12, max: 12, dmg: S.charm ? 13 : 18, speed: 1.5, aggro: 60, cd: 0, dead: false, flash: 0, t: 0, reward: 0, name: 'الظل', R: .8 };
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .26), new THREE.MeshBasicMaterial({ color: 0xd8321e, depthTest: false, transparent: true }));
  bar.renderOrder = 9; bar.visible = false; scene.add(bar); e.bar = bar;
  enemies.push(e); shadowFoe = e; shadowPhase2 = false;
  noiseBurst(.9, 120, 1, .3, 'lowpass'); thump(48, .9, .5);
  sub('الظل قام من على المذبح. مفيش كلام تاني، لازم تقاتله.', 6000);
}
function onShadowDown() {
  S.shadowDown = true;
  if (shadowFoe) { shadowFoe.dead = true; shadowFoe.deadT = 0; }
  for (const o of shadowOrbs) scene.remove(o.mesh);
  shadowOrbs = [];
  sfxWin(); sub('الظل ركع على ركبة واحدة. القاعة كلها سكتت. قرّب منه وقرر.', 7000);
}
function shadowBossTick(dt) {
  if (S.ch !== 8 || !templeBuilt) return;
  if (!shadowFoe && !S.shadowDown && !S.ending && player.position.x > 372) spawnShadowBoss();
  if (!shadowFoe) return;
  const e = shadowFoe;
  if (e.dead || S.shadowDown) {
    e.g.visible = true; e.g.position.set(392, .22, 0); e.g.rotation.set(0, 0, .1); e.g.scale.setScalar(.82);
    if (e.bar) { e.bar.visible = false; scene.remove(e.bar); }
    return;
  }
  if (e.bar) { e.bar.position.set(e.x, 3.6, e.z); e.bar.quaternion.copy(camera.quaternion); }
  if (!shadowPhase2 && e.hp <= 6) {
    shadowPhase2 = true; e.speed = 1.95; e.dmg = S.charm ? 17 : 22;
    noiseBurst(.7, 90, 1, .3, 'lowpass'); thump(40, 1.1, .55);
    sub('الظل اتجنّن. الرمل حواليه بقى بيتحرك.', 4000);
  }
  e.orbCD = (e.orbCD || 3) - dt;
  const dx = player.position.x - e.x, dz = player.position.z - e.z, d = Math.hypot(dx, dz) || 1;
  if (e.orbCD <= 0 && d > 4 && d < 22) {
    e.orbCD = shadowPhase2 ? 2.3 : 3.4;
    const m = new THREE.Mesh(new THREE.SphereGeometry(.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a86a, emissive: 0x8a6a2a, emissiveIntensity: 1.1, roughness: 1 }));
    m.position.set(e.x, 1.6, e.z); scene.add(m);
    shadowOrbs.push({ mesh: m, vx: (dx / d) * 7.2, vz: (dz / d) * 7.2, life: 3.2 });
    noiseBurst(.2, 700, 1.2, .12); tone(180, .3, .1, 'sawtooth', 0, 90);
  }
  for (let i = shadowOrbs.length - 1; i >= 0; i--) {
    const o = shadowOrbs[i];
    o.mesh.position.x += o.vx * dt; o.mesh.position.z += o.vz * dt; o.life -= dt;
    const hit = Math.hypot(o.mesh.position.x - player.position.x, o.mesh.position.z - player.position.z) < .85;
    if (hit || o.life <= 0) {
      if (hit) { hurt(12); noiseBurst(.3, 400, 1, .22, 'lowpass'); }
      scene.remove(o.mesh); o.mesh.geometry.dispose(); o.mesh.material.dispose(); shadowOrbs.splice(i, 1);
    }
  }
}

// ================= CHAPTER 9: the well of souls =================
// After the Shadow falls, the temple floor opens on the well the whole place was
// built around. A ring of columns, a dead water channel, and one shaft of dawn
// light at the far end: the way out.
let wellBuilt = false, wellLight = null;
const WELL = { x0: 420, x1: 500, cz: 0, r: 18 };
function buildWell() {
  if (wellBuilt) return; wellBuilt = true;
  const X0 = WELL.x0, X1 = WELL.x1;
  // approach corridor from the temple
  const ap = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), new THREE.MeshStandardMaterial({ map: wallTex, color: 0x8b8172, roughness: 1 }));
  ap.rotation.x = -Math.PI / 2; ap.position.set(X0 + 12, .02, 0); ap.receiveShadow = !isTouch; scene.add(ap);
  pyrBox(X0 + 12, 3.2, -7.2, 24, 6.4, .9, pyrStoneMat, true);
  pyrBox(X0 + 12, 3.2, 7.2, 24, 6.4, .9, pyrStoneMat, true);
  pyrBox(X0 + 12, 6.5, 0, 24, .4, 15, pyrStoneMat, false);
  for (const x of [X0 + 6, X0 + 14, X0 + 22]) { torch(x, -6.4); torch(x, 6.4); }
  // the chamber: a round floor with a ring of columns and a broken rim wall
  const cf = new THREE.Mesh(new THREE.CircleGeometry(WELL.r, 48), new THREE.MeshStandardMaterial({ map: wallTex, color: 0x94897a, roughness: 1 }));
  cf.rotation.x = -Math.PI / 2; cf.position.set(462, .03, 0); cf.receiveShadow = !isTouch; scene.add(cf);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, cx = 462 + Math.cos(a) * 15.4, cz = Math.sin(a) * 15.4;
    placeModel('assets/props/weathered-doric-column.glb', { size: 5.6, along: 'y', x: cx, y: 0, z: cz, ry: a, solid: .6, name: 'wCol' + i });
    if (i % 2 === 0) { torch(cx + Math.cos(a) * -1.2, cz + Math.sin(a) * -1.2, 2.2); }
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2, rr = WELL.r + .6;
    // leave a doorway on the west (in from the corridor) and on the east (out to
    // the light shaft): a full ring sealed the player out of his own chapter
    if (Math.cos(a) < -.94 || Math.cos(a) > .94) continue;
    const seg = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2 + (i % 3) * .5, .8), pyrStoneMat);
    seg.position.set(462 + Math.cos(a) * rr, 1.1 + (i % 3) * .25, Math.sin(a) * rr);
    seg.rotation.y = -a; seg.castShadow = !isTouch; seg.receiveShadow = !isTouch; scene.add(seg);
    walls.push({ minX: seg.position.x - 1.4, maxX: seg.position.x + 1.4, minZ: seg.position.z - 1.4, maxZ: seg.position.z + 1.4, id: 'wellRim', lvl: 0 });
  }
  // the dry channel across the floor and the broken bridge over it
  const ch = new THREE.Mesh(new THREE.BoxGeometry(34, .35, 3.2), new THREE.MeshStandardMaterial({ color: 0x241f18, roughness: 1 }));
  ch.position.set(462, -.16, 0); scene.add(ch);
  for (const bx of [452, 458, 466, 472]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(3.4, .3, 3.6), pyrStoneMat);
    br.position.set(bx, .05, 0); br.castShadow = !isTouch; br.receiveShadow = !isTouch; scene.add(br);
  }
  // the central shaft: the well the temple was built around
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.4, 1.1, 24), pyrStoneMat);
  shaft.position.set(462, .55, 0); shaft.castShadow = !isTouch; scene.add(shaft);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(2.7, 24), new THREE.MeshBasicMaterial({ color: 0x05040a }));
  hole.rotation.x = -Math.PI / 2; hole.position.set(462, 1.12, 0); scene.add(hole);
  walls.push({ minX: 458.9, maxX: 465.1, minZ: -3.1, maxZ: 3.1, id: 'wellShaft', lvl: 0 });
  // the way out: a shaft of dawn light at the far end
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 16, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe6b8, transparent: true, opacity: .19, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.set(489, 8, 0); scene.add(beam);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28), new THREE.MeshBasicMaterial({ color: 0xfff0cc, transparent: true, opacity: .5 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(489, .06, 0); scene.add(pool);
  // a rock roof over the chamber and a lower one over the corridor, plus a dark
  // shell behind the columns: with nothing above, the open sky read as a courtyard
  const roof = new THREE.Mesh(new THREE.BoxGeometry(72, 1.2, 44), pyrStoneMat);
  roof.position.set(462, 13.6, 0); roof.receiveShadow = !isTouch; scene.add(roof);
  for (const rx of [444, 462, 480]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 40), pyrStoneMat);
    rib.position.set(rx, 12.9, 0); scene.add(rib);
  }
  const cRoof = new THREE.Mesh(new THREE.BoxGeometry(28, .8, 15.6), pyrStoneMat);
  cRoof.position.set(432, 6.95, 0); scene.add(cRoof);
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 13.6, 40, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x241f19, roughness: 1, side: THREE.BackSide }));
  shell.position.set(462, 6.8, 0); scene.add(shell);
  const dl = new THREE.PointLight(0xffe3b0, isTouch ? 3.2 : 5.0, 26, 1.5); dl.position.set(489, 6, 0); scene.add(dl);
  wellLight = dl;
  thing(488, 0, 'اطلع في النور', () => { if (S.ch === 9 && !S.ending) startChapter10(); }, null, () => S.ch === 9, 0);
}
function startChapter9() {
  closePanel(); S.ch = 9;
  const f = $('fade'); f.style.opacity = 1;
  setTimeout(() => {
    setOutdoorSurface(false);
    buildWell(); level = 0;
    player.position.set(WELL.x0 + 3, 0, 0); player.rotation.y = -Math.PI / 2;
    look.yaw = yaw = -Math.PI / 2; look.pitch = pitch = .06;
    // the camera lerps across the map after a chapter jump, so park it behind the
    // player before the fade lifts instead of letting it fly over the desert
    camPos.set(WELL.x0 + .6, 1.9, 0); snapCam = true;
    curAct = null; playAct('Idle', 0);
    scene.fog.color.set(0x0e0c10); scene.fog.density = .020; skyMat.uniforms.n.value = 1;
    sun.intensity = .06; hemi.intensity = .16; hemi.color.set(0x5a5040);
    scene.environmentIntensity = .06; renderer.toneMappingExposure = .95;
    if (nightShadow) nightShadow.visible = false;
    spawnHeal(WELL.x0 + 14, 4.5); spawnFood(WELL.x0 + 20, -4);
    pruneShadowCasters(); objective(); f.style.opacity = 0;
    sub('الفصل التاسع: بئر الأرواح. تحت المعبد بير قديم، وفي آخره عمود نور.', 7000);
  }, 1300);
}

function startChapter8() {
  closePanel(); S.ch = 8; S.ending = null;
  enemies.length = 0; shadowFoe = null; shadowPhase2 = false;
  for (const o of shadowOrbs) scene.remove(o.mesh);
  shadowOrbs = [];
  if (!S.shadowDown && templeShadow) templeShadow.visible = true;
  const f = $('fade'); f.style.opacity = 1;
  setTimeout(() => {
    buildBuriedTemple(); level = 0;
    player.position.set(326, 0, 0); player.rotation.y = Math.PI / 2;
    look.yaw = yaw = Math.PI / 2; look.pitch = pitch = .08; snapCam = true;
    scene.fog.color.set(0x0d0b10); scene.fog.density = .016; skyMat.uniforms.n.value = 1;
    sun.intensity = .12; hemi.intensity = .26; hemi.color.set(0x6a5a44);
    scene.environmentIntensity = .12; renderer.toneMappingExposure = 1.05;
    if (nightShadow) nightShadow.visible = false;
    unsealTemple();
    spawnHeal(352, 5.5); spawnHeal(370, -5.5); spawnFood(360, 6);
    pruneShadowCasters(); objective(); f.style.opacity = 0;
    sub('الفصل الثامن: المعبد المدفون. الظل واقف على المذبح ومستنيك.', 6500);
  }, 1300);
}

// ================= CHAPTER 10: dawn on the ridge =================
// The well lets out onto open sand at first light. The Shadow is waiting at a
// stele in a ring of standing stones, and that is where the three endings are
// chosen. This is the only chapter lit by a rising sun instead of a moon.
let dawnBuilt = false;
function buildDawn() {
  if (dawnBuilt) return; dawnBuilt = true;
  const CX = 560;
  // a ring of standing stones, taller on the sunrise side
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, rr = 13.6;
    // leave the west side open: that is where the player walks in from the well
    if (Math.cos(a) < -.9) continue;
    const h = 2.6 + (i % 4) * .8;
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.6, h, 1.2), pyrStoneMat);
    b.position.set(CX + Math.cos(a) * rr, h / 2 - .14, Math.sin(a) * rr);
    b.rotation.y = -a; b.castShadow = !isTouch; b.receiveShadow = !isTouch; scene.add(b);
    walls.push({ minX: b.position.x - .9, maxX: b.position.x + .9, minZ: b.position.z - .7, maxZ: b.position.z + .7, id: 'dawnStone', lvl: 0 });
  }
  // the stele the Shadow waits at, and a flat slab in front of it
  const stele = new THREE.Mesh(new THREE.BoxGeometry(4.6, 6.4, 1.2), pyrStoneMat);
  stele.position.set(CX + 3.6, 3.06, 0); stele.castShadow = !isTouch; stele.receiveShadow = !isTouch; scene.add(stele);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(6, .3, 6), pyrStoneMat);
  slab.position.set(CX, .04, 0); slab.receiveShadow = !isTouch; scene.add(slab);
  // a worn path in from the well mouth
  for (let x = 522; x < CX - 15; x += 5.4) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(4.2, .16, 3.4), pyrStoneMat);
    st.position.set(x + (x % 2 ? 1.1 : -1.1), -.02, (x % 3 ? .8 : -1)); st.rotation.y = (x % 4) * .12;
    st.receiveShadow = !isTouch; scene.add(st);
  }
  placeModel('assets/props/obelisk.glb', { size: 8.2, along: 'y', x: CX - 11, y: -.12, z: -13, ry: .5, solid: .8, name: 'dawnObelisk' });
  placeModel('assets/props/weathered-doric-column.glb', { size: 7.6, along: 'y', x: CX - 12, y: -.12, z: 12, ry: .3, rz: .07, solid: .6, name: 'dawnCol' });
  placeModel('assets/props/weathered-doric-column.glb', { size: 6.4, along: 'y', x: CX + 9, y: -.12, z: 11, ry: 1.1, rz: -.09, solid: .6, name: 'dawnCol2' });
  placeModel('assets/props/umbrella-acacia.glb', { size: 8, along: 'y', x: CX - 20, y: -.12, z: -16, ry: 1.7, solid: .7, name: 'dawnAcacia' });
  // the Shadow, standing at the stele until the player walks up
  if (templeShadow) {
    templeShadow.visible = true;
    templeShadow.position.set(CX + 1.6, 0, 0);
    templeShadow.rotation.y = -Math.PI / 2;
  } else {
    // coming in without the temple having built the real Shadow (chapter skip):
    // stand a cloaked figure at the stele so the meeting is never an empty spot
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.34, .62, 1.9, 10), new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1 }));
    body.position.y = .95; body.castShadow = !isTouch; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(.26, 12, 10), new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 1 }));
    head.position.y = 2.06; g.add(head);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 8), new THREE.MeshBasicMaterial({ color: 0xff3a1e }));
    for (const ex of [-.1, .1]) { const e = eye.clone(); e.position.set(ex, 2.09, -.24); g.add(e); }
    g.position.set(CX + 1.6, 0, 0); g.rotation.y = -Math.PI / 2; scene.add(g);
  }
  thing(CX, 0, 'واجه الظل', () => { if (S.ch === 10 && !S.ending) showFinale(); }, null, () => S.ch === 10, 0);
}
function startChapter10() {
  closePanel(); S.ch = 10; S.ending = null;
  const f = $('fade'); f.style.opacity = 1;
  setTimeout(() => {
    setOutdoorSurface(true); buildDawn(); level = 0;
    ground.material.color.setHex(0xd2a672);
    player.position.set(524, 0, 0); player.rotation.y = -Math.PI / 2;
    look.yaw = yaw = -Math.PI / 2; look.pitch = pitch = .04;
    camPos.set(523.2, 1.9, 0); snapCam = true;
    scene.fog.color.set(0xd9a271); scene.fog.density = .0042; skyMat.uniforms.n.value = .06;
    sun.color.set(0xffb877); sun.intensity = 1.15;
    sun.position.set(700, 34, -140);
    hemi.color.set(0xffd2a0); hemi.intensity = .55;
    scene.environmentIntensity = .55; renderer.toneMappingExposure = 1.05;
    if (moonLight) moonLight.intensity = 0;
    if (nightShadow) nightShadow.visible = false;
    curAct = null; playAct('Idle', 0);
    spawnHeal(536, 4); spawnFood(542, -4);
    pruneShadowCasters(); objective(); f.style.opacity = 0;
    sub('الفصل العاشر: الفجر. طلعت من البئر على الرمل، والشمس بتطلع، والظل مستنيك.', 7000);
  }, 1300);
}

window.__game = { objective, dangerLevel, fearLevel: () => +fearV.toFixed(2), vibe: (ms) => vibe(ms), vibeOn: () => S.vibe !== false, panOf: (x, z) => { const r = panDist(x, z); return { pan: +r.pan.toFixed(2), d: +r.d.toFixed(1) }; }, buildCrow, get crow() { return crow; }, spawnGuardian, guardians, guardianSeen, whisperName, hbLevel: () => hbLevel, scareApparition, scareTick, saveGame, heals, spawnHeal, foods, spawnFood, foodTick, houseScare, jumpToChapter, renderChapters, mummyState: () => ({ loaded: !!mummyGLB, loading: mummyLoading }), openPause, setMuted, setQuality, isPaused: () => paused, audioLevel: () => { if (!amb || !amb.an) return 0; amb.an.getFloatTimeDomainData(amb.buf); let sum = 0; for (let i = 0; i < amb.buf.length; i++) sum += amb.buf[i] * amb.buf[i]; return +Math.sqrt(sum / amb.buf.length).toFixed(4); }, ambState: () => amb && ({ ch: ambCh, wind: +amb.windG.gain.value.toFixed(3), deep: +amb.deepG.gain.value.toFixed(3), shim: +amb.shimG.gain.value.toFixed(3), wf: Math.round(amb.windF.frequency.value) }), setAmbience, voice, fx: () => ({ puffs: puffs.length, hitStop, shakeT }), puff, flashWord, spawnShadowBoss, shadowBossTick, templeTick, unsealTemple, openTrader, startChapter7, startChapter8, startChapter9, startChapter10, showFinale, nightShadowTick, readSave, resumeGame, clearSave, startChapter5, startChapter6, sunTick, starTick, playAct, forceBusy: () => { actionBusy = true; }, dbg: () => ({ prone: isProne, cur: curAct && curAct.getClip().name, vr: heroVisualRoot && [heroVisualRoot.position.x, heroVisualRoot.position.y, heroVisualRoot.position.z, heroVisualRoot.rotation.x].map(v => +v.toFixed(2)), busy: actionBusy, started }), toggleProne, doDodge, isProne: () => isProne, adventurerNPC: () => adventurerNPC, npcTick, crawlPh: () => crawlPh, enemies, spawnEnemy, enemyTick, THREE, renderer, camera, look, models, loadModels, loadWorld, scene, bigAssets, S, player, start: () => $('go').click(), teleport: (x, z, lv = 0) => { level = lv; player.position.set(x, lv * FH, z); snapCam = true; }, startChapter2, startVillageChapter, startPyramidChapter, enterCatacombs, hurt, doJump, attack, useWhip, openDealer, equip, stealArtifact, catTick, pyramidTick, things, interact, get catDoor() { return catDoor; }, nightShadowRef: () => nightShadow, setYaw: v => { look.yaw = yaw = v; }, get pyramid() { return pyramidLoaded; }, hideHero: v => { if (heroVisualRoot) heroVisualRoot.visible = !v; } };
