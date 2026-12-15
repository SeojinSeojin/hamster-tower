import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/600.css';
import './engine/styles.css';
import './game/game.css';
import * as THREE from 'three';
import { Stage } from './engine/stage';
import { Shell } from './engine/ui';
import { Tweens } from './engine/tween';
import { Particles } from './engine/particles';
import { runLoop, exposeTestHook, urlSeed } from './engine/loop';
import { randomSeed } from './engine/rng';
import { audio } from './engine/audio';
import { Tower, CFG, carefulBot, type GameEvent } from './game/rules';
import { type ItemDef } from './game/items';
import { TowerView, toWorld } from './game/view';

// Shell before Stage (Stage reads the HUD bar height).
const shell = new Shell({ title: 'Hamster Tower', ns: 'hamster-tower' });
const stage = new Stage(document.getElementById('app')!, {
  background: '#f3e7d3', pitch: 11, skyColor: '#fff7e8', groundColor: '#b39573', sunColor: '#ffe6c4', sunIntensity: 2.3, hemiIntensity: 1.55, shadowSize: 8,
});
stage.sun.position.set(-4, 10, 9);
stage.sun.shadow.normalBias = 0.035; // calmer self-shadowing on small bevelled items
stage.sun.shadow.bias = -0.0008;
stage.scene.fog = new THREE.Fog('#f3e7d3', 62, 80);
const tweens = new Tweens();
const fx = new Particles(stage.scene);
const view = new TowerView(stage.scene, tweens, fx);
audio.musicRoot = 60;
const fitCamera = () => (stage as unknown as { fit(w: number, h: number): void }).fit(window.innerWidth, window.innerHeight);

// ---- dock: next preview + actions ---------------------------------------------------------
const ICON = {
  ccw: '<svg viewBox="0 0 24 24"><path d="M8 5.5A8 8 0 1 1 4.6 14" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M3.5 3.8 8.3 5.4 6.7 10.2" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cw: '<svg viewBox="0 0 24 24"><path d="M16 5.5A8 8 0 1 0 19.4 14" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M20.5 3.8 15.7 5.4 17.3 10.2" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 4v12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M6.5 11 12 16.5 17.5 11" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 20.5h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
};
const dock = document.createElement('div');
dock.className = 'dock hidden';
dock.innerHTML = `
  <div class="next" aria-label="Next items"><span class="lbl">Next</span><div class="nx" id="next-0"></div><div class="nx second" id="next-1"></div></div>
  <div class="actions">
    <button class="act" id="btn-rotl" aria-label="Rotate left (Q)" title="Rotate left (Q)">${ICON.ccw}<span>Turn</span></button>
    <button class="act drop" id="btn-drop" aria-label="Drop (Space)" title="Drop (Space)">${ICON.drop}<span>Drop</span></button>
    <button class="act" id="btn-rotr" aria-label="Rotate right (E or right-click)" title="Rotate right (E / right-click)">${ICON.cw}<span>Turn</span></button>
  </div>`;
shell.root.appendChild(dock);
const btn = (id: string) => dock.querySelector(`#${id}`) as HTMLButtonElement;

function itemSvg(def: ItemDef | undefined): string {
  if (!def) return '';
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const shapes: string[] = [];
  for (const p of def.parts) {
    if (p.kind === 'rect') {
      minX = Math.min(minX, p.x - p.w / 2); maxX = Math.max(maxX, p.x + p.w / 2); minY = Math.min(minY, p.y - p.h / 2); maxY = Math.max(maxY, p.y + p.h / 2);
      shapes.push(`<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" rx="${p.chamfer ?? 0}" fill="${p.color}"/>`);
    } else if (p.kind === 'circle') {
      minX = Math.min(minX, p.x - p.r); maxX = Math.max(maxX, p.x + p.r); minY = Math.min(minY, p.y - p.r); maxY = Math.max(maxY, p.y + p.r);
      shapes.push(`<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="${p.color}"/>`);
    } else {
      for (const v of p.verts) { minX = Math.min(minX, p.x + v.x); maxX = Math.max(maxX, p.x + v.x); minY = Math.min(minY, p.y + v.y); maxY = Math.max(maxY, p.y + v.y); }
      shapes.push(`<polygon points="${p.verts.map((v) => `${p.x + v.x},${p.y + v.y}`).join(' ')}" fill="${p.color}"/>`);
    }
  }
  // fixed scale (120 cm across) so sizes compare honestly
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, s = 100;
  return `<svg viewBox="${cx - s / 2} ${cy - s / 2 * 0.9} ${s} ${s * 0.9}" role="img" aria-label="${def.name}"><title>${def.name}</title><g stroke="rgba(77,54,38,0.35)" stroke-width="1.5">${shapes.join('')}</g></svg>`;
}

// ---- state ---------------------------------------------------------------------------------
type Mode = 'intro' | 'play' | 'result';
let mode: Mode = 'intro';
let seed = urlSeed() ?? randomSeed();
let tower = new Tower(seed);
let best = shell.store.get('best', 0);
let lastResult: { score: number; newBest: boolean } | null = null;
let shownNext = '';
let dragging = false;
let lastHeightMilestone = 0;

function hud(): void {
  const s = tower.scored;
  shell.stat('score', 'Score', s.score);
  shell.stat('height', 'Height', `${(s.height / 100).toFixed(2)} m`);
  shell.stat('items', 'On truck', s.retained);
  shell.stat('lost', 'Lost', `${tower.losses}/${CFG.maxLosses}`);
  shell.stat('left', 'Left', tower.remaining);
  shell.stat('best', 'Best', best);
  const ready = mode === 'play' && tower.phase === 'aim';
  const aiming = mode === 'play' && (tower.phase === 'aim' || tower.phase === 'falling');
  btn('btn-drop').disabled = !ready;
  btn('btn-rotl').disabled = !aiming;
  btn('btn-rotr').disabled = !aiming;
  dock.classList.toggle('hidden', mode === 'intro');
  const key = tower.upcoming(2).map((d) => d.id).join(',') + '|' + mode;
  if (key !== shownNext) {
    shownNext = key;
    const up = tower.upcoming(2);
    dock.querySelector('#next-0')!.innerHTML = itemSvg(up[0]);
    dock.querySelector('#next-1')!.innerHTML = itemSvg(up[1]);
  }
}

let hintKey = '';
function hint(): void {
  let h = '';
  if (mode === 'play') {
    const cur = tower.current;
    if (tower.phase === 'aim' && cur) h = `${cur.name}: ${matchMedia('(pointer: coarse)').matches ? 'drag to aim, lift to drop' : 'move to aim, click to drop'}.`;
    else if (tower.phase === 'falling') h = 'Settling…';
    else if (tower.phase === 'ending') h = 'Waiting for the pile to settle…';
  }
  if (h !== hintKey) { hintKey = h; shell.setHint(h); }
}

function start(s: number): void {
  seed = s;
  tower = new Tower(seed);
  view.reset();
  lastResult = null; lastHeightMilestone = 0; dragging = false;
  mode = 'play';
  hud(); hint();
}

function showIntro(): void {
  shell.card(`<h2>Hamster Tower</h2>
    <p class="lead">Pack the tiny moving truck: drop each item so the pile stays balanced.</p>
    <ul><li><b>Aim:</b> drag / move the pointer, or ← →</li><li><b>Turn:</b> Turn buttons, Q / E or right-click</li><li><b>Drop:</b> release, click, Drop or Space</li></ul>
    <p>Score = 10 per item still on the truck + the settled height in cm. Three items off the truck ends the round.</p>`,
  [{ label: mode === 'play' ? 'Back to packing' : 'Play', primary: true, id: 'play', onClick: () => { if (mode !== 'play') start(seed); } }]);
}

function showResult(e: Extract<GameEvent, { type: 'over' }>): void {
  mode = 'result';
  const newBest = e.score > best;
  if (newBest) { best = e.score; shell.store.set('best', best); }
  lastResult = { score: e.score, newBest };
  hud(); hint();
  const why = e.losses >= CFG.maxLosses ? 'Three items tumbled off the truck.' : 'The truck is fully packed!';
  if (newBest) audio.win(); else audio.lose();
  window.setTimeout(() => {
    shell.card(`<h2>${e.losses >= CFG.maxLosses ? 'Oops, moving day!' : 'All packed!'}</h2>
      <p>${why}</p>
      <div class="big" id="final-score">${e.score}</div>
      ${newBest ? '<p class="record">New best!</p>' : `<p>Best ${best}</p>`}
      <div class="result-grid"><div><b>${e.retained}</b><span>On truck</span></div><div><b>${(e.height / 100).toFixed(2)} m</b><span>Height</span></div><div><b>${e.losses}</b><span>Lost</span></div></div>
      <p class="seed">Truck #${seed}</p>`,
    [
      { label: 'Retry', primary: true, id: 'btn-retry', onClick: () => start(seed) },
      { label: 'New truck', id: 'btn-new', onClick: () => start(randomSeed()) },
    ]);
  }, shell.reducedMotion ? 200 : 900);
}

// ---- events from the simulation -------------------------------------------------------------
function pop(text: string, at: THREE.Vector3, bad = false): void {
  const p = stage.toScreen(at);
  const el = document.createElement('div');
  el.className = bad ? 'pop bad' : 'pop';
  el.textContent = text;
  el.style.left = `${p.x}px`; el.style.top = `${Math.max(stage.insets.top + 20, p.y)}px`;
  shell.root.appendChild(el);
  window.setTimeout(() => el.remove(), 1200);
}

function handle(events: GameEvent[]): void {
  let prevScore = tower.scored.score;
  for (const e of events) {
    switch (e.type) {
      case 'drop': audio.swish(); break;
      case 'impact': {
        const p = tower.items.find((i) => i.uid === e.uid);
        audio.thud(Math.max(0.6, Math.min(2.5, (p?.def.depth ?? 40) / 30)));
        view.impact(e.x, e.y, e.speed);
        break;
      }
      case 'lost':
        view.lose(e.uid);
        view.react('flop');
        audio.invalid();
        if (stage) pop(`Lost ${e.losses}/${CFG.maxLosses}`, toWorld(Math.max(-120, Math.min(160, e.x)), -40), true);
        shell.toast(e.losses >= CFG.maxLosses ? 'Third one off — last settle…' : 'Oh no, it fell off!');
        break;
      case 'settled': {
        const gain = e.score - prevScore;
        prevScore = e.score;
        if (gain > 0) { pop(`+${gain}`, toWorld(0, -e.height - 10)); audio.pop(1 + Math.min(1, e.height / 400)); }
        const milestone = Math.floor(e.height / 100);
        if (milestone > lastHeightMilestone) {
          lastHeightMilestone = milestone;
          view.react('cheer'); audio.chime(3 + milestone, milestone);
          shell.toast(`${milestone} m tall and steady!`);
        } else if (e.heightGain >= 25) { view.react('cheer'); audio.chirp(1.1, 2); }
        break;
      }
      case 'ready': audio.tap(1.2); break;
      case 'over': showResult(e); break;
    }
  }
}

// ---- input ----------------------------------------------------------------------------------
const aimFromPointer = (ev: PointerEvent) => {
  const p = stage.pointOnWall(ev.clientX, ev.clientY, 0);
  if (p) tower.setAim(p.x * 100);
};
const canPlay = () => mode === 'play' && !shell.modalOpen;
function doDrop(): void {
  if (!canPlay()) return;
  if (!tower.drop()) { audio.invalid(); return; }
  hud();
}
function doRotate(dir: 1 | -1): void {
  if (!canPlay() || !(tower.phase === 'aim' || tower.phase === 'falling')) return;
  tower.rotate(dir); audio.tap(dir > 0 ? 1.1 : 0.95);
}
stage.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
stage.canvas.addEventListener('pointerdown', (ev) => {
  if (!canPlay()) return;
  if (ev.button === 2) { doRotate(1); return; }
  if (ev.button !== 0) return;
  dragging = true;
  stage.canvas.setPointerCapture(ev.pointerId);
  aimFromPointer(ev);
});
stage.canvas.addEventListener('pointermove', (ev) => {
  if (!canPlay()) return;
  if (dragging || ev.pointerType === 'mouse') aimFromPointer(ev);
});
stage.canvas.addEventListener('pointerup', (ev) => {
  if (!dragging) return;
  dragging = false;
  if (!canPlay()) return;
  aimFromPointer(ev);
  if (tower.phase === 'aim') doDrop();
});
stage.canvas.addEventListener('pointercancel', () => { dragging = false; });
btn('btn-drop').onclick = () => doDrop();
btn('btn-rotl').onclick = () => doRotate(-1);
btn('btn-rotr').onclick = () => doRotate(1);
window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') { if (!shell.modalOpen) start(seed); return; }
  if (!canPlay()) return;
  const step = e.shiftKey ? 20 : 8;
  if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { tower.setAim(tower.aimX - step); e.preventDefault(); }
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { tower.setAim(tower.aimX + step); e.preventDefault(); }
  else if (e.key === 'q' || e.key === 'Q') doRotate(-1);
  else if (e.key === 'e' || e.key === 'E' || e.key === 'ArrowUp') { doRotate(1); e.preventDefault(); }
  else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') { if (!e.repeat) doDrop(); e.preventDefault(); }
});

shell.onRestart = () => start(seed);
shell.onHelp = () => showIntro();
tweens.reduced = fx.reduced = shell.reducedMotion;
shell.onMotionChange = (r) => { tweens.reduced = fx.reduced = r; };

// layout: keep the truck clear of the HUD bar (top) and the dock (bottom)
const toastEl = shell.root.querySelector('#toast') as HTMLElement;
stage.onResize((w) => {
  stage.insets.bottom = w < 620 ? 150 : 140;
  stage.insets.left = stage.insets.right = w < 620 ? 6 : 24;
  toastEl.style.top = `${stage.insets.top + 6}px`;
  const sw = Math.max(50, w - stage.insets.left - stage.insets.right), sh = Math.max(50, window.innerHeight - stage.insets.top - stage.insets.bottom);
  view.safeAspect = sh / sw;
});
hud();
stage.setFocus(view.focus);
stage.resize();
showIntro();

exposeTestHook({
  state: () => ({
    mode, phase: tower.phase, seed, index: tower.index, remaining: tower.remaining, losses: tower.losses,
    score: tower.scored.score, retained: tower.scored.retained, height: tower.scored.height,
    aimX: tower.aimX, angle: tower.angle, current: tower.current?.id ?? null, next: tower.upcoming(2).map((d) => d.id),
    items: tower.items.length, onTruck: tower.retainedItems.length, pileTop: tower.pileTop(), hoverY: tower.hoverY(),
    final: tower.final, best, lastResult, modal: shell.modalOpen, hamster: view.hamsterReady,
  }),
  /** CSS-pixel position of a physics x (cm) at the current hover height. */
  aimToScreen: (x: number) => stage.toScreen(toWorld(x, tower.hoverY())),
  aimRange: () => tower.aimRange(),
  /** Read-only placement suggestion from the careful balance bot (x in cm, angle in rad). */
  suggest: () => (tower.phase === 'aim' ? carefulBot(tower) : null),
});

let lastFocusTop = 0;
runLoop((dt) => {
  if (mode !== 'intro' && !(mode === 'play' && shell.modalOpen)) tower.update(dt);
  handle(tower.drainEvents());
  view.sync(tower, dt);
  if (Math.abs(view.focus.max.y - lastFocusTop) > 0.002) { lastFocusTop = view.focus.max.y; stage.focus.copy(view.focus); fitCamera(); }
  tweens.update(dt); fx.update(dt);
  if (mode === 'play') { hud(); hint(); }
  stage.render();
});
