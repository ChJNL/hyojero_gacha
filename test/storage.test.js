import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, CONFIG } from '../js/config.js';
import { loadGame, saveGame, validateState } from '../js/storage.js';
import { draw } from '../js/gacha.js';

function memory() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}
test('신규 상태와 실제 거래 결과를 저장 후 동일하게 복원한다', () => {
  const storage = memory(); assert.deepEqual(loadGame(storage).state, createState());
  const state = createState(); draw(state, () => 0);
  assert.equal(saveGame(storage, state).ok, true);
  assert.deepEqual(loadGame(storage).state, state);
});
test('선택 항목 누락은 기본값으로 복원한다', () => {
  const state = createState(); delete state.settings; delete state.history;
  assert.deepEqual(validateState(state), createState());
});
test('손상 데이터와 미래 버전은 원본을 유지하고 자동 저장을 막는다', () => {
  for (const raw of ['{', 'null', JSON.stringify({ ...createState(), version: CONFIG.saveVersion + 1 })]) {
    const storage = memory(); storage.setItem(CONFIG.storageKey, raw);
    const loaded = loadGame(storage);
    assert.equal(loaded.writable, false); assert.ok(loaded.message);
    assert.equal(storage.getItem(CONFIG.storageKey), raw);
  }
});
test('버전 1 저장을 코인과 보유 기록을 유지하며 이전한다', () => {
  const old = {
    version: 1, coins: 900, inventory: { potato: 1 },
    stats: { totalDraws: 1, paidDraws: 1 }, history: [],
    settings: { reducedMotion: true },
  };
  const state = validateState(old);
  assert.equal(state.version, CONFIG.saveVersion);
  assert.equal(state.coins, 900);
  assert.deepEqual(state.inventory, old.inventory);
  assert.deepEqual(state.stats, { totalDraws: 1, paidDraws: 1, ticketDraws: 0 });
  assert.equal(state.settings.reducedMotion, true);
  assert.equal(state.tickets, 0);
});
test('음수·무한값·알 수 없는 캐릭터·불일치 통계를 거부한다', () => {
  for (const mutate of [
    state => { state.coins = -1; }, state => { state.coins = Infinity; },
    state => { state.inventory.unknown = 1; }, state => { state.inventory.potato = 0.5; },
    state => { state.stats.totalDraws = 1; }, state => { state.history = [null]; },
  ]) { const state = createState(); mutate(state); assert.throws(() => validateState(state)); }
});
test('브라우저 저장소 접근 거부와 용량 부족을 처리한다', () => {
  const storage = { getItem() { throw Error('접근 거부'); }, setItem() { throw Error('용량 부족'); } };
  assert.equal(loadGame(storage).writable, false);
  assert.equal(saveGame(storage, createState()).ok, false);
});
