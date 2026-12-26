// Skeleton helpers shared by Sada and the Giza explorer.
//
// A GLB's bone names are whatever the exporter chose: Mixamo writes
// mixamorig:LeftArm, other rigs write upperarm_l or Bip01 L UpperArm. These
// helpers map any of them onto the logical names the locomotion code uses, and
// work out the hinge axis of each limb from the bind pose instead of guessing.
//
// THREE is passed in rather than imported so both pages can use the module with
// whatever copy of three they already load.

// Patterns are matched against normBone() output (lowercase, no separators), so
// "LeftForeArm_010" becomes "leftforearm" and "thigh_L" becomes "thighl".
export const LOGICAL = {
  hips: ['hips'], spine: ['spine'], chest: ['spine2', 'spine02', 'chest'], neck: ['neck'], head: ['head'],
  upperarm_l: ['upperarml', 'leftarm'], forearm_l: ['forearml', 'leftforearm', 'lowerarml'], hand_l: ['handl', 'lefthand'],
  upperarm_r: ['upperarmr', 'rightarm'], forearm_r: ['forearmr', 'rightforearm', 'lowerarmr'], hand_r: ['handr', 'righthand'],
  thigh_l: ['thighl', 'leftupleg', 'upperlegl'], calf_l: ['calfl', 'leftleg', 'lowerlegl'], foot_l: ['footl', 'leftfoot'], toe_l: ['toel', 'lefttoebase', 'toesl'],
  thigh_r: ['thighr', 'rightupleg', 'upperlegr'], calf_r: ['calfr', 'rightleg', 'lowerlegr'], foot_r: ['footr', 'rightfoot'], toe_r: ['toer', 'righttoebase', 'toesr'],
};

export function normBone(n) {
  return String(n || '').toLowerCase().replace(/^mixamorig:?/, '').replace(/_\d+$/, '').replace(/[^a-z0-9]/g, '');
}

export function boneIndex(root) {
  const byName = {};
  root.traverse((o) => { if (o.isBone) { const n = normBone(o.name); if (n && !byName[n]) byName[n] = o; } });
  return byName;
}

export function pickBone(idx, patterns) {
  for (const p of patterns) if (idx[p]) return idx[p];
  for (const p of patterns) for (const k in idx) if (k.indexOf(p) === 0) return idx[k];
  return null;
}

export function logicalBones(root) {
  const idx = boneIndex(root), out = {};
  for (const k in LOGICAL) out[k] = pickBone(idx, LOGICAL[k]);
  return out;
}

// Remember the bind-pose quaternion of every bone, so an overlay can always
// rebuild a limb from a known starting point instead of accumulating drift.
export function captureRest(root) {
  root.traverse((o) => { if (o.isBone && !o.userData.__rest) o.userData.__rest = o.quaternion.clone(); });
}

// The hinge axis of each limb, taken from the bind pose: the normal of the plane
// through hip, knee and ankle (or shoulder, elbow and hand). Returned in each
// bone's own frame, which is what a local-space rotation needs.
export function flexAxes(bones, THREE) {
  const out = {};
  const wp = (o) => { const p = new THREE.Vector3(); o.getWorldPosition(p); return p; };
  const pairs = [
    ['thigh_l', 'calf_l', 'foot_l'], ['thigh_r', 'calf_r', 'foot_r'],
    ['upperarm_l', 'forearm_l', 'hand_l'], ['upperarm_r', 'forearm_r', 'hand_r'],
  ];
  for (const [t, c, f] of pairs) {
    if (!bones[t] || !bones[c]) continue;
    const hip = wp(bones[t]), knee = wp(bones[c]);
    const ax = new THREE.Vector3();
    if (bones[f]) { const ankle = wp(bones[f]); ax.copy(knee).sub(hip).cross(ankle.clone().sub(knee)); }
    if (ax.length() < 1e-4) ax.set(1, 0, 0);
    ax.normalize();
    for (const [k, b] of [[t, bones[t]], [c, bones[c]], [f, bones[f]]]) {
      if (!b) continue;
      const q = new THREE.Quaternion(); b.getWorldQuaternion(q); q.invert();
      out[k] = ax.clone().applyQuaternion(q).normalize();
    }
  }
  return out;
}
