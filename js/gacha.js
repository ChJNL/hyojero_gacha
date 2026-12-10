import { CHARACTERS, RARITIES } from './characters.js';
import { CONFIG } from './config.js';
import { getEffects, getDrawCost } from './effects.js';

function random(rng) {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('난수는 0 이상 1 미만이어야 합니다.');
  return value;
}
const chance = (probability, rng) => probability > 0 && random(rng) < probability;

export function rollRank(rng = Math.random) {
  const value = random(rng) * 100;
  let boundary = 0;
  for (let rank = 0; rank < RARITIES.length; rank++) {
    boundary += RARITIES[rank].probability;
    if (value < boundary) return rank;
  }
  return RARITIES.length - 1;
}
function makeResult(effects, rng) {
  let rank = rollRank(rng);
  let reselected = false;
  if (chance(effects.reroll, rng)) {
    const alternative = rollRank(rng);
    reselected = alternative > rank;
    rank = Math.max(rank, alternative);
  }
  const originalRank = rank;
  const commonUpgrade = originalRank === 0 && chance(effects.commonUpgrade, rng);
  const lowUpgrade = originalRank <= 1 && chance(effects.lowUpgrade, rng);
  if (commonUpgrade || lowUpgrade) rank = Math.min(2, originalRank + 1);
  const pool = CHARACTERS.filter(character => character.rank === rank);
  const character = pool[Math.floor(random(rng) * pool.length)];
  return { id: character.id, originalRank, upgraded: rank > originalRank, reselected };
}

export function draw(state, rng = Math.random) {
  if (state.pendingDraw) return { ok: false, message: '먼저 미개봉 캡슐을 열어 주세요.' };
  const effects = getEffects(state);
  const cost = getDrawCost(effects);
  if (state.coins < cost) return { ok: false, message: '코인이 부족합니다. 작업장에 효제로를 배치해 주세요.' };
  if (state.stats.totalDraws > CONFIG.maxValue - 2 || state.stats.paidDraws >= CONFIG.maxValue) {
    return { ok: false, message: '최대 뽑기 횟수에 도달했습니다.' };
  }
  const results = [{ ...makeResult(effects, rng), free: false }];
  const refund = chance(effects.refund, rng) ? Math.floor(cost * CONFIG.refundRatio) : 0;
  if (chance(effects.extra, rng)) results.push({ ...makeResult(effects, rng), free: true });
  // Commit only after all random decisions succeed.
  state.coins = state.coins - cost + refund;
  state.stats.paidDraws++;
  state.stats.totalDraws += results.length;
  for (const result of results) {
    result.duplicate = (state.acquired[result.id] || 0) > 0;
    state.inventory[result.id] = (state.inventory[result.id] || 0) + 1;
    state.acquired[result.id] = (state.acquired[result.id] || 0) + 1;
    result.count = state.acquired[result.id];
    state.history.unshift({ ...result, at: Date.now() });
  }
  state.history = state.history.slice(0, CONFIG.historyLimit);
  const owned = Object.keys(state.acquired).length;
  const milestones = CONFIG.milestones.filter(goal => owned >= goal && !state.claimedMilestones.includes(goal));
  const milestoneReward = Math.floor(CONFIG.milestoneCoins * (10000 + Math.round(effects.coin * 10000)) / 10000) * milestones.length;
  state.coins = Math.min(CONFIG.maxValue, state.coins + milestoneReward);
  state.claimedMilestones.push(...milestones);
  const outcome = { ok: true, cost, refund, results, milestones, milestoneReward, completed: milestones.includes(CHARACTERS.length) };
  state.pendingDraw = outcome;
  return outcome;
}
