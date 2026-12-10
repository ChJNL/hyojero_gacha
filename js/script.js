import { CHARACTER_BY_ID, CHARACTERS, RARITIES, getCharacterImage } from './characters.js';
import { CONFIG, createState } from './config.js';
import { settleWork } from './work.js';
import { startOwnership } from './ownership.js';
import { createManagement } from './management.js';
import { createUpdates } from './updates.js';
import { getEffects, getDrawCost } from './effects.js';
import { draw } from './gacha.js';
import { getCollection, getProgress } from './collection.js';
import { loadGame, saveGame, resetGame } from './storage.js';
import { configureSound, unlockSound, playSound } from './audio.js';

const $ = id => document.getElementById(id);
const number = value => value.toLocaleString('ko-KR');
const percent = value => `${Math.round(value * 100)}%`;
const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const loaded = loadGame(storage);
let state = loaded.state, writable = loaded.writable, needsReset = loaded.needsReset;
let hasControl = false, rarity = 'all', ownedOnly = false, busy = false;
let currentOutcome = null, toastTimer, updates = null;
const phaseTimers = new Set();
const reduced = () => state.settings.reducedMotion || systemReduced.matches;
const canPlay = () => hasControl && !needsReset;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function image(src, alt, className, eager = false) {
  const node = element('img', className);
  node.src = src; node.alt = alt; node.width = 240; node.height = 240;
  node.loading = eager ? 'eager' : 'lazy'; node.decoding = 'async'; return node;
}
function badge(character) {
  const rank = RARITIES[character.rank]; return element('span', 'rarity-badge', `${rank.symbol} ${rank.name}`);
}
function notify(message) {
  clearTimeout(toastTimer); $('game-message').textContent = message;
  $('game-message').classList.add('visible');
  toastTimer = setTimeout(() => $('game-message').classList.remove('visible'), 2600);
}
function warning(message) { $('storage-warning').hidden = !message; $('storage-warning').textContent = message; }
function persist() {
  if (needsReset) { $('save-status').textContent = '초기화 확인 대기'; return { ok: false }; }
  if (!hasControl) { $('save-status').textContent = '다른 탭에서 진행 중'; return { ok: false }; }
  if (!writable) { $('save-status').textContent = '자동 저장 중지'; return { ok: false }; }
  const result = saveGame(storage, state); $('save-status').textContent = result.ok ? result.message : '저장 실패';
  warning(result.ok ? '' : result.message); return result;
}
function card(character, count, result) {
  const seen = result ? count : (state.acquired[character.id] || 0);
  const owned = seen > 0;
  const node = element(result ? 'article' : 'button', `character-card rarity-${character.rarity}${owned ? '' : ' locked'}`);
  if (!result) {
    node.type = 'button';
    node.setAttribute('aria-label', owned ? `${character.name}, ${RARITIES[character.rank].name}, 보유 ${count}개체. 정보 보기` : `${RARITIES[character.rank].name} 미발견 캐릭터`);
    node.addEventListener('click', () => openDetail(character));
  }
  node.append(badge(character), image(owned ? getCharacterImage(character, seen) : './assets/images/unknown.svg', '', 'character-portrait', Boolean(result)));
  node.append(element('h3', '', owned ? character.name : '미발견 캐릭터'));
  node.append(element('p', 'character-count', owned ? `보유 ${number(state.inventory[character.id] || 0)} · 누적 ${number(seen)}` : '아직 획득하지 않았습니다.'));
  if (result) {
    if (character.rank >= 2) node.append(element('span', 'card-rank-aura'));
    node.prepend(element('span', 'new-sticker', result.duplicate ? '중복 획득' : '신규 획득'));
    node.append(element('p', 'character-description', character.description));
    const labels = [result.free ? '패시브 추가 뽑기' : '', result.upgraded ? '한 단계 승급' : '', result.reselected ? '높은 후보 선택' : ''].filter(Boolean);
    if (labels.length) node.append(element('p', 'result-label', labels.join(' · ')));
  }
  return node;
}
function renderCollection() {
  const collection = getCollection(state, rarity, ownedOnly);
  $('collection-grid').replaceChildren(...collection.map(character => card(character, character.count)));
  if (!collection.length) $('collection-grid').append(element('p', 'empty-collection', '조건에 맞는 캐릭터가 없습니다.'));
  for (const button of $('rarity-filters').children) button.setAttribute('aria-pressed', String(button.dataset.rarity === rarity));
}
function renderHistory() {
  const rows = state.history.slice(0, 8).map(item => {
    const character = CHARACTER_BY_ID.get(item.id), row = element('li', `rarity-${character.rarity}`);
    row.append(image(getCharacterImage(character, item.count), '', 'history-thumb'), element('span', '', `${character.name}${item.free ? ' · 추가' : ''}`)); return row;
  });
  $('history-list').replaceChildren(...rows);
  if (!rows.length) $('history-list').append(element('li', '', '획득 기록이 없습니다.'));
}
function render({ collection = true } = {}) {
  const effects = getEffects(state), cost = getDrawCost(effects), progress = getProgress(state);
  $('header-coins').textContent = state.coins >= 100000000 ? `${(state.coins / 100000000).toFixed(1)}억` : state.coins >= 100000 ? `${(state.coins / 10000).toFixed(1)}만` : number(state.coins);
  $('header-coins').parentElement.setAttribute('aria-label', `보유 코인 ${number(state.coins)}`);
  $('header-coins').parentElement.title = `${number(state.coins)}코인`;
  $('draw-button').firstElementChild.textContent = state.pendingDraw ? '미개봉 캡슐 확인' : '뽑기';
  $('draw-cost').textContent = state.pendingDraw ? '결제 완료' : `${number(cost)} 코인`;
  $('draw-button').disabled = !canPlay() || busy || (!state.pendingDraw && state.coins < cost);
  $('draw-help').textContent = needsReset ? '업데이트 내역을 확인하고 초기화한 뒤 시작해 주세요.' : state.pendingDraw ? '미개봉 캡슐은 추가 비용 없이 확인할 수 있습니다.' : state.coins < cost ? '코인이 부족합니다. 작업장에 효제로를 배치해 주세요.' : '캡슐 열기 버튼을 눌러 획득 결과를 확인하세요.';
  $('owned-count').textContent = progress.owned; $('collection-total').textContent = `${progress.owned}/${progress.total}`;
  $('progress-percent').textContent = `${Number(progress.percent.toFixed(1))}%`;
  $('collection-progress').max = progress.total; $('collection-progress').value = progress.owned;
  $('collection-progress').setAttribute('aria-label', `${progress.total}종 중 ${progress.owned}종 수집`);
  const goal = CONFIG.milestones.find(value => !state.claimedMilestones.includes(value));
  $('milestone-next').textContent = goal ? `${goal}종 수집 보상: 기본 ${CONFIG.milestoneCoins}코인${effects.coin ? ` (+${percent(effects.coin)})` : ''}` : '모든 수집 목표를 달성했습니다.';
  $('draw-stat').textContent = `총 획득 ${number(state.stats.totalDraws)}회 · 유료 뽑기 ${number(state.stats.paidDraws)}회`;
  const rows = [
    ['코인 획득량', effects.coin, `+${percent(effects.coin)}`], ['뽑기 비용 할인', effects.discount, `−${percent(effects.discount)}`],
    ['30% 환급 확률', effects.refund, percent(effects.refund)], ['일반 → 희귀 확률', effects.commonUpgrade, percent(effects.commonUpgrade)],
    ['일반·희귀 승급 확률', effects.lowUpgrade, percent(effects.lowUpgrade)], ['추가 뽑기 확률', effects.extra, percent(effects.extra)],
    ['높은 결과 재선택 확률', effects.reroll, percent(effects.reroll)],
  ];
  $('effects-list').replaceChildren();
  for (const [label, value, formatted] of rows) {
    if (!value) continue;
    const row = element('div', 'effect-row'); row.append(element('span', '', label), element('strong', '', formatted)); $('effects-list').append(row);
  }
  if (!$('effects-list').children.length) $('effects-list').append(element('p', 'effect-empty', '활성화된 패시브가 없습니다.'));
  $('draw-again').disabled = !canPlay() || busy || state.coins < cost;
  $('again-cost').textContent = `${cost} 코인`;
  if (currentOutcome && !busy && $('result-dialog').open) $('result-summary').textContent = `${currentOutcome.cost}코인 사용 · 현재 보유 ${number(state.coins)}코인`;
  $('sound-enabled').checked = state.settings.soundEnabled;
  $('sound-toggle').textContent = state.settings.soundEnabled ? '소리 켬' : '무음';
  $('sound-toggle').setAttribute('aria-pressed', String(state.settings.soundEnabled));
  $('sound-toggle').setAttribute('aria-label', state.settings.soundEnabled ? '소리 끄기' : '소리 켜기');
  $('sound-volume').value = Math.round(state.settings.volume * 100); $('volume-output').textContent = `${Math.round(state.settings.volume * 100)}%`;
  $('reduced-motion').checked = state.settings.reducedMotion;
  for (const id of ['sound-toggle', 'sound-enabled', 'sound-volume', 'reduced-motion']) $(id).disabled = !canPlay();
  $('reset-button').disabled = !hasControl;
  $('open-capsule').disabled = !canPlay();
  $('balance-reset-banner').hidden = !needsReset;
  document.body.classList.toggle('reduce-motion', reduced()); configureSound(state.settings);
  if (collection) { renderCollection(); renderHistory(); management.render(); } else management.updateWork();
  if (needsReset) {
    $('save-status').textContent = '초기화 확인 대기';
    $('header-coins').textContent = '대기';
    $('header-coins').parentElement.setAttribute('aria-label', '이전 저장 보존 중, 초기화 확인 대기');
    $('header-coins').parentElement.title = '이전 저장 보존 중';
    $('owned-count').textContent = '—'; $('progress-percent').textContent = '대기';
    $('collection-total').textContent = '초기화 대기'; $('bag-count').textContent = '초기화 대기';
    $('draw-stat').textContent = '이전 기록은 초기화 확인 전까지 보존됩니다.';
    for (const id of ['bag-summary-total', 'bag-summary-assigned', 'bag-summary-available']) $(id).textContent = '—';
    $('bag-grid').replaceChildren(element('p', 'empty-collection', '업데이트 내용을 확인하고 초기화한 뒤 가방을 이용할 수 있습니다.'));
  }
  updates?.refreshResetState();
}
function openDetail(character) {
  const count = state.acquired[character.id] || 0, rank = RARITIES[character.rank];
  playSound('click'); $('detail-content').className = `rarity-${character.rarity}`;
  $('detail-content').replaceChildren(badge(character), image(count ? getCharacterImage(character, count) : './assets/images/unknown.svg', '', '', true));
  $('detail-title').textContent = count ? character.name : '미발견 캐릭터';
  $('detail-effect').textContent = count ? character.description : '획득 후 상세 정보를 확인할 수 있습니다.';
  $('detail-count').textContent = count ? `보유 ${state.inventory[character.id] || 0}개체 · 누적 ${count}회 · 작업 수익 ${rank.workPeriod / 1000}초당 기본 ${rank.workCoins}코인` : '아직 획득하지 않았습니다.';
  $('detail-dialog').showModal();
}
function later(callback, delay) { const timer = setTimeout(() => { phaseTimers.delete(timer); callback(); }, delay); phaseTimers.add(timer); }
function clearPhases() { for (const timer of phaseTimers) clearTimeout(timer); phaseTimers.clear(); }
function showCapsule() {
  if (!busy || !currentOutcome) return;
  clearPhases(); $('reveal-stage').className = 'reveal-stage ready';
  $('result-title').textContent = '미개봉 캡슐';
  $('reveal-image').src = './assets/images/capsule.svg'; $('reveal-image').alt = '미개봉 캡슐';
  $('reveal-caption').textContent = '캡슐 열기 버튼을 눌러 결과를 확인하세요.';
  $('open-capsule').hidden = false; $('skip-animation').hidden = true;
  if (!document.hidden && $('result-dialog').open) $('open-capsule').focus({ preventScroll: true });
}
function finishReveal() {
  if (!busy || !currentOutcome || !prepareAction(true)) return;
  clearPhases(); state.pendingDraw = null; persist(); busy = false;
  const outcome = currentOutcome;
  $('reveal-stage').hidden = true; $('result-cards').hidden = false; $('result-actions').hidden = false; $('skip-animation').hidden = true;
  $('result-dialog').classList.toggle('completed', outcome.completed); $('completion-art').hidden = !outcome.completed;
  $('result-eyebrow').textContent = outcome.completed ? '도감 수집 완료' : '캐릭터 획득 완료';
  $('result-title').textContent = outcome.completed ? `${CHARACTERS.length}종 수집 완료` : '획득 결과';
  const highest = Math.max(...outcome.results.map(item => CHARACTER_BY_ID.get(item.id).rank)), tier = RARITIES[highest];
  $('result-dialog').dataset.rank = tier.id; $('rank-reveal-name').hidden = highest < 2; $('rank-reveal-name').textContent = `${tier.symbol} ${tier.name}`;
  $('rank-effect').replaceChildren();
  if (highest >= 2 && !reduced()) for (let i = 0; i < 18; i++) { const particle = element('i'); particle.style.setProperty('--particle', i); $('rank-effect').append(particle); }
  $('result-cards').replaceChildren(...outcome.results.map(result => card(CHARACTER_BY_ID.get(result.id), result.count, result)));
  const bonuses = [];
  if (outcome.refund) bonuses.push(`환급 +${outcome.refund}코인`);
  if (outcome.milestoneReward) bonuses.push(`${outcome.milestones.join('·')}종 수집 보상 +${outcome.milestoneReward}코인`);
  $('result-bonuses').replaceChildren(...bonuses.map(text => element('span', 'bonus-chip', text)));
  render(); playSound('open');
  later(() => { if ($('result-dialog').open) playSound(highest >= 2 ? 'reveal' : outcome.milestoneReward ? 'reward' : outcome.results.every(item => item.duplicate) ? 'duplicate' : 'reveal', highest); }, 95);
  ($('draw-again').disabled ? $('close-result') : $('draw-again')).focus({ preventScroll: true });
}
function displayDraw(outcome, restored = false) {
  clearPhases(); currentOutcome = outcome; busy = true;
  $('result-dialog').classList.remove('completed'); delete $('result-dialog').dataset.rank;
  $('completion-art').hidden = true; $('rank-reveal-name').hidden = true; $('rank-effect').replaceChildren();
  $('result-title').textContent = '캡슐 준비 중'; $('result-eyebrow').textContent = restored ? '미개봉 캡슐 · 결제 완료' : `${outcome.cost}코인 결제 완료`;
  $('reveal-stage').hidden = false; $('result-cards').hidden = true; $('result-actions').hidden = true;
  $('skip-animation').hidden = false; $('open-capsule').hidden = true; $('result-bonuses').replaceChildren(); $('result-summary').textContent = '';
  $('reveal-stage').className = 'reveal-stage spinning'; $('reveal-image').src = './assets/images/machine.svg#spinning'; $('reveal-image').alt = '뽑기 기계';
  $('reveal-caption').textContent = '캡슐을 준비하고 있습니다.';
  if (!$('result-dialog').open) $('result-dialog').showModal();
  render();
  if (restored || reduced()) { showCapsule(); return; }
  unlockSound().then(() => { if (busy) playSound('spin'); });
  later(() => {
    $('reveal-stage').className = 'reveal-stage dropping'; $('reveal-image').src = './assets/images/capsule.svg'; $('reveal-image').alt = '기계에서 내려오는 캡슐';
    $('reveal-caption').textContent = '캡슐이 도착했습니다.'; playSound('drop'); later(showCapsule, 350);
  }, 800);
}
function startDraw() {
  if (!canPlay() || busy) return;
  if (state.pendingDraw) { displayDraw(state.pendingDraw, true); return; }
  if (!prepareAction()) return;
  const outcome = draw(state);
  if (!outcome.ok) { notify(outcome.message); return; }
  for (const result of outcome.results) { const preload = new Image(); preload.src = getCharacterImage(CHARACTER_BY_ID.get(result.id), result.count); }
  persist(); displayDraw(outcome);
}
function closeResult() {
  if (busy) return;
  clearPhases(); $('result-dialog').close(); currentOutcome = null;
  (state.coins < getDrawCost(getEffects(state)) ? $('nav-work') : $('draw-button')).focus({ preventScroll: true });
}
for (const item of [{ id: 'all', name: '전체' }, ...RARITIES]) {
  const button = element('button', 'filter', item.name); button.type = 'button'; button.dataset.rarity = item.id;
  button.addEventListener('click', () => { rarity = item.id; playSound('click'); renderCollection(); }); $('rarity-filters').append(button);
}
for (const item of RARITIES) {
  const row = element('div', `probability-row rarity-${item.id}`); row.append(element('span', '', item.name), element('strong', '', `${item.probability}%`)); $('probability-list').append(row);
}
$('owned-only').addEventListener('change', event => { ownedOnly = event.target.checked; renderCollection(); });
$('draw-button').addEventListener('click', startDraw); $('draw-again').addEventListener('click', startDraw);
$('skip-animation').addEventListener('click', showCapsule); $('open-capsule').addEventListener('click', finishReveal);
$('close-result').addEventListener('click', closeResult);
$('result-dialog').addEventListener('cancel', event => { if (busy && canPlay()) event.preventDefault(); else clearPhases(); });
$('result-dialog').addEventListener('close', () => { clearPhases(); busy = false; currentOutcome = null; render(); });
$('close-detail').addEventListener('click', () => $('detail-dialog').close());
function openSettings() { playSound('click'); $('settings-dialog').showModal(); }
$('open-settings').addEventListener('click', openSettings); $('nav-settings').addEventListener('click', openSettings);
$('close-settings').addEventListener('click', () => $('settings-dialog').close());
for (const [button, section] of [['nav-play', 'play-section'], ['nav-collection', 'collection-section'], ['nav-work', 'work-section'], ['nav-bag', 'bag-section']]) {
  $(button).addEventListener('click', () => $(section).scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' }));
}
function toggleSound(value) {
  if (!prepareAction(true)) return;
  state.settings.soundEnabled = value; configureSound(state.settings); persist(); render();
  if (value) unlockSound().then(() => playSound('click'));
}
$('sound-toggle').addEventListener('click', () => toggleSound(!state.settings.soundEnabled));
$('sound-enabled').addEventListener('change', event => toggleSound(event.target.checked));
$('sound-volume').addEventListener('input', event => { if (!canPlay()) return; state.settings.volume = Number(event.target.value) / 100; $('volume-output').textContent = `${event.target.value}%`; configureSound(state.settings); });
$('sound-volume').addEventListener('change', () => { if (canPlay()) persist(); });
$('preview-sound').addEventListener('click', () => { if (state.settings.soundEnabled) unlockSound().then(() => playSound('reward')); });
$('reduced-motion').addEventListener('change', event => { if (!prepareAction(true)) return; state.settings.reducedMotion = event.target.checked; persist(); render(); });
systemReduced.addEventListener('change', () => render());
function performReset() {
  if (!ownership.isOwner()) return { ok: false, message: '진행 중인 다른 게임 탭을 닫은 뒤 다시 시도해 주세요.' };
  const result = resetGame(storage, state.settings, needsReset);
  if (!result.ok) return result;
  clearPhases(); busy = false; currentOutcome = null; state = result.state; writable = true; needsReset = false;
  for (const id of ['result-dialog', 'worker-dialog', 'sale-dialog', 'detail-dialog']) if ($(id).open) $(id).close();
  warning(''); render(); notify('게임을 초기화했습니다. 소리와 화면 설정은 유지됩니다.'); return { ok: true };
}
$('reset-button').addEventListener('click', () => {
  if (!hasControl) return;
  if (needsReset) { $('settings-dialog').close(); updates?.showRequiredReset(); return; }
  if (!window.confirm('코인, 보유 효제로, 도감, 작업 배치와 통계를 초기화할까요? 소리와 화면 설정은 유지됩니다.')) return;
  const result = performReset(); if (result.ok) $('settings-dialog').close(); else notify(result.message);
});
window.addEventListener('storage', event => {
  if (event.key !== CONFIG.storageKey && event.key !== null) return;
  if (!hasControl) {
    const latest = loadGame(storage); state = latest.state; writable = latest.writable; needsReset = latest.needsReset; warning(latest.message); render();
  } else { writable = false; warning('다른 곳에서 저장 기록이 변경되었습니다. 새로고침하여 최신 기록을 불러오세요.'); $('save-status').textContent = '자동 저장 중지'; }
});
document.addEventListener('pointerdown', () => { unlockSound(); }, { passive: true });
document.addEventListener('keydown', () => { unlockSound(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && busy) showCapsule(); });
function prepareAction(allowPending = false) {
  if (!ownership.isOwner() || needsReset) { notify(needsReset ? '업데이트 내역을 확인하고 초기화한 뒤 시작해 주세요.' : '다른 탭에서 게임이 진행 중입니다.'); return false; }
  if (state.pendingDraw && !allowPending) { notify('먼저 미개봉 캡슐을 열어 주세요.'); return false; }
  settleWork(state); return true;
}
function commit(action) {
  if (!prepareAction()) return { ok: false, message: '초기화 또는 미개봉 캡슐 확인을 먼저 완료해 주세요.' };
  const result = action(); persist(); render(); if (result?.message) notify(result.message); if (result?.ok) playSound('click'); return result;
}
const management = createManagement({ getState: () => state, canEdit: () => canPlay() && !state.pendingDraw, commit, notify, element, image, badge });
warning(loaded.message); render();
window.addEventListener('pagehide', () => { if (canPlay()) { settleWork(state); if (writable) persist(); } });
const ownership = startOwnership(value => {
  hasControl = value;
  $('session-notice').hidden = value;
  $('session-notice').textContent = '다른 탭에서 게임이 진행 중입니다. 이 탭은 기록만 표시합니다. 진행 중인 탭을 닫으면 자동으로 이어집니다.';
  if (value) {
    const latest = loadGame(storage); state = latest.state; writable = latest.writable; needsReset = latest.needsReset; warning(latest.message);
    if (!needsReset) { state.work.updatedAt = Date.now(); if (writable) persist(); }
  }
  render();
  if (canPlay() && state.pendingDraw && !$('result-dialog').open) displayDraw(state.pendingDraw, true);
});
if (!hasControl) { $('session-notice').hidden = false; $('session-notice').textContent = '게임 진행 탭을 확인하는 중입니다.'; }
setInterval(() => {
  if (!ownership.isOwner() || needsReset) return;
  const earned = settleWork(state); if (writable) persist(); render({ collection: false });
  $('work-earned').classList.toggle('income-arrived', earned > 0 && !reduced());
}, 1000);
updates = createUpdates({
  beforeReload: () => { if (needsReset || !hasControl) return true; settleWork(state); return persist()?.ok === true; },
  resetRequired: () => needsReset,
  canReset: () => hasControl,
  performReset,
});
