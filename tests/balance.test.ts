/**
 * Balance check: a careful-stacking bot vs a careless random-drop bot on the same seeds.
 * Numbers are recorded in docs/BALANCE.md (run `npx vitest run tests/balance.test.ts --silent=false`).
 */
import { expect, test } from 'vitest';
import { playRound, carefulBot, randomBot } from '../src/game/rules';
import { Rng } from '../src/engine/rng';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

test('careful stacking beats careless random drops across seeds', () => {
  const rows: string[] = [];
  let careSum = 0, randSum = 0, careWins = 0;
  for (const seed of SEEDS) {
    const c = playRound(seed, carefulBot);
    const rng = new Rng(seed * 7919);
    const r = playRound(seed, (t) => randomBot(t, rng));
    careSum += c.score; randSum += r.score;
    if (c.score > r.score) careWins++;
    rows.push(`| ${seed} | ${c.score} | ${c.retained} | ${c.height} | ${c.losses} | ${c.dropped} | ${r.score} | ${r.retained} | ${r.height} | ${r.losses} | ${r.dropped} |`);
    expect(c.score).toBe(c.retained * 10 + c.height);
    expect(r.score).toBe(r.retained * 10 + r.height);
  }
  console.log(['| seed | careful score | kept | height cm | lost | dropped | random score | kept | height cm | lost | dropped |', '|---|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n'));
  console.log(`mean careful ${(careSum / SEEDS.length).toFixed(1)}  mean random ${(randSum / SEEDS.length).toFixed(1)}  careful wins ${careWins}/${SEEDS.length}`);
  expect(careSum / SEEDS.length).toBeGreaterThan(1.3 * (randSum / SEEDS.length));
  expect(careWins).toBeGreaterThanOrEqual(Math.ceil(SEEDS.length * 0.75));
}, 120000);
