# Hamster Tower — status

**State: VERIFIED locally** (automated gate below). Human fun / session length: unverified (no human playtest).

## Release gate (2026-12-16, Node 22, macOS, Playwright Chromium with `--use-angle=metal`)
| Check | Result | Evidence |
|---|---|---|
| `npm ci` | PASS | lockfile install, 0 vulnerabilities |
| `npm test` | PASS — 20/20 tests in 2 files | `tests/rules.test.ts`: item defs valid (6–10 types, positive area/mass, visual vertices = collision vertices, compound part mapping, heavy bases, CCD-safe sizes), deterministic queue, restart resets world + identical replay, fixed-step cap, every item type settles within the window, careless rounds: every turn ends ≤ 3 s, round always ends, loss counted exactly once (incl. tumbling/bouncing, multiple losses), careful stack loses nothing, spawn always above pile for all rotations and never overlaps a body, aim clamp vs cab, score = 10×retained + height only changes on settle events, moving / lost items never count, height in cm. `tests/balance.test.ts`: careful vs random bots |
| `npm run build` | PASS | `dist/` (JS 783 kB / 209 kB gzip — mostly three.js + matter-js); assets 628 KB |
| `npm run smoke` | PASS — desktop 17/17, mobile 15/15 checks, 0 console/page/request errors | desktop 1280×800 mouse: 5 drag-release drops, Turn button + right-click + Q rotation, Drop button, settled score (190 = 6×10 + 130 cm) matches HUD, careless drops off the tailgate → 3 losses → final settle → result card (score + best saved) → Retry resets world; then 14 careful drops with real input → 14 kept, 2.27 m, score 367. Mobile 390×844 touch: same route with CDP touch drags/taps (careful run: 13 kept, 1.63 m, 1 loss, 293) |
| Screenshots inspected | done | `docs/screenshots/{desktop,mobile}-0{1..8}-*.png` |
| Balance simulation | done | `docs/BALANCE.md` (careful mean 469 vs random 315, careful wins 10/12 seeds) |

## Fixes made after looking at screenshots / testing
- Lost items reappeared as a ghost mesh at the origin (under the truck) after their fall animation → `sync` skips lost items.
- Compound items (teddy, plant, lamp, chair, books) drew parts in the wrong places: Matter's `Body.create({parts})` mutates the passed array → pass a copy; regression test added.
- Phone portrait: truck floated mid-screen with 6 chips wrapping into 3 rows → camera anchors the truck above the dock on tall screens, "On truck" chip hidden on phones, drifting clouds fill the sky the pile grows into.
- Background houses competed with items → light distance fog; road extended toward the camera.
- Rotation now resets to upright for each new item.

## Known issues / limitations
- Browser physics is not bit-identical between runs/devices (frame timing feeds the fixed-step accumulator); headless is deterministic.
- Hamster reactions are procedural transforms on a static model (no rig); "cover eyes" uses two small procedural paw spheres.
- Score can be gamed slightly by resting items on the cab roof or hood (they count as on the truck); aim clamp keeps drops off the cab, but tumbling items can land there.
- Spawned items hover a fixed 42 cm above the highest point of the whole pile, so drops beside a tall column fall further.
- Audio verified only to the extent that no errors occur; not listened to in the automated run.
- Real mobile devices / GPUs not tested (Chromium touch emulation only). Not deployed (Pages workflow is manual).
