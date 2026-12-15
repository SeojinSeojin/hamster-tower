# Hamster Tower

<!-- play -->
**▶ Play in your browser: [https://seojinseojin.github.io/hamster-tower/](https://seojinseojin.github.io/hamster-tower/)** (desktop or phone)

<p>
  <img src="docs/screenshots/desktop-08-tall-stack.png" alt="Desktop gameplay" width="620">
  <img src="docs/screenshots/mobile-04-stack.png" alt="Phone gameplay" width="200">
</p>


Pack a tiny moving truck with wobbly household items and keep the pile balanced — a nervous hamster watches from the hood.

![desktop](docs/screenshots/desktop-08-tall-stack.png)

## Rules
Each item hovers above the truck. Aim it, turn it, drop it. Score = **10 per item still on the truck + the settled
height of the pile in cm**, counted only once everything has stopped moving. Three items off the truck (or the
last of 30 items) ends the round, after a final settle. Best score is saved locally.

Ten item types with matching collision shapes: cardboard box, wooden crate, book stack, cushion (light, grippy),
wooden chair, potted plant (heavy pot), floor lamp (heavy base), wooden barrel, teddy bear, rolled rug. The next
two items are shown in the dock.

## Controls
| | Mouse / keyboard | Touch |
|---|---|---|
| Aim | move the pointer, ← → / A D (Shift = faster) | drag |
| Turn 45° | Turn buttons, Q / E (↑), right-click | Turn buttons |
| Drop | click, Drop button, Space / Enter / ↓ | lift your finger, Drop button |
| Restart | R or the restart icon | restart icon |

Sound and reduced-motion toggles are in the top bar; `?seed=N` picks a truck.

## Run / build / test
```bash
npm ci
npm run dev        # http://127.0.0.1:5301
npm test           # vitest: rules, physics, settle, losses, spawn, scoring, balance bots
npm run build      # static build in dist/
npm run smoke      # Playwright: real mouse + touch play on desktop and 390×844 (needs a build)
```

## Tech
Vite + TypeScript + Three.js (orthographic side-on camera) + Matter.js 0.20.0 for 2D rigid bodies
(fixed 1/120 s steps, sleeping, low restitution). Rules live in `src/game/rules.ts` (no DOM/THREE), items in
`src/game/items.ts`, rendering in `src/game/view.ts`.

## Deploy
`vite.config.ts` uses a relative base so `dist/` works on any static host. `.github/workflows/deploy.yml` is a
manual-trigger GitHub Pages workflow (enable Pages → Source: GitHub Actions first). Live at https://seojinseojin.github.io/hamster-tower/.

## Credits
See [ASSET_CREDITS.md](ASSET_CREDITS.md) (hamster model: Grab3D, CC0). Code: MIT ([LICENSE](LICENSE)).
