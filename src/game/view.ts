/**
 * Three.js view: a miniature moving truck, extruded item meshes that follow the Matter bodies,
 * the hovering current item with a drop guide, a reactive hamster and a camera that rises with the pile.
 * Physics cm (y down) → world metres (y up): wx = x/100, wy = BED_Y - y/100.
 */
import * as THREE from 'three';
import type { Tweens } from '../engine/tween';
import { ease } from '../engine/tween';
import type { Particles } from '../engine/particles';
import { modelInstance, assetUrl } from '../engine/models';
import { buildItem, extentsAt, type ItemDef, type PartDef } from './items';
import { TRUCK, type Tower } from './rules';

export const BED_Y = 0.8;
export const toWorld = (x: number, y: number) => new THREE.Vector3(x / 100, BED_Y - y / 100, 0);

const TEAL = '#5f9c98', TEAL_D = '#4b807d', WOOD = '#c99a68', CREAM = '#f5ead6';
const mat = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });

function roundedBox(w: number, h: number, d: number, r: number, color: string | THREE.Material): THREE.Mesh {
  const s = new THREE.Shape();
  const x0 = -w / 2, y0 = -h / 2;
  s.moveTo(x0 + r, y0); s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelOffset: -0.02, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(g, typeof color === 'string' ? mat(color) : color);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

const BEVEL_T = 0.012;
const decalMats = new Map<string, THREE.MeshStandardMaterial>();
function decalMat(color: string): THREE.MeshStandardMaterial {
  let m = decalMats.get(color);
  if (!m) { m = mat(color, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); decalMats.set(color, m); }
  return m;
}

/** One extruded mesh per physics part, built from the part's own collision vertices. */
export function itemMesh(def: ItemDef): THREE.Group {
  const built = buildItem(def, 0, 0, 0);
  const g = new THREE.Group();
  const d = def.depth / 100;
  for (const p of built.parts) {
    const s = new THREE.Shape(p.local.map((v) => new THREE.Vector2(v.x / 100, -v.y / 100)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelThickness: BEVEL_T, bevelSize: 0.01, bevelOffset: -0.01, bevelSegments: 1 });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat(p.def.color));
    m.castShadow = true; m.receiveShadow = true;
    m.position.set(p.offset.x / 100, -p.offset.y / 100, 0);
    decorate(def, p.def, m, d);
    g.add(m);
  }
  return g;
}

/** Small front-face details that stay inside the part's silhouette. */
function decorate(def: ItemDef, p: PartDef, m: THREE.Mesh, d: number): void {
  // the extrude bevel pushes the front face to d/2 + BEVEL_T; decals sit a little in front of it
  const z = d / 2 + BEVEL_T + 0.004;
  const add = (o: THREE.Object3D) => { m.add(o); };
  const flat = (w: number, h: number, color: string, x = 0, y = 0) => {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, h), decalMat(color));
    q.position.set(x, y, z); q.receiveShadow = true; q.castShadow = false;
    add(q); return q;
  };
  switch (def.id) {
    case 'box': {
      flat(0.1, 0.46, '#e8d3a8'); // tape
      flat(0.64, 0.025, '#b0844f', 0, 0.12);
      const lab = flat(0.16, 0.09, CREAM, -0.18, -0.08); lab.position.z += 0.003;
      break;
    }
    case 'crate':
      for (const y of [-0.13, 0, 0.13]) flat(0.42, 0.06, '#a8703f', 0, y);
      flat(0.06, 0.42, '#9a6535', -0.17, 0); flat(0.06, 0.42, '#9a6535', 0.17, 0);
      break;
    case 'books':
      if (p.kind === 'rect') {
        flat(0.03, 0.1, CREAM, p.w / 200 - 0.08, 0);
        flat(0.03, 0.1, CREAM, -p.w / 200 + 0.06, 0);
      }
      break;
    case 'cushion': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), mat('#cf8a83'));
      b.position.set(0, 0, z); add(b);
      flat(0.5, 0.015, '#f3c4bd', 0, 0.075); flat(0.5, 0.015, '#f3c4bd', 0, -0.075);
      break;
    }
    case 'plant':
      if (p.role === 'leaves') {
        const lm = mat('#9cc27f');
        for (const [x, y, s] of [[-0.09, 0.05, 0.08], [0.08, 0.07, 0.07], [0, -0.06, 0.09], [0.1, -0.05, 0.06], [-0.1, -0.07, 0.06]]) {
          const l = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), lm);
          l.position.set(x, y, z - 0.04); l.scale.z = 0.5; add(l);
        }
      } else flat(0.4, 0.05, '#e39a7b', 0, 0.13);
      break;
    case 'lamp':
      if (p.role === 'shade') flat(0.36, 0.025, '#e3bf72', 0, -0.09);
      break;
    case 'barrel':
      flat(0.42, 0.035, '#6f4b31', 0, 0.13); flat(0.42, 0.035, '#6f4b31', 0, -0.13);
      break;
    case 'teddy':
      if (p.role === 'head') {
        const em = mat('#2b211c');
        for (const x of [-0.055, 0.055]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), em); e.position.set(x, 0.03, z + 0.005); add(e); }
        const sn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14), mat(CREAM)); sn.rotation.x = Math.PI / 2; sn.position.set(0, -0.035, z); add(sn);
        const n = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), em); n.position.set(0, -0.022, z + 0.015); add(n);
      } else if (p.role === 'body') {
        const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 16), mat('#e3bd94')); bl.rotation.x = Math.PI / 2; bl.position.set(0, -0.02, z); add(bl);
      } else if (p.role === 'ear') {
        const ie = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10), mat('#e8a7a0')); ie.rotation.x = Math.PI / 2; ie.position.set(0, 0, z); add(ie);
      }
      break;
    case 'rug':
      for (const x of [-0.42, -0.2, 0.2, 0.42]) flat(0.05, 0.2, CREAM, x, 0);
      flat(0.08, 0.2, '#e6b35c', 0, 0);
      break;
  }
}

type Mood = 'idle' | 'nervous' | 'cheer' | 'flop';

export class TowerView {
  readonly root = new THREE.Group();
  private meshes = new Map<number, THREE.Group>();
  private hover: THREE.Group | null = null;
  private hoverDef: ItemDef | null = null;
  private guide: THREE.Mesh;
  private landing: THREE.Mesh;
  private hamster = new THREE.Group();
  private clouds: THREE.Group[] = [];
  private hamBody = new THREE.Group();
  private paws: THREE.Mesh[] = [];
  private mood: Mood = 'idle';
  private moodT = 0;
  private sweatT = 0;
  private time = 0;
  readonly focus = new THREE.Box3();
  private camTop = 2.6;
  hamsterReady = false;
  /** Safe-area height / width of the screen, set on resize; tall screens anchor the truck low. */
  safeAspect = 0.5;

  constructor(scene: THREE.Scene, private tweens: Tweens, private fx: Particles) {
    scene.add(this.root);
    this.buildWorld();
    this.buildTruck();
    const gm = new THREE.MeshBasicMaterial({ color: '#7a5a3c', transparent: true, opacity: 0.28, depthWrite: false });
    this.guide = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1, 0.018), gm);
    this.landing = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.5), new THREE.MeshBasicMaterial({ color: '#7a5a3c', transparent: true, opacity: 0.22, depthWrite: false }));
    this.root.add(this.guide, this.landing);
    void this.loadHamster();
  }

  // ---- static scenery --------------------------------------------------------------------
  private buildWorld(): void {
    const road = new THREE.Mesh(new THREE.BoxGeometry(40, 0.1, 12), mat('#cdbfa8'));
    road.position.set(0, -0.05, 3.8); road.receiveShadow = true; this.root.add(road);
    for (let i = -10; i <= 10; i++) { const s = box(0.7, 0.012, 0.09, '#f3ead8', i * 1.6, 0.006, 2.1); s.castShadow = false; this.root.add(s); }
    const curb = box(40, 0.16, 0.3, '#e7dccb', 0, 0.08, -2.4); this.root.add(curb);
    const grass = box(40, 0.14, 6, '#a9bf8e', 0, 0.07, -5.6); this.root.add(grass);
    const houses: [number, string, string, number, number][] = [
      [-5.2, '#e9c9a4', '#b86b55', 1.9, 1.5], [-2.8, '#cfe0d6', '#7f9e9b', 1.6, 1.2], [-0.4, '#f1dfb8', '#c47a5a', 2.2, 1.6],
      [2.2, '#e6cfd8', '#9a7b8f', 1.7, 1.3], [4.6, '#d9e2ef', '#7c8fae', 2.0, 1.4],
    ];
    for (const [x, wall, roof, w, h] of houses) {
      const hz = -6.2;
      this.root.add(box(w, h, 1.4, wall, x, 0.14 + h / 2, hz));
      const tri = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.18, 0), new THREE.Vector2(w / 2 + 0.18, 0), new THREE.Vector2(0, 0.75)]);
      const rg = new THREE.ExtrudeGeometry(tri, { depth: 1.6, bevelEnabled: false });
      rg.translate(0, 0, -0.8);
      const r = new THREE.Mesh(rg, mat(roof, { flatShading: true }));
      r.position.set(x, 0.14 + h, hz); r.castShadow = true; r.receiveShadow = true; this.root.add(r);
      this.root.add(box(0.3, 0.42, 0.02, '#8f6a4c', x - w * 0.2, 0.35, hz + 0.71));
      this.root.add(box(0.32, 0.3, 0.02, '#fff6dc', x + w * 0.22, 0.14 + h * 0.6, hz + 0.71));
    }
    const cm = mat('#fffaf0', { emissive: '#fff4e0', emissiveIntensity: 0.25, flatShading: true });
    for (const [x, y, s] of [[-2.0, 2.9, 1], [1.2, 3.6, 0.8], [-0.6, 4.6, 1.1], [1.9, 5.6, 0.9], [-2.4, 6.4, 0.8], [0.4, 7.4, 1]]) {
      const c = new THREE.Group();
      for (const [dx, dy, r] of [[-0.28, 0, 0.22], [0, 0.08, 0.3], [0.3, 0, 0.2]]) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), cm);
        b.position.set(dx, dy, 0); b.scale.set(1, 0.7, 0.6); c.add(b);
      }
      c.scale.setScalar(s); c.position.set(x, y, -3);
      this.clouds.push(c); this.root.add(c);
    }
    for (const x of [-6.6, -4.0, -1.6, 1.0, 3.4, 6.0]) {
      const t = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat('#8fb07a', { flatShading: true }));
      t.position.set(x, 1.0, -4.3); t.castShadow = true; this.root.add(t);
      this.root.add(box(0.1, 0.6, 0.1, '#8a6548', x, 0.44, -4.3));
    }
  }

  private buildTruck(): void {
    const T = TRUCK, g = new THREE.Group();
    const cx = (x: number) => x / 100, cy = (y: number) => BED_Y - y / 100;
    const bedL = cx(T.bedLeft), bedR = cx(T.bedRight), bedBot = cy(T.bedThickness);
    // bed deck (wood planks on a teal frame)
    const deck = box(bedR - bedL, BED_Y - bedBot, 1.24, TEAL, (bedL + bedR) / 2, (BED_Y + bedBot) / 2, 0);
    g.add(deck);
    for (let i = 0; i < 6; i++) {
      const p = box((bedR - bedL) - 0.02, 0.03, 0.19, i % 2 ? WOOD : '#bd8d5c', (bedL + bedR) / 2, BED_Y - 0.012, -0.5 + i * 0.2);
      p.castShadow = false; g.add(p);
    }
    g.add(box(bedR - bedL, 0.05, 0.03, '#f3e6cf', (bedL + bedR) / 2, BED_Y - 0.12, 0.625)); // cream pinstripe
    // low back rail (behind the pile, never in front)
    g.add(box(bedR - bedL, 0.12, 0.05, WOOD, (bedL + bedR) / 2, BED_Y + 0.06, -0.6));
    for (const x of [-1.1, -0.4, 0.4, 1.1]) g.add(box(0.05, 0.16, 0.05, '#a8784b', x, BED_Y + 0.08, -0.6));
    // cab
    const cabW = cx(T.bedLeft) - cx(T.cabLeft), cabH = cy(T.cabTop) - bedBot;
    const cab = roundedBox(cabW, cabH, 1.24, 0.1, TEAL);
    cab.position.set((cx(T.cabLeft) + bedL) / 2, bedBot + cabH / 2, 0); g.add(cab);
    const win = roundedBox(cabW * 0.62, cabH * 0.32, 0.02, 0.05, mat('#dff0ee', { roughness: 0.3 }));
    win.position.set(cab.position.x - 0.04, cy(T.cabTop) - cabH * 0.26, 0.63); g.add(win);
    g.add(box(cabW * 0.9, 0.02, 0.02, TEAL_D, cab.position.x, bedBot + cabH * 0.42, 0.63));
    g.add(box(0.1, 0.03, 0.03, '#e9dcc4', cab.position.x + 0.15, bedBot + cabH * 0.34, 0.64));
    // hood
    const hoodW = cx(T.cabLeft) - cx(T.hoodLeft), hoodH = cy(T.hoodTop) - bedBot;
    const hood = roundedBox(hoodW + 0.06, hoodH, 1.2, 0.08, TEAL);
    hood.position.set((cx(T.hoodLeft) + cx(T.cabLeft)) / 2 + 0.03, bedBot + hoodH / 2, 0); g.add(hood);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 14), mat('#fff3c2', { emissive: '#ffe08a', emissiveIntensity: 0.35 }));
    lamp.rotation.x = Math.PI / 2; lamp.position.set(cx(T.hoodLeft) + 0.12, bedBot + hoodH * 0.62, 0.61); g.add(lamp);
    g.add(box(0.12, 0.1, 1.26, '#e9dcc4', cx(T.hoodLeft) - 0.02, bedBot + 0.03, 0)); // bumper
    // tailgate
    const gateH = cy(T.gateTop) - bedBot;
    g.add(box(T.gateWidth / 100, gateH, 1.24, TEAL_D, cx(T.bedRight + T.gateWidth / 2), bedBot + gateH / 2, 0));
    // chassis + wheels
    g.add(box(cx(T.bedRight + T.gateWidth) - cx(T.hoodLeft) - 0.1, 0.16, 1.0, '#5b5048', (cx(T.hoodLeft) + bedR) / 2, bedBot - 0.08, 0));
    const tyre = mat('#3f3833'), hub = mat(CREAM);
    for (const x of [-2.08, 0.72]) for (const z of [0.5, -0.5]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 18), tyre);
      w.rotation.x = Math.PI / 2; w.position.set(x, 0.3, z); w.castShadow = true; g.add(w);
      if (z > 0) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), hub); h.rotation.x = Math.PI / 2; h.position.set(x, 0.3, z + 0.12); g.add(h); }
    }
    // wheel arches
    for (const x of [-2.08, 0.72]) g.add(box(0.72, 0.05, 1.26, TEAL_D, x, bedBot - 0.02, 0));
    this.root.add(g);
  }

  private async loadHamster(): Promise<void> {
    try {
      const m = await modelInstance(assetUrl('cute-hamster.glb'), 0.5, 'y');
      this.hamBody.add(m);
    } catch {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat('#e9b27a'));
      b.position.y = 0.2; this.hamBody.add(b);
    }
    const pm = mat('#f2c9a8');
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), pm);
      p.position.set(s * 0.06, 0.25, 0.2); p.visible = false; p.castShadow = false;
      this.paws.push(p); this.hamBody.add(p);
    }
    this.hamster.add(this.hamBody);
    this.hamster.position.set((TRUCK.hoodLeft + TRUCK.cabLeft) / 200 + 0.02, BED_Y - TRUCK.hoodTop / 100, 0.1);
    this.hamster.rotation.y = 0.45;
    this.root.add(this.hamster);
    this.hamsterReady = true;
  }

  // ---- items -----------------------------------------------------------------------------
  reset(): void {
    for (const m of this.meshes.values()) this.root.remove(m);
    this.meshes.clear();
    this.setHover(null);
    this.mood = 'idle'; this.camTop = 2.6;
  }

  setHover(def: ItemDef | null): void {
    if (def === this.hoverDef && this.hover) return;
    if (this.hover) this.root.remove(this.hover);
    this.hover = null; this.hoverDef = def;
    if (def) {
      this.hover = itemMesh(def);
      this.hover.scale.setScalar(0.01);
      const h = this.hover;
      void this.tweens.add(0.28, (k) => h.scale.setScalar(Math.max(0.01, k)), { ease: ease.outBack });
      this.root.add(this.hover);
    }
  }

  sync(t: Tower, dt: number): void {
    this.time += dt;
    for (const c of this.clouds) { c.position.x += dt * 0.06; if (c.position.x > 3.4) c.position.x = -3.6; }
    for (const p of t.items) {
      if (p.lost) continue; // the fall animation in lose() owns (and finally removes) its mesh
      let m = this.meshes.get(p.uid);
      if (!m) { m = itemMesh(p.def); this.meshes.set(p.uid, m); this.root.add(m); }
      const b = p.built.body;
      const wp = toWorld(b.position.x, b.position.y);
      const fresh = m.userData.placed !== true;
      if (fresh || wp.distanceToSquared(m.position) > 0.0015 * 0.0015 || Math.abs(-b.angle - m.rotation.z) > 0.003) {
        m.position.copy(wp); m.rotation.z = -b.angle; m.userData.placed = true;
      }
    }
    // hovering current item + guide
    const def = t.current;
    const aiming = t.phase === 'aim' || t.phase === 'falling';
    this.setHover(aiming ? def : null);
    if (this.hover && def) {
      const y = t.hoverY();
      const bob = Math.sin(this.time * 3) * 0.015;
      const target = toWorld(t.aimX, y).add(new THREE.Vector3(0, bob, 0));
      this.hover.position.lerp(target, this.hover.position.lengthSq() === 0 ? 1 : Math.min(1, dt * 18));
      const rz = -t.angle;
      let dz = rz - this.hover.rotation.z;
      dz = Math.atan2(Math.sin(dz), Math.cos(dz));
      this.hover.rotation.z += dz * Math.min(1, dt * 16);
      const ready = t.phase === 'aim';
      this.hover.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mm && 'opacity' in mm) { mm.transparent = !ready; mm.opacity = ready ? 1 : 0.55; } });
      const e = extentsAt(def, t.angle);
      let land = Infinity;
      for (let k = 0; k <= 6; k++) land = Math.min(land, t.surfaceAt(t.aimX + e.minX + (e.maxX - e.minX) * (k / 6)));
      const topY = BED_Y - (y + e.maxY) / 100;
      const landY = isFinite(land) ? BED_Y - land / 100 : -0.05;
      const len = Math.max(0.01, topY - landY);
      this.guide.visible = ready;
      this.guide.scale.y = len;
      this.guide.position.set(t.aimX / 100, landY + len / 2, 0.3);
      this.landing.visible = ready;
      this.landing.scale.x = (e.maxX - e.minX) / 100;
      this.landing.position.set((t.aimX + (e.minX + e.maxX) / 2) / 100, landY + 0.013, 0);
      (this.landing.material as THREE.MeshBasicMaterial).color.set(isFinite(land) && land <= 0.5 ? '#7a5a3c' : '#c0503c');
    } else { this.guide.visible = false; this.landing.visible = false; }
    this.updateCamera(t, dt);
    this.updateHamster(t, dt);
  }

  lose(uid: number): void {
    const m = this.meshes.get(uid);
    if (!m) return;
    const from = m.position.clone(), rz = m.rotation.z;
    this.fx.burst(from.clone().setZ(0.4), { count: 10, colors: ['#e9dcc4', '#cdbfa8', '#fff6e0'], speed: 1.2, up: 1.5, size: 0.1 });
    void this.tweens.add(0.7, (k) => {
      m.position.set(from.x + k * Math.sign(from.x || 1) * 0.3, from.y - k * k * 1.2, from.z + k * 0.2);
      m.rotation.z = rz + k * 1.2 * Math.sign(from.x || 1) * -1;
      m.scale.setScalar(1 - k * 0.9);
    }, { ease: ease.linear, done: () => { this.root.remove(m); this.meshes.delete(uid); } });
  }

  impact(x: number, y: number, speed: number): void {
    if (speed < 120) return;
    this.fx.burst(toWorld(x, y).setZ(0.35), { count: Math.min(8, 2 + Math.floor(speed / 120)), colors: ['#f5ead6', '#e9dcc4'], speed: 0.8, up: 0.8, size: 0.05, gravity: 4, life: 0.5 });
  }

  // ---- camera ----------------------------------------------------------------------------
  private updateCamera(t: Tower, dt: number): void {
    const hy = t.hoverY();
    const e = t.current ? extentsAt(t.current, t.angle) : { minY: -30 };
    const itemTop = BED_Y - (hy + e.minY) / 100 + 0.25;
    const want = Math.max(2.6, itemTop);
    this.camTop += (want - this.camTop) * Math.min(1, dt * 3);
    const x0 = -2.66, x1 = 1.8, bottom = -0.08;
    const top = Math.max(this.camTop, bottom + (x1 - x0) * this.safeAspect);
    this.focus.set(new THREE.Vector3(x0, bottom, -0.65), new THREE.Vector3(x1, top, 0.65));
  }

  /** Screen position helpers for tests and popups. */
  pileTopWorld(t: Tower): THREE.Vector3 { return toWorld(0, t.pileTop()); }

  // ---- hamster ---------------------------------------------------------------------------
  react(m: Mood): void {
    if (m === 'nervous' && (this.mood === 'flop' || this.mood === 'cheer')) return;
    if (this.mood !== m) this.moodT = 0;
    this.mood = m;
    if (m === 'cheer') this.moodT = 0;
  }

  private updateHamster(t: Tower, dt: number): void {
    if (!this.hamsterReady) return;
    this.moodT += dt;
    const w = t.wobble();
    if (this.mood === 'idle' && w > 22) this.react('nervous');
    if (this.mood === 'nervous' && w < 8 && this.moodT > 0.6) this.react('idle');
    const b = this.hamBody;
    b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); b.scale.set(1, 1, 1);
    for (const p of this.paws) p.visible = false;
    const tt = this.time;
    switch (this.mood) {
      case 'idle': {
        const br = Math.sin(tt * 2.2) * 0.02;
        b.scale.set(1 + br * 0.5, 1 - br * 0.5, 1 + br * 0.5);
        b.rotation.y = Math.sin(tt * 0.7) * 0.15 + (t.aimX / 100 + 2.2) * 0.12;
        break;
      }
      case 'nervous': {
        b.rotation.z = Math.sin(tt * 38) * 0.06;
        b.position.x = Math.sin(tt * 31) * 0.008;
        b.scale.set(0.97, 1.03, 0.97);
        this.sweatT -= dt;
        if (this.sweatT <= 0) {
          this.sweatT = 0.35;
          const p = this.hamster.localToWorld(new THREE.Vector3(0.15, 0.48, 0.05));
          this.fx.burst(p, { count: 2, colors: ['#9fd3f0', '#c8e8fa'], speed: 0.35, up: 0.9, size: 0.05, gravity: 3, life: 0.6 });
        }
        break;
      }
      case 'cheer': {
        const k = this.moodT;
        const hop = Math.abs(Math.sin(k * Math.PI * 2.6)) * 0.16 * Math.max(0, 1 - k / 1.3);
        b.position.y = hop;
        const sq = hop < 0.02 ? 0.12 * Math.max(0, 1 - k / 1.3) : -0.05;
        b.scale.set(1 + sq, 1 - sq, 1 + sq);
        b.rotation.y = Math.sin(k * 9) * 0.3;
        if (k > 1.4) this.react('idle');
        break;
      }
      case 'flop': {
        const k = Math.min(1, this.moodT / 0.25);
        b.rotation.x = -0.55 * k;
        b.position.z = -0.05 * k;
        b.scale.set(1.06, 0.92, 1.06);
        for (const p of this.paws) p.visible = true;
        if (this.moodT > 1.6) this.react('idle');
        break;
      }
    }
  }
}
