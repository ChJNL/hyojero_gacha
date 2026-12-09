import { CHARACTERS, RARITIES } from './characters.js';
import { CONFIG } from './config.js';
import { getEffects, getDrawCost, getCoinReward } from './effects.js';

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

export function draw(state, rng = Math.random, { useTicket = false } = {}) {
  const effects = getEffects(state);
  const cost = useTicket ? 0 : getDrawCost(effects);
  if (useTicket && state.tickets < 1) return { ok: false, message: '무료 뽑기권이 아직 없습니다.' };
  if (state.coins < cost) return { ok: false, message: '코인이 부족합니다. 코인을 모아 주세요.' };
  if (state.stats.totalDraws > CONFIG.maxValue - 2 || state.stats.paidDraws >= CONFIG.maxValue || state.stats.ticketDraws >= CONFIG.maxValue) {
    return { ok: false, message: '최대 뽑기 횟수에 도달했습니다.' };
  }
  const results = [{ ...makeResult(effects, rng), free: useTicket, ticket: useTicket }];
  const refund = !useTicket && chance(effects.refund, rng) ? Math.floor(cost * CONFIG.refundRatio) : 0;
  if (!useTicket && chance(effects.extra, rng)) results.push({ ...makeResult(effects, rng), free: true, ticket: false });
  // Commit only after all random decisions succeed.
  state.coins = state.coins - cost + refund;
  if (useTicket) { state.tickets--; state.stats.ticketDraws++; }
  else state.stats.paidDraws++;
  state.stats.totalDraws += results.length;
  let stampsEarned = 0;
  let ticketsEarned = 0;
  for (const result of results) {
    result.duplicate = (state.acquired[result.id] || 0) > 0;
    state.inventory[result.id] = (state.inventory[result.id] || 0) + 1;
    state.acquired[result.id] = (state.acquired[result.id] || 0) + 1;
    result.count = state.acquired[result.id];
    if (result.duplicate && !useTicket) {
      stampsEarned++; state.stamps++;
      if (state.stamps >= CONFIG.stampsPerTicket) {
        state.stamps -= CONFIG.stampsPerTicket;
        state.tickets = Math.min(CONFIG.maxValue, state.tickets + 1); ticketsEarned++;
      }
    }
    state.history.unshift({ ...result, at: Date.now() });
  }
  state.history = state.history.slice(0, CONFIG.historyLimit);
  const owned = Object.keys(state.acquired).length;
  const milestones = CONFIG.milestones.filter(goal => owned >= goal && !state.claimedMilestones.includes(goal));
  const milestoneReward = Math.floor(CONFIG.milestoneCoins * (10000 + Math.round(effects.coin * 10000)) / 10000) * milestones.length;
  state.coins = Math.min(CONFIG.maxValue, state.coins + milestoneReward);
  state.claimedMilestones.push(...milestones);
  return { ok: true, cost, refund, results, useTicket, stampsEarned, ticketsEarned, milestones, milestoneReward, completed: milestones.includes(CHARACTERS.length) };
}

export function collectCoins(state) {
  const reward = Math.min(getCoinReward(getEffects(state)), CONFIG.maxValue - state.coins);
  state.coins += reward;
  return reward;
}
