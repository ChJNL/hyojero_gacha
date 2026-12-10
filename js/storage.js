import { CHARACTER_BY_ID, RARITIES } from './characters.js';
import { CONFIG, createState } from './config.js';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, max = CONFIG.maxValue) => Number.isSafeInteger(value) && value >= 0 && value <= max;
function readSettings(value) {
  const settings = { ...createState().settings };
  if (record(value)) {
    if (typeof value.reducedMotion === 'boolean') settings.reducedMotion = value.reducedMotion;
    if (typeof value.soundEnabled === 'boolean') settings.soundEnabled = value.soundEnabled;
    if (Number.isFinite(value.volume) && value.volume >= 0 && value.volume <= 1) settings.volume = value.volume;
  }
  return settings;
}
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
  if (!record(value) || value.version !== CONFIG.saveVersion) throw Error('새 수익 체계에 맞게 게임 초기화가 필요합니다.');
  const state = createState();
  if (!integer(value.coins)) throw Error('코인 데이터가 올바르지 않습니다.');
  state.coins = value.coins; state.inventory = quantities(value.inventory); state.acquired = quantities(value.acquired);
  for (const [id, count] of Object.entries(state.inventory)) {
    if (count > (state.acquired[id] || 0)) throw Error('보유 수량이 누적 획득 수량을 초과합니다.');
  }
  const stats = value.stats;
  const totalAcquired = Object.values(state.acquired).reduce((sum, count) => sum + count, 0);
  const totalHeld = Object.values(state.inventory).reduce((sum, count) => sum + count, 0);
  if (!record(stats) || !integer(stats.totalDraws) || !integer(stats.paidDraws) || !integer(stats.soldCount)
    || !integer(stats.salesCoins, Number.MAX_SAFE_INTEGER) || !integer(stats.workCoins, Number.MAX_SAFE_INTEGER)
    || stats.paidDraws > stats.totalDraws || stats.totalDraws > stats.paidDraws * 2
    || totalAcquired !== stats.totalDraws || totalHeld + stats.soldCount !== totalAcquired || stats.salesCoins !== stats.soldCount * CONFIG.salePrice) throw Error('보유·판매·누적 획득 통계가 일치하지 않습니다.');
  state.stats = { totalDraws: stats.totalDraws, paidDraws: stats.paidDraws, soldCount: stats.soldCount, salesCoins: stats.salesCoins, workCoins: stats.workCoins };
  if (!Array.isArray(value.claimedMilestones) || new Set(value.claimedMilestones).size !== value.claimedMilestones.length
    || value.claimedMilestones.some(goal => !CONFIG.milestones.includes(goal) || Object.keys(state.acquired).length < goal)) throw Error('수집 보상 기록이 올바르지 않습니다.');
  state.claimedMilestones = [...value.claimedMilestones];
  const resultItem = item => {
    if (!record(item) || !CHARACTER_BY_ID.has(item.id) || !state.acquired[item.id]
      || !Number.isInteger(item.originalRank) || item.originalRank < 0 || item.originalRank >= RARITIES.length
      || !['free', 'upgraded', 'reselected', 'duplicate'].every(key => typeof item[key] === 'boolean')
      || !integer(item.count) || item.count < 1 || item.count > state.acquired[item.id]) throw Error('획득 결과가 올바르지 않습니다.');
    return { id: item.id, originalRank: item.originalRank, free: item.free, upgraded: item.upgraded, reselected: item.reselected, duplicate: item.duplicate, count: item.count };
  };
  if (!Array.isArray(value.history) || value.history.length > CONFIG.historyLimit) throw Error('획득 기록이 올바르지 않습니다.');
  state.history = value.history.map(item => {
    if (!integer(item?.at, Number.MAX_SAFE_INTEGER)) throw Error('획득 시간이 올바르지 않습니다.');
    return { ...resultItem(item), at: item.at };
  });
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
    if (!record(sale) || !state.acquired[sale.id] || !integer(sale.quantity) || sale.quantity < 1 || sale.amount !== sale.quantity * CONFIG.salePrice || !integer(sale.at, Number.MAX_SAFE_INTEGER)) throw Error('판매 기록이 올바르지 않습니다.');
    return { id: sale.id, quantity: sale.quantity, amount: sale.amount, at: sale.at };
  });
  if (value.pendingDraw !== null) {
    const pending = value.pendingDraw;
    if (!record(pending) || pending.ok !== true || !integer(pending.cost, CONFIG.drawCost) || pending.cost < 1
      || !integer(pending.refund, Math.floor(pending.cost * CONFIG.refundRatio)) || !integer(pending.milestoneReward)
      || !Array.isArray(pending.results) || pending.results.length < 1 || pending.results.length > 2
      || !Array.isArray(pending.milestones) || pending.milestones.some(goal => !state.claimedMilestones.includes(goal))
      || typeof pending.completed !== 'boolean') throw Error('미개봉 캡슐 기록이 올바르지 않습니다.');
    const results = pending.results.map(resultItem);
    if (results[0].free || (results[1] && !results[1].free)) throw Error('캡슐 결제 기록이 올바르지 않습니다.');
    state.pendingDraw = { ok: true, cost: pending.cost, refund: pending.refund, milestoneReward: pending.milestoneReward, milestones: [...pending.milestones], completed: pending.completed, results };
  }
  state.settings = readSettings(value.settings);
  return state;
}
export function loadGame(storage) {
  let raw;
  try { raw = storage.getItem(CONFIG.storageKey); }
  catch { return { state: createState(), writable: false, needsReset: false, message: '브라우저 저장소에 접근할 수 없습니다. 현재 진행은 저장되지 않습니다.' }; }
  if (raw === null) return { state: createState(), writable: true, needsReset: false, message: '' };
  let parsed;
  try {
    parsed = JSON.parse(raw);
    return { state: validateState(parsed), writable: true, needsReset: false, message: '' };
  } catch {
    const state = createState(); state.settings = readSettings(parsed?.settings);
    return { state, writable: true, needsReset: true, message: '이전 저장이 보관되어 있습니다. 업데이트 내역을 확인하고 초기화해야 새 게임을 시작할 수 있습니다.' };
  }
}
export function saveGame(storage, state) {
  try { storage.setItem(CONFIG.storageKey, JSON.stringify(validateState(state))); return { ok: true, message: '자동 저장 완료' }; }
  catch { return { ok: false, message: '저장에 실패했습니다. 저장 공간과 브라우저 설정을 확인해 주세요. 현재 진행은 이 화면에 유지됩니다.' }; }
}
export function resetGame(storage, settings, required = false) {
  try {
    const raw = storage.getItem(CONFIG.storageKey);
    let backupKey = required ? CONFIG.resetBackupKey : `${CONFIG.storageKey}-manual-backup`;
    if (raw !== null) {
      const previous = storage.getItem(backupKey);
      let alreadyBackedUp = false;
      if (required && previous !== null) {
        try { alreadyBackedUp = JSON.parse(previous).raw === raw; } catch { /* Preserve an older backup even if its format differs. */ }
        if (!alreadyBackedUp) backupKey = `${backupKey}-${Date.now()}`;
      }
      if (!alreadyBackedUp) storage.setItem(backupKey, JSON.stringify({ at: Date.now(), raw }));
    }
    const state = createState(); state.settings = readSettings(settings);
    const saved = saveGame(storage, state);
    if (!saved.ok) return saved;
    return { ok: true, state };
  } catch { return { ok: false, message: '기존 기록을 백업하지 못했습니다. 저장 공간과 브라우저 설정을 확인해 주세요. 기록은 삭제하지 않았습니다.' }; }
}
