// Chapter 9 «بئر الأرواح» — built but does not render at its location yet.
// Not loaded by index.html. Fix the geometry/placement, then re-wire the altar
// thing in chapter 8 to call startChapter9() and add 9: 9 back to STORY_CH.
let wellBuilt = false, wellLight = null;
const WELL = { x0: 420, x1: 500, cz: 0, r: 18 };
function buildWell() {
  if (wellBuilt) return; wellBuilt = true;
  const X0 = WELL.x0, X1 = WELL.x1;
  // approach corridor from the temple
  const ap = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), new THREE.MeshStandardMaterial({ map: floorTex, color: 0x7d7361, roughness: 1 }));
  ap.rotation.x = -Math.PI / 2; ap.position.set(X0 + 12, .02, 0); ap.receiveShadow = !isTouch; scene.add(ap);
  pyrBox(X0 + 12, 3.2, -7.2, 24, 6.4, .9, pyrStoneMat, true);
  pyrBox(X0 + 12, 3.2, 7.2, 24, 6.4, .9, pyrStoneMat, true);
  pyrBox(X0 + 12, 6.5, 0, 24, .4, 15, pyrStoneMat, false);
  for (const x of [X0 + 6, X0 + 14, X0 + 22]) { torch(x, -6.4); torch(x, 6.4); }
  // the chamber: a round floor with a ring of columns and a broken rim wall
  const cf = new THREE.Mesh(new THREE.CircleGeometry(WELL.r, 48), new THREE.MeshStandardMaterial({ map: floorTex, color: 0x8a8071, roughness: 1 }));
  cf.rotation.x = -Math.PI / 2; cf.position.set(462, .03, 0); cf.receiveShadow = !isTouch; scene.add(cf);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, cx = 462 + Math.cos(a) * 15.4, cz = Math.sin(a) * 15.4;
    placeModel('assets/props/weathered-doric-column.glb', { size: 5.6, along: 'y', x: cx, y: 0, z: cz, ry: a, solid: .6, name: 'wCol' + i });
    if (i % 2 === 0) { torch(cx + Math.cos(a) * -1.2, cz + Math.sin(a) * -1.2, 2.2); }
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2, rr = WELL.r + .6;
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
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.4, 16, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe6b8, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.set(489, 8, 0); scene.add(beam);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.4, 28), new THREE.MeshBasicMaterial({ color: 0xfff0cc, transparent: true, opacity: .5 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(489, .06, 0); scene.add(pool);
  const dl = new THREE.PointLight(0xffe3b0, isTouch ? 3.2 : 5.0, 26, 1.5); dl.position.set(489, 6, 0); scene.add(dl);
  wellLight = dl;
  thing(488, 0, 'اطلع في النور', () => { if (S.ch === 9 && !S.ending) showFinale(); }, null, () => S.ch === 9, 0);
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
    scene.fog.color.set(0x0e0c10); scene.fog.density = .020; skyMat.uniforms.n.value = 1;
    sun.intensity = .06; hemi.intensity = .16; hemi.color.set(0x5a5040);
    scene.environmentIntensity = .06; renderer.toneMappingExposure = .95;
    if (nightShadow) nightShadow.visible = false;
    spawnHeal(WELL.x0 + 14, 4.5); spawnFood(WELL.x0 + 20, -4);
    objective(); f.style.opacity = 0;
    sub('الفصل التاسع: بئر الأرواح. تحت المعبد بير قديم، وفي آخره عمود نور.', 7000);
  }, 1300);
}
