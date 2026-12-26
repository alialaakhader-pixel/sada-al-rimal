// Shared locomotion model for Sada and the Giza explorer.
//
// Pure math only: no scene, no bones, no THREE. Both game.js and giza.js drive
// their own rigs and call these so a walk looks and feels the same in both.
//
// The clip library is in-place with a stance sweep of about 0.25 m, so playback
// rate alone can never stop the feet sliding. The stance curve below is what
// puts the foot on the ground at the speed the body is actually travelling.

export const SPEEDS = { walk: 2.2, run: 5.0, sprint: 7.5 };
// Above this speed the run treatment applies (bent elbows, longer swing).
export const FAST = 3.0;
export const STANCE = { legLen: .88, duty: .5, minStep: .35, maxStep: 1.15, stepK: .34 };

export function strideFor(v) {
  return Math.min(STANCE.maxStep, Math.max(STANCE.minStep, v * STANCE.stepK));
}

export function cycleTimeFor(v) {
  return Math.max(.22, 2 * strideFor(v) / v);
}

// Half-angle the hip sweeps so one step covers the ground the body covers.
export function hipAngleFor(v, legLen = STANCE.legLen) {
  return Math.asin(Math.min(.92, strideFor(v) / (2 * legLen)));
}

// Advance one leg cycle. `state` is any object holding a `ph` field.
export function advancePhase(state, v, dt) {
  state.ph = (state.ph + dt / cycleTimeFor(v)) % 1;
  return state.ph;
}

// Hip and knee angles for one leg at cycle position p (0..1, 0 = contact).
export function legCurve(p, th, duty = STANCE.duty) {
  if (p < duty) {
    const u = p / duty;
    return { hip: th - 2 * th * u, knee: .12 + .22 * Math.sin(Math.PI * u) };
  }
  const u = (p - duty) / (1 - duty);
  const e = u * u * (3 - 2 * u);
  return { hip: -th + 2 * th * e, knee: .12 + 1.05 * Math.sin(Math.PI * u) };
}

export function isFast(v) { return v > FAST; }

// Arm swing amplitude, elbow bend and the shared swing value for one phase.
// `proc` means the procedural legs are driving the cycle (so the arm follows it).
export function armCurve(v, phase, moving, proc) {
  const amp = proc ? (isFast(v) ? .60 : .34) : (v > 3.4 ? .34 : .23);
  const swing = moving ? Math.sin(phase) * amp : 0;
  const forearm = proc ? (isFast(v) ? .95 : .38) : (moving ? .10 : .16);
  return { swing, forearm, fast: isFast(v) };
}

// Stamina: sprinting drains, everything else recovers. Returns the new value.
export const STAMINA = { max: 100, sprintPerSec: 14, recoverPerSec: 9, sprintFloor: 8 };
export function staminaTick(value, v, dt) {
  const sprinting = v > SPEEDS.run + .3;
  const rate = sprinting ? -STAMINA.sprintPerSec : STAMINA.recoverPerSec;
  return Math.max(0, Math.min(STAMINA.max, value + rate * dt));
}
export function canSprint(value) { return value > STAMINA.sprintFloor; }
