import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../js/config.js';
import { draw, collectCoins } from '../js/gacha.js';
import { validateState } from '../js/storage.js';
import { getProgress, getCollection } from '../js/collection.js';

test('5,000회 플레이에서 코인·수량·통계·저장 복원이 일치한다', () => {
  let seed = 123456;
  const rng = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  let state = createState();
  for (let i = 0; i < 5000; i++) {
    while (state.coins < 100) collectCoins(state);
    const result = draw(state, rng);
    assert.equal(result.ok, true);
    assert.ok(result.cost >= 77 && result.cost <= 100);
    assert.ok(result.results.length >= 1 && result.results.length <= 2);
    assert.ok(state.coins >= 0);
    if (i % 25 === 0) state = validateState(JSON.parse(JSON.stringify(state)));
  }
  assert.deepEqual(validateState(state), state);
  assert.equal(state.stats.paidDraws, 5000);
  assert.equal(Object.values(state.inventory).reduce((sum, count) => sum + count, 0), state.stats.totalDraws);
  assert.equal(getProgress(state).owned, 20);
  assert.equal(getProgress(state).percent, 100);
  assert.equal(getCollection(state, 'hero', true).length, 4);
  assert.equal(state.history.length, 50);
});
