import { CHARACTER_BY_ID, RARITIES } from './characters.js';
import { CONFIG, createState } from './config.js';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, max = CONFIG.maxValue) => Number.isSafeInteger(value) && value >= 0 && value <= max;
function quantities(value) {
  if (!record(value)) throw Error('캐릭터 수량이 올바르지 않습니다.');
  const result = {};
  for (const [id, count] of Object.entries(value)) {
    if (!CHARACTER_BY_ID.has(id) || !integer(count)) throw Error('캐릭터 수량이 올바르지 않습니다.');
    if (count > 0) result[id] = count;
  }
  return result;
}
export function validateState(value) {
  if (!record(value) || ![1, 2, CONFIG.saveVersion].includes(value.version)) throw Error('지원하지 않는 저장 버전입니다.');
  const legacy = value.version < CONFIG.saveVersion;
  const state = createState();
  if (!integer(value.coins)) throw Error('코인 데이터가 올바르지 않습니다.');
  state.coins = value.coins;
  state.inventory = quantities(value.inventory);
  state.acquired = legacy ? { ...state.inventory } : quantities(value.acquired);
  for (const [id, count] of Object.entries(state.inventory)) {
    if (count > (state.acquired[id] || 0)) throw Error('보유 수량이 누적 획득 수량을 초과합니다.');
  }
  const stats = value.stats;
  const ticketDraws = value.version === 1 ? 0 : stats?.ticketDraws;
  const soldCount = legacy ? 0 : stats?.soldCount;
  const salesCoins = legacy ? 0 : stats?.salesCoins;
  const workCoins = legacy ? 0 : stats?.workCoins;
  const totalAcquired = Object.values(state.acquired).reduce((sum, n) => sum + n, 0);
  const totalHeld = Object.values(state.inventory).reduce((sum, n) => sum + n, 0);
  if (!record(stats) || !integer(stats.totalDraws) || !integer(stats.paidDraws) || !integer(ticketDraws)
    || !integer(soldCount) || !integer(salesCoins, Number.MAX_SAFE_INTEGER) || !integer(workCoins, Number.MAX_SAFE_INTEGER)
    || stats.paidDraws + ticketDraws > stats.totalDraws || stats.totalDraws > stats.paidDraws * 2 + ticketDraws
    || totalAcquired !== stats.totalDraws || totalHeld + soldCount !== totalAcquired || salesCoins !== soldCount * CONFIG.salePrice) {
    throw Error('보유·판매·누적 획득 통계가 일치하지 않습니다.');
  }
  state.stats = { totalDraws: stats.totalDraws, paidDraws: stats.paidDraws, ticketDraws, soldCount, salesCoins, workCoins };
  if (value.version >= 2) {
    if (!integer(value.stamps) || value.stamps >= CONFIG.stampsPerTicket || !integer(value.tickets)
      || !Array.isArray(value.claimedMilestones) || new Set(value.claimedMilestones).size !== value.claimedMilestones.length
      || value.claimedMilestones.some(goal => !CONFIG.milestones.includes(goal) || Object.keys(state.acquired).length < goal)) throw Error('보상 데이터가 올바르지 않습니다.');
    state.stamps = value.stamps; state.tickets = value.tickets; state.claimedMilestones = [...value.claimedMilestones];
  }
  if (value.history !== undefined) {
    if (!Array.isArray(value.history) || value.history.length > CONFIG.historyLimit) throw Error('획득 기록이 올바르지 않습니다.');
    state.history = value.history.map(item => {
      if (!record(item) || !CHARACTER_BY_ID.has(item.id) || !state.acquired[item.id]
        || !integer(item.at, Number.MAX_SAFE_INTEGER) || !Number.isInteger(item.originalRank) || item.originalRank < 0 || item.originalRank >= RARITIES.length
        || !['free', 'upgraded', 'reselected'].every(key => typeof item[key] === 'boolean')) throw Error('획득 기록 항목이 올바르지 않습니다.');
      if (item.count !== undefined && (!integer(item.count) || item.count < 1 || item.count > state.acquired[item.id])) throw Error('획득 수량이 올바르지 않습니다.');
      return { id: item.id, at: item.at, originalRank: item.originalRank, free: item.free, upgraded: item.upgraded, reselected: item.reselected,
        ticket: item.ticket === true, duplicate: item.duplicate === true, count: item.count ?? state.acquired[item.id] };
    });
  }
  if (!legacy) {
    if (!record(value.work) || !integer(value.work.updatedAt, Number.MAX_SAFE_INTEGER)
      || !integer(value.work.remainder, 9999) || !Array.isArray(value.work.slots) || value.work.slots.length !== CONFIG.workSlots) throw Error('작업장 데이터가 올바르지 않습니다.');
    const used = {};
    state.work = { updatedAt: value.work.updatedAt, remainder: value.work.remainder, slots: value.work.slots.map(slot => {
      if (!record(slot) || (slot.id !== null && !CHARACTER_BY_ID.has(slot.id))) throw Error('배치된 캐릭터가 올바르지 않습니다.');
      const period = slot.id ? RARITIES[CHARACTER_BY_ID.get(slot.id).rank].workPeriod : 1;
      if (!integer(slot.progressMs, period - 1)) throw Error('작업 진행 시간이 올바르지 않습니다.');
      if (slot.id) { used[slot.id] = (used[slot.id] || 0) + 1; if (used[slot.id] > (state.inventory[slot.id] || 0)) throw Error('보유 수량보다 많이 배치되어 있습니다.'); }
      return { id: slot.id, progressMs: slot.progressMs };
    }) };
    if (!Array.isArray(value.sales) || value.sales.length > CONFIG.historyLimit) throw Error('판매 내역이 올바르지 않습니다.');
    state.sales = value.sales.map(sale => {
      if (!record(sale) || !state.acquired[sale.id] || !integer(sale.quantity) || sale.quantity < 1
        || sale.amount !== sale.quantity * CONFIG.salePrice || !integer(sale.at, Number.MAX_SAFE_INTEGER)) throw Error('판매 기록이 올바르지 않습니다.');
      return { id: sale.id, quantity: sale.quantity, amount: sale.amount, at: sale.at };
    });
  }
  if (value.settings !== undefined) {
    if (!record(value.settings) || typeof value.settings.reducedMotion !== 'boolean') throw Error('설정이 올바르지 않습니다.');
    state.settings.reducedMotion = value.settings.reducedMotion;
    if (value.settings.soundEnabled !== undefined) {
      if (typeof value.settings.soundEnabled !== 'boolean') throw Error('소리 설정이 올바르지 않습니다.');
      state.settings.soundEnabled = value.settings.soundEnabled;
    }
    if (value.settings.volume !== undefined) {
      if (!Number.isFinite(value.settings.volume) || value.settings.volume < 0 || value.settings.volume > 1) throw Error('음량 설정이 올바르지 않습니다.');
      state.settings.volume = value.settings.volume;
    }
  }
  return state;
}
export function loadGame(storage) {
  try {
    const raw = storage.getItem(CONFIG.storageKey);
    return { state: raw === null ? createState() : validateState(JSON.parse(raw)), writable: true, message: '' };
  } catch (error) {
    return { state: createState(), writable: false, message: `저장 데이터를 읽지 못했습니다. 기존 데이터는 보존됩니다. 현재 진행은 저장되지 않습니다. ${error.message}` };
  }
}
export function saveGame(storage, state) {
  try { storage.setItem(CONFIG.storageKey, JSON.stringify(validateState(state))); return { ok: true, message: '자동 저장 완료' }; }
  catch { return { ok: false, message: '저장에 실패했습니다. 저장 공간과 브라우저 설정을 확인해 주세요. 현재 진행은 이 화면에 유지됩니다.' }; }
}
