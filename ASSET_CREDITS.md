# Asset credits

| Asset | Source | Author | License | Local path | Modifications |
|---|---|---|---|---|---|
| Cute Hamster (GLB, 628 KB) | https://grab3d.com/models/animals/cute-hamster/ (license: https://grab3d.com/license/) | Grab3D (Cozy Animals Kit) | CC0 1.0 | `public/assets/cute-hamster.glb` | none to the file; at runtime scaled to 0.5 m tall, materials forced matte (roughness ≥ 0.75), animated procedurally (breathe, nervous jitter + sweat drops, cheer hop, flop with procedural paws over its eyes) |
| matter-js 0.20.0 | https://github.com/liabru/matter-js | Liam Brummitt | MIT | npm dependency | none (2D physics solver) |
| three 0.187.0 | https://threejs.org | three.js authors | MIT | npm dependency | none |
| Fredoka font | @fontsource/fredoka 5.3.0 | Milena Brandão | SIL OFL 1.1 | npm dependency | none |

Procedural (made in code, no external files): the moving truck, all ten household items (each mesh is
extruded from its own Matter.js collision vertices, plus small front-face details), street, houses, trees,
clouds, particles, next-item SVG icons, and all synthesized audio (Web Audio engine adapted from the
author's own Autumn Pantry project via the batch starter).
