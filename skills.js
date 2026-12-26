// Skill system: six disciplines, five levels each, paid for with discovery points.
// Pure logic and data only, so both the game and a test can drive it.

export const MAX_LEVEL = 5;

// Points needed to go from level n to n+1.
export const LEVEL_COST = [0, 20, 45, 80, 130];

export const SKILLS = {
  sneak:    { ar: 'تسلل',    desc: 'الحركة من غير صوت. كل مستوى بيقلل الضجة اللي بتعملها.' },
  climb:    { ar: 'تسلق',    desc: 'طلوع الحجر والمنحدرات. كل مستوى بيزود السرعة والثبات.' },
  throw:    { ar: 'رمي',     desc: 'دقة الرمي ومسافته. كل مستوى بيقلل الانتشار.' },
  lockpick: { ar: 'فتح أقفال', desc: 'فتح الأقفال أسرع وبمفاتيح أقل.' },
  vanish:   { ar: 'اختفاء',  desc: 'تختفي في الضل. كل مستوى بيقلل وقت الانتظار.' },
  sprint:   { ar: 'سبرنت',   desc: 'الجري السريع. كل مستوى بيقلل الستامينا اللي بياخدها.' },
};

export const SKILL_IDS = Object.keys(SKILLS);

export function createState() {
  const s = { points: 0, levels: {}, xp: {} };
  for (const id of SKILL_IDS) { s.levels[id] = 1; s.xp[id] = 0; }
  return s;
}

export function xpToNext(state, id) {
  const lvl = state.levels[id] || 1;
  if (lvl >= MAX_LEVEL) return 0;
  return LEVEL_COST[lvl] || 0;
}

// Spend banked points on a skill. Returns how many levels were gained.
export function train(state, id, points) {
  if (!SKILLS[id]) return 0;
  const spend = Math.min(points, state.points);
  if (spend <= 0) return 0;
  state.points -= spend;
  state.xp[id] = (state.xp[id] || 0) + spend;
  let gained = 0;
  while (state.levels[id] < MAX_LEVEL) {
    const need = LEVEL_COST[state.levels[id]];
    if (state.xp[id] < need) break;
    state.xp[id] -= need;
    state.levels[id] += 1;
    gained += 1;
  }
  if (state.levels[id] >= MAX_LEVEL) state.xp[id] = 0;
  return gained;
}

export function award(state, points) {
  state.points += Math.max(0, Math.round(points));
  return state.points;
}

// ---- effects: one function per skill, linear between level 1 and level 5 ----
const lerp = (a, b, t) => a + (b - a) * t;
const t = (lvl) => (Math.min(MAX_LEVEL, Math.max(1, lvl)) - 1) / (MAX_LEVEL - 1);

export const EFFECTS = {
  // noise you make while walking, 1.0 = full, 0.35 = almost silent
  sneakNoise: (lvl) => lerp(1.0, 0.35, t(lvl)),
  // climb speed multiplier
  climbSpeed: (lvl) => lerp(0.7, 1.6, t(lvl)),
  // throw spread in radians (smaller is better)
  throwSpread: (lvl) => lerp(0.22, 0.04, t(lvl)),
  // seconds the lock window stays open
  lockWindow: (lvl) => lerp(1.2, 3.4, t(lvl)),
  // vanish cooldown in seconds
  vanishCooldown: (lvl) => lerp(45, 12, t(lvl)),
  // sprint stamina cost multiplier
  sprintCost: (lvl) => lerp(1.25, 0.6, t(lvl)),
};

export function effectsFor(state) {
  return {
    sneakNoise: EFFECTS.sneakNoise(state.levels.sneak),
    climbSpeed: EFFECTS.climbSpeed(state.levels.climb),
    throwSpread: EFFECTS.throwSpread(state.levels.throw),
    lockWindow: EFFECTS.lockWindow(state.levels.lockpick),
    vanishCooldown: EFFECTS.vanishCooldown(state.levels.vanish),
    sprintCost: EFFECTS.sprintCost(state.levels.sprint),
  };
}

export function serialize(state) { return JSON.stringify(state); }
export function deserialize(text) {
  const base = createState();
  try {
    const o = JSON.parse(text || '{}');
    if (typeof o.points === 'number') base.points = Math.max(0, o.points);
    for (const id of SKILL_IDS) {
      if (o.levels && o.levels[id]) base.levels[id] = Math.min(MAX_LEVEL, Math.max(1, o.levels[id] | 0));
      if (o.xp && typeof o.xp[id] === 'number') base.xp[id] = Math.max(0, o.xp[id]);
    }
  } catch (e) { }
  return base;
}
