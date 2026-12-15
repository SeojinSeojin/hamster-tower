/**
 * Hamster Tower smoke route — real pointer input only (mouse on desktop, CDP touch events on the phone):
 * intro → Play; aim + drop several items by drag/release (and click / Drop button); rotate with the
 * Turn button (+ right-click and Q on desktop); reach a settled score; then drop items off the tailgate
 * until three are lost → wait for the final settle → result card → Retry resets the world.
 */
export async function play({ page, base, shot, check, state, mobile }) {
  const SEED = 7;
  await page.goto(base + `?test&seed=${SEED}`);
  await page.waitForSelector('#play', { state: 'visible' });
  await page.waitForFunction(() => window.__game?.state().hamster, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  await shot('01-intro');
  await tapEl(page, '#play', mobile);
  await page.waitForFunction(() => window.__game.state().mode === 'play');
  let s = await state();
  check('round starts empty', s.phase === 'aim' && s.items === 0 && s.losses === 0 && s.score === 0 && s.current === 'box', `next=${s.next}`);

  const hook = (fn, ...args) => page.evaluate(([f, a]) => window.__game[f](...a), [fn, args]);
  const cdp = mobile ? await page.context().newCDPSession(page) : null;
  const touch = async (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 }] : [] });
  const waitReady = () => page.waitForFunction(() => { const s = window.__game.state(); return s.phase === 'aim' || s.phase === 'over'; }, null, { timeout: 15000 });

  /** Real drag from a start x to a target x (cm) and release = drop. */
  async function dragDrop(fromX, toX) {
    const a = await hook('aimToScreen', fromX), b = await hook('aimToScreen', toX);
    if (mobile) {
      await touch('touchStart', a);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }); await page.waitForTimeout(16); }
      await touch('touchEnd');
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 6 });
      await page.mouse.up();
    }
  }

  // 1) careful drops by drag/release
  const targets = [-75, 40, -60, 50, -10];
  for (let i = 0; i < targets.length; i++) {
    const before = await state();
    await dragDrop(0, targets[i]);
    await page.waitForTimeout(60);
    s = await state();
    check(`drag-release drops item ${i + 1}`, s.items === before.items + 1, `aimX=${s.aimX.toFixed(0)} target=${targets[i]}`);
    if (i === 1) { await page.waitForTimeout(250); await shot('02-falling'); }
    await waitReady();
  }
  // 2) rotate with the Turn button (and right-click / Q on desktop), then drop with the Drop button
  s = await state();
  const a0 = s.angle;
  await tapEl(page, '#btn-rotr', mobile);
  s = await state();
  check('Turn button rotates the hovering item 45°', Math.abs(s.angle - (a0 + Math.PI / 4)) < 1e-6, `angle=${s.angle.toFixed(3)}`);
  if (!mobile) {
    const p = await hook('aimToScreen', s.aimX);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    s = await state();
    check('right-click rotates', Math.abs(s.angle - (a0 + Math.PI / 2)) < 1e-6);
    await page.keyboard.press('q');
    s = await state();
    check('Q rotates back', Math.abs(s.angle - (a0 + Math.PI / 4)) < 1e-6);
  }
  await tapEl(page, '#btn-rotr', mobile);
  s = await state();
  const turned = s.angle;
  // aim by a tap-free drag that ends over the dock? no — aim with a short pointer move then use the Drop button
  if (mobile) {
    const p = await hook('aimToScreen', 20);
    await touch('touchStart', p); await touch('touchMove', { x: p.x + 2, y: p.y }); await touch('touchCancel');
  } else {
    const p = await hook('aimToScreen', 20);
    await page.mouse.move(p.x, p.y, { steps: 3 });
  }
  await page.waitForTimeout(100);
  await shot('03-aim-rotated');
  const nb = (await state()).items;
  await tapEl(page, '#btn-drop', mobile);
  s = await state();
  check('Drop button drops the rotated item', s.items === nb + 1 && Math.abs(turned - Math.PI / 2 - a0) < 1e-6, `items=${s.items}`);
  await waitReady();
  // 3) settled scoring
  await page.waitForFunction(() => window.__game.state().score > 0, null, { timeout: 8000 });
  await page.waitForTimeout(700);
  s = await state();
  check('settled score counts retained items + height', s.score === s.retained * 10 + s.height && s.retained >= 4 && s.height > 0, `score=${s.score} retained=${s.retained} height=${s.height} losses=${s.losses}`);
  const scoreText = await page.textContent('#stat-score .value');
  check('HUD shows the score', Number(scoreText) === s.score, `hud=${scoreText}`);
  await shot('04-stack');

  // 4) careless drops off the tailgate until three are lost
  let guard = 0;
  while ((await state()).phase !== 'over' && guard++ < 16) {
    s = await state();
    if (s.phase !== 'aim') { await waitReady(); continue; }
    const [, hi] = await hook('aimRange');
    if (mobile) { const p = await hook('aimToScreen', hi); await touch('touchStart', p); await touch('touchEnd'); }
    else { const p = await hook('aimToScreen', hi); await page.mouse.click(p.x, p.y); }
    if (guard === 2) { await page.waitForTimeout(500); await shot('05-tumble'); }
    await waitReady();
  }
  s = await state();
  check('three losses end the round after the final settle', s.phase === 'over' && s.losses >= 3 && s.final != null, `losses=${s.losses} final=${JSON.stringify(s.final)}`);
  check('final score only counts retained items', s.final.score === s.final.retained * 10 + s.final.height && s.final.retained <= s.onTruck);
  await page.waitForSelector('#btn-retry', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
  const shown = Number(await page.textContent('#final-score'));
  check('result card shows final score + best saved', shown === s.final.score && s.best >= shown, `shown=${shown} best=${s.best}`);
  await shot('06-result');
  await tapEl(page, '#btn-retry', mobile);
  await page.waitForTimeout(300);
  s = await state();
  check('Retry resets the world', s.phase === 'aim' && s.items === 0 && s.losses === 0 && s.score === 0 && s.seed === SEED && !s.modal && s.current === 'box');
  await shot('07-retry');

  // 5) careful stacking with real input (rotate via Turn button, aim + release) → a tall settled pile
  for (let i = 0; i < 14; i++) {
    s = await state();
    if (s.phase !== 'aim') break;
    const sug = await hook('suggest');
    const turns = Math.round(sug.angle / (Math.PI / 4));
    for (let k = 0; k < turns; k++) await tapEl(page, '#btn-rotr', mobile);
    await dragDrop(sug.x - 30, sug.x);
    await waitReady();
  }
  await page.waitForTimeout(900);
  s = await state();
  check('careful real-input stacking keeps items and builds height', s.retained >= 8 && s.height >= 150, `score=${s.score} retained=${s.retained} height=${s.height} losses=${s.losses}`);
  await shot('08-tall-stack');
}

async function tapEl(page, sel, mobile) {
  const box = await page.locator(sel).boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}
