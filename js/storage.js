import { CHARACTER_BY_ID } from './characters.js';
import { CONFIG, createState } from './config.js';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = value => Number.isSafeInteger(value) && value >= 0 && value <= CONFIG.maxValue;

export function validateState(value) {
  if (!record(value) || ![1, CONFIG.saveVersion].includes(value.version)) throw new Error('지원하지 않는 저장 버전입니다.');
  if (!integer(value.coins) || !record(value.inventory)) throw new Error('코인 또는 보유 데이터가 올바르지 않습니다.');
  const state = createState(); state.coins = value.coins;
  for (const [id, count] of Object.entries(value.inventory)) {
    if (!CHARACTER_BY_ID.has(id) || !integer(count)) throw new Error('캐릭터 보유 데이터가 올바르지 않습니다.');
    if (count > 0) state.inventory[id] = count;
  }
  const ticketDraws = value.version === 1 ? 0 : value.stats?.ticketDraws;
  if (!record(value.stats) || !integer(value.stats.totalDraws) || !integer(value.stats.paidDraws) || !integer(ticketDraws)
    || value.stats.paidDraws + ticketDraws > value.stats.totalDraws || value.stats.totalDraws > value.stats.paidDraws * 2 + ticketDraws
    || Object.values(state.inventory).reduce((sum, count) => sum + count, 0) !== value.stats.totalDraws) {
    throw new Error('뽑기 통계가 보유 수량과 일치하지 않습니다.');
  }
  state.stats = { totalDraws: value.stats.totalDraws, paidDraws: value.stats.paidDraws, ticketDraws };
  if (value.version === CONFIG.saveVersion) {
    if (!integer(value.stamps) || value.stamps >= CONFIG.stampsPerTicket || !integer(value.tickets)
      || !Array.isArray(value.claimedMilestones) || new Set(value.claimedMilestones).size !== value.claimedMilestones.length
      || value.claimedMilestones.some(goal => !CONFIG.milestones.includes(goal)
        || Object.keys(state.inventory).length < goal)) throw new Error('보상 데이터가 올바르지 않습니다.');
    state.stamps = value.stamps; state.tickets = value.tickets;
    state.claimedMilestones = [...value.claimedMilestones];
  }
  if (value.history !== undefined) {
    if (!Array.isArray(value.history) || value.history.length > CONFIG.historyLimit) throw new Error('획득 기록이 올바르지 않습니다.');
    state.history = value.history.map(item => {
      if (!record(item) || !CHARACTER_BY_ID.has(item.id) || !state.inventory[item.id]
        || !Number.isSafeInteger(item.at) || item.at < 0
        || !Number.isInteger(item.originalRank) || item.originalRank < 0 || item.originalRank > 4
        || !['free', 'upgraded', 'reselected'].every(key => typeof item[key] === 'boolean')) {
        throw new Error('획득 기록 항목이 올바르지 않습니다.');
      }
      if (item.count !== undefined && (!integer(item.count) || item.count < 1 || item.count > state.inventory[item.id])) throw new Error('획득 수량이 올바르지 않습니다.');
      return { id: item.id, at: item.at, originalRank: item.originalRank,
        free: item.free, upgraded: item.upgraded, reselected: item.reselected,
        ticket: item.ticket === true, duplicate: item.duplicate === true,
        count: item.count ?? state.inventory[item.id] };
    });
  }
  if (value.settings !== undefined) {
    if (!record(value.settings) || typeof value.settings.reducedMotion !== 'boolean') throw new Error('설정이 올바르지 않습니다.');
    state.settings.reducedMotion = value.settings.reducedMotion;
    if (value.settings.soundEnabled !== undefined) {
      if (typeof value.settings.soundEnabled !== 'boolean') throw new Error('소리 설정이 올바르지 않습니다.');
      state.settings.soundEnabled = value.settings.soundEnabled;
    }
    if (value.settings.volume !== undefined) {
      if (!Number.isFinite(value.settings.volume) || value.settings.volume < 0 || value.settings.volume > 1) throw new Error('음량 설정이 올바르지 않습니다.');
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
    return { state: createState(), writable: false,
      message: `저장 데이터를 읽지 못했습니다. 기존 데이터는 보존됩니다. 현재 진행은 저장되지 않습니다. ${error.message}` };
  }
}
export function saveGame(storage, state) {
  try {
    const validated = validateState(state);
    storage.setItem(CONFIG.storageKey, JSON.stringify(validated));
    return { ok: true, message: '자동 저장 완료' };
  } catch {
    return { ok: false, message: '저장에 실패했습니다. 저장 공간과 브라우저 설정을 확인해 주세요. 현재 진행은 이 화면에 유지됩니다.' };
  }
}
