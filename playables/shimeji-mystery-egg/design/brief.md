# Shimeji — Mystery Egg: Hatch or Fail (three.js) — brief

- **App:** Shimeji (`com.androidapp.mooshi.ah_shimeji.my_screen_pet`), Android.
- **Format:** real-time 3D playable, portrait 9:16 first, usable in landscape. three.js r187 only.
- **Spec source:** the user's master prompt (66 sections) plus 5 illustration references the user
  sent after the first M1 review ("illustration only"): opening, hammer hatch, axe slime, bomb,
  rare reveal. They set the look: vivid blue sky through a blurred arch, glossy purple marble
  floor with reflections, marbled swirl egg, chunky stone pedestal with a draped purple banner,
  Fredoka-style headline with gold gradient.
- **Characters (M5):** chosen by the user from the app's own catalog (CDN `ShimejiData/v2`):
  - Common: **Brown Tabby Cat** (id 376), tool: hammer
  - Rare: **Husky** (id 380), tool: magic wand
  - Secret: **Penguin Noel** (id 540), tool: feather

  They replace the prompt's invented Mochi / Luna / Pip, so the ad shows characters the app has.
  Thumbnails: `tmp-catalog/thumbs/`.

## Featured catalog variants

Six Google Ads creatives reuse Mystery Egg's opening, gestures, and replay flow. A fixed roster
of 18 distinct catalog IDs assigns three characters to each creative: one each for hammer, wand,
and feather. It mixes six anime characters, four cats and dogs, and eight holiday characters.
The idle glove points to one fixed winning tool per creative.
The variants showcase the app's real sprite animations,
not a claim that the installed app contains the egg minigame or gives away premium pets.

`tools/pet-variants.json` records each catalog ID, label, and tool. Prepare the sprite assets with
`python tools/prep_pet_variants.py` using authorized catalog ZIPs cached in `tmp-catalog/zips/`.
`npm run build:pets` creates preview HTML and Google ZIPs under `dist/pets/`. No catalog request
or credential is used by the playable. Run `node qa/pet-variants.mjs` to verify the revealed sprite,
tool hint, and CTA against the Google container fake.

## Milestones

| M | Deliverable for acceptance | Status |
| - | -------------------------- | ------ |
| M1 | Egg + Pedestal + Environment + Lighting | accepted |
| M2 | 6 tool models | accepted |
| M3 | Materials + shaders + UI (Fredoka, OFL) | accepted |
| M4 | 6 gameplay branches, state machine, Node sim + bots (+ real shell fracture, pulled from M6) | accepted |
| M5 | Characters: the app's real Shimeji sprites + ported PetStateMachine (3D sculpts dropped) | accepted |
| M6 | Animation + physics + VFX (fracture, slime, smoke, frost, confetti) | done, awaiting review |
| M7 | Success / first fail / second fail / replay / CTA | done; post-install mystery screen added |
| M8 | Adapter, optimization, export, QA, reports | network packages + local QA done; mobile profiling in progress |

## M1 decisions (second pass, after the references)

- **Why the first pass looked fake:** flat even lavender everywhere, no depth separation, a matte
  floor, and a decal-like egg pattern. Fixed by the items below.
- **Background depth of field:** the arch, columns, vines, clouds, sky and far floor render on
  `LAYER_BG` into a buffer at 1/3 resolution, blurred twice (separable Gaussian), and become the
  scene background. The sharp foreground (egg, pedestal, near floor, near sparkles) renders over
  it. Low tier skips it.
- **Glossy floor reflection:** mirrored clones of the pedestal and egg (shared geometry and
  materials, transforms synced each frame) render in the blurred background pass, so the
  reflection comes out soft for free. The near floor is a translucent marble-tile slab over it.
- **Egg marble** is baked once at boot into a 1024² texture by rendering the egg in UV space with
  3D noise evaluated at each surface point: winding swirl bands bent by low-frequency noise, no
  seam and no pole stretching, zero per-frame cost. A fresnel rim term in the shell shader gives
  the pink-lavender glow at grazing angles (and is the hook for crack glow in M6).
- **Pedestal:** cool grey-lavender beveled blocks with per-block tint, gold plinth with warm lights,
  a recessed nest, and the banner as a cloth grid that lies on the top, rolls over the rounded
  edge and hangs with folds; gold border and hem via a metalness map.
- **Bloom:** HDR threshold 3.6 above every lit surface, so only the ring core, sparkle cores and
  star glow; widest mips weighted down so the ring cannot haze the frame. `window.__hdr(t)`
  dumps the linear luminance mask for checking.
- **Grade pass:** light saturation and a purple vignette after tone mapping.
- **Headline:** Fredoka Bold (OFL, from the scenario-playable-ads skill, inlined as woff2),
  white and gold-gradient faces over a thick purple outline and extrusion.
- **Camera:** solved per aspect ratio (pedestal 84% of the width in portrait, egg center at 45%
  from the top), elevation 6.5° so the sky shows through the arch.
- **Pedestal diameter 3.32** (prompt: 3.5–4.0) so the egg reaches ~45% of the screen width.
- **Build:** esbuild (pinned 0.27.0) into one HTML, as in the other playables here.

## M2 decisions

- **All six tools are procedural three.js geometry** (`src/world/Tools.ts`): lathes for handles
  and barrels, beveled extrusions for stars, blade, skull, wings and ribbon tails, tubes for the
  cord wrap and fuse, a parametric grid for the feather vane, a rounded box for the ice.
  Shared materials (`src/world/Materials.ts`): one instance each across all tools.
- **Pivots:** hammer, axe, wand and feather pivot at the handle grip (natural swing); bomb and ice
  at their center (drag). +Y runs up the handle, the decorated side faces +Z. Each tool exposes
  `contact` (the point that touches the egg) for M4/M6.
- **Living details:** the bomb's star spark flickers and spins with a glow sprite, the wand's
  wings flutter and its star glows, the ice glints, the feather sways.
- **Ice:** real transmission (`MeshPhysicalMaterial`, IOR 1.31) on the high tier, a translucent
  fresnel fallback otherwise; frosted inner core and instanced bubbles in both.
- **Inventory icons** are rendered at boot from the same models (`IconRenderer.ts`): drawn into a
  corner of the main canvas and copied out, so no second WebGL context and the same tone mapping.
  The tray then costs zero draw calls.
- **Showcase for review:** `?view=tools` shows all six turning above the pedestal.

| Tool | Triangles | Draws | Prompt suggestion |
| ---- | --------: | ----: | ----------------- |
| Hammer | 6,168 | 8 | 800-1,800 |
| Axe | 4,104 | 6 | 800-1,800 |
| Bomb | 3,708 | 5 | 500-1,200 |
| Magic wand | 5,068 | 10 | 1,000-2,000 |
| Feather | 1,744 | 3 | 500-1,200 |
| Ice cube | 4,384 | 4 | 300-800 |

Above the prompt's per-tool suggestions, kept on purpose: the beveled edges are what make them
read as premium toys, and only one tool is live in the scene at a time (4-6k on top of the
scene). Can be cut further in M8 if a device test asks for it.

## M3 decisions

- **Shell state shader** (`Egg.ts`, injected into the physical material, object space so it
  sticks through wobble and squash):
  - *Cracks:* Voronoi edges of 14 seeds on the shell (`egg.crackSeeds`, the same seeds M6 cuts the
    fragments from, so the glow follows the real fracture lines), jagged by noise, revealed
    outward from the impact point. Gold HDR core with a dark-brown border.
    `egg.setCrack(0..1, origin)`.
  - *Frost:* a noisy front spreading from the contact point, icy blue with crystal ridges, glints
    and a bright leading edge. `egg.setFrost(0..1, origin)`.
  - *Scorch:* patchy charcoal blotches with ember fringes, pattern still visible between them.
    `egg.setScorch(0..1)`.
  - Each block is behind a uniform branch: zero cost while the state is off.
- **UI kit** (`src/ui/Hud.ts`, `styles.css`, `ui/controls.css`), pure presentation for M4/M7:
  instruction bubble (cream pill, gold rim, tail, spark dashes, emphasized words), an original
  SVG glove with six gestures (point, tap, swipe down, swipe across, drag, hold, with ripple),
  hold progress bar, success
  pill and title ribbon, comic failure burst, green INSTALL / orange TRY AGAIN buttons (44 px
  minimum, press animation), mute button, selected and crossed-out tray slots.
- All copy in `src/config/copy.ts`.
- **No flat 2D cartoon marks** (user review): the wobble "( )" marks and the spark dashes on the
  bubble and burst were removed: they read as fake over a lit 3D egg. The wobble now kicks
  sparkle dust in 3D from the rim of the egg's base on each knock and landing
  (`src/effects/ContactPuffs.ts`, pooled Points, lit by the scene's bloom).
- **NaN guard:** an expired particle once produced `(negative) ** 1.5 = NaN`, and bloom spread it
  over the whole frame (blank screen). Clamped; GLSL `pow` of possibly negative bases replaced
  with `x * x` (undefined behaviour on some mobile GPUs). M8 QA must keep a blank-frame check.
- **Review presets:** `?ui=opening|hammer|axe|bomb|wand|feather|ice|success|rare|fail|frozen|retry`
  (static compositions, no gameplay). Shader states alone: `?crack=0.6`, `?frost=0.5`, `?scorch=1`.
- Magic ribbons, slime, smoke, confetti and the ice block are effects: M6.

## M4 decisions

- **Rules first, in pure TypeScript** (`src/game/sim.ts`, data in `src/config/tools.ts`): the 15
  states of the brief, the session data, state-specific input permissions, one resolution per
  attempt, the failure counter kept through replay, failed tools locked (configurable), the CTA
  guarded to fire once and only from an end card. Endings: success, second failure, and after
  the first touch the attempt ends only after 15 s without interaction
  (timeout) — active play is never cut off (Unity/Liftoff: 60–90 s engaged sessions correlate
  with retention); 120 s hard cap is a pathological-input backstop.
- **Untouched opening** (`src/config/behavior.ts`): point at a winning tool at 2.5 s, wobble at
  3 s, highlight that slot and nudge at 5 s, shake and glow at 12 s, show the silhouette at 15 s.
  The hand stays on its assigned slot (one per creative); no gesture demo or store action.
  The 20 s idle end card is opt-in and stays disabled on AppLovin.
- **Gestures** (`src/game/GameView.ts`), all on Pointer Events with pointer capture:
  hammer = tap the egg (3, one per swing), axe = downward swipe (>= 9% of the viewport height,
  vertical-dominant, started near the egg), bomb and ice = drag straight out of the slot (or from
  the hover spot) and drop on the egg (a miss floats back, never fails), wand = press and hold on
  the egg (1.7 s, decays when released, resumes), feather = rub strokes across the egg (5 strokes;
  a stroke ends on a direction reversal; jitter under 7% of the height does not count).
- **Hit tests** are against the egg's projected screen ellipse (no per-frame raycast).
- **Tool poses are solved** from contact points (`aim()`): the hammer head swings onto the left
  flank, the axe (mirrored in play so its edge leads the chop) comes down onto the crown from an
  upper-right grip. Tools always recoil off the shell and bow out on end cards.
- **Real fracture** (`src/world/Fracture.ts`, user review: "the shell must break, with 3D
  thickness"): 14 fragments cut at boot from the same seeds and warp as the crack shader, clipped
  exactly along the fracture lines (no grid staircase), each with outer shell (egg material and
  its states), inner face and side walls 0.045 thick. Break modes: hatch (top pops, bowl stays),
  magic (pieces float up and fade), split (axe: two halves tip apart), blast (bomb, scorched).
  Rigid-body lite: gravity, spin, bounce on nest/top/floor, a fence that keeps pieces on stage.
  Pooled shell chips on every hammer blow and break.
- **Analytics** (`src/analytics/Analytics.ts`): every event name of the brief with non-personal
  props, recorded locally only (`window.__game().analytics`). Nothing is sent.
- **QA:** `npm run sim` (44 bot checks in Node) and `node qa/play.mjs` (25 checks, real pointer
  input in Chromium on the GPU, `SHOTS=1` for the screenshots in `qa/shots/m4/`).
- Not in M4: the characters (M5) - a success currently ends on the broken shell; slime, smoke,
  magic ribbons, ice block, confetti (M6); full end cards and copy (M7); network adapter (M8:
  the install hook is a local counter for now).

## M1 measurements (headless Chromium, SwiftShader)

- All layers, shadow pass excluded: 33 draw calls, 112k triangles (the mirrored pedestal and
  egg roughly double their share; they render at 1/3 resolution in the background pass).
- Build: 659 KB single HTML (three.js + composer ~600 KB, Fredoka 20 KB).
- Frame rate: not measurable in software GL; needs a real Android device.

---

## M5 — 3 nhân vật chibi 3D (đang làm dở, pipeline reference-driven)

### Pipeline reference (user yêu cầu: gen ảnh multi-view bằng codex CLI rồi làm theo)
1. `tools/genchars.mjs` → `art-gen/<id>-sheet.png` (turnaround 4 view: front, side, back, 3/4 — theo thứ tự đó) + `<id>-front.png`. Đã gen xong cho tabby/husky/penguin, user không phản đối sheets.
2. `tools/prep_refs.py` → tách 3 view đầu (front/side/back), khử nền xám, khử bóng đổ (lọc run theo cột), một tỉ lệ chung, căn chân đáy → `src/assets/chars/<id>-<view>.webp` 512px + `refs.json`.
3. `tools/bleed_refs.py` (chạy SAU prep_refs) → bleed màu viền 48px vào vùng trong suốt (chống viền đen khi chiếu), tăng saturation 1.22 + contrast 1.07 (bù double-lighting), crop content+12px, resize 448px, ghi `refs.json` ở không gian texture CUỐI (x0,x1,y0,y1,w,h). PHẢI chạy lại cả hai nếu gen lại sheets.
4. `src/assets/chars/profiles.json` — width-profile theo chiều cao cho fit số (tools/fit.mjs).

### Sculpt + fit
- `src/characters/sdf.ts`: surface nets + Taubin; Prim hỗ trợ `rot` (quaternion, ellipsoid xoay/dẹt — tai). `rotInv` cache.
- `designs.ts`: tỉ lệ đo từ grid (`qa/shots/m5/grid-<id>.jpg`). Tabby/husky cùng khung quadruped chibi đầu-to (head width ~0.7H); penguin blob + mũ/khăn sculpt trong SDF (ringOf ellipsoids cho vành mũ + khăn).
- Fit viewer: `?view=fit&char=X&cam=front|side` (+`&mag=1` cho magenta silhouette; mặc định textured). `qa/fitshots.mjs [char]` chụp 760² (EXTRA/SUFFIX env). Front căn giữa bbox, side neo mũi (noseZ).
- Fit status: tabby khá khớp; husky/penguin chấp nhận được, chưa tinh chỉnh hết.

### Chiếu texture triplanar — `src/characters/projection.ts`
- onBeforeCompile vào MeshPhysicalMaterial; sample theo bind pose (position/normal) nên texture dính da khi animate.
- Calibration: content rows [y0,y1] ↔ [bb.min.y, bb.max.y] của sculpt; front/back x neo TÂM TEXTURE (0.5 — mặt cả 3 con nằm trong 1.5px quanh tâm, bbox center bị đuôi kéo lệch KHÔNG dùng); side neo mũi ở cột x0.
- Blend: wf²/wb²/ws² theo normal. Vấn đề còn lại: normal đứng (đỉnh đầu/bụng) sample hàng mép texture (smear) — chấp nhận được ở fur.
- MeshPhysicalMaterial: roughness 0.7, sheen/clearcoat = 0 (sheen trắng làm bạc màu).

### Mặt — `face.ts` (đã viết lại)
- Texture đã có mắt/mũi/miệng/blush — KHÔNG decal nữa. Chỉ overlay khi biểu cảm non-neutral: happy-eye arcs + open mouth. Không blink (vinyl-toy style, quyết định để tránh lệch texture).
- `MOOD` trong Character.ts gán expression theo clip.

### Tích hợp gameplay — GameView.ts
- `HATCH = {hammer:'tabby', wand:'husky', feather:'penguin'}`; spawn lười trong resolveAnimation (90ms sculpt núp trong shake), reveal khi breakOut: scale 0.01→0.62 outBack + bounce + sequence jump→celebrate×2→wave. Position (0, SEAT-0.1, 0.3). hideCharacters() ở REPLAY_RESET. QA `q.character`.
- Test: `node qa/play.mjs hammer` 7/7 PASS (SHOTS=1 GPU=1). `qa/hatchshots.mjs` chụp end card.

### Vấn đề đã biết / polish còn lại
- Husky hơi nhạt màu (texture gốc vốn pale + double-lighting; đã boost 1.22 sat nhưng còn nhẹ).
- Penguin side view: vành mũ trắng smear ngang mặt (head sculpt to hơn reference tương đối); scarf hơi cao/cứng.
- Nhân vật trong vỏ trứng hơi nhỏ/thấp — có thể tăng scale/đẩy cao nếu user muốn.
- Nhân vật KHÔNG phản chiếu trên sàn (mirror clone chỉ có egg/pedestal).
- Boot: sculpt 48 cells ~90ms/con; lazy per-hatch. M8 cân nhắc pre-sculpt.
- `?view=chars` showcase vẫn dùng scale 0.62 cũ, chưa cập nhật.

### File mới trong M5
- tools/prep_refs.py, tools/bleed_refs.py, tools/fit.mjs, tools/patch_designs.py, qa/fitshots.mjs, qa/hatchshots.mjs
- src/characters/refs.ts, projection.ts, fitmode.ts; src/types.d.ts (declare *.webp); src/assets/chars/*.webp+refs.json+profiles.json
- build.mjs: thêm loader webp dataurl. tsconfig: resolveJsonModule. Bundle hiện ~986KB.

### QUYẾT ĐỊNH MỚI (user): bỏ model 3D, dùng sprite ảnh reference + giả động tác shimeji
- User đánh giá model SDF "tật" → gameplay hatch KHÔNG dùng Character 3D nữa.
- `src/characters/PetSprite.ts`: billboard plane (Y-billboard) dùng thẳng texture `<id>-front.webp` (alpha có sẵn), MeshBasicMaterial alphaTest 0.35. Giả động tác: squash-stretch spring, rocking khi chạy, mirrored facing, hop, blob shadow DÍNH ĐẤT (groundY, mờ/nhỏ dần khi pet bay lên).
- Biên đạo hatch (user duyệt ý tưởng): nở ra → KÉO LÊN GIỮA MÀN HÌNH hero moment (scale 1→1.22, celebrate, ~1.9s) → nhảy xuống nest → CHẠY LUNG TUNG như shimeji (updateWander trong GameView: dash ngẫu nhiên quanh vòng nest r 0.62-0.92, idle/celebrate xen kẽ, hop).
- Pipeline sculpt/fit/projection GIỮ NGUYÊN trong repo nhưng không dùng trong gameplay — user nói "dùng tạm" sprite, có thể quay lại 3D sau. ?view=chars vẫn render sculpt cũ.

### QUYẾT ĐỊNH (user): dùng asset shimeji THẬT từ API thay ảnh gen
- User cho BunnyCDN AccessKey (CHAT ONLY, không commit). Catalog v2 public: bblcdn.b-cdn.net/Application/ShimejiData/v2/catalog.json. Zip sprite: storage.bunnycdn.com/bblprivate/ShimejiData/source-api/<id>/<id>.zip cần header AccessKey. Đã tải 376/380/540.zip vào tmp-catalog/zips/ (KHÔNG commit key).
- Mỗi zip 16 PNG 500px: frame 1,2,3,4,5,6,7,8,11,12,13,14,22,23,24,25. Bản đồ action trong D:/Shimeji/app/.../data/Model.kt (WALK=0,1,0,2; SIT=10; JUMP=21; v.v.) — zip thiếu một số frame (0,10,21...).
- tools/prep_pets.py xuất 8 frame/con (1,2,3,4,5,14,22,25) → src/assets/pets/<char>/<fr>.webp 256px q82, tổng 276KB.
- PetSprite viết lại: frame animation thật (CYCLES: run=[1,2,1,3]@9fps, celebrate=14, idle=25, sit=5, creep=4, play=22) + fake physics giữ nguyên. Plane height 2.0 (canvas 256 có padding, content ~65%).
- Frame vẽ mặt hướng TRÁI: facing=-1 khi chạy phải.
- Wander: pause ngẫu nhiên celebrate/sit/play/idle; 22% creep chậm thay run.
- TODO M8: bundle 1.39MB do base64 frames + texture vinyl turnaround vẫn embedded qua fitmode/Character — cần tree-shake/lazy hoặc bỏ hẳn pipeline sculpt nếu user chốt sprite.

### Behavior engine theo app thật (src/game/petbehavior.ts)
Port trung thành PetStateMachine.kt (D:/Shimeji) sang đĩa 3D: walk vận tốc không đổi nảy rim (không phải waypoint); bảng action ngẫu nhiên y hệt app: walk 50%, creep/sit/wink/lookup/jump 10% mỗi cái, chu kỳ 2.2-4s; nhảy parabol ballistic (vy=1.85, g=5.2); KÉO-THẢ-NÉM: grab→drag frames 5,6,7@7fps, thả với flick velocity → thrown ballistic + xoay spin + nảy sàn restitution 0.34 → kiệt sức thì trip (nằm ngửa frame 22) rồi dậy. Frame cadence ~9fps như app (0.16s/1.5 speed). Input: threshold 14px phân biệt tap=poke vs drag=grab. QA: qa/petbehavior.mjs; qa() expose pet screen pos + petMode.

### Động tác shimeji v3 (user: không chạy vòng quanh ổ; chỉ đi lại, leo tường = khung điện thoại, rơi xuống)
- Frame mapping ĐÚNG theo app (CatalogRepository: file N.png = frame index N-1, chuẩn Shimeji-ee): 1-3 walk [1,2,1,3], 4 falling, 5-8 dragging, 11 sit, 12-14 climb wall, 22 jump, 23-25 climb ceiling. Index thiếu (wink/trip/creep/look-up...) fallback frame 1 như app; action di chuyển fallback walk cycle để không trượt. Bản trước gán nhầm (25 = leo trần lộn ngược bị dùng làm tư thế đứng).
- `src/game/shimeji.ts`: port PetStateMachine.kt (bỏ cảm biến chuyển động + coordinator nhiều pet). Đơn vị device px, pet 350. speed 2, interval 3 s (trong khoảng setting của app; mặc định app là 1.5 / 5 s).
- `src/ui/PetOverlay.ts`: pet là overlay DOM (giống PetOverlayService), nằm dưới CTA. Tường = 2 mép màn hình, trần = mép trên, sàn = mặt ổ (project (0, SEAT, 0.9)). Chạm = túm ngay (như app), thả = ném theo vận tốc ngón tay (~100 ms cuối).
- Lật gương: art vẽ mặt sang TRÁI → lật khi đi sang phải; leo tường lật khi ở tường phải (tay bám vào tường). Code app lật khi facingLeft, khi đi bộ sẽ thành đi lùi với art này, nên tôi không theo chỗ đó.
- Vòng năng lượng tối dần về uPower 0.22 khi pet xuất hiện. Vỏ tan sau 2.8 s.
- 16 frame/con, 256 px, webp q76, 483 KB. `src/assets/pets/index.ts` do tools/prep_pets.py sinh ra. Bundle 1.67 MB, vượt 2 MB của Meta nếu thêm nữa: ở M8 phải bỏ texture/pipeline sculpt 3D cũ.
- QA: qa/petbehavior.mjs (lấy mẫu action, ném, kéo vào tường). play.mjs 25/25.

### Ice: progressive contact freezing (M5 polish)
- Frost is a CPU-painted thickness mask around the shell (`Egg.frostAt`, 256x128): faint rime on
  first contact, ~2.5 s of contact for solid ice, brush widens with dwell, stamps along the path,
  slow outward creep (`stepFrost`, 15 Hz). Paint only accumulates until replay.
- Shader: translucent rime -> opaque white -> clear blue ice (roughness, clearcoat, faceted
  normals, fresnel), dendritic frontier, frost cracks revealed cell by cell (`uFreeze`).
- Cube slides on the shell (pressed in, `ShellContact` pushes out) with one face aligned to the
  surface normal; crystals + cold vapor at the contact (`effects/IceFx.ts`).
- 78% of the camera-facing half frozen (projected-area weighted) completes the freeze; the drop
  does too. Full freeze spreads over ~6 s (`k^1.5`), then the encasing layer grows (`uEncase`).
  `TOOL_RULES.ice.resolveSec` = 7.6 to fit it.
- QA: `qa/icefreeze.mjs` (9 checks), `qa/freezepace.mjs` (timed shots, sim clock).

### M6: effects (`src/effects/`, one `Vfx` hub, reset on replay)
- `Sprites.ts`: pooled camera-facing particles (looks: smoke / glow / spark), per-particle colour
  ramp, growth, spin, drag, gravity; clamped fades (no NaN).
- `Slime.ts` (axe): goo strands between the halves (catenary, thinning with stretch, a bead,
  snapping into drops), droplets stretched along velocity that splat flat, dripping cut edges, a
  blob slumping into a lobed puddle on the nest.
- `Blast.ts` (bomb): fuse sparks in hand (fizzing hard once lit), flash core, fireball cooling to
  deep red, dark rolling smoke (linear soot colours), embers, shockwave ring, lingering wisps.
- `Magic.ts` (wand): up to 3 trail ribbons from the star winding round the egg, joining as the
  charge builds, normal-blended so they keep their colour on the bright sky; glitter; on hatch
  they fling outward into a sparkle burst.
- `Confetti.ts` (success): fountain + two poppers from the pedestal rim, face-on drag flutter,
  settles flat; more and richer for rare/secret.
- Ice (contact freezing, encasing) was done during M5 polish (`IceFx.ts`, Egg frost mask).
- QA: `qa/vfx.mjs` photographs each branch over sim time into `qa/shots/m6/`, checks console
  errors and blank frames. Bundle 1.71 MB (Meta 2 MB): M8 must strip the unused 3D pet pipeline.

### M7: end cards
- **Small secondary TRY AGAIN under every store CTA** (user): a ghost button under INSTALL NOW /
  CONTINUE IN APP; it also opens the store (not a replay — `cta2` clicks call `sim.cta()`).
  Hidden on the first-failure card, where TRY AGAIN is the real replay.
- **Success:** unified top ribbon for all rarities (the pill at 72% collided with the taller CTA
  column) with a second line: character name + rarity chip (common green / rare blue / secret
  gold). Above INSTALL NOW a tease row: a compact mystery egg with the five trending silhouettes
  plus "Discover more characters!".
- **First failure:** "Wrong tool! Try another one!" line under the ribbon.
- **Replay hint:** prefer the creative's assigned hatch-success tool; fall back to another
  available hatch-success tool if needed.
- **Final card** (second failure / idle / timeout): the mystery tease — an egg-shaped gold-rimmed
  portal, black character silhouettes crossfading every 2.3 s. The silhouettes are the app's real
  trending characters chosen by the user: Goku SSJ Blue (catalog 131), Chiikawa (517), Stickman
  Orange (509), Zenitsu (85), Luffy (473) — thumbs pulled from BunnyCDN, alpha-trimmed, RGB flattened
  to black (they only ever render as silhouettes) by `tools/prep_trending.py` into
  `src/assets/trending/` (~22 KB total). A gold "?" badge straddles the rim (the silhouettes clip in an inner
  wrapper so the badge can overlap), sparkle dots, sway animation. "Can you discover what's
  inside?" + "More eggs. More characters. More surprises." The scene dims behind it but the
  player's own aftermath (slime/scorch/frost) stays visible.
- **Post-install return:** INSTALL NOW shows the big Discover More mystery egg before invoking the
  network adapter, so a container returning to the same webview lands on that screen. It retains an
  INSTALL NOW button wired directly through the adapter for another store visit.
- **Replay:** a white flash masks the reset pop (0.55 at start, 0.4 mid-way).
- CSS in `src/ui/controls.css` (`.endcard-dim`, `.mystery`, `.fail-sub`, `.banner .sub`, chip,
  `.cta-tease`). Review preset `?ui=final` shows the mystery card; `success`/`rare`/`retry`
  presets updated to the new layouts.
- QA: play.mjs +5 checks (35 total), `qa/cta2.mjs` (small button behavior), `qa/mysrot.mjs`
  (silhouette rotation), `qa/endcards.mjs` (photographs every card into qa/shots/m7-*.png).
- Test pacing note: hammer taps need ~25 frames of slack between them in scripts — input is
  locked during the swing, so faster scripted taps are silently dropped.

### M7 polish: overlap audit + landscape repairs
- The overlap the user reported (pill over INSTALL NOW) was a stale build from before the ribbon
  unification; the current layout cannot overlap there (verified at the user's own 467x890).
- `qa/uiaudit.mjs`: automated HUD overlap audit — 4 viewports (390x844, 467x890, 844x390,
  1280x700) x 6 states (opening, wand/axe instructions, success, fail1, final), bounding-box
  intersection of 17 element pairs. 24 checks, runs in a couple of minutes.
- Landscape fixes the audit/screenshots found: the axe idled behind "Swipe to chop!" (top bubbles
  now at left 33%, clear of the tool over the egg's upper right); the mystery portal overlapped
  the dimmed egg (now in the free right half, larger); title ribbons left-aligned like the
  headline (were centered and collided with the shifted mystery); fail-sub follows the ribbon.
