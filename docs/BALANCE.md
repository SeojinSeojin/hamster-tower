# Balance check — careful stacking vs careless random drops

Source: `tests/balance.test.ts` (headless Matter.js, same fixed 1/120 s step as the game; run
`npx vitest run tests/balance.test.ts --silent=false`). Both bots play the same seeded item queue (30 items).

- **careful** (`carefulBot` in `src/game/rules.ts`): tries 0° and 90°, every x (4 cm steps) whose footprint lies
  fully over the bed, probes the pile surface under the footprint and minimises resulting top height
  + 1.6 × surface roughness + a small centring term (never lays the plant on its side).
- **random** (`randomBot`): uniform x across the whole aim range (including past the tailgate) and a random 45° rotation.

| seed | careful score | kept | height cm | lost | dropped | random score | kept | height cm | lost | dropped |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 610 | 26 | 350 | 4 | 30 | 406 | 18 | 226 | 3 | 21 |
| 2 | 646 | 30 | 346 | 0 | 30 | 325 | 10 | 225 | 7 | 17 |
| 3 | 357 | 15 | 207 | 3 | 18 | 221 | 8 | 141 | 3 | 11 |
| 4 | 361 | 11 | 251 | 3 | 14 | 111 | 3 | 81 | 3 | 6 |
| 5 | 573 | 22 | 353 | 3 | 25 | 404 | 16 | 244 | 3 | 19 |
| 6 | 361 | 15 | 211 | 3 | 18 | 269 | 11 | 159 | 3 | 14 |
| 7 | 518 | 21 | 308 | 4 | 25 | 338 | 13 | 208 | 3 | 16 |
| 8 | 527 | 21 | 317 | 4 | 25 | 353 | 14 | 213 | 4 | 18 |
| 9 | 424 | 16 | 264 | 4 | 20 | 330 | 13 | 200 | 5 | 18 |
| 10 | 630 | 28 | 350 | 2 | 30 | 241 | 8 | 161 | 3 | 11 |
| 11 | 297 | 13 | 167 | 3 | 16 | 421 | 19 | 231 | 3 | 22 |
| 12 | 320 | 12 | 200 | 5 | 17 | 363 | 14 | 223 | 5 | 19 |

**Mean careful 468.7 vs random 315.2; careful wins 10/12 seeds.** The test asserts mean ≥ 1.3× and ≥ 75 % wins.

Observations / limitations
- "lost" can exceed 3: items already moving when the third falls are still counted (once each) during the final settle.
- The careful bot still collapses around 15–25 drops on most seeds — it has no look-ahead and greedily builds the
  lowest flat spot, which tends to make a tall narrow column against the cab. Two seeds (11, 12) the random bot
  wins, because the careful bot's column toppled early. So good play is rewarded but not guaranteed — skill
  (spreading weight, laying long items flat, keeping overhang small) matters beyond the bot's heuristic.
- Only 2 of 12 careful runs packed all 30 items, so the supply limit rarely ends a round; three losses usually do.
- Session length: bot rounds are 20–40 s of simulated time; a human aiming each drop (~3–6 s per item) would take
  roughly 1.5–3 min. Not verified with real players.
- Score sizes: height (cm) and 10 × kept items contribute similar amounts (~250–350 each in good rounds).
- Physics results vary slightly between desktop and phone in the browser because frame timing changes when the
  accumulator steps run; headless runs are deterministic (tested).
