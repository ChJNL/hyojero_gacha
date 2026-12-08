import test from 'node:test';
import assert from 'node:assert/strict';
import { createState } from '../js/config.js';
import { CHARACTERS } from '../js/characters.js';
import { getEffects, getDrawCost, getCoinReward } from '../js/effects.js';
import { rollRank, draw, collectCoins } from '../js/gacha.js';

function sequence(...values) {
  return () => {
    assert.ok(values.length, '예상보다 많은 난수 호출');
    return values.shift();
  };
}
test('등급 확률 경계와 잘못된 난수', () => {
  for (const [value, expected] of [[0,0],[0.599999,0],[0.6,1],[0.849999,1],[0.85,2],[0.95,3],[0.99,4],[0.999999,4]]) {
    assert.equal(rollRank(() => value), expected);
  }
  for (const value of [-1, 1, NaN]) assert.throws(() => rollRank(() => value));
});
test('코인 부족은 상태와 난수에 영향을 주지 않는다', () => {
  const state = createState(); state.coins = 99;
  const before = structuredClone(state);
  assert.equal(draw(state, () => { throw Error('호출 금지'); }).ok, false);
  assert.deepEqual(state, before);
});
test('중복 획득은 수량만 늘리고 효과는 한 번 적용한다', () => {
  const state = createState(); state.inventory.negotiator = 5;
  assert.equal(getDrawCost(getEffects(state)), 97);
  draw(state, () => 0); draw(state, () => 0);
  assert.equal(state.inventory.potato, 2);
  assert.equal(state.coins, 806);
});
test('모든 보유 효과의 합산과 코인 보상 버림', () => {
  const state = createState();
  for (const character of CHARACTERS) state.inventory[character.id] = 9;
  const effects = getEffects(state);
  assert.equal(effects.coin, 0.5); assert.equal(effects.discount, 0.23);
  assert.equal(getDrawCost(effects), 77); assert.equal(getCoinReward(effects), 15);
  assert.equal(collectCoins(state), 15);
  assert.equal(getCoinReward({ coin: 0.05 }), 10);
});
test('환급은 할인 후 실제 지불액을 기준으로 버림한다', () => {
  const state = createState(); state.inventory = { negotiator: 1, fridge: 1, origin: 1 };
  const result = draw(state, sequence(0, 0, 0));
  assert.equal(result.cost, 87); assert.equal(result.refund, 26);
  assert.equal(state.coins, 939);
});
test('두 승급이 성공해도 일반은 희귀까지만 승급한다', () => {
  const state = createState(); state.inventory = { monday: 1, president: 1 };
  const result = draw(state, sequence(0, 0, 0, 0));
  assert.equal(result.results[0].id, 'radish');
});
test('전설 승급은 희귀를 영웅으로 올린다', () => {
  const state = createState(); state.inventory.president = 1;
  assert.equal(draw(state, sequence(0.6, 0, 0)).results[0].id, 'tofu');
});
test('무료 추가 뽑기는 1회만 제공하고 환급을 반복하지 않는다', () => {
  const state = createState(); state.inventory = { pork: 1, fridge: 1 };
  const result = draw(state, sequence(0, 0, 0, 0, 0, 0));
  assert.equal(result.results.length, 2); assert.equal(result.results[1].free, true);
  assert.equal(result.refund, 30); assert.equal(state.coins, 930);
  assert.deepEqual(state.stats, { totalDraws: 2, paidDraws: 1, ticketDraws: 0 });
});
test('중복 다섯 번으로 뽑기권을 받고 뽑기권 중복은 도장을 지급하지 않는다', () => {
  const state = createState();
  for (let i = 0; i < 6; i++) draw(state, () => 0);
  assert.equal(state.stamps, 0);
  assert.equal(state.tickets, 1);
  const coins = state.coins;
  const result = draw(state, () => 0, { useTicket: true });
  assert.equal(result.ok, true);
  assert.equal(result.stampsEarned, 0);
  assert.equal(state.coins, coins);
  assert.equal(state.tickets, 0);
  assert.equal(state.stats.ticketDraws, 1);
});
test('수집 보상은 목표마다 한 번 지급한다', () => {
  const state = createState();
  for (const value of [0, 0.2, 0.4, 0.6]) draw(state, sequence(0, value));
  const result = draw(state, sequence(0, 0.8));
  assert.deepEqual(result.milestones, [5]);
  assert.equal(result.milestoneReward, 200);
  assert.deepEqual(draw(state, () => 0).milestones, []);
});
test('새로 획득한 패시브는 다음 거래부터 적용한다', () => {
  const state = createState();
  const first = draw(state, sequence(0.95, 0.99));
  assert.equal(first.results[0].id, 'pork'); assert.equal(first.results.length, 1);
  assert.equal(draw(state, () => 0).results.length, 2);
});
test('재선택은 높은 등급을 고르고 동률에서는 처음 결과를 유지한다', () => {
  const state = createState(); state.inventory.imposter = 1;
  const result = draw(state, sequence(0, 0, 0.99, 0));
  assert.equal(result.results[0].id, 'origin'); assert.equal(result.results[0].reselected, true);
  assert.equal(draw(state, sequence(0.99, 0, 0, 0)).results[0].id, 'origin');
});
test('결과 생성 실패 시 거래를 부분 반영하지 않는다', () => {
  const state = createState(); const before = structuredClone(state);
  assert.throws(() => draw(state, sequence(0, 1)));
  assert.deepEqual(state, before);
});
