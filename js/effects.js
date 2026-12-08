import { CHARACTERS } from './characters.js';
import { CONFIG } from './config.js';

export function getEffects(state) {
  const result = { coin: 0, discount: 0, refund: 0, commonUpgrade: 0, lowUpgrade: 0, extra: 0, reroll: 0 };
  for (const character of CHARACTERS) {
    if (!(state.inventory[character.id] > 0)) continue;
    for (const [key, value] of Object.entries(character.effect)) result[key] += value;
  }
  for (const key of Object.keys(result)) result[key] = Math.round(result[key] * 10000) / 10000;
  result.discount = Math.min(CONFIG.maxDiscount, result.discount);
  return result;
}
export function getDrawCost(effects) {
  return Math.ceil(CONFIG.drawCost * (10000 - Math.round(effects.discount * 10000)) / 10000);
}
export function getCoinReward(effects) {
  return Math.floor(CONFIG.collectCoins * (10000 + Math.round(effects.coin * 10000)) / 10000);
}
