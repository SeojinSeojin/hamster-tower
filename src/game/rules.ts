/**
 * Hamster Tower rules: a fixed-step Matter.js world with a truck bed, a queue of items,
 * settle detection, losses (each counted exactly once) and settled-only scoring.
 * Pure TypeScript — no THREE or DOM — so it runs headless in vitest.
 * Units: centimetres, y DOWN; the bed's top surface is y = 0.
 */
import Matter from 'matter-js';
import { Rng } from '../engine/rng';
import { ITEMS, ITEM_BY_ID, buildItem, extentsAt, type BuiltItem, type ItemDef } from './items';

export const CFG = {
  stepHz: 120,
  maxStepsPerUpdate: 10,
  /** A body is calm below these speeds (cm/s, rad/s) — or when Matter put it to sleep. */
  calmSpeed: 6,
  calmAngular: 0.15,
  /** Whole pile calm for this long = settled. */
  settleHold: 0.4,
  /** Next item is released at the latest this long after a drop, settled or not. */
  settleWindow: 3.0,
  /** At round end wait at most this long for the final settle. */
  endWindow: 6.0,
  /** Gap between the pile top and the bottom of the hovering item. */
  hoverGap: 42,
  maxLosses: 3,
  supply: 30,
  rotStep: Math.PI / 4,
  /** Centre below this y (cm under the bed top) = fell off the truck. */
  lostY: 55,
  aimMax: 150,
};

export const TRUCK = {
  bedLeft: -130, bedRight: 130, bedThickness: 24,
  cabLeft: -200, cabTop: -112,
  hoodLeft: -252, hoodTop: -46,
  gateWidth: 10, gateTop: -16,
};

export type Phase = 'aim' | 'falling' | 'ending' | 'over';

export interface Placed {
  uid: number;
  def: ItemDef;
  built: BuiltItem;
  lost: boolean;
  droppedAt: number;
  /** Time the body has been calm (s). */
  calmFor: number;
}

export type GameEvent =
  | { type: 'drop'; uid: number }
  | { type: 'impact'; uid: number; speed: number; x: number; y: number }
  | { type: 'lost'; uid: number; losses: number; x: number }
  | { type: 'settled'; score: number; height: number; retained: number; heightGain: number }
  | { type: 'ready' }
  | { type: 'over'; score: number; height: number; retained: number; losses: number; dropped: number };

export interface ScoreInfo { score: number; retained: number; height: number }

const STEP = 1 / CFG.stepHz;

export function makeQueue(seed: number, n = CFG.supply): string[] {
  const rng = new Rng(seed ^ 0x5eed);
  const total = ITEMS.reduce((s, d) => s + d.weight, 0);
  const out: string[] = ['box'];
  while (out.length < n) {
    let r = rng.float() * total, pick = ITEMS[0].id;
    for (const d of ITEMS) { r -= d.weight; if (r <= 0) { pick = d.id; break; } }
    const k = out.length;
    if (k >= 2 && out[k - 1] === pick && out[k - 2] === pick) continue; // no triples
    out.push(pick);
  }
  return out;
}

export class Tower {
  readonly engine: Matter.Engine;
  readonly queue: string[];
  readonly statics: Matter.Body[] = [];
  phase: Phase = 'aim';
  /** Index of the current (not yet dropped) item in the queue. */
  index = 0;
  aimX = 0;
  angle = 0;
  items: Placed[] = [];
  losses = 0;
  time = 0;
  /** Last settled score (never computed mid-bounce). */
  scored: ScoreInfo = { score: 0, retained: 0, height: 0 };
  final: ScoreInfo | null = null;
  pileCalmFor = 0;
  sinceDrop = 0;
  private scoredThisCalm = true;
  private acc = 0;
  private uid = 0;
  events: GameEvent[] = [];

  constructor(readonly seed: number, supply = CFG.supply) {
    this.queue = makeQueue(seed, supply);
    this.engine = Matter.Engine.create({ enableSleeping: true, positionIterations: 10, velocityIterations: 8, constraintIterations: 2 });
    this.engine.gravity.y = 1; // scale 0.001 → 1000 cm/s², close to real gravity in cm
    const T = TRUCK;
    const st = (x: number, y: number, w: number, h: number, label: string, chamfer = 0) => {
      const b = Matter.Bodies.rectangle(x, y, w, h, { isStatic: true, label, friction: 0.8, frictionStatic: 1, restitution: 0, ...(chamfer ? { chamfer: { radius: chamfer } } : {}) });
      this.statics.push(b);
      return b;
    };
    const bedW = T.bedRight - T.bedLeft;
    st(0, T.bedThickness / 2, bedW, T.bedThickness, 'bed');
    st((T.cabLeft + T.bedLeft) / 2, (T.cabTop + T.bedThickness) / 2, T.bedLeft - T.cabLeft, T.bedThickness - T.cabTop, 'cab', 8);
    st((T.hoodLeft + T.cabLeft) / 2, (T.hoodTop + T.bedThickness) / 2, T.cabLeft - T.hoodLeft, T.bedThickness - T.hoodTop, 'hood', 8);
    st(T.bedRight + T.gateWidth / 2, (T.gateTop + T.bedThickness) / 2, T.gateWidth, T.bedThickness - T.gateTop, 'gate', 2);
    Matter.Composite.add(this.engine.world, this.statics);
    Matter.Events.on(this.engine, 'collisionStart', (e) => this.onCollide(e.pairs));
    this.aimX = this.clampAim(0);
  }

  // ---- queries ---------------------------------------------------------------------------
  get current(): ItemDef | null { return this.index < this.queue.length && this.phase !== 'over' && this.phase !== 'ending' ? ITEM_BY_ID[this.queue[this.index]] : null; }
  upcoming(n = 2): ItemDef[] { return this.queue.slice(this.index + 1, this.index + 1 + n).map((id) => ITEM_BY_ID[id]); }
  get remaining(): number { return this.queue.length - this.index; }
  get retainedItems(): Placed[] { return this.items.filter((p) => !p.lost); }

  /** Top of everything resting on (or above) the bed, in cm y-down; 0 = bare bed. */
  pileTop(): number {
    let top = 0;
    for (const p of this.items) if (!p.lost) top = Math.min(top, p.built.body.bounds.min.y);
    return top;
  }

  /** Centre y where the current item hovers / spawns: always clear above the whole pile. */
  hoverY(def: ItemDef | null = this.current, angle = this.angle): number {
    if (!def) return this.pileTop() - CFG.hoverGap;
    const e = extentsAt(def, angle);
    return this.pileTop() - CFG.hoverGap - e.maxY;
  }

  aimRange(def: ItemDef | null = this.current, angle = this.angle): [number, number] {
    const e = def ? extentsAt(def, angle) : { minX: -20, maxX: 20 };
    return [TRUCK.bedLeft + 1 - e.minX, CFG.aimMax];
  }

  clampAim(x: number): number { const [a, b] = this.aimRange(); return Math.max(a, Math.min(b, x)); }

  static isCalm(b: Matter.Body): boolean {
    return b.isSleeping || (b.speed * 60 < CFG.calmSpeed && b.angularSpeed * 60 < CFG.calmAngular);
  }

  /** Score from retained items that are individually calm right now. */
  measure(): ScoreInfo {
    let retained = 0, height = 0;
    for (const p of this.items) {
      if (p.lost || !Tower.isCalm(p.built.body)) continue;
      retained++;
      height = Math.max(height, -p.built.body.bounds.min.y);
    }
    height = Math.round(height);
    return { retained, height, score: retained * 10 + height };
  }

  /** Fastest-moving retained item, ignoring the item dropped in the last 0.6 s (cm/s). */
  wobble(): number {
    let m = 0;
    for (const p of this.items) {
      if (p.lost || this.time - p.droppedAt < 0.6) continue;
      m = Math.max(m, p.built.body.speed * 60);
    }
    return m;
  }

  // ---- input -----------------------------------------------------------------------------
  setAim(x: number): void { if (this.phase === 'aim' || this.phase === 'falling') this.aimX = this.clampAim(x); }
  rotate(dir: 1 | -1): void {
    if (this.phase !== 'aim' && this.phase !== 'falling') return;
    this.angle = ((this.angle + dir * CFG.rotStep) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    if (Math.abs(this.angle - Math.PI * 2) < 1e-6) this.angle = 0;
    this.aimX = this.clampAim(this.aimX);
  }
  get canDrop(): boolean { return this.phase === 'aim' && !!this.current; }

  drop(): boolean {
    const def = this.current;
    if (!def || this.phase !== 'aim') return false;
    const y = this.hoverY(def, this.angle);
    const built = buildItem(def, this.aimX, y, this.angle, `item-${this.uid}`);
    Matter.Composite.add(this.engine.world, built.body);
    const p: Placed = { uid: this.uid++, def, built, lost: false, droppedAt: this.time, calmFor: 0 };
    this.items.push(p);
    this.index++;
    this.angle = 0; // each new item starts upright
    this.sinceDrop = 0;
    this.pileCalmFor = 0;
    this.scoredThisCalm = false;
    this.events.push({ type: 'drop', uid: p.uid });
    this.phase = this.index >= this.queue.length ? 'ending' : 'falling';
    return true;
  }

  // ---- simulation ------------------------------------------------------------------------
  /** Advance by a frame delta; runs fixed 1/120 s steps, capped per call. */
  update(dt: number): void {
    if (this.phase === 'over') return;
    this.acc += Math.min(dt, CFG.maxStepsPerUpdate * STEP);
    let n = 0;
    while (this.acc >= STEP - 1e-9 && n < CFG.maxStepsPerUpdate) { this.step(); this.acc -= STEP; n++; }
  }

  step(): void {
    if (this.phase === 'over') return;
    Matter.Engine.update(this.engine, STEP * 1000);
    this.time += STEP;
    this.sinceDrop += STEP;
    let allCalm = true;
    for (const p of this.items) {
      if (p.lost) continue;
      const b = p.built.body;
      if (b.position.y > CFG.lostY || Math.abs(b.position.x) > 420) {
        p.lost = true; // counted exactly once — the flag is never cleared
        this.losses++;
        this.events.push({ type: 'lost', uid: p.uid, losses: this.losses, x: b.position.x });
        Matter.Composite.remove(this.engine.world, b);
        continue;
      }
      if (Tower.isCalm(b)) p.calmFor += STEP; else { p.calmFor = 0; allCalm = false; }
    }
    if (allCalm) this.pileCalmFor += STEP; else { this.pileCalmFor = 0; this.scoredThisCalm = false; }
    const settled = this.pileCalmFor >= CFG.settleHold;
    if (settled && !this.scoredThisCalm) {
      this.scoredThisCalm = true;
      const prev = this.scored.height;
      this.scored = this.measure();
      this.events.push({ type: 'settled', ...this.scored, heightGain: this.scored.height - prev });
    }
    if (this.losses >= CFG.maxLosses && (this.phase === 'aim' || this.phase === 'falling')) {
      this.phase = 'ending';
      this.sinceDrop = 0; // the end window starts now
    }
    if (this.phase === 'falling' && (settled || this.sinceDrop >= CFG.settleWindow)) {
      this.phase = 'aim';
      this.aimX = this.clampAim(this.aimX);
      this.events.push({ type: 'ready' });
    } else if (this.phase === 'ending' && (settled || this.sinceDrop >= CFG.endWindow)) {
      this.final = this.measure();
      this.scored = this.final;
      this.phase = 'over';
      this.events.push({ type: 'over', ...this.final, losses: this.losses, dropped: this.index });
    }
  }

  private onCollide(pairs: Matter.Pair[]): void {
    for (const pr of pairs) {
      const a = pr.bodyA.parent, b = pr.bodyB.parent;
      const rel = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y) * 60;
      if (rel < 40) continue;
      const item = this.items.find((p) => p.built.body === a || p.built.body === b);
      if (!item) continue;
      const c = pr.collision.supports?.[0] ?? item.built.body.position;
      this.events.push({ type: 'impact', uid: item.uid, speed: rel, x: c.x, y: c.y });
    }
  }

  drainEvents(): GameEvent[] { const e = this.events; this.events = []; return e; }

  /** Run until the next item is available (or the round ends). For bots/tests. */
  runUntilReady(maxSeconds = 20): void {
    const start = this.time;
    while ((this.phase === 'falling' || this.phase === 'ending') && this.time - start < maxSeconds) this.step();
  }

  // ---- surface probe (bots, tests) -------------------------------------------------------
  /** Highest solid point (min y) at column x among retained items and the truck; +Infinity if nothing. */
  surfaceAt(x: number): number {
    let best = Infinity;
    const scan = (b: Matter.Body) => {
      const parts = b.parts.length > 1 ? b.parts.slice(1) : b.parts;
      for (const part of parts) {
        if (x < part.bounds.min.x || x > part.bounds.max.x) continue;
        const vs = part.vertices;
        for (let i = 0; i < vs.length; i++) {
          const p = vs[i], q = vs[(i + 1) % vs.length];
          if ((p.x - x) * (q.x - x) > 0 || p.x === q.x) { if (p.x === x) best = Math.min(best, p.y); continue; }
          const t = (x - p.x) / (q.x - p.x);
          best = Math.min(best, p.y + t * (q.y - p.y));
        }
      }
    };
    for (const s of this.statics) scan(s);
    for (const p of this.items) if (!p.lost) scan(p.built.body);
    return best;
  }
}

// ---- bots (balance checks) ----------------------------------------------------------------
export interface Choice { x: number; angle: number }

/** Careless: random position across the whole aim range and a random 45° rotation. */
export function randomBot(t: Tower, rng: Rng): Choice {
  const angle = rng.int(8) * CFG.rotStep;
  t.angle = angle;
  const [a, b] = t.aimRange(t.current, angle);
  return { x: a + rng.float() * (b - a), angle };
}

/** Careful: try flat orientations and positions fully over the bed; prefer low, level, centred landings. */
export function carefulBot(t: Tower): Choice {
  const def = t.current!;
  let best: Choice = { x: 0, angle: 0 }, bestCost = Infinity;
  for (const angle of [0, Math.PI / 2]) {
    const e = extentsAt(def, angle);
    const [a] = t.aimRange(def, angle);
    for (let x = a; x <= TRUCK.bedRight - 2 - e.maxX; x += 4) {
      const xs: number[] = [];
      for (let k = 0; k <= 8; k++) xs.push(x + e.minX + 2 + (e.maxX - e.minX - 4) * (k / 8));
      const ys = xs.map((sx) => t.surfaceAt(sx));
      if (ys.some((y) => !isFinite(y))) continue;
      const peak = Math.min(...ys), low = Math.max(...ys);
      const top = -peak + (e.maxY - e.minY);
      const rough = low - peak;
      const cost = top + 1.6 * rough + 0.15 * Math.abs(x) + (angle && def.id === 'plant' ? 80 : 0);
      if (cost < bestCost) { bestCost = cost; best = { x, angle }; }
    }
  }
  return best;
}

/** Play a whole round headless with a chooser; returns the final score info. */
export function playRound(seed: number, choose: (t: Tower) => Choice): ScoreInfo & { losses: number; dropped: number; seconds: number } {
  const t = new Tower(seed);
  while (t.phase !== 'over') {
    if (t.phase === 'aim') {
      const c = choose(t);
      t.angle = c.angle;
      t.setAim(c.x);
      t.drop();
    }
    t.runUntilReady(30);
    if (t.phase === 'ending') t.runUntilReady(30);
  }
  const f = t.final!;
  return { ...f, losses: t.losses, dropped: t.index, seconds: t.time };
}
