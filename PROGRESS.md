# جولة في أهرامات الجيزة — PROGRESS

Standalone Giza plateau explorer, kept beside the Sada build and independent of `game.js`.
Stage 1 (this pass): 3 × 3 km walkable ground, the three pyramids at their real sizes and
positions, the Sphinx and its enclosure, first-person walking, moonlit night lighting.

## Run it
```
cd ~/sada && python3 -m http.server 8123
# then open http://127.0.0.1:8123/giza.html
```
No build step: plain ES modules, three.js is the copy already vendored in `lib/`.
Deployed copy: https://sada-al-rimal.vercel.app/giza.html

## Controls
WASD / arrows walk · Shift run · C crouch · F headlamp · H hide interface · Esc release mouse.
Touch: left half drag = walk, right half drag = look, buttons for run / crouch / lamp / hide.

## What exists
- `giza.js` — world data, terrain, pyramids, Sphinx, lighting, player, UI.
- Coordinates: metres, +X east, +Y up, −Z north, origin at Khufu base centre, y = 0 at its pavement.
- Khufu 230 m base / 138.5 m, Khafre 215 / 136 (platform +10 m), Menkaure 105 / 62 (platform +12.5 m).
- Lighting decision from the brief: late sunset turning to first night with a strong moon.
  Moon high in the south-south-west so the western panorama faces stay readable; a dim warm
  sunset light and a cool sky-bounce fill keep the shadow faces stone, not black.
- Terrain is procedural (fbm + plateau shapes + eastern escarpment + Sphinx hollow), not surveyed.

## Known defects, next in order
1. Sphinx is a blocky massing, not a sculpt; head, nemes, chest, haunches and paws need a real pass.
2. Foreground geology reads soft; the shelf outcrops need real limestone bedding and fracture.
3. No cemeteries yet: mastaba fields, boat pits, causeways, valley temples, enclosure walls.
4. Pyramid silhouette: casing bands are horizontal where Khafre's lower boundary is ragged in reality.
5. Terrain is generated, not from a surveyed contour source; the escarpment shape is a guess.
6. No interiors (stage 2), no map, no save UI beyond a stub, no audio.

## Next test
Walk from the western viewpoint to Khufu's north face and back at 1.6 m/s, then run the same route,
checking terrain seams, the pyramid collision edge and the Sphinx enclosure rim.

## 2026-12-26 — movement pass (in progress)
- Measured clip strides from the rig: Walk 0.771 m/step (1.541 m/s at 1x), Run 0.848 m/step (2.713 m/s at 1x).
- Old code: run played at 1.0x while moving 5.0 m/s -> 46% foot sliding. Walk slid 4%.
- Now: speed ramp (accel 14, decel 18 m/s^2), walk 4.0 / run 7.0 m/s, animation timeScale = speed / clip ground speed,
  footsteps on stride/speed, camera bob (3.2 cm vertical, 2.2 cm lateral, step-locked) and turn tilt (max 9 rad/s turn).
- Added a stride overlay (STRIDE_WALK .19 rad, STRIDE_RUN .40 rad) on the thigh hinge axes, phase-locked to the clip,
  to lengthen the step toward 1.1 m / 1.6 m. NOT yet measured: the headless probe timed out before the rig loaded.
- Open: contact sheet (6 side frames, 0.1 s apart) to prove the planted foot does not slide; then skills system; then the open world.

### Movement measurement, 2026-12-26 (numbers, not guesses)
- Raw clips are in-place: the planted foot sweeps only ~0.25 m back during a 59% stance window,
  so the clip's own ground speed is ~0.5 m/s at 1x (walk).
- A symmetric sine "stride" overlay on the hip axis makes it worse: the contact window drops to 24%
  and the foot's backward speed falls to 0.15 m/s (measured over 4 amplitudes). Reverted.
- The hip swing axis is the thigh bone local X (1,0,0); the flexAxes hinge is the knee axis.
- No playback rate removes the slide with these clips. Next: a stance-phase foot lock
  (anchor the foot in world space during contact and drive the thigh to hold it).

### Foot lock attempt, 2026-12-26 (measured)
- Implemented a Jacobian foot lock (anchor the planted foot in world space, descend the thigh about its local X,
  optional knee fix). Gated behind window.__footLock, default OFF.
- Result at 4 m/s on the Run clip: the foot's forward drift during contact drops from 0.153 to 0.126 m per frame
  (18% better), i.e. it does not hold. Reason: at ts 1.39 the clip's foot is below the contact threshold for
  only ~2 frames (0.033 s), so the stance window is 0.13 m of body travel. There is nothing to lock.
- Geometric conclusion: the clips' contact duty (59% walk / 46% run) times the cycle at the speed needed gives a
  stance travel of 0.8-1.6 m against a 0.9 m leg reach, and the contact itself is short. These in-place clips
  cannot produce a planted foot at 4-7 m/s.
- Next: procedural leg gait (stance ramp + knee) driven by speed, clip kept for the upper body.

### Procedural legs + speeds, 2026-12-26
- Speeds: walk 2.2 (Walk clip), run 5.0 (Run clip), sprint 7.5 after 0.8 s of running while stamina > 8 (Run clip).
- Animation timeScale = speed / clip ground speed (walk 1.80, run 2.88), clip switches to Run above 3.0 m/s.
- Procedural legs (window.__procLegs): stance/swing curve driven by speed. Step S = clamp(v*0.34, .35, 1.15),
  cycle T = 2S/v, stance duty 0.5, hip swing th = asin(S/(2L)) with L = 0.88, knee bend on swing, ankle counter-rotation.
  Bone rest quaternions captured at load (window.__heroRest); the clip keeps driving spine and arms.
- Measured foot drift during contact (world X spread per stance window):
  run 5.0: 0.044 m and 0.046 m (was ~1.0 m) - planted.
  sprint 7.5: 0.048 / 0.050 m.
  walk 2.2: 0.369 / 0.093 m (left leg noisy; needs a look).
- The dark triangle in earlier test frames is a backdrop ConeGeometry (#18233a) that the test ground plane cut
  through; it is not the ground and not a gameplay bug. Hidden for the contact sheet.

### 2026-12-26 05:55 — arm swing: cause found, one step left
Measured, not eyeballed: elbow travel over 6 frames is 2 cm walking (needs ~12 cm) and the
upper arm's angle from vertical barely changes (walk 162.2-167.7 deg = 5.5 deg total).
Root cause: the shoulder rotation axis I used (`heroFlex['upperarm_l']`) is mostly along the
bone, so the swing becomes a twist instead of a forward/back swing.
Two changes made (in `game.js`, NOT committed yet):
- `armFix` (the A-pose correction, built in world axes) now only runs while standing
  (speed <= 0.05). Applied during a walk it rotates the shoulder about the wrong axis and
  throws the arm forward like a zombie.
- `armOverlay` and `armFix` exposed on `window.__dbg` so arm poses can be measured without
  the render loop.
Next: derive the shoulder axis from the upper-arm geometry (rotate about the body's
front-back axis) and re-measure until walk reaches 25-30 deg and run 45-55 deg.
Contact-sheet black cells were a capture race (render vs screenshot), not a game bug.

### 2026-12-26 11:22 — arm swing FIXED (measured + seen)
Cause: the shoulder hinge used `heroFlex['upperarm_l']`, an axis that lies mostly along the bone,
so the swing turned into a twist (elbow travel 2 cm, 5.5 deg of angle change).
Fix: the shoulder now rotates about the body's left-right axis, converted into the bone's rest
frame each frame (`swingAxis()` = (parentWorld x rest)^-1 applied to the hero's +X).
Measured elbow travel over a full cycle (24 x 1/60 s steps):
- walk 2.2: 12.6 cm
- run 5.0: 25.1 cm
- sprint 7.5: 25.0 cm, cycle ~0.3 s vs run ~0.55 s
Amplitudes: walk .34 rad, fast .60 rad; forearm bend walk .38, fast .95.
`armFix` (A-pose correction in world axes) stays limited to standing, speed <= 0.05.
Note: earlier contact sheets never ran `armOverlay` (the probe stubbed requestAnimationFrame),
so they showed the raw Walk clip arms, not the game. The sheet probe now calls it.

### 2026-12-26 11:27 — movement.js extracted (shared)
`movement.js` is now a plain ES module with the locomotion math and no scene code:
SPEEDS (walk 2.2 / run 5.0 / sprint 7.5), strideFor, cycleTimeFor, hipAngleFor,
advancePhase, legCurve, armCurve, stamina constants. `game.js` imports it and its
procLegs/armOverlay now call it.
Behaviour is unchanged, checked by re-running the arm sweep after the refactor:
walk 12.6 cm, run 25.1 cm, sprint 25.0 cm, identical to before the extraction.
`giza.js` does not use it yet; that is the next step (plus a player body in giza.html).

### 2026-12-26 11:31 — giza.js on the shared movement model
`giza.js` imports `movement.js`: walk 2.2 (was 1.6), Shift/run button holds run 5.0,
and after 0.8 s of holding it goes to sprint 7.5 while stamina lasts (drains 14/s, recovers 9/s).
Crouch stays at 0.55 x walk. Measured in the browser: sprint flag flips at runHeld > 0.8,
speed climbs 2.06 -> 6.93 m/s, stamina 100 -> 94. First-person for now; the visible body in
giza.html is still the next step.

### 2026-12-26 11:39 — skills system, first working slice
`skills.js` (new, pure logic, no scene code): six skills - تسلل، تسلق، رمي، فتح أقفال، اختفاء،
سبرنت - five levels each, cost 20/45/80/130 points, `train()`, `award()`, `effectsFor()` with one
effect per skill (sneak noise 1.0 -> 0.35, climb speed 0.7 -> 1.6, throw spread 0.22 -> 0.04 rad,
lock window 1.2 -> 3.4 s, vanish cooldown 45 -> 12 s, sprint cost 1.25 -> 0.6), plus save/load.
Checked in node: 120 points takes sneak to level 3 (spends 65), round trip through serialize works.
In the game: `T` opens the skills screen (reuses the existing panel), 20 points per discovery
(photo, key, note, map), progress saved to localStorage under `sada.skills`.
Verified in the browser: the panel renders all six skills with points and pips, and pressing
"تسلل +" took sneak 1 -> 2 and points 120 -> 100.
Not done yet: the effects are computed but nothing in gameplay reads them; the giza player body.

### 2026-12-26 11:44 — skill effects wired into gameplay
- sneak: `stealthFactor(spd)` now sets the radius the enemies notice you from
  (14 m and 16 m multiplied by it) and the footstep volume. Measured in the browser:
  walking with sneak L1 = 1.000, L3 = 0.675, L5 = 0.350; running stays 1.000; sprint 1.15.
- sprint: stamina drain is `2.4 * sprintCost / 1.25`, so level 1 is exactly the old rate.
  Measured cost 1.25 (L1) vs 0.60 (L5), drain ratio 0.48.
- climb, throw, lockpick, vanish: effects computed but nothing reads them yet - the game has
  no climb, no throw, no locks and no vanish ability. They stay until those systems exist.

### 2026-12-26 11:50 — skills screen shows what each level does
Each skill row now prints its live effect at the current level: sneak "68%" detection
distance, climb "x0.70", throw "22 cm per metre", lockpick "1.2 s", vanish "45 s",
sprint "x0.87 stamina". Verified in the browser after training sneak to 3 and sprint to 2.
Earning points also shows a short "+20 نقطة مهارة — اضغط T" line in game.

### 2026-12-26 12:18 — rig.js extracted (shared skeleton helpers)
`rig.js` now holds LOGICAL, normBone, boneIndex, pickBone, logicalBones, captureRest and
flexAxes (THREE passed in, so both pages use their own copy). game.js imports them; the local
copies are gone. Regression check after the move: arm sweep is still 12.6 / 25.1 / 25.0 cm.

### 2026-12-26 12:28 — visible player body in the Giza explorer (first pass)
`giza.js` now loads `assets/char/casual_walker_lod1.glb` (KTX2 + meshopt decoders from the same
CDN game.js uses), puts it on the plateau, and switches the camera to third person
(4.9 m behind, 2.35 m up, aimed at the chest, free look still on the mouse).
Scale is measured head-to-foot on the posed skeleton, not from the geometry box: a skinned mesh
renders from its skeleton, so the box was 4-5x off and the first two attempts put the camera
inside a giant pair of legs.
Legs are procedural from movement.js (same stance curve as Sada); arms use armCurve about the
body's left-right axis. The GLB ships Idle and Walk only, so running reuses Walk with a
faster timeScale while the legs stay procedural.
Known rough edge: the trailing arm folds up behind the back during the walk - the forearm bend
needs its own pass on this rig.

### 2026-12-26 12:42 — giza rig fixed: real knees, arms hanging
Two real bugs found and fixed:
1. `rig.js` LOGICAL did not know this rig's naming (thigh_L, calf_L, forearm_L), so
   logicalBones returned 11 of 19 bones, `flexAxes` came back empty, and the whole leg/arm
   overlay silently returned early. The legs in the first body pass were the clip's, not
   procedural. Patterns now cover thigh/calf/forearm/hand/toe with and without the L/R suffix.
2. The rig binds in an A-pose, so driving the shoulder from rest spread the arms out like a
   scarecrow. The arm overlay is now off for this rig (flag `window.__gizaArmOverlay`) and the
   clip's own arms are used; the legs stay procedural.
Measured after the fix (walk, body-local metres): shoulder x 0.18, elbow 0.22, hand 0.26
(hanging, not spread - it was 0.58 before), knee at 0.52 with the foot at 0.25.

### 2026-12-26 12:47 — open world, first content pass: named places on the plateau
12 named places placed at their real positions (metres from Khufu): جبانة الغرب, الوجه الشمالي
لخوفو, الوجه الشمالي لخفرع, منقرع, أبو الهول, معبد الوادي, حفر المراكب, هضبة المشاهدة الغربية,
مصاطب الجنوب, الجدار الشرقي, الطريق الصاعد لخفرع, المنحدر الشرقي.
Each is a low stone cairn with a small gilded cap, sitting on the terrain (no floating icons).
Nearest place is tracked in `window.__nearestPoint`; measured: standing at (120,-148) reports
حفر المراكب at 17 m, at (0,-120) reports الوجه الشمالي لخوفو at 50 m - both match the real
distances. The page's own #place label still owns the HUD text, so the two do not fight.
Known: the north side of the plateau is very dark at night - the player is barely lit there.
That is the next lighting fix before the world gets populated further.

### 2026-12-26 12:50 — the dark north side was the pyramid's own shadow
Checked before changing the scene lighting: at (0,-120) the ground is dark because the moon comes
from the west-south-west, so Khufu throws a long shadow to the north-east and the player was
standing inside it. That is correct, so the scene lights stay as they are.
The character alone gets a dim cool point light that rides with him (0x9fb4d8, 0.55, range 4.5 m,
at chest height, half a metre behind). He now reads inside the shadow; the monument faces keep
their own light because the lamp does not reach them.

### 2026-12-26 13:05 — open world: a marked trail from the start, and a lure at 150 m
The spawn was a featureless plain: you could see the pyramids but nothing told you which way to go.
Now a trail of small stone cairns runs from the start point to every named place, chained in order,
one cairn every 55 m with up to 9 m of sideways jitter so it does not read as a ruler line.
Counted in the live scene: 182 cairns. From the spawn the nearest are at 45, 47, 111, 115 and 171 m,
so the trail is in front of the player, not behind him.
A brazier (fire bowl on three legs) burns at 150 m from the spawn on the line toward Khufu,
measured at x -1052.5, z 193, with a small flickering flame so it is the one warm light in a cold
plain. It is a lure, not decoration: the next content pass hangs the first thread of the story on it.
Verified in a real frame: the player stands with his back to the camera, the brazier burning ahead
of him, the trail cairns on the ground, and two pyramids in the sky behind (Khafre labelled بدر,
Khufu at 729 m). Known: the near ground texture is stretched and soft up close - that is the next
ground pass, not this one.

### 2026-12-26 13:15 — real fire, clean ground, and the pyramid's corner reads
Three things the owner called out on the last frame, all fixed and checked in a fresh render.
**Fire.** The flame was a single cone: a flat yellow triangle. It is now four additive billboard
layers of the same soft teardrop (white-hot core, yellow, orange, fading to nothing), each with its
own scale, offset and flicker phase, plus 56 spark points that rise off it and die out above it.
The teardrop is torn at the top with punched holes so it never reads as a circle. The brazier's
point light pulses with the same noise. Measured in the render: the flame now has a white core, an
orange edge and a spark plume ~1 m above the bowl.
**Ground.** The plain was mapped with the coursed limestone tile at 33 m a repeat, and its bedding
lines read as a square grid across the whole plateau. The plain now uses a new ground tile (fine
grain, soft blotches, no straight lines at all) at 42 repeats, with the coarse grain bump over it,
so nothing repeats as a grid. Checked in a render: the grid is gone at 5 m and at 700 m.
**Pyramid.** Verified it was never a billboard: each pyramid is one merged mesh of 3300 vertices /
6144 triangles, four faces of a 24x32 grid with face normals at (0.8,0.6,0) (0,0.6,0.8)
(-0.8,0.6,0) (0,0.6,-0.8), which is a 53-degree slope, lit by the scene's own moon. What made it
look flat was the soft fill: at 700 m the two visible faces came out within a few percent of each
other. The moon's falloff is now baked into the geometry as a vertex tone (0.86 on the faces turned
away, up to 1.08 on the faces turned to the moon), so the corner between two faces reads as an edge
at any distance. The photographed face and its bump are untouched.

### 2026-12-26 13:17 — the flat dark slabs were the limestone outcrops
The dark sheets lying across the plain were the six "limestone shelf" outcrops near the western
viewpoint: each was one IcosahedronGeometry(1,1) stretched to 16-20 m wide and only 4-5 m tall and
flat-shaded, so its top was a single near-horizontal facet. A low moon lights a horizontal face at
0.46, so those tops came out as black plates. They are now IcosahedronGeometry(1,2) (four times the
facets, smooth normals), pulled in to 5.5-11 m wide and raised to 3-6 m tall, and lightened to
0xd4c6a8, so they read as rock knobs on the plain instead of sheets. The ground grain bump went from
0.06 to 0.10, so the sand holds up when the camera is a few metres off it.

### 2026-12-26 13:33 — the first thread of the story at the brazier
A folded page lies on a flat slab of limestone beside the brazier, weighted by a small stone, with
15 footprints walking away from the fire to the north-east. The page carries ink, not letters: a torn
sheet of aged paper with a burnt corner and five blocks of scrawl drawn as strokes, so nothing in the
scene depends on a font being installed. Within 7 m of the page the game shows one line of the
player's own voice for nine seconds:
"ورقة مطوية تحت حجر. الخط مش خطي… والمشعل منوّر من غير حد."
Checked in a render: the slab, the page, the fire and two pyramids are all in one frame with the line
on screen.
Bug found and fixed on the way: flat ground objects were placed with terrainH(), but the rendered
ground is an 8.3 m grid, so the height function and the visible surface differ by tens of centimetres
and the page sank into the ground. There is now a groundY() raycast against the real terrain mesh,
and the page, the slab and the footprints use it.

## Trail content pass (الدرب بقى مليان حاجات)
- `trailTowerGeo()`: برج حجر ٤ مداميك مشترك، كل الكيرنز على الدرب بقت بتستخدمه بدل الصناديق. `TRAIL_STEP = 30` → **344 كيرن** على الدرب كله.
- `buildTrailProps(pts)`: **115** علامة طريق (برج ×1.35 وكل تالت واحد عليه غطا مدهّب)، **260** شقفة فخار instanced، **86** مشعل منطفئ. متاح كـ `window.__trailProps`.
- سلسلة الدرب بقت `[START, {lure.x,lure.z}, ...POINTS]` فالطوب بيمشي ورا النار، و`buildLure()` بقى قبل `buildTrail()`.
- كيرنز الدرب والأماكن المسماة بقت بتقعد بـ `gridY()` (bilinear على شبكة التضاريس المرسومة 8.3م) بدل `terrainH()`.

## الخيط التاني من الحكاية (الوتد المكسور)
- `buildSecondThread()`: على نفس خط مشي الأثر الأول (56م شمال شرق المشعل) فيه **وتد خشب مكسور** مايل، عليه **ورقة تانية مشقوقة** (شكل ممزوق بلسان طويل، منحنية شوية، مضاءة بخفة عشان تبان في القمر، والخط باين عليها)، **قنديل فخار** واقع على جنبه، و**22 شقفة/خط سحب** في الرمل ممتد من الأثر لحد الوتد وما بعده (ريبون واحد بتكستر ناعم، مش مستطيلات).
- `story2Tick()`: سطر قرب < 6.5م، مرة واحدة: «ورقة تانية مشقوقة ومربوطة على وتد مكسور. والرمل فيه خط سحب… حد كان بيجرّ حاجة من هنا.»
- إصلاح: ورقة المشعل الأولى كانت فاضية جوة (الـ fill كان بيعمل 4 مسارات منفصلة فبتطلع إطار رفيع بس). بقت ورق حقيقي مليان وحبره باين.
- `window.__story2 = {stake:{x,z}, furrow:48}`.

## تصليح الورقة + سحب خط السحب
- **الورقة** (الخيط التاني): الحبر بقى كتابة حقيقية — كلمات قصيرة بأطوال مختلفة، مايلة شوية، بينها فراغات، والسطور قريبة من بعضها. شيلت الإطار الأسود: كان سببه إن الكانفس كان شفاف حوالين الورقة فالحدود كانت بتتقرأ غامقة، بقى مليان من الأول. الورقة بقت `MeshBasicMaterial` (من غير إضاءة) عشان مفيش وش يطلع غامق. الحواف ممزقة من الشكل نفسه مش مرسومة.
- **خط السحب في الرمل: اتشال.** اتجرب ٣ مرات: (١) ديكال مسطح، (٢) مجرى رفيع بظل، (٣) حواف رمل مرفوعة بجيو حقيقية بنفس تكستر الأرض. التلاتة طلعوا شريط غامق أو فاتح بيبان مرسوم، مش أرض متحركة. عشان يبان صح لازم التضاريس نفسها تتحفر (تفكيك شبكة الأرض)، مش طبقة فوقها.
- النتيجة: الوتد + الورقة المشقوقة + القنديل الواقع. سطر القرب بقى: «ورقة تانية مشقوقة ومربوطة على وتد مكسور. والقنديل واقع على الأرض… حد سابها ومشي.»

## الوتد والورقة (تصليح من ملاحظات الأب)
- الوتد: خشب بني بحبيبات حقيقية (`woodTex` أفتح، تدرّج حبيبات أدق)، ولونه بقى دافي مش أسود، والتخانة زادت (نصف قطر 0.072/0.092) عشان ياخد نور.
- الورقة: بقت لازقة في الوتد (مسافة 0.062 من المحور)، مايلة من وزنها (x -0.11، z 0.12)، وفي حبل رفيع (torus) بيلف الوتد فوق الورقة.
- قرار الأب: وقف إضافة تفاصيل في العالم، والتركيز على اللعب (مستويات، أعداء، هدف).

## الحراس (أول حاجة لعب)
- ٤ حراس برداء وقبعة، كل واحد بيمشي دورية بين نقطتين وبيقف يبص حواليه (مسح ±0.72 راديان).
- الفانوس هو نفسه نطاق النظر: مخروط نور على الأرض (12.5م، 60°) بلون دافي، وبيبقى أحمر لما الحارس يشك.
- الرؤية: اللاعب جوه المخروط على مسافة أقل من 12.5م (وبينما هو منحني المسافة تنزل لـ 6.9م) → الإنذار بيزيد 1.5/ثانية، ولو وصل ١ الحارس بيطارد بسرعة 2.7م/ث.
- لو وصلك: رسالة «مسكك حارس…» وترجع لنقطة آمنة عند المشعل. عدّاد `window.__guards = {alarm, caught, states}`.
- اتأكدت: alarm 0.08 → 0.68 → 0.92 → chase، ثم caught=1 واللاعب رجع للمشعل.

## الباب المقفول وساعة الليل
- باب جرانيت تحت الوجه الشمالي لخوفو عند (7, -116.6): عمودين + عتب + بلاطة بتقفل الفتحة + خاتم نحاس + شعلتين.
- الباب بيفتح بس لما اللاعب يكون لقي الورقتين (__story.seen و __story2.seen) ويقرب أقل من 7.5 م. لو الورق ناقص بيطلع: "الباب مقفول بحجر…".
- البلاطة بتطلع 3.35 م في 2.6 ثانية، وبيبان الفم الأسود تحتها.
- ساعة الليل: 900 ثانية (15 دقيقة) من أول ما تبدأ الليلة لحد الفجر، بتظهر في الهيدر "الفجر بعد m:ss" وبتتحول أحمر تحت دقيقتين.
- سطر الهدف: "هدف الليلة: الباب المقفول تحت الوجه الشمالي لخوفو".
- للمراجعة: window.__gate = {x,z,open,found,dist} و window.__night = {left, gateOpen}.

## المهارات مربوطة بالحراس
- طوبة (زرار T): بتترمي 12 متر قدام اللاعب بقوس، ولما تقع أي حارس جوه 24 متر بيتحول من دورية لـ"راح يشوف الصوت" ويمشي ناحية مكان الوقعة، وبعد شوية يرجع دوره. الحراس في وضع الشك مش بيشوفوا اللاعب.
- الاختفاء: لو اللاعب انخفض (C) ووقف ساكن، مسافة رؤية الحارس بتنزل من 12.5 لـ6.9 متر، والمطاردة بتنكسر وبيطلع "اختفت في الضلمة".
- سطر المساعدة تحت بقى فيه T رمية.
- للمراجعة: window.__decoy = {on, x, z, vanish, crouch, spd} و window.__giza.decoyTick / throwDecoy.

## الحراس بقوا ناس
- الحراس مش مخروط: جلابية (LatheGeometry بانحناءة كتف ووسط)، صدرية غامقة، حزام، طرحة ملفوفة (٣ لفّات + قمة)، رقبة وراس وجلد، دراعين بأكمام وإيد، وفانوس في الإيد بينور الجلابية والأرض.
- الحراس بيمشوا بدورة دراع ورفعة جسم خفيفة، والخطوة أسرع في المطاردة.
- إضاءة: فانوس دافي ٢.٦ + ضوء تعبئة بارد خفيف على الجسم عشان الجلابية تبان في الليل.
- اتصلح عيب قديم: فتحات الهرم (باب خوفو الأصلي والفتحة اللي تحته) كانت بارزة ١.٥ متر عن الوش وبتبان مستطيلات سودة طايرة في الهوا؛ بقت غاطسة جوّا الوش زي الفتحة الحقيقية.
- moon.shadow.normalBias من ٢.٤ لـ٠.٧ (الظل كان بيتفصل عن صاحبه).
- للمراجعة: window.__giza.guards = مصفوفة الحراس (فيهم armL/armR/robe).

## حلقة اللعب: كسب وخسارة
- شاشة نهاية واحدة بثلاث حالات (endNight في giza.js): 
  - كسب: الباب فتح واللاعب دخل جوه (أقل من ١.٩ متر من الباب) → "دخلت".
  - خسارة بالفجر: ساعة الليل وصلت صفر → "طلع الفجر".
  - خسارة بالحارس: الحارس وصلك في المطاردة → "مسكك حارس" (قبل كده كان بيرجعك للمشعل).
- شاشة النهاية فيها سطر شرح وزرار "الليلة من الأول" بيعمل reload.
- للمراجعة: window.__end = {kind} و window.__giza.endNight / setNight(v) / gateTick / clockTick.

## الصوت
- كله متولّد في الكود، مفيش ملفات صوت: 
  - ريح: ضوضاء مفلترة (lowpass ٣٨٠) بتموج بطيء ٠.٠٧ هرتز، صوت خفيف تحت كل حاجة.
  - خطوات: نبضة ضوضاء على ٥٢٠ هرتز للرمل (مع طبقة رمل خفيفة ٢٤٠٠)، و١٤٠٠ هرتز للحجر. بتشتغل من دورة المشي نفسها.
  - إنذار الحارس: نغمة منخفضة ١١٨ هرتز + ضوضاء، بتشتغل لحظة ما الحارس يدخل مطاردة.
  - الفجر: جرس هادي (١٩٦ هرتز مع أوكتاف وخامس)، والكسب: جرس أعلى.
- الصوت بيبدأ بعد أول لمسة أو زرار (شرط المتصفحات).
- للمراجعة: window.__giza.audio / initAudio / stepSound / guardAlert / dawnSound / winSound.

## ضبط الكاميرا والحركة
- الكاميرا بقت تتبع بسلاسة (ليرب) بدل ما تكون مربوطة بالجسم: CAM.pos / CAM.look.
- الكاميرا ما بتنزلش تحت الرمل (حد أدنى gridY/groundY + ٠.٥٥) وما بتدخلش جوّا الهرم: لو مكانها بقى جوّا هرم، بتتقرّب من اللاعب (٥٥٪ من المسافة) وبتعلى شوية.
- لو الكاميرا بقت أقرب من ٢.٣ متر من الجسم، الجسم بيتخفي، عشان ما نشوفش ضهر اللاعب مالي الشاشة.
- زاوية الكاميرا بقت أقرب للأفق: ارتفاع ٢.٠٥ متر بدل ٢.٣٥، والنظر على ١.٣٥ متر (كانت بتنظر تحت جامد والأفق بيطلع فوق).
- زرار شاشة البداية بقى «تدريب: ابدأ قرب الباب» عشان يبان إن ده تدريب مش اللعبة الكاملة.
- ضوء تاني (fill) ورا الحارس عشان ضهره ما يبقاش أسود.
- للمراجعة: window.__giza.camera / CAM / setPose.

## ملاحظة إضاءة (للخطوة الجاية)
- جرّبت أنزّل القمر من ٢٧° لـ١٨° عشان الظل يطول، وجرّبت كمان مربع ظل ضيق بيتحرك مع اللاعب. النتيجة: مفيش ظل بيتعمل على الرمل خالص.
- تصحيح: أرض الصحرا MeshStandardMaterial عادي وبتستقبل ظل فعلًا. اللي كان بيحصل إن مربع ظل القمر (±٢٦٠ متر حوالين نقطة ثابتة) مش بيغطي اللاعب لما يبعد، فلما قرّبت المربع وخلّيته يتحرك مع اللاعب، الظل ظهر بس لسه طري (١٤ سم للبكسل).
- عشان الظل يبقى حاد لازم مربع صغير أوي حوالين اللاعب، وده بيضيّع ظل الهرم على الرمل. فالقرار: نسيب المربع الواسع زي ما هو (المشهد المنشور سليم) والظل الطري مقبول للعبة ليل.
- اللي اتحسن فعلًا في الإضاءة: فانوس الحارس بقى بيعمل بقعة نور دافية على الرمل (شدته من ٢.٨ لـ٧ ومسافته من ١٤ لـ٢٠)، وبقى يضوّي الجلابية من تحت، فالحارس بيبان حيّ مش خشبة سودة.

## تصحيح إضاءة الفانوس (ملاحظة علي)
- الفانوس نفسه اترفع من ٠.٨٠ لـ٠.٥٨ تحت الكتف واتزح ١٠ سم للبرا، والنور بقى مصدره عند الفانوس مش عند الرجل.
- شدة النور من ٧ لـ٣، المسافة ١٦ متر، واللون 0xffcf8f (أصفر دافي مش برتقالي محروق).
- اتضافت هالة خفيفة (sprite) حوالين الفانوس عشان يبان مصدر النور.
- النتيجة: بقعة دافية متزحزحة ناحية إيد الفانوس، والجلابية بتاخد نور خفيف من الناحية دي بس.

## ضبط الحركة
- التسارع بقى أهدى (٦٣٪ من السرعة في ٠.٣ ثانية) والوقفة أثقل (٠.٦ ثانية) بدل ما كان فوري.
- القرفصاء بقت ناعمة: player.crouchT بينزل من ٠ ل١ بسلاسة، والسرعة وزاوية الكاميرا بيمشوا معاه.
- لفة الكاميرا بقت بتتجمّع في pendingYaw وتتنفّذ بحد أقصى ٩ راديان/ثانية، فمفيش لف دوامة لو حرّكت الماوس بسرعة.
- **ناقص**: الجسم نفسه مش بينزل في القرفصاء (مفيش pose). لازم الجسم يوطّي والرجل تتني، وإلا اللاعب بيبان واقف وهو مقرفص.

## تصوير الفيديو (طريقة مجرّبة)
- المتصفح الهيدلس بيرسم ~١ فريم/ثانية واللعبة بتتقدم ٠.٠٥ ثانية لكل فريم، يعني ١٠ ثواني لعب = ٢٠٠ فريم = أكتر من ٢٠ دقيقة.
- الحل: `pkill -9 -x chrome` الأول (كروم zombies بتاكل المعالج وتخلي الرسم أبطأ ٥ مرات)، صوّر على ٤٨٠×٢٧٠، وبعدها ffmpeg -framerate 20.

## القرفصاء: وضع الجسم
- الجسم كله بينزل (٠.٢٤ متر واقف، ٠.٣٤ وهو بيتحرك)، الرُكب تتني، والصدر يميل ٠.٢٦ راديان.
- الزوايا بتقل أثناء الحركة عشان ما تتطبقش فوق زاوية المشي وتطبق الرجل في صدره (حصلت أول مرة واتصلحت).
- البونز: thigh/calf/foot + chest، والمحور من BODY.flex ومحور الجسم الأيمن.

## الفيديو: النتيجة
- ٢٠٠ فريم على ٤٨٠×٢٧٠ = ١٠ ثواني لعب حقيقية (كل فريم ٠.٠٥ ثانية)، اتقفلوا على 20fps → ١٠ ثواني فيديو.
- الوقت الحقيقي للتصوير: ~٥ ثواني للفريم الواحد، يعني ١٦ دقيقة للفيديو كله. لازم pkill -9 -x chrome قبلها وإلا بيبقى أبطأ ٥ مرات.

## تفاصيل الأرض وظل اللاعب (ملاحظة علي: العالم فاضي ومسطح)
- الأرض كان ليها تكستشر واحد مكرر ٤٢ مرة على ٣٠٠٠ متر = ٧١ متر للتايل، عشان كده كانت بلان أملس تحت رجل اللاعب.
- اتضاف detail map جديد (حصى وحبيبات) على groundDetailTex، بيتسامبل بإحداثيات العالم على مقياسين (٣٥ سم و٣.٥ متر) جوه onBeforeCompile، وبيختفي مع المسافة عشان ما يعملش noise في البعيد.
- roughness الأرض من ١ ل٠.٨٨ عشان اللمعة الخفيفة تحت القمر.
- مربع ظل القمر بقى ±١١٠ متر وبيتحرك مع اللاعب كل فريم، فالظل بيبان في أي مكان على الهضبة (قبل كده كان ثابت حوالين الأصل واللاعب بره المربع = مفيش ظل خالص).
- الضباب من 0.00040 ل0.00052.
- اتضافت تموجات رمل متوسطة (fbm على ٠.٠٠٦، سعة ٣.٤ متر) عشان خط الأفق ما يبقاش مستقيم.

## تفاصيل قريبة أكتر + تنويع في المسافة (ملاحظة علي: حصى وأحجار وأرض مش مستوية)
- تموجات كبيرة اتزودت لسعة ٤.٦ متر، واتضافت نتوءات صغيرة (٣٠ متر، ١.١ متر سعة) فالأرض تحت رجل اللاعب بقت مش مستوية.
- الأحجار المتـscatter بقت بتتحط على gridY (الأرض المرسومة) بدل terrainH، فما بقتش تطفو أو تغرق.
- اتضاف مسار أقدام (46 أثر، شكل بيضة مظلمة على الرمل) من الباب للبرا، ملتصق بالأرض ومتظبط الدوران مع اتجاه المسار.
- حصى صغير فعلي (950 حجر ٥-٢٥ سم) حوالين اللاعب وعلى مسار الباب، بيتحط على gridY وبيتحرك ظله.
- الأحجار الكبيرة اتلمّت بره منطقة المشي (تحت ٨٥ متر من وش الهرم تبقى حصى صغير بس)، والألواح الصخرية (bedrock) اتزقت لبره ١٦٥ متر فما بقتش تبان كألواح تحت رجله.
- ظل اللاعب: القمر اترفع (y 0.46 → 0.74) فبقى ظل قصير مش شريط طويل، وخريطة الظل اتضيقت (±48 م) فالجسم بيبان، واتزود ظل تلامس ناعم تحت الرجلين، والفيل (ambient/hemi) اتزود شوية فما بقاش أسود.
- الحصى: العدد نزل من 950 لـ 420، لونه فاتح، والمسافة اتلمّت حوالين اللاعب، وتكستشر التفاصيل القريب ما بقاش يبان في المسافة (كان بيبان نقط سودة).
- عراقيب صخرية في المسافة (140 حجر ١.٦-٦.٢ م على حلقات ٢٣٥-٥٩٥ م من الهرم)، والأحجار البعيدة نزلت من 1500 لـ 820 وفتحت لونها.
- تنويع المسافة: كدس رمل بعرض ٨٠-١٠٠ متر (٣.٨ م) + تموج ١٦٠ متر (٤.٢ م)، فالمسافة المتوسطة بقت متموجة مش بلان.
- العراقيب بقت حِلَل ممدودة (٢٢ حلة × ٧ حجر، ٣٥ متر طول، ١.٥-٦ م ارتفاع) مدفونة ٧٥٪، بدل حجر مبعوت.
- الألواح الصخرية (bedrock) اتدفنت أكتر (بس حرف واطي بيبان) فما بقتش تبان كألواح مسطحة جنب اللاعب.
## حلقة اللعب: اتأكدت من الأول للآخر
- اختبرت المسار الكامل في المتصفح: ورقة ١ ← ورقة ٢ ← الباب يفتح ← «دخلت» (فوز). اتأكدت كمان من «مسكك حارس» و«طلع الفجر». مفيش أخطاء في الصفحة.
- خط الهدف (#obj) بقى حيّ: بيقول للاعب هو فين من المهمة (ضو المشعل ← ورقة ١ من ٢ ← الورقة التانية عند الوتد ← الباب فتح ادخل).
- اتضاف زرار «رمية» على الموبايل (كان رمي الطوبة على الكيبورد بس)، فالحارس ينشغل بالطوبة من الموبايل كمان.

## APK v139 (14.5)
- الملف: apk/SadaAlRimal-v139.apk — نفس التوقيع (com.sada.game، versionCode 139)، فبيتحدّث فوق اللي عنده.
- الـAPK بقى بيفتح giza.html (كان index.html القديم)، وجواه giza.js نفسه اللي على الموقع.
- بناء بدون gradle: rsync assets ← aapt2 compile/link -A assets ← javac -cp android.jar --release 8 ← d8 ← zip classes.dex ← zipalign ← apksigner (keystore ~/android/sada.jks).
- **مهم للـAPK**: giza.js كان بيستورد KTX2Loader وMeshoptDecoder من CDN. الـAPK مالوش صلاحية إنترنت، فالاستيراد كان هيفشل والشاشة تبقى سودة.
  اتصلح: MeshoptDecoder بقى محلي في lib/meshopt_decoder.module.js (الملف فيه الـwasm جواه)، وKTX2Loader اتشال (مفيش تكستشرات KTX2 في الموديل).
  اتأكدت: الصفحة مابتعملش ولا طلب خارجي، ومفيش أخطاء، والمشهد بيرسم.

## واجهة الموبايل (كانت زراير اليمين متغطية)
- خط الهدف كان واقع فوق زرار «جري» على شاشة ٧٨٠×٣٦٠، فاللاعب ما يقدرش يجري.
- اتصلح: على اللمس خط الهدف نزل تحت في النص، والزراير بقت شبكة عمودين ٤٦ بكسل على الشاشات القصيرة، والستيك صغر، وسطر المساعدة بقى «اسحب على الشمال تمشي…» بدل أزرار الكيبورد.
- اتأكدت بفريم من مقاس تليفون: مفيش زرار متغطي.
- زرار «تدريب: ابدأ قرب الباب» كان طريق مسدود: اللاعب بيبدأ جنب الباب من غير الورقتين، فالباب بيفضل مقفول والورقتين على بعد ١.٢ كيلو. دلوقتي التدريب بيدّيه الورقتين من الأول، والباب بيفتح ويدخل (اتأكدت: فتح ← «دخلت»).

## حفظ الليلة (متابعة)
- اللعبة بتحفظ كل ٥ ثواني (وكمان لما التطبيق يتصغّر): المكان، اتجاه النظر، الوقت الفاضل، والورق اللي اتلقى.
- زرار «متابعة» في شاشة البداية بيظهر بس لو فيه حفظ، وبيرجّعك لنفس المكان ونفس الساعة.
- لما الليلة تخلص (فوز/فجر/مسك) الحفظ بيتمسح.
- اتأكدت: حفظ ← استرجاع بيرجّع المكان (١٠٦٠، ١٩٦) والساعة (٦١٢ ثانية) وورقة ١، وخط الهدف بيتحدّث صح.
- خط الهدف بقى فيه المسافة للهدف اللي بعده: «في ضوء مشعل بعيد — ١٤٩ م» ← «الورقة التانية عند وتد مكسور — ٥٧ م» ← «الباب تحت وش خوفو — ١٠٥٠ م». اتأكدت من التلاتة في المتصفح.
- الصوت كان بيتفتح من زرار «ابدأ الاستكشاف» بس، فأي لاعب يدخل من «تدريب» أو «متابعة» كانت اللعبة عنده صامتة (ولا إنذار حارس ولا نغمة فوز). دلوقتي التلات مداخل بتفتح الصوت، وأول لمسة أو زرار كمان. اتأكدت: من زرار التدريب الـAudioContext بقى running.
- شاشة البداية: السطر التحتي بقى يشرح الليلة نفسها («ليلة واحدة قبل الفجر · دور على الورق اللي بيفتح باب خوفو، وخلّي بالك من الحراس») بدل وصف المساحة.
- شاشة النهاية: كل نهاية فيها درس صغير — الفجر: «اجري في المسافات الطويلة»، المسك: «ارمي طوبة بعيد وهو هيروح ناحيتها وتسيب المكان»، والواجهة بتختفي عشان الشاشة تبقى نضيفة. اتفحصت على مقاس تليفون.

## إيقاف (٢٧ ديسمبر)
- علي قال «سيبك من الألعاب حاليا». اتوقف أي تطوير جديد. آخر حالة محفوظة ومرفوعة: v145.
- الريبو نضيف (مفيش تغييرات غير مرفوعة)، والسيرفر وكروم اتقفلوا، والـwake الدوري اتمسح.
- اللي جاهز لو رجع: حلقة اللعب كاملة (ورقتين ← الباب ← فوز، ومسك، وفجر)، حفظ الليلة، خط هدف بمسافات، صوت من كل مدخل، واجهة موبايل، وAPK v145.

## v152 (Dec 28, 15:40)
- Living room: wooden table + painted chair next to the sofa and rug (house frame inspected, good).
- Chapter 9 «بئر الأرواح» was built but its geometry never renders at x 420-500: the chapter builds without errors and the objective/sky/lighting all switch, yet the player stands on desert sand with no stone floor under him and no columns in sight. Camera parking is confirmed correct (cam behind player), so the fault is in the geometry itself (built elsewhere or removed after build).
- Chapter 9 therefore pulled OUT of the build: code moved to `ch9-pending.js` (not loaded), 9 removed from STORY_CH, from the objective text and from the __game API. Chapter 8's altar thing goes back to showFinale(). Smoke test: game starts, no page errors.
- To restore: fix geometry placement in ch9-pending.js, merge it back into game.js, re-add `9: 9` to STORY_CH and the ch9 objective branch, and point the altar thing at startChapter9().
- APK v152 built, pushed, raw link verified 200 + md5 match. Live deployed.

## v153 (Dec 28, 15:49)
- Chapter 9 «بئر الأرواح» is back in the build and works. Root cause found: the per-chapter movement clamp (CXMIN/CXMAX in the movement tick) defaulted to -100..100 for any chapter not listed, so the player placed at x=423 was yanked to x=100 on the first frame. The well geometry was built and visible the whole time, 320 m away from where the player actually stood.
- Fix: added `S.ch === 9 ? 408` / `? 508` to the clamp. Well floor now uses the stone wall texture instead of the wooden house floor. Objective text for ch 9 restored, `9: 9` back in STORY_CH, and chapter 8's altar thing now calls startChapter9() instead of showFinale().
- Frames inspected: corridor with stone walls, torches, well ahead and the dawn light beam; chamber ring of columns visible.
- Known gap: the round chamber has no ceiling, so the sky shows as a pale patch over it. Next job.

## v154 work in progress (Dec 28, 15:51) - NOT shipped, live is v153
- Added a rock roof + ribs over the well chamber and `curAct=null; playAct('Idle',0)` after the chapter-9 jump.
- Roof helps at the top but the chamber is still open at the sides, so the pale sky shows as a bright band between the roof edge and the rim wall. Needs side walls / a taller rim, not just a roof.
- The hero still holds the bind pose in chapter 9 (arms out, feet slightly above the slab) even with playAct('Idle',0) called. The idle action is probably not loaded at that moment or the mixer is not being driven for this chapter. Investigate `acts.Idle`, the mixer update path and the retargeted natural idle.

## v154 (Dec 28, 16:03) - shipped
- Chapter 9 chamber is sealed: rock roofs over the corridor (y 6.95) and the chamber (y 13.6), plus a dark cave shell (cylinder r=28, BackSide) behind the columns, so the open sky no longer shows as a pale band.
- The dawn light shaft was outside the shell at x=489 and invisible; widening the shell to r=28 and the roof to 72 brings it inside. It is visible from the corridor now.
- The "statue" pose was a capture artefact, not a bug: `armOverlay` and the foot-settle in `crawlOverlay` converge a slice per frame, and headless swiftshader renders ~1 fps, so a 4 s wait only gave a handful of correction frames. At 30 s of wall time the arms hang and the feet sit on the floor (heroVisualRoot.y settles at -0.04). Added `curAct=null; playAct('Idle',0)` on chapter-9 entry for a clean start.
- Still open: a real device performance check, and whether the chamber lighting is too dark.

## v155 (Dec 28, 16:13) - shipped
- Chapter 10 «الفجر» added: the well's light shaft now leads out onto open sand at sunrise instead of straight to the ending panel. Ring of 14 standing stones with a gap on the west side for the entrance, a stele at x 563.4, a flat slab, worn path stones in from the well mouth, obelisk, fallen column, standing column and an acacia. Dawn lighting: warm fog, sun colour 0xffb877 at intensity 1.15 from a low east position, sky night-factor .06, sand recoloured 0xd2a672, moon light off.
- The three endings are chosen at the stele in chapter 10 (`thing(CX, 'واجه الظل')` -> showFinale). Chapter 9's exit now calls startChapter10().
- Movement clamps extended for chapter 10 (512..606); STORY_CH has 10; objective text added; `startChapter10` exported for testing.
- If chapter 10 is entered without chapter 8 having built the real Shadow, a cloaked stand-in figure with red eyes is placed at the stele so the meeting is never an empty spot.
- Note: `node --check game.js` does NOT validate this file (it is an ES module). Copy it to a .mjs first; two syntax breaks slipped past the plain check today.
- Still to polish in chapter 10: the Shadow itself is hard to make out at the stele from the entrance, the fallen column reads oversized like a barrel, and the path stones look like floating tiles.

## v156 (Dec 28, 16:18) - shipped
- Chapter 10 grounded: the slab, the ring stones, the path stones and every prop are sunk about 0.12 into the sand so nothing floats. Slab is flush (y .04).
- Removed the fallen-doric-column prop (it scaled into a barrel shape at any useful height). Two tall weathered columns now lean at different angles instead (size 7.6 and 6.4, rz .07 / -.09).
- Stele enlarged to 4.6 x 6.4 x 1.2 so it dominates the ring; the Shadow stands just in front of it at x = CX + 1.6.
- Verified frame: player at the stele, slab flush with the sand, leaning columns reading as columns, Shadow visible as a dark figure.

## v157-v159 (Dec 28, 23:30-23:40)
- v157: the three endings play an in-world beat before the card (Shadow dissolving / gold crown light / flames around the stele), then the ending card with recap and the 1-of-3 counter. "جرّب نهاية تانية" returns you to the stele in chapter 10 and restores the Shadow.
- v158: the well rim was a closed 360-degree ring, so the player could enter the corridor but never reach the chamber or the light shaft. West and east doorways opened.
- v159: chapters 9 and 10 added to the pause-menu chapter list with CH_PRIOR flags (shadowDown included); saves made in 9/10 now resume into the right chapter; the resume jump waits 5600 ms so the world's own load pass does not put the player back at the house; resume labels use Arabic numerals.
- Verified: save in chapter 9 -> reload -> resume lands the player at x 423 inside the well with the approach geometry present.
- Verified trigger reachability (interaction radius is 1.9 m): ch7 door at x 316.8 (clamp allows to 322), ch8 altar at 388.5, ch9 exit at 488 (clamp to 508), ch10 stele at 560 (clamp to 606).
- There is no chapter 11: chapter 10 ends the game and the three endings are chosen there.

## v160 (Dec 28, 23:45)
- Shadow-pass trim: `pruneShadowCasters()` turns off castShadow for meshes whose scaled bounding radius is under 0.35 m, called after each chapter build. Chapter 10 shadow casters went from 1848 to 1295 (about 30% less work in the depth pass) with no visible change in the inspected frame.
- Measured mesh counts for reference: ch1 2208, ch7 2368, ch9 2698, ch10 2749 (19 instanced meshes). renderer.info calls/triangles read as 1 because the read lands between frames, so mesh and caster counts are the usable numbers here.
- Fight check: the Shadow boss takes damage through `hitEnemy` (hp 12 -> 10 after a few swings in the harness) and `onShadowDown` fires at hp<=0; setting hp=0 directly does nothing, which is expected because death is handled in `hitEnemy`, not in the tick.

## v161 (Dec 28, 23:50) - current live
- Chapter 10 fog thinned from .0075 to .0042 so the horizon keeps some contrast at dawn. Frame re-inspected, the scene reads cleaner without changing anything else.
- Tried three distant pyramids on the horizon for the Egypt payoff. They came out as pale cardboard in the haze at every colour I tried, so they were pulled back out. If this is wanted later, they need to be closer (under ~150 m) with less fog, or baked as a painted skybox band.
- Morning package for Ali is scheduled: wake at 08:00 (Dec 29) sends the parent the live link, the APK link for the then-current version, and inspected frames for chapter 9, chapter 10 and an ending card, plus a plain-language list of what changed since v156.

## Dec 29 morning
- Morning package sent to the parent: live link, APK v161 (raw link downloaded and md5-matched), and four inspected frames (chapter 9 corridor, chapter 9 chamber, chapter 10 stele, fire ending card). Live game.js md5 matched the repo file byte for byte.
- Chapter sweep with no page errors: ch7 -> ch=7 px 244, ch8 -> ch=8 px 338, ch9 -> ch=9 px 423, ch10 -> ch=10 px 524. Mesh counts 2358 / 2592 / 2839 / 2930.
- Tried adding a stone well mouth behind the chapter-10 spawn (the hole the player just climbed out of). At rim height it read as a pile of blocks and the dark opening was never visible from a walking camera, so it was reverted. If wanted later it needs a real open shaft below ground level, not a rim on flat sand.
