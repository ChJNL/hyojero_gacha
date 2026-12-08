export const CONFIG = Object.freeze({
  initialCoins: 1000, drawCost: 100, collectCoins: 10,
  maxDiscount: 0.5, refundRatio: 0.3, historyLimit: 50,
  saveVersion: 1, storageKey: 'hyojero-gacha-v1',
  maxValue: 1_000_000_000,
});
export function createState() {
  return {
    version: CONFIG.saveVersion, coins: CONFIG.initialCoins, inventory: {},
    stats: { totalDraws: 0, paidDraws: 0 }, history: [],
    settings: { reducedMotion: false },
  };
}
