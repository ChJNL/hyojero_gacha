import { CHARACTER_BY_ID, RARITIES } from './characters.js';
import { CONFIG } from './config.js';
import { getEffects } from './effects.js';

export function assignedCount(state, id) {
  return state.work.slots.filter(slot => slot.id === id).length;
}
export function availableCount(state, id) {
  return (state.inventory[id] || 0) - assignedCount(state, id);
}
export function settleWork(state, now = Date.now()) {
  const elapsed = Math.max(0, now - state.work.updatedAt);
  state.work.updatedAt = now;
  const basis = 10000 + Math.round(getEffects(state).coin * 10000);
  const capUnits = (CONFIG.maxValue - state.coins) * 10000;
  let units = state.work.remainder;
  for (const slot of state.work.slots) {
    if (!slot.id) continue;
    const rarity = RARITIES[CHARACTER_BY_ID.get(slot.id).rank];
    const duration = slot.progressMs + elapsed;
    const cycles = Math.floor(duration / rarity.workPeriod);
    slot.progressMs = duration % rarity.workPeriod;
    units = Math.min(capUnits, units + cycles * rarity.workCoins * basis);
  }
  const coins = Math.min(CONFIG.maxValue - state.coins, Math.floor(units / 10000));
  state.coins += coins;
  state.stats.workCoins = Math.min(Number.MAX_SAFE_INTEGER, state.stats.workCoins + coins);
  state.work.remainder = state.coins === CONFIG.maxValue ? 0 : units % 10000;
  return coins;
}
export function assignWorker(state, index, id) {
  if (!Number.isInteger(index) || index < 0 || index >= CONFIG.workSlots || (id !== null && !CHARACTER_BY_ID.has(id))) {
    return { ok: false, message: '배치 정보를 확인해 주세요.' };
  }
  if (state.work.slots[index].id === id) return { ok: true, message: '이미 배치된 효제로입니다.' };
  if (id && availableCount(state, id) < 1) return { ok: false, message: '배치할 수 있는 개체가 없습니다.' };
  state.work.slots[index] = { id, progressMs: 0 };
  return { ok: true, message: id ? '효제로를 작업장에 배치했습니다.' : '효제로를 가방으로 돌려보냈습니다.' };
}
export function sellCharacters(state, id, quantity) {
  if (!CHARACTER_BY_ID.has(id) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > availableCount(state, id)) {
    return { ok: false, message: '판매할 수량을 확인해 주세요. 작업 중인 개체는 먼저 해제해야 합니다.' };
  }
  const amount = quantity * CONFIG.salePrice;
  const totalHeld = Object.values(state.inventory).reduce((sum, count) => sum + count, 0);
  if (totalHeld - quantity < 1) return { ok: false, message: '수익을 계속 얻을 수 있도록 마지막 효제로 1개체는 판매할 수 없습니다.' };
  if (state.coins + amount > CONFIG.maxValue) return { ok: false, message: '코인 보유 한도를 초과합니다. 코인을 사용하거나 판매 수량을 줄여 주세요.' };
  state.inventory[id] -= quantity;
  if (state.inventory[id] === 0) delete state.inventory[id];
  state.coins += amount;
  state.stats.soldCount += quantity; state.stats.salesCoins += amount;
  state.sales.unshift({ id, quantity, amount, at: Date.now() });
  state.sales = state.sales.slice(0, CONFIG.historyLimit);
  return { ok: true, message: `${quantity}개체를 판매하고 ${amount}코인을 받았습니다.` };
}
