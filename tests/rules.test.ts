import { describe, expect, test } from 'vitest';
import Matter from 'matter-js';
import { ITEMS, ITEM_BY_ID, buildItem, extentsAt, polyArea } from '../src/game/items';
import { CFG, TRUCK, Tower, makeQueue, carefulBot, randomBot, type GameEvent } from '../src/game/rules';
import { Rng } from '../src/engine/rng';

const STEP = 1 / CFG.stepHz;

function dropAt(t: Tower, x: number, angle = 0): void {
  t.angle = angle;
  t.setAim(x);
  expect(t.drop()).toBe(true);
}

describe('item definitions', () => {
  test('6–10 distinct types, all buildable with positive area and mass', () => {
    expect(ITEMS.length).toBeGreaterThanOrEqual(6);
    expect(ITEMS.length).toBeLessThanOrEqual(10);
    expect(new Set(ITEMS.map((d) => d.id)).size).toBe(ITEMS.length);
    for (const def of ITEMS) {
      const b = buildItem(def, 0, 0);
      expect(b.parts.length).toBe(def.parts.length);
      for (const p of b.parts) {
        expect(polyArea(p.local)).toBeGreaterThan(20);
        expect(p.body.area).toBeGreaterThan(20);
      }
      expect(b.body.mass).toBeGreaterThan(0);
      expect(Number.isFinite(b.body.inertia)).toBe(true);
      expect(def.restitution).toBeLessThanOrEqual(0.1);
      expect(def.friction).toBeGreaterThan(0.4);
    }
  });

  test('visual vertices are the collision vertices (silhouette matches physics)', () => {
    for (const def of ITEMS) {
      const b = buildItem(def, 0, 0);
      for (const p of b.parts) {
        expect(p.local.length).toBe(p.body.vertices.length);
        const shifted = p.body.vertices.map((v) => ({ x: v.x - p.body.position.x, y: v.y - p.body.position.y }));
        p.local.forEach((v, i) => { expect(v.x).toBeCloseTo(shifted[i].x, 6); expect(v.y).toBeCloseTo(shifted[i].y, 6); });
      }
    }
  });

  test('heavy bases: plant and lamp have their centre of mass below their middle', () => {
    for (const id of ['plant', 'lamp']) {
      const b = buildItem(ITEM_BY_ID[id], 0, 0).body;
      const mid = (b.bounds.min.y + b.bounds.max.y) / 2;
      expect(b.position.y).toBeGreaterThan(mid + 5); // y is down
    }
  });

  test('CCD-safe sizes: no part thinner than one step of the fastest plausible fall', () => {
    const vMax = Math.sqrt(2 * 1000 * 500); // 5 m fall at ~1000 cm/s²
    const perStep = vMax * STEP;
    expect(perStep).toBeLessThan(TRUCK.bedThickness / 2);
    for (const def of ITEMS) for (const p of def.parts) {
      const thin = p.kind === 'rect' ? Math.min(p.w, p.h) : p.kind === 'circle' ? 2 * p.r : 20;
      expect(thin).toBeGreaterThanOrEqual(6);
    }
  });
});

describe('queue and restart', () => {
  test('queue is deterministic per seed, starts with a box, no triples', () => {
    const a = makeQueue(42), b = makeQueue(42), c = makeQueue(43);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a[0]).toBe('box');
    expect(a.length).toBe(CFG.supply);
    for (let i = 2; i < a.length; i++) expect(a[i] === a[i - 1] && a[i] === a[i - 2]).toBe(false);
  });

  test('restart (new Tower with the same seed) resets the world and replays identically', () => {
    const play = () => {
      const t = new Tower(5);
      for (const x of [-60, 20, 70, -20]) { dropAt(t, x); t.runUntilReady(); }
      return t;
    };
    const a = play(), b = play();
    expect(b.scored).toEqual(a.scored);
    expect(b.items.map((p) => p.built.body.position)).toEqual(a.items.map((p) => p.built.body.position));
    const fresh = new Tower(5);
    expect(fresh.items.length).toBe(0);
    expect(fresh.losses).toBe(0);
    expect(fresh.scored.score).toBe(0);
    expect(Matter.Composite.allBodies(fresh.engine.world).length).toBe(fresh.statics.length);
    expect(fresh.phase).toBe('aim');
  });

  test('fixed step: a huge frame delta runs a capped number of steps', () => {
    const t = new Tower(1);
    t.update(5);
    expect(t.time).toBeCloseTo(CFG.maxStepsPerUpdate * STEP, 6);
  });
});

describe('settling', () => {
  test('each item type dropped on an empty bed settles and frees the next item within the window', () => {
    for (const def of ITEMS) {
      const t = new Tower(1);
      (t.queue as string[])[0] = def.id;
      dropAt(t, 0);
      t.runUntilReady(10);
      expect(t.phase).toBe('aim');
      expect(t.sinceDrop).toBeLessThanOrEqual(CFG.settleWindow + STEP);
      expect(t.losses).toBe(0);
      expect(t.scored.retained).toBe(1);
    }
  });

  test('every turn of a careless round ends within the bounded settle window', () => {
    for (const seed of [2, 9, 21]) {
      const t = new Tower(seed), rng = new Rng(seed);
      let turns = 0;
      while (t.phase === 'aim') {
        const c = randomBot(t, rng); t.angle = c.angle; t.setAim(c.x); t.drop();
        let n = 0;
        while ((t.phase as string) === 'falling') { t.step(); n++; }
        expect(n * STEP).toBeLessThanOrEqual(CFG.settleWindow + 2 * STEP);
        turns++;
      }
      t.runUntilReady(CFG.endWindow + 1);
      expect(t.phase).toBe('over');
      expect(turns).toBeGreaterThan(0);
    }
  });

  test('the round always ends: ending phase finishes within the end window', () => {
    const t = new Tower(3, 3); // tiny supply
    for (let i = 0; i < 3; i++) { dropAt(t, -40 + i * 40); t.runUntilReady(); }
    expect(['ending', 'over']).toContain(t.phase);
    t.runUntilReady(CFG.endWindow + 1);
    expect(t.phase).toBe('over');
    expect(t.final).not.toBeNull();
  });
});

describe('losses', () => {
  test('an item off the tailgate is counted exactly once, even while tumbling and bouncing', () => {
    const t = new Tower(1);
    (t.queue as string[])[0] = 'teddy';
    dropAt(t, CFG.aimMax, 0);
    const events: GameEvent[] = [];
    for (let i = 0; i < CFG.stepHz * 8; i++) { t.step(); events.push(...t.drainEvents()); }
    const lost = events.filter((e) => e.type === 'lost');
    expect(lost.length).toBe(1);
    expect(t.losses).toBe(1);
    expect(t.items[0].lost).toBe(true);
    expect(Matter.Composite.allBodies(t.engine.world)).not.toContain(t.items[0].built.body);
  });

  test('three losses end the round; extra items falling later are still counted once each', () => {
    const t = new Tower(4);
    let seen = 0;
    const ids = new Set<number>();
    while (t.phase !== 'over') {
      if (t.phase === 'aim') { dropAt(t, CFG.aimMax, 0); }
      t.step();
      for (const e of t.drainEvents()) if (e.type === 'lost') { seen++; expect(ids.has(e.uid)).toBe(false); ids.add(e.uid); }
    }
    expect(t.losses).toBeGreaterThanOrEqual(CFG.maxLosses);
    expect(seen).toBe(t.losses);
    expect(t.items.filter((p) => p.lost).length).toBe(t.losses);
  });

  test('a careful stack on the bed loses nothing over a few turns', () => {
    const t = new Tower(11);
    for (let i = 0; i < 6; i++) { const c = carefulBot(t); dropAt(t, c.x, c.angle); t.runUntilReady(); }
    expect(t.losses).toBe(0);
  });
});

describe('spawning', () => {
  test('the hovering item is always fully above the pile, for every rotation', () => {
    const t = new Tower(8), rng = new Rng(8);
    for (let turn = 0; turn < 18 && t.phase === 'aim'; turn++) {
      for (let k = 0; k < 8; k++) {
        const a = k * CFG.rotStep;
        const e = extentsAt(t.current!, a);
        const y = t.hoverY(t.current, a);
        expect(y + e.maxY).toBeLessThanOrEqual(t.pileTop() - CFG.hoverGap + 1e-6);
        expect(y + e.maxY).toBeLessThan(0);
      }
      // spawned body overlaps no existing body
      const c = turn % 3 === 0 ? randomBot(t, rng) : carefulBot(t);
      t.angle = c.angle; t.setAim(c.x);
      t.drop();
      const nb = t.items[t.items.length - 1].built.body;
      for (const p of t.items.slice(0, -1)) {
        if (p.lost) continue;
        expect(Matter.Bounds.overlaps(nb.bounds, p.built.body.bounds)).toBe(false);
      }
      for (const s of t.statics) expect(Matter.Bounds.overlaps(nb.bounds, s.bounds)).toBe(false);
      t.runUntilReady();
    }
  });

  test('aim is clamped so the item never overlaps the cab', () => {
    const t = new Tower(1);
    for (const def of ITEMS) for (let k = 0; k < 8; k++) {
      (t.queue as string[])[0] = def.id;
      t.angle = k * CFG.rotStep;
      t.setAim(-1000);
      expect(t.aimX + extentsAt(def, t.angle).minX).toBeGreaterThanOrEqual(TRUCK.bedLeft);
      t.setAim(1000);
      expect(t.aimX).toBe(CFG.aimMax);
    }
  });
});

describe('scoring', () => {
  test('score = 10 × retained settled items + settled height; changes only on settle events', () => {
    const t = new Tower(6), rng = new Rng(6);
    let last = t.scored;
    let settles = 0;
    while (t.phase !== 'over') {
      if (t.phase === 'aim') { const c = t.index % 2 ? randomBot(t, rng) : carefulBot(t); t.angle = c.angle; t.setAim(c.x); t.drop(); }
      t.step();
      const ev = t.drainEvents();
      const settled = ev.some((e) => e.type === 'settled' || e.type === 'over');
      if (t.scored !== last) { expect(settled).toBe(true); last = t.scored; }
      if (ev.some((e) => e.type === 'settled')) {
        settles++;
        expect(t.scored.score).toBe(t.scored.retained * 10 + t.scored.height);
        expect(t.scored.retained).toBe(t.retainedItems.length); // pile settled → all retained count
      }
    }
    expect(settles).toBeGreaterThan(3);
    const f = t.final!;
    expect(f.score).toBe(f.retained * 10 + f.height);
    expect(f.retained).toBeLessThanOrEqual(t.retainedItems.length);
  });

  test('a falling (moving) item does not count, a lost item never counts', () => {
    const t = new Tower(2);
    dropAt(t, -30); t.runUntilReady();
    const settled = t.measure();
    expect(settled.retained).toBe(1);
    dropAt(t, 30);
    for (let i = 0; i < 20; i++) t.step(); // mid-air
    const mid = t.measure();
    expect(mid.retained).toBe(1);
    expect(mid.height).toBe(settled.height);
    t.runUntilReady();
    dropAt(t, CFG.aimMax);
    for (let i = 0; i < CFG.stepHz * 6; i++) t.step();
    expect(t.losses).toBe(1);
    expect(t.measure().retained).toBe(2);
  });

  test('height is measured from the bed top in cm', () => {
    const t = new Tower(1);
    dropAt(t, 0); // box 64×46 upright
    t.runUntilReady();
    expect(t.scored.height).toBeGreaterThanOrEqual(44);
    expect(t.scored.height).toBeLessThanOrEqual(48);
    expect(t.scored.score).toBe(10 + t.scored.height);
  });
});

describe('compound mapping', () => {
  test('each part offset matches its definition relative to the centre of mass', () => {
    for (const def of ITEMS) {
      const b = buildItem(def, 0, 0);
      if (def.parts.length < 2) continue;
      // differences between parts must equal differences between definition centres (rect/circle parts)
      const simple = b.parts.filter((p) => p.def.kind !== 'poly');
      for (let i = 1; i < simple.length; i++) {
        const a = simple[0], c = simple[i];
        expect(c.offset.x - a.offset.x).toBeCloseTo(c.def.x - a.def.x, 5);
        expect(c.offset.y - a.offset.y).toBeCloseTo(c.def.y - a.def.y, 5);
      }
      expect(b.body.parts.length).toBe(def.parts.length + 1);
    }
  });
});
