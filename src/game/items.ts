/**
 * Household items as data. Units are centimetres, y points DOWN (Matter.js convention).
 * Every part becomes a Matter body part; the view extrudes the very same vertices, so the
 * visible silhouette always matches the collision shape.
 */
import Matter from 'matter-js';

export type PartDef =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; chamfer?: number; color: string; role?: string }
  | { kind: 'circle'; x: number; y: number; r: number; color: string; role?: string }
  | { kind: 'poly'; x: number; y: number; verts: { x: number; y: number }[]; color: string; role?: string };

export interface ItemDef {
  id: string;
  name: string;
  parts: PartDef[];
  /** Matter density per part role (g/cm² equivalent); default `density`. */
  density: number;
  heavy?: Partial<Record<string, number>>;
  friction: number;
  restitution: number;
  /** Visual extrusion depth (cm). */
  depth: number;
  /** Relative chance in the supply queue. */
  weight: number;
}

const WOOD = '#b9825a', WOOD_D = '#8f5f3f', CREAM = '#f3e6cf';

export const ITEMS: ItemDef[] = [
  {
    id: 'box', name: 'Cardboard box', density: 0.0011, friction: 0.75, restitution: 0.04, depth: 52, weight: 1.4,
    parts: [{ kind: 'rect', x: 0, y: 0, w: 64, h: 46, chamfer: 2, color: '#c99a62' }],
  },
  {
    id: 'crate', name: 'Wooden crate', density: 0.002, friction: 0.7, restitution: 0.03, depth: 44, weight: 1.2,
    parts: [{ kind: 'rect', x: 0, y: 0, w: 46, h: 46, chamfer: 2, color: '#c48a55' }],
  },
  {
    id: 'books', name: 'Book stack', density: 0.0026, friction: 0.65, restitution: 0.02, depth: 34, weight: 1,
    parts: [
      { kind: 'rect', x: 0, y: 12, w: 56, h: 12, chamfer: 1.5, color: '#6f9c8e' },
      { kind: 'rect', x: 3, y: 0, w: 50, h: 12, chamfer: 1.5, color: '#d98c6a' },
      { kind: 'rect', x: -2, y: -12, w: 52, h: 12, chamfer: 1.5, color: '#e6c178' },
    ],
  },
  {
    id: 'cushion', name: 'Cushion', density: 0.0005, friction: 1.0, restitution: 0.02, depth: 50, weight: 1,
    parts: [{ kind: 'rect', x: 0, y: 0, w: 60, h: 22, chamfer: 9, color: '#e8a7a0' }],
  },
  {
    id: 'chair', name: 'Wooden chair', density: 0.0016, friction: 0.7, restitution: 0.03, depth: 44, weight: 0.9,
    parts: [
      { kind: 'rect', x: 0, y: 0, w: 48, h: 8, chamfer: 1.5, color: WOOD, role: 'seat' },
      { kind: 'rect', x: -20, y: -30, w: 8, h: 52, chamfer: 2, color: WOOD_D, role: 'back' },
      { kind: 'rect', x: -20, y: 22, w: 7, h: 36, color: WOOD_D, role: 'leg' },
      { kind: 'rect', x: 20, y: 22, w: 7, h: 36, color: WOOD_D, role: 'leg' },
    ],
  },
  {
    id: 'plant', name: 'Potted plant', density: 0.0005, heavy: { pot: 0.004 }, friction: 0.8, restitution: 0.02, depth: 38, weight: 0.9,
    parts: [
      { kind: 'poly', x: 0, y: 14, verts: [{ x: -20, y: -16 }, { x: 20, y: -16 }, { x: 14, y: 16 }, { x: -14, y: 16 }], color: '#d47b5a', role: 'pot' },
      { kind: 'circle', x: 0, y: -24, r: 23, color: '#7fa86a', role: 'leaves' },
    ],
  },
  {
    id: 'lamp', name: 'Floor lamp', density: 0.0012, heavy: { base: 0.005 }, friction: 0.7, restitution: 0.03, depth: 36, weight: 0.7,
    parts: [
      { kind: 'rect', x: 0, y: 34, w: 36, h: 8, chamfer: 3, color: '#5d6b6a', role: 'base' },
      { kind: 'rect', x: 0, y: 6, w: 8, h: 48, color: '#8a9796', role: 'pole' },
      { kind: 'poly', x: 0, y: -30, verts: [{ x: -12, y: -12 }, { x: 12, y: -12 }, { x: 22, y: 12 }, { x: -22, y: 12 }], color: '#f2d79a', role: 'shade' },
    ],
  },
  {
    id: 'barrel', name: 'Wooden barrel', density: 0.0018, friction: 0.7, restitution: 0.03, depth: 42, weight: 1,
    parts: [{ kind: 'rect', x: 0, y: 0, w: 42, h: 48, chamfer: 9, color: '#a8744e' }],
  },
  {
    id: 'teddy', name: 'Teddy bear', density: 0.0007, friction: 0.95, restitution: 0.03, depth: 30, weight: 0.8,
    parts: [
      { kind: 'circle', x: 0, y: 10, r: 21, color: '#c99366', role: 'body' },
      { kind: 'circle', x: 0, y: -21, r: 15, color: '#d29f72', role: 'head' },
      { kind: 'circle', x: -11, y: -33, r: 6, color: '#b07f55', role: 'ear' },
      { kind: 'circle', x: 11, y: -33, r: 6, color: '#b07f55', role: 'ear' },
    ],
  },
  {
    id: 'rug', name: 'Rolled rug', density: 0.0011, friction: 0.8, restitution: 0.02, depth: 30, weight: 0.8,
    parts: [{ kind: 'rect', x: 0, y: 0, w: 120, h: 22, chamfer: 10.5, color: '#7a9fb0' }],
  },
];

export const ITEM_BY_ID: Record<string, ItemDef> = Object.fromEntries(ITEMS.map((d) => [d.id, d]));
export { CREAM };

export interface BuiltItem {
  body: Matter.Body;
  /** Parts in definition order with their offset from the body's centre of mass at angle 0. */
  parts: { def: PartDef; body: Matter.Body; offset: { x: number; y: number }; local: { x: number; y: number }[] }[];
}

function partBody(p: PartDef, ox: number, oy: number): Matter.Body {
  if (p.kind === 'rect') return Matter.Bodies.rectangle(ox + p.x, oy + p.y, p.w, p.h, p.chamfer ? { chamfer: { radius: p.chamfer } } : {});
  if (p.kind === 'circle') return Matter.Bodies.circle(ox + p.x, oy + p.y, p.r, {}, 16);
  const verts = p.verts.map((v) => ({ x: v.x, y: v.y }));
  const c = Matter.Vertices.centre(verts);
  return Matter.Body.create({ position: { x: ox + p.x + c.x, y: oy + p.y + c.y }, vertices: verts as Matter.Vector[] });
}

const extentCache = new Map<string, { minX: number; maxX: number; minY: number; maxY: number }>();

/** Build the Matter body for an item, with its centre of mass placed at (x, y) and rotated by `angle`. */
export function buildItem(def: ItemDef, x: number, y: number, angle = 0, label = def.id): BuiltItem {
  const partBodies = def.parts.map((p) => {
    const b = partBody(p, 0, 0);
    const d = (p.role ? def.heavy?.[p.role] : undefined) ?? def.density;
    Matter.Body.setDensity(b, d);
    return b;
  });
  const body = partBodies.length === 1
    ? partBodies[0]
    : Matter.Body.create({ parts: partBodies.slice() }); // Matter reuses (and prepends to) the array it is given
  body.label = label;
  body.friction = def.friction;
  body.frictionStatic = 1.0;
  body.restitution = def.restitution;
  body.frictionAir = 0.012;
  body.slop = 0.5;
  for (const pb of partBodies) { pb.friction = def.friction; pb.frictionStatic = 1.0; pb.restitution = def.restitution; pb.slop = 0.5; }
  // Offsets relative to centre of mass at angle 0 (before moving to x,y).
  const com = { x: body.position.x, y: body.position.y };
  const parts = def.parts.map((d, i) => {
    const pb = partBodies[i];
    return {
      def: d, body: pb,
      offset: { x: pb.position.x - com.x, y: pb.position.y - com.y },
      local: pb.vertices.map((v) => ({ x: v.x - pb.position.x, y: v.y - pb.position.y })),
    };
  });
  Matter.Body.setPosition(body, { x, y });
  if (angle) Matter.Body.setAngle(body, angle);
  return { body, parts };
}

/** Axis-aligned half extents of an item at a given angle (about its centre of mass). */
export function extentsAt(def: ItemDef, angle: number): { minX: number; maxX: number; minY: number; maxY: number } {
  const key = `${def.id}:${angle.toFixed(4)}`;
  let e = extentCache.get(key);
  if (!e) {
    const bb = buildItem(def, 0, 0, angle).body.bounds;
    e = { minX: bb.min.x, maxX: bb.max.x, minY: bb.min.y, maxY: bb.max.y };
    extentCache.set(key, e);
  }
  return e;
}

/** Polygon area of a vertex loop (absolute). */
export function polyArea(vs: { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0; i < vs.length; i++) { const p = vs[i], q = vs[(i + 1) % vs.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}
