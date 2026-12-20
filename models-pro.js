// High-detail Egyptian character models for Sada Al-Rimal.
// Procedural meshes are intentionally low-cost and use shared materials for mobile.
export function createAnubisGuardian(THREE) {
  const root = new THREE.Group();
  const mat = (color, roughness = .72, metalness = 0, emissive = 0x000000, intensity = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: intensity });
  const obsidian = mat(0x17191c, .38, .34);
  const darkStone = mat(0x292b2b, .82, .05);
  const gold = mat(0xc69a43, .3, .82, 0x3a2106, .18);
  const goldLight = mat(0xf0cb76, .27, .72);
  const lapis = mat(0x173b59, .42, .48);
  const linen = mat(0xd7c49a, .94);
  const eye = mat(0x3cf2dc, .18, .1, 0x21d9c8, 3.1);
  const add = (parent, geometry, material, pos, scale, rot) => {
    const m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  // Broad, armored torso and layered ceremonial kilt.
  add(root, new THREE.SphereGeometry(1, 16, 12), obsidian, [0, 1.35, 0], [.48, .62, .29]);
  add(root, new THREE.CylinderGeometry(.42, .36, .28, 12), gold, [0, 1.82, 0]);
  add(root, new THREE.CylinderGeometry(.34, .43, .58, 12), darkStone, [0, .79, 0]);
  add(root, new THREE.BoxGeometry(.74, .12, .43), gold, [0, 1.05, .015]);
  // Pleated front panels of the kilt.
  for (let i = 0; i < 7; i++) {
    const x = -.27 + i * .09;
    add(root, new THREE.BoxGeometry(.075, .57, .045), i % 2 ? linen : lapis, [x, .69, .235], null, [0, 0, (i - 3) * .025]);
    add(root, new THREE.BoxGeometry(.012, .48, .012), gold, [x + .035, .7, .261]);
  }
  // Articulated legs: knee, shin and sandal move as a single hip-driven chain.
  const leg1 = new THREE.Group(), leg2 = new THREE.Group();
  leg1.position.set(-.2,.58,0); leg2.position.set(.2,.58,0); root.add(leg1,leg2);
  for (const [leg,side] of [[leg1,-1],[leg2,1]]) {
    add(leg, new THREE.CylinderGeometry(.13,.105,.53,10), obsidian, [0,-.27,0]);
    add(leg, new THREE.SphereGeometry(.14,10,8), gold, [0,-.05,.025], [1,.42,.8]);
    add(leg, new THREE.BoxGeometry(.28,.08,.42), gold, [0,-.51,.075]);
    add(leg, new THREE.BoxGeometry(.12,.035,.24), lapis, [0,-.46,.08]);
    add(leg, new THREE.TorusGeometry(.12,.025,6,12), gold, [0,-.15,0]);
  }
  // Articulated arms: returned pivots are used by the existing walk animation.
  const arm1 = new THREE.Group(); arm1.position.set(-.52, 1.64, 0); root.add(arm1);
  const arm2 = new THREE.Group(); arm2.position.set(.52, 1.64, 0); root.add(arm2);
  for (const [arm, side] of [[arm1, -1], [arm2, 1]]) {
    add(arm, new THREE.SphereGeometry(.17, 10, 8), gold, [0, -.08, 0], [1, 1.1, 1]);
    add(arm, new THREE.CylinderGeometry(.12, .095, .48, 9), obsidian, [0, -.39, 0]);
    add(arm, new THREE.SphereGeometry(.12, 9, 7), darkStone, [0, -.66, .01]);
    add(arm, new THREE.CylinderGeometry(.09, .075, .36, 9), obsidian, [0, -.84, 0]);
    add(arm, new THREE.TorusGeometry(.105, .035, 6, 12), gold, [0, -.68, 0]);
    add(arm, new THREE.TorusGeometry(.09, .025, 6, 12), lapis, [0, -1.0, 0]);
    add(arm, new THREE.SphereGeometry(.105, 9, 7), obsidian, [0, -1.06, .025], [1, .8, .8]);
    for (let f = 0; f < 3; f++) add(arm, new THREE.ConeGeometry(.022, .12, 5), gold, [side * (f - 1) * .045, -1.12, .105]);
  }
  // Jackal head with elongated muzzle, tall ears and blue-gold nemes.
  add(root, new THREE.CylinderGeometry(.16, .2, .25, 10), gold, [0, 1.98, 0]);
  add(root, new THREE.SphereGeometry(.26, 14, 12), obsidian, [0, 2.19, .015], [1, 1.08, .9]);
  add(root, new THREE.BoxGeometry(.3, .16, .3), darkStone, [0, 2.08, .16]);
  add(root, new THREE.CapsuleGeometry(.105, .34, 4, 8), obsidian, [0, 2.08, .34], [.82, .85, 1], [Math.PI / 2, 0, 0]);
  add(root, new THREE.SphereGeometry(.105, 10, 8), darkStone, [0, 1.99, .48], [1, .58, .7]);
  for (const s of [-1, 1]) {
    add(root, new THREE.ConeGeometry(.105, .62, 7), obsidian, [s * .18, 2.56, -.015], [1, 1, .7], [0, 0, s * -.13]);
    add(root, new THREE.ConeGeometry(.047, .43, 6), linen, [s * .18, 2.57, .015], [1, 1, .6], [0, 0, s * -.13]);
    add(root, new THREE.SphereGeometry(.045, 8, 6), eye, [s * .105, 2.22, .235]);
    add(root, new THREE.BoxGeometry(.11, .035, .04), gold, [s * .105, 2.29, .235]);
    add(root, new THREE.BoxGeometry(.13, .045, .035), lapis, [s * .105, 2.15, .23]);
  }
  // Nemes side flaps and striped crown.
  add(root, new THREE.BoxGeometry(.18, .55, .22), lapis, [-.27, 1.91, -.02], null, [0, 0, -.12]);
  add(root, new THREE.BoxGeometry(.18, .55, .22), lapis, [.27, 1.91, -.02], null, [0, 0, .12]);
  for (let i = 0; i < 4; i++) add(root, new THREE.BoxGeometry(.52, .035, .31), i % 2 ? gold : lapis, [0, 2.31 + i * .065, -.025]);
  // Broad ceremonial collar with repeated inlaid bands.
  for (let i = 0; i < 4; i++) add(root, new THREE.TorusGeometry(.35 - i * .025, .025, 6, 20), i % 2 ? lapis : goldLight, [0, 1.77 - i * .035, .015], [1, .72, 1], [Math.PI / 2, 0, 0]);
  add(root, new THREE.SphereGeometry(.075, 10, 8), goldLight, [0, 1.48, .29]);
  add(root, new THREE.BoxGeometry(.08, .3, .04), gold, [0, 1.26, .3]);
  // Staff with an ornate ankh-like finial.
  const staff = new THREE.Group(); staff.position.set(.78, 0, .05); root.add(staff);
  add(staff, new THREE.CylinderGeometry(.035, .045, 2.35, 8), gold, [0, 1.18, 0]);
  add(staff, new THREE.TorusGeometry(.12, .028, 7, 16), goldLight, [0, 2.43, 0]);
  add(staff, new THREE.SphereGeometry(.055, 8, 8), lapis, [0, 2.43, .015]);
  add(staff, new THREE.ConeGeometry(.09, .22, 6), gold, [0, 2.61, 0]);
  root.userData = { arm1, arm2, leg1, leg2, modelKind: 'anubis' };
  return root;
}

export function createMummyGuardian(THREE) {
  const root = new THREE.Group();
  const mat = (color, roughness = .9, metalness = 0, emissive = 0x000000, intensity = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive, emissiveIntensity: intensity });
  const linen = mat(0xb7a17a, .98), linenLight = mat(0xe0cfaa, .96), shadow = mat(0x514536, 1);
  const bronze = mat(0x6f5632, .48, .55), eye = mat(0xff3b18, .2, 0, 0xff210c, 3.2);
  const add = (parent, geometry, material, pos, scale, rot) => {
    const m = new THREE.Mesh(geometry, material);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (scale) m.scale.set(scale[0], scale[1], scale[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  // Wrapped, hunched torso and pelvis.
  add(root, new THREE.SphereGeometry(1, 14, 10), linen, [0, 1.32, 0], [.43, .64, .28]);
  add(root, new THREE.SphereGeometry(.38, 12, 9), shadow, [0, .78, 0], [1, .65, .82]);
  add(root, new THREE.CylinderGeometry(.14, .19, .28, 9), shadow, [0, 1.95, 0]);
  // Articulated mummy legs with individually wrapped shins and moving hips.
  const leg1 = new THREE.Group(), leg2 = new THREE.Group();
  leg1.position.set(-.18,.64,0); leg2.position.set(.18,.64,0); root.add(leg1,leg2);
  for (const [leg,side] of [[leg1,-1],[leg2,1]]) {
    add(leg, new THREE.CylinderGeometry(.13,.105,.62,9), linen, [0,-.30,0], null, [0,0,side*-.05]);
    add(leg, new THREE.SphereGeometry(.13,9,7), linenLight, [0,-.56,.08], [1,.65,1.45]);
    for (let j=0;j<5;j++) add(leg,new THREE.TorusGeometry(.118-j*.005,.025,5,10),j%2?linenLight:linen,[0,-.52+j*.105,0],[1,.9,1]);
  }
  // Arms with exposed pivot groups for animation.
  const arm1 = new THREE.Group(); arm1.position.set(-.43, 1.67, 0); root.add(arm1);
  const arm2 = new THREE.Group(); arm2.position.set(.43, 1.67, 0); root.add(arm2);
  for (const [arm, side] of [[arm1, -1], [arm2, 1]]) {
    add(arm, new THREE.SphereGeometry(.15, 9, 8), linen, [0, -.08, 0]);
    add(arm, new THREE.CylinderGeometry(.115, .09, .48, 8), linen, [0, -.38, 0]);
    add(arm, new THREE.SphereGeometry(.1, 8, 7), shadow, [0, -.64, .01]);
    add(arm, new THREE.CylinderGeometry(.085, .075, .34, 8), linen, [0, -.82, 0]);
    for (let j = 0; j < 5; j++) add(arm, new THREE.TorusGeometry(.094 - j * .003, .018, 5, 10), j % 2 ? linenLight : linen, [0, -.22 - j * .16, 0]);
    add(arm, new THREE.SphereGeometry(.095, 8, 7), linen, [0, -1.04, .025]);
    for (let f = 0; f < 3; f++) add(arm, new THREE.ConeGeometry(.022, .13, 5), shadow, [side * (f - 1) * .04, -1.12, .09]);
  }
  // Skull-like face: one lathed head under the bandages, not a stack of boxes.
  const skullProf = [[.02, -.19], [.06, -.17], [.09, -.13], [.115, -.08], [.132, -.02], [.13, .04], [.116, .09], [.09, .13], [.055, .16], [0, .175]]
    .map(q => new THREE.Vector2(q[0], q[1]));
  add(root, new THREE.LatheGeometry(skullProf, 22), linen, [0, 2.2, .03], [1, 1, .92]);
  // bandage turns wrapped over the crown, round in section
  for (let i = 0; i < 3; i++)
    add(root, new THREE.TorusGeometry(.134 - i * .013, .023, 6, 20), i % 2 ? linenLight : linen, [0, 2.345 - i * .07, .025], [1, 1, .93], [Math.PI / 2 - .1, 0, 0]);
  add(root, new THREE.CapsuleGeometry(.03, .19, 3, 8), linenLight, [0, 2.238, .1], null, [0, 0, Math.PI / 2]);
  for (const s of [-1, 1]) {
    add(root, new THREE.SphereGeometry(.052, 10, 8), shadow, [s * .075, 2.175, .112], [1, 1.1, .72]);
    add(root, new THREE.SphereGeometry(.032, 9, 7), eye, [s * .075, 2.175, .132]);
    add(root, new THREE.CapsuleGeometry(.013, .07, 3, 6), bronze, [s * .082, 2.232, .122], null, [0, 0, Math.PI / 2 + s * .16]);
  }
  add(root, new THREE.CapsuleGeometry(.028, .15, 3, 8), linen, [0, 2.035, .085], null, [0, 0, Math.PI / 2]);
  // Cross-wrapped linen ribbons along chest and shoulders.
  const ribbon = (points, radius = .027, material = linenLight) => {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    add(root, new THREE.TubeGeometry(curve, 24, radius, 5, false), material);
  };
  ribbon([[-.34,1.72,.17],[-.18,1.55,.27],[.02,1.37,.29],[.2,1.18,.23],[.34,.98,.12]], .035);
  ribbon([[.34,1.72,.17],[.18,1.55,.27],[-.02,1.37,.29],[-.2,1.18,.23],[-.34,.98,.12]], .035, linen);
  ribbon([[-.38,1.65,.02],[-.28,1.9,.03],[0,2.0,.1],[.28,1.9,.03],[.38,1.65,.02]], .035, linenLight);
  // Ragged hanging strips at the waist and shoulders.
  for (let i = 0; i < 5; i++) {
    const x = -.28 + i * .14;
    add(root, new THREE.BoxGeometry(.075, .48 + (i % 2) * .12, .035), i % 2 ? linenLight : linen, [x, .72, .24], null, [0, 0, (i - 2) * .12]);
  }
  // Old bronze funerary collar and small amulet.
  for (let i = 0; i < 3; i++) add(root, new THREE.TorusGeometry(.31 - i * .025, .018, 5, 18), i === 1 ? bronze : linenLight, [0, 1.84 - i * .035, .02], [1, .7, 1], [Math.PI / 2, 0, 0]);
  add(root, new THREE.OctahedronGeometry(.095, 0), bronze, [0, 1.52, .28], [1, 1.35, .5]);
  root.userData = { arm1, arm2, leg1, leg2, modelKind: 'mummy' };
  return root;
}

// Add field gear to the existing rigged KayKit adventurer so Kareem reads as an Egyptian tomb explorer.
export function createKareemFieldGear(THREE) {
  const gear = new THREE.Group();
  const leather = new THREE.MeshStandardMaterial({ color: 0x49301d, roughness: .94 });
  const leatherLight = new THREE.MeshStandardMaterial({ color: 0x80603b, roughness: .9 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xb88a43, metalness: .68, roughness: .38 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0xb9a17b, roughness: .98 });
  const add = (geo, mat, pos, scale, rot) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(...pos); if (scale) m.scale.set(...scale); if (rot) m.rotation.set(...rot); m.castShadow = true; gear.add(m); return m;
  };
  // Compact canvas backpack, shoulder harness and waist pouch.
  add(new THREE.BoxGeometry(.38,.48,.2), leather, [0,1.02,-.22], [1,1,1], [.08,0,0]);
  add(new THREE.BoxGeometry(.42,.08,.23), leatherLight, [0,1.25,-.22]);
  add(new THREE.TorusGeometry(.16,.025,5,12), brass, [0,1.05,-.34], [1,1.25,.5], [Math.PI/2,0,0]);
  add(new THREE.BoxGeometry(.12,.22,.08), leatherLight, [-.29,.98,.02], null, [0,0,-.18]);
  add(new THREE.BoxGeometry(.12,.22,.08), leatherLight, [.29,.98,.02], null, [0,0,.18]);
  add(new THREE.BoxGeometry(.2,.18,.12), leather, [.28,.82,.2], null, [0,-.12,-.1]);
  add(new THREE.BoxGeometry(.22,.035,.13), brass, [.28,.91,.2]);
  add(new THREE.SphereGeometry(.035,8,6), brass, [.28,.82,.27]);
  // Matte-black field uniform, fitted harness and weathered expedition armor.
  const black = new THREE.MeshStandardMaterial({color:0x101316,roughness:.82,metalness:.12});
  const blackEdge = new THREE.MeshStandardMaterial({color:0x252a2d,roughness:.7,metalness:.22});
  const darkGold = new THREE.MeshStandardMaterial({color:0x98713a,roughness:.38,metalness:.78});
  const turquoise = new THREE.MeshStandardMaterial({color:0x1b9b98,roughness:.24,metalness:.35,emissive:0x075b58,emissiveIntensity:.35});
  // Sculpted-looking chest rig with layered plates, stitched webbing and brass fasteners.
  add(new THREE.BoxGeometry(.49,.43,.105), black, [0,1.27,.17]);
  add(new THREE.BoxGeometry(.38,.24,.035), blackEdge, [0,1.29,.235]);
  add(new THREE.BoxGeometry(.09,.27,.045), leatherLight, [-.22,1.28,.235], null, [0,0,-.08]);
  add(new THREE.BoxGeometry(.09,.27,.045), leatherLight, [.22,1.28,.235], null, [0,0,.08]);
  for(const side of [-1,1]){
    add(new THREE.BoxGeometry(.13,.16,.055), leather, [side*.13,1.08,.245]);
    add(new THREE.BoxGeometry(.035,.32,.035), darkGold, [side*.245,1.31,.23], null, [0,0,side*.12]);
    add(new THREE.SphereGeometry(.025,8,6), brass, [side*.17,1.44,.26]);
  }
  add(new THREE.BoxGeometry(.18,.105,.045), darkGold, [0,1.27,.265]);
  add(new THREE.OctahedronGeometry(.045,1), turquoise, [0,1.27,.3]);
  add(new THREE.BoxGeometry(.66,.11,.34), leather, [0,.91,.015]);
  add(new THREE.BoxGeometry(.16,.16,.12), darkGold, [0,.91,.2]);
  for(const side of [-1,1]){
    add(new THREE.CylinderGeometry(.145,.13,.54,10), black, [side*.19,.48,.005]);
    add(new THREE.CylinderGeometry(.125,.105,.34,10), blackEdge, [side*.19,.18,.015]);
    add(new THREE.BoxGeometry(.19,.23,.12), leather, [side*.31,.66,.045]);
    add(new THREE.BoxGeometry(.18,.11,.27), black, [side*.19,.075,.08]);
    add(new THREE.TorusGeometry(.125,.022,5,12), darkGold, [side*.19,.27,.01]);
    add(new THREE.BoxGeometry(.13,.24,.12), blackEdge, [side*.43,1.39,.015], null, [0,0,side*.1]);
  }
  // Half-Anubis visor leaves most of Kareem's human face visible.
  const mask = new THREE.Group(); mask.position.set(-.055,1.72,.205); gear.add(mask);
  add(mask,new THREE.SphereGeometry(.105,14,10),black,[0,0,0],[.72,.58,.3]);
  add(mask,new THREE.BoxGeometry(.13,.035,.035),darkGold,[.015,.055,.035],null,[0,0,-.08]);
  add(mask,new THREE.ConeGeometry(.035,.11,8),blackEdge,[.02,-.09,.045],[1,1,.75],[Math.PI/2,0,0]);
  add(mask,new THREE.SphereGeometry(.022,10,8),turquoise,[.035,.015,.065]);
  // Slim jackal ear silhouette and leather retaining strap.
  add(gear,new THREE.ConeGeometry(.045,.2,7),black,[.16,1.88,-.005],[1,1,.58],[0,0,-.16]);
  add(gear,new THREE.BoxGeometry(.29,.025,.025),leatherLight,[.02,1.69,-.02],null,[0,0,.04]);
  for(const side of [-1,1]) add(gear,new THREE.TorusGeometry(.075,.018,6,14),darkGold,[side*.47,1.42,.015],[1,.8,1]);
  // Layered neck scarf with visible folded edges.
  add(new THREE.TorusGeometry(.2,.065,8,20), cloth, [0,1.55,.015], [1,.72,1], [Math.PI/2,0,0]);
  add(new THREE.TorusGeometry(.18,.018,6,18), leatherLight, [0,1.52,.03], [1,.72,1], [Math.PI/2,0,0]);
  add(new THREE.OctahedronGeometry(.055,0), brass, [0,1.48,.22]);
  // Desert field kit: rolled bedroll, water flask, map case and head wrap.
  add(new THREE.CylinderGeometry(.095,.095,.62,10), leatherLight, [0,1.34,-.34], null, [Math.PI/2,0,0]);
  add(new THREE.BoxGeometry(.16,.27,.13), leather, [-.31,.78,-.02], null, [0,0,-.12]);
  add(new THREE.BoxGeometry(.13,.24,.13), brass, [-.31,.78,.055], null, [0,0,-.12]);
  const flask = new THREE.Group();
  const bottle = new THREE.Mesh(new THREE.CylinderGeometry(.075,.09,.25,10), new THREE.MeshStandardMaterial({color:0x536b66,roughness:.35,metalness:.15}));
  bottle.position.y=.12; flask.add(bottle);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,.07,8), brass); neck.position.y=.28; flask.add(neck);
  flask.position.set(.34,.92,-.12); flask.rotation.z=-.12; gear.add(flask);
  // Sand-colored wrapped head scarf and protective goggles, attached at head height.
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(.19,.055,7,18), cloth);
  wrap.position.set(0,1.76,0); wrap.scale.set(1,.72,1); gear.add(wrap);
  const goggleMat = new THREE.MeshStandardMaterial({color:0x27343a,metalness:.72,roughness:.28});
  const lensMat = new THREE.MeshStandardMaterial({color:0x9b7950,metalness:.35,roughness:.22});
  for (const side of [-1,1]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.055,.012,6,12),goggleMat);
    rim.position.set(side*.075,1.66,.19); gear.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(.047,12),lensMat);
    lens.position.set(side*.075,1.66,.195); gear.add(lens);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(.055,.018,.018),goggleMat); bridge.position.set(0,1.66,.2); gear.add(bridge);
  gear.scale.setScalar(1.08);
  return gear;
}
