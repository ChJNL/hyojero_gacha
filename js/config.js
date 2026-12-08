export const CONFIG = Object.freeze({
  initialCoins: 1000, drawCost: 100, collectCoins: 10,
  maxDiscount: 0.5, refundRatio: 0.3, historyLimit: 50,
  saveVersion: 2, storageKey: 'hyojero-gacha-v1',
  stampsPerTicket: 5, milestoneCoins: 200, milestones: [5, 10, 15, 20],
  maxValue: 1_000_000_000,
});
export function createState() {
  return {
    version: CONFIG.saveVersion, coins: CONFIG.initialCoins, inventory: {},
    stats: { totalDraws: 0, paidDraws: 0, ticketDraws: 0 }, history: [],
    stamps: 0, tickets: 0, claimedMilestones: [],
    settings: { reducedMotion: false, soundEnabled: true, volume: 0.45 },
  };
}
