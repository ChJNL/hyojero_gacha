import { CHARACTER_BY_ID, RARITIES, getCharacterLine } from './characters.js';
import { CONFIG, createState } from './config.js';
import { CHARACTERS } from './characters.js';
import { settleWork } from './work.js';
import { startOwnership } from './ownership.js';
import { createManagement } from './management.js';
import { getCharacterImage } from './characters.js';
import { getEffects, getDrawCost, getCoinReward } from './effects.js';
import { draw, collectCoins } from './gacha.js';
import { getCollection, getProgress } from './collection.js';
import { loadGame, saveGame } from './storage.js';
import { configureSound, unlockSound, playSound } from './audio.js';

const $ = id => document.getElementById(id);
const number = value => value.toLocaleString('ko-KR');
const percent = value => `${Math.round(value * 100)}%`;
const systemReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const loaded = loadGame(storage);
let state = loaded.state;
let writable = loaded.writable;
let hasControl = false;
let rarity = 'all';
let ownedOnly = false;
let busy = false;
let currentOutcome = null;
let toastTimer;
let comboTimer;
let combo = 0;
const phaseTimers = new Set();
const reduced = () => state.settings.reducedMotion || systemReduced.matches;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function image(src, alt, className, eager = false) {
  const node = element('img', className);
  node.src = src; node.alt = alt; node.width = 240; node.height = 240;
  node.loading = eager ? 'eager' : 'lazy'; node.decoding = 'async';
  return node;
}
function badge(character) { const rank = RARITIES[character.rank]; return element('span', 'rarity-badge', `${rank.symbol} ${rank.name}`); }
function notify(message) {
  clearTimeout(toastTimer);
  $('game-message').textContent = message;
  $('game-message').classList.add('visible');
  toastTimer = setTimeout(() => $('game-message').classList.remove('visible'), 2400);
}
function warning(message) {
  $('storage-warning').hidden = !message;
  $('storage-warning').textContent = message;
}
function persist() {
  if (!hasControl) { $('save-status').textContent = '다른 탭에서 진행 중'; return; }
  if (!writable) { $('save-status').textContent = '자동 저장 중지'; return; }
  const result = saveGame(storage, state);
  $('save-status').textContent = result.ok ? result.message : '저장 실패';
  warning(result.ok ? '' : result.message);
}
function card(character, count, result) {
  const seen = result ? count : (state.acquired[character.id] || 0);
  const owned = seen > 0;
  const node = element(result ? 'article' : 'button', `character-card rarity-${character.rarity}${owned ? '' : ' locked'}`);
  if (!result) {
    node.type = 'button';
    node.setAttribute('aria-label', owned ? `${character.name}, ${RARITIES[character.rank].name}, ${count}명. 정보 보기` : `${RARITIES[character.rank].name} 미발견 캐릭터`);
    node.addEventListener('click', () => openDetail(character));
  }
  node.append(badge(character), image(owned ? getCharacterImage(character, seen) : './assets/images/unknown.svg', '', 'character-portrait', Boolean(result)));
  node.append(element('h3', '', owned ? character.name : '누군지는 아직 비밀'));
  node.append(element('p', 'character-count', owned ? (result ? `누적 ${number(count)}회 획득 · 현재 ${number(state.inventory[character.id] || 0)}개체 보유` : `보유 ${number(count)} · 누적 ${number(seen)}`) : '미발견'));
  if (result) {
    if (character.rank >= 2) node.append(element('span', 'card-rank-aura'));
    node.prepend(element('span', 'new-sticker', result.duplicate ? '또 너냐' : '첫 발견!'));
    node.append(element('p', 'result-quote', `“${getCharacterLine(character, count)}”`));
    node.append(element('p', 'character-description', character.description));
    const labels = [result.ticket ? '뽑기권 사용' : result.free ? '패시브 추가 뽑기' : '', result.upgraded ? '한 단계 승급 성공' : '', result.reselected ? '더 높은 후보 선택' : ''].filter(Boolean);
    if (labels.length) node.append(element('p', 'result-label', labels.join(' · ')));
  }
  return node;
}
function renderCollection() {
  const grid = $('collection-grid');
  const collection = getCollection(state, rarity, ownedOnly);
  grid.replaceChildren(...collection.map(character => card(character, character.count)));
  if (!collection.length) grid.append(element('p', 'empty-collection', '여긴 아직 조용하네요. 기계를 한 번 돌려볼까요?'));
  for (const button of $('rarity-filters').children) button.setAttribute('aria-pressed', String(button.dataset.rarity === rarity));
}
function renderHistory() {
  const rows = state.history.slice(0, 8).map(item => {
    const character = CHARACTER_BY_ID.get(item.id);
    const row = element('li', `rarity-${character.rarity}`);
    row.append(image(getCharacterImage(character, item.count), '', 'history-thumb'), element('span', '', `${character.name}${item.ticket ? ' · 뽑기권' : item.free ? ' · 추가' : ''}`));
    return row;
  });
  $('history-list').replaceChildren(...rows);
  if (!rows.length) $('history-list').append(element('li', '', '아직은 아무 일도 없었습니다. 아직은.'));
}
function render({ collection = true } = {}) {
  const effects = getEffects(state);
  const cost = getDrawCost(effects);
  const progress = getProgress(state);
  $('header-coins').textContent = state.coins >= 100000000 ? `${(state.coins / 100000000).toFixed(1)}억` : state.coins >= 100000 ? `${(state.coins / 10000).toFixed(1)}만` : number(state.coins);
  $('header-coins').parentElement.setAttribute('aria-label', `보유 코인 ${number(state.coins)}`);
  $('header-coins').parentElement.title = `${number(state.coins)}코인`;
  $('draw-cost').textContent = `${number(cost)} 코인`;
  $('draw-button').disabled = !hasControl || busy || state.coins < cost;
  $('collect-button').disabled = !hasControl || busy;
  $('draw-help').textContent = state.coins < cost ? '코인이 모자라요. 왼쪽에서 공짜로 주워오세요.' : '코인은 공짜. 후회는 셀프.';
  $('collect-reward').textContent = `+${getCoinReward(effects)}`;
  $('ticket-button').hidden = state.tickets === 0;
  $('ticket-button').disabled = !hasControl || busy;
  $('ticket-count').textContent = `${number(state.tickets)}장`;
  $('stamp-count').textContent = `${state.stamps} / ${CONFIG.stampsPerTicket}`;
  $('stamp-slots').replaceChildren(...Array.from({ length: CONFIG.stampsPerTicket }, (_, i) => element('span', `stamp-slot${i < state.stamps ? ' filled' : ''}`, i < state.stamps ? '억울' : '·')));
  $('stamp-slots').setAttribute('aria-label', `도장 ${state.stamps}개, ${CONFIG.stampsPerTicket}개마다 무료 뽑기권 지급`);
  $('ticket-status').textContent = state.tickets ? `무료 뽑기권 ${number(state.tickets)}장 대기 중. 억울함이 쓸모 있어졌다!` : state.stamps ? `딱 ${CONFIG.stampsPerTicket - state.stamps}번만 더 억울하면 됩니다.` : '아직 억울하지 않으시군요.';
  $('owned-count').textContent = progress.owned;
  $('collection-total').textContent = `${progress.owned}/${progress.total}`;
  $('progress-percent').textContent = `${Number(progress.percent.toFixed(1))}%`;
  $('collection-progress').max = progress.total;
  $('collection-progress').value = progress.owned;
  $('collection-progress').textContent = `${progress.owned} / ${progress.total}`;
  $('collection-progress').setAttribute('aria-label', `${progress.total}종 중 ${progress.owned}종 수집`);
  const goal = CONFIG.milestones.find(value => !state.claimedMilestones.includes(value));
  $('milestone-next').textContent = goal ? `${goal}종 수집 보상: 기본 ${CONFIG.milestoneCoins}코인${effects.coin ? ` (+${percent(effects.coin)})` : ''}` : '전원 출석 완료. 이제 누가 제일 많은가요?';
  $('draw-stat').textContent = state.stats.totalDraws ? `총 ${number(state.stats.totalDraws)}회 · 유료 ${number(state.stats.paidDraws)}회 · 뽑기권 ${number(state.stats.ticketDraws)}회` : '첫 희생양… 아니, 첫 손님이시네요.';
  const rows = [
    ['코인 획득량', effects.coin, `+${percent(effects.coin)}`], ['뽑기 비용 할인', effects.discount, `−${percent(effects.discount)}`],
    ['30% 환급 확률', effects.refund, percent(effects.refund)], ['일반 → 희귀 확률', effects.commonUpgrade, percent(effects.commonUpgrade)],
    ['일반·희귀 승급 확률', effects.lowUpgrade, percent(effects.lowUpgrade)], ['무료 추가 뽑기 확률', effects.extra, percent(effects.extra)],
    ['높은 결과 재선택 확률', effects.reroll, percent(effects.reroll)],
  ];
  $('effects-list').replaceChildren();
  for (const [label, value, formatted] of rows) {
    if (!value) continue;
    const row = element('div', 'effect-row'); row.append(element('span', '', label), element('strong', '', formatted)); $('effects-list').append(row);
  }
  if (!$('effects-list').children.length) $('effects-list').append(element('p', 'effect-empty', '아직 아무도 일할 생각이 없답니다.'));
  $('draw-again').disabled = !hasControl || busy || (!state.tickets && state.coins < cost);
  if (currentOutcome && !busy && $('result-dialog').open && !currentOutcome.useTicket) {
    $('result-summary').textContent = `${currentOutcome.cost}코인 사용 · 현재 보유 ${number(state.coins)}코인`;
  }
  $('draw-again').firstChild.textContent = state.tickets ? '무료로 또 뽑기 ' : '한 번만 더 ';
  $('again-cost').textContent = state.tickets ? `뽑기권 ${number(state.tickets)}장 보유` : `${cost} 코인`;
  $('sound-enabled').checked = state.settings.soundEnabled;
  $('sound-toggle').textContent = state.settings.soundEnabled ? '소리 켬' : '무음';
  $('sound-toggle').setAttribute('aria-pressed', String(state.settings.soundEnabled));
  $('sound-toggle').setAttribute('aria-label', state.settings.soundEnabled ? '소리 끄기' : '소리 켜기');
  $('sound-volume').value = Math.round(state.settings.volume * 100);
  $('volume-output').textContent = `${Math.round(state.settings.volume * 100)}%`;
  $('reduced-motion').checked = state.settings.reducedMotion;
  for (const id of ['sound-toggle', 'sound-enabled', 'sound-volume', 'reduced-motion', 'reset-button']) $(id).disabled = !hasControl;
  document.body.classList.toggle('reduce-motion', reduced());
  configureSound(state.settings);
  if (collection) { renderCollection(); renderHistory(); management.render(); }
  else management.updateWork();
}
function openDetail(character) {
  const count = state.acquired[character.id] || 0;
  playSound('click');
  $('detail-content').className = `rarity-${character.rarity}`;
  $('detail-content').replaceChildren(badge(character), image(count ? getCharacterImage(character, count) : './assets/images/unknown.svg', '', '', true));
  $('detail-title').textContent = count ? character.name : '아직 출석하지 않은 효제로';
  $('detail-story').textContent = count ? character.story : '뽑기에서 만나면 이름과 사연이 공개됩니다.';
  $('detail-line').textContent = count ? `“${getCharacterLine(character, count)}”` : '“초대장은 받았는데, 아직 갈 생각은 없어요.”';
  $('detail-effect').textContent = count ? character.description : '아직 발견하지 못한 친구입니다.';
  const rank = RARITIES[character.rank];
  $('detail-count').textContent = count ? `현재 ${state.inventory[character.id] || 0}개체 · 누적 ${count}회 획득 · 작업 수익 ${rank.workPeriod / 1000}초당 기본 ${rank.workCoins}코인` : '미발견';
  $('detail-dialog').showModal();
}
function later(callback, delay) {
  const timer = setTimeout(() => { phaseTimers.delete(timer); callback(); }, delay);
  phaseTimers.add(timer);
}
function clearPhases() { for (const timer of phaseTimers) clearTimeout(timer); phaseTimers.clear(); }
function showCapsule() {
  if (!busy) return;
  $('reveal-stage').className = 'reveal-stage ready';
  $('reveal-image').src = './assets/images/capsule.svg';
  $('reveal-image').alt = '열기를 기다리는 캡슐';
  $('reveal-caption').textContent = '수상한 기척이 납니다. 열어볼까요?';
  $('open-capsule').hidden = false;
  later(() => finishReveal(), 650);
}
function finishReveal(silent = false) {
  if (!busy || !currentOutcome) return;
  clearPhases(); busy = false;
  const outcome = currentOutcome;
  $('reveal-stage').hidden = true;
  $('result-cards').hidden = false;
  $('result-actions').hidden = false;
  $('skip-animation').hidden = true;
  $('result-dialog').classList.toggle('completed', outcome.completed);
  $('completion-art').hidden = !outcome.completed;
  const duplicatesOnly = outcome.results.every(item => item.duplicate);
  $('result-eyebrow').textContent = outcome.completed ? '효제로 전원 출석! 이걸 해내시네요.' : duplicatesOnly ? '구면인데 초면인 척 부탁드립니다' : '새로운 입주민을 소개합니다';
  $('result-title').textContent = outcome.completed ? `${CHARACTERS.length}종 완성! 전원 집합했습니다.` : outcome.results.length > 1 ? '한 명 시켰는데 두 명이 왔다!' : duplicatesOnly ? '또 너냐. 그래, 또 나다.' : '아무튼, 데려가셔야 합니다.';
  const highest = Math.max(...outcome.results.map(item => CHARACTER_BY_ID.get(item.id).rank));
  const tier = RARITIES[highest];
  $('result-dialog').dataset.rank = tier.id;
  $('rank-reveal-name').hidden = highest < 2;
  $('rank-reveal-name').textContent = `${tier.symbol} ${tier.name}`;
  $('rank-effect').replaceChildren();
  if (highest >= 2 && !reduced()) {
    for (let i = 0; i < 18; i++) {
      const particle = element('i'); particle.style.setProperty('--particle', i);
      $('rank-effect').append(particle);
    }
  }
  $('result-cards').replaceChildren(...outcome.results.map(result => card(CHARACTER_BY_ID.get(result.id), result.count, result)));
  const bonuses = [];
  if (outcome.refund) bonuses.push(`환급 +${outcome.refund}코인`);
  if (outcome.stampsEarned) bonuses.push(`억울함 도장 +${outcome.stampsEarned}`);
  if (outcome.ticketsEarned) bonuses.push(`무료 뽑기권 +${outcome.ticketsEarned}`);
  if (outcome.milestoneReward) bonuses.push(`${outcome.milestones.join('·')}종 수집! +${outcome.milestoneReward}코인`);
  if (outcome.completed) bonuses.push('효제로들이 전원 집합했습니다. 책임지세요.');
  $('result-bonuses').replaceChildren(...bonuses.map(text => element('span', 'bonus-chip', text)));
  $('result-summary').textContent = outcome.useTicket ? '뽑기권 1장 사용 · 이 결과는 도장 적립 제외' : `${outcome.cost}코인 사용 · 남은 코인 ${number(state.coins)}`;
  render();
  if (!silent) {
    playSound('open');
    later(() => {
      if (!$('result-dialog').open) return;
      if (highest >= 2) playSound('reveal', highest);
      else if (outcome.completed || outcome.ticketsEarned || outcome.milestoneReward) playSound('reward');
      else if (duplicatesOnly) playSound('duplicate');
      else playSound('reveal', Math.max(...outcome.results.map(item => CHARACTER_BY_ID.get(item.id).rank)));
    }, 95);
  }
  ( $('draw-again').disabled ? $('close-result') : $('draw-again') ).focus({ preventScroll: true });
}
function startDraw(useTicket = false) {
  if (busy || !prepareAction()) return;
  const outcome = draw(state, Math.random, { useTicket });
  if (!outcome.ok) { notify(outcome.message); return; }
  clearPhases(); currentOutcome = outcome; busy = true;
  for (const result of outcome.results) {
    const preload = new Image();
    preload.src = getCharacterImage(CHARACTER_BY_ID.get(result.id), result.count);
  }
  persist(); render();
  $('result-dialog').classList.remove('completed');
  delete $('result-dialog').dataset.rank;
  $('rank-reveal-name').hidden = true; $('rank-effect').replaceChildren();
  $('completion-art').hidden = true;
  $('result-title').textContent = '돌아가는 건 기계일까, 내 운일까.';
  $('result-eyebrow').textContent = '지금 운명을 돌리는 중';
  $('reveal-stage').hidden = false; $('result-cards').hidden = true;
  $('result-actions').hidden = true; $('skip-animation').hidden = false;
  $('open-capsule').hidden = true; $('result-bonuses').replaceChildren(); $('result-summary').textContent = '';
  $('reveal-stage').className = 'reveal-stage spinning';
  $('reveal-image').src = './assets/images/machine.svg#spinning'; $('reveal-image').alt = '손잡이가 돌아가는 뽑기 기계';
  $('reveal-caption').textContent = '분명 이번엔 다를 겁니다. 아마도.';
  if (!$('result-dialog').open) $('result-dialog').showModal();
  if (reduced()) { unlockSound().then(() => finishReveal()); return; }
  unlockSound().then(() => { if (busy) playSound('spin'); });
  later(() => {
    $('reveal-stage').className = 'reveal-stage dropping';
    $('reveal-image').src = './assets/images/capsule.svg'; $('reveal-image').alt = '기계에서 떨어지는 캡슐';
    $('reveal-caption').textContent = '덜컹. 취소는 이미 늦었습니다.';
    playSound('drop'); later(showCapsule, 350);
  }, 800);
}
function closeResult() {
  clearPhases(); $('result-dialog').close(); currentOutcome = null;
  if (state.coins < getDrawCost(getEffects(state)) && !state.tickets) $('collect-button').focus({ preventScroll: true });
  else $('draw-button').focus({ preventScroll: true });
}

for (const item of [{ id: 'all', name: '전체' }, ...RARITIES]) {
  const button = element('button', 'filter', item.name);
  button.type = 'button'; button.dataset.rarity = item.id;
  button.addEventListener('click', () => { rarity = item.id; playSound('click'); renderCollection(); });
  $('rarity-filters').append(button);
}
for (const item of RARITIES) {
  const row = element('div', `probability-row rarity-${item.id}`);
  row.append(element('span', '', item.name), element('strong', '', `${item.probability}%`)); $('probability-list').append(row);
}
$('owned-only').addEventListener('change', event => { ownedOnly = event.target.checked; playSound('click'); renderCollection(); });
$('collect-button').addEventListener('click', () => {
  if (busy || !prepareAction()) return;
  const reward = collectCoins(state); combo++; clearTimeout(comboTimer);
  comboTimer = setTimeout(() => { combo = 0; }, 1100);
  persist(); render({ collection: false });
  unlockSound().then(() => playSound('coin', combo));
  const lines = ['고등어가 나와도 반품은 안 됩니다.', '바닥에 코인이 왜 있냐고요? 묻지 마세요.', '좋아요. 계속 주우시면 됩니다.', '손가락은 괜찮으신가요?', '사장님보다 열심히 일하시네요.'];
  $('machine-speech').textContent = lines[Math.min(lines.length - 1, Math.floor(combo / 4))];
  if (!reduced()) {
    const float = element('span', 'coin-float', `+${reward}`); $('coin-floats').append(float);
    setTimeout(() => float.remove(), 750);
    $('machine-stage').classList.remove('collecting');
    requestAnimationFrame(() => $('machine-stage').classList.add('collecting'));
  }
  notify(reward ? `+${reward}코인${combo >= 5 ? ` · ${combo}연속 줍기. 성실하시네요.` : ' · 땅 파면 돈이 나오는 가게.'}` : '금고가 꽉 찼습니다. 이제 좀 쓰세요.');
});
$('draw-button').addEventListener('click', () => startDraw());
$('ticket-button').addEventListener('click', () => startDraw(true));
$('draw-again').addEventListener('click', () => startDraw(state.tickets > 0));
$('skip-animation').addEventListener('click', () => finishReveal());
$('open-capsule').addEventListener('click', () => finishReveal());
$('reveal-image').addEventListener('click', () => { if ($('reveal-stage').classList.contains('ready')) finishReveal(); });
$('close-result').addEventListener('click', closeResult);
$('result-dialog').addEventListener('cancel', event => { if (busy) { event.preventDefault(); finishReveal(); } else clearPhases(); });
$('result-dialog').addEventListener('close', () => { clearPhases(); busy = false; render(); });
$('close-detail').addEventListener('click', () => $('detail-dialog').close());
function openSettings() { playSound('click'); $('settings-dialog').showModal(); }
$('open-settings').addEventListener('click', openSettings);
$('nav-settings').addEventListener('click', openSettings);
$('close-settings').addEventListener('click', () => $('settings-dialog').close());
$('nav-play').addEventListener('click', () => { playSound('click'); $('play-section').scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' }); });
$('nav-collection').addEventListener('click', () => { playSound('click'); $('collection-section').scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' }); });
for (const [button, section] of [['nav-work', 'work-section'], ['nav-bag', 'bag-section']]) {
  $(button).addEventListener('click', () => { playSound('click'); $(section).scrollIntoView({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' }); });
}
function toggleSound(value) {
  if (!prepareAction()) return;
  state.settings.soundEnabled = value; configureSound(state.settings); persist(); render();
  if (value) unlockSound().then(() => playSound('click'));
}
$('sound-toggle').addEventListener('click', () => toggleSound(!state.settings.soundEnabled));
$('sound-enabled').addEventListener('change', event => toggleSound(event.target.checked));
$('sound-volume').addEventListener('input', event => {
  if (!hasControl) return;
  state.settings.volume = Number(event.target.value) / 100;
  $('volume-output').textContent = `${event.target.value}%`; configureSound(state.settings);
});
$('sound-volume').addEventListener('change', () => { persist(); unlockSound().then(() => playSound('coin')); });
$('preview-sound').addEventListener('click', () => {
  if (!state.settings.soundEnabled) { $('settings-dialog').querySelector('.muted').textContent = '효과음을 켜면 미리 들을 수 있습니다.'; }
  else unlockSound().then(() => playSound('reward'));
});
$('reduced-motion').addEventListener('change', event => { if (!prepareAction()) return; state.settings.reducedMotion = event.target.checked; persist(); render(); });
systemReduced.addEventListener('change', () => render());
$('reset-button').addEventListener('click', () => {
  if (!hasControl) return;
  if (!window.confirm('코인, 도감, 도장과 뽑기권을 모두 지우고 새로 시작할까요? 이 작업은 되돌릴 수 없습니다.')) return;
  clearPhases(); state = createState(); writable = true; persist(); render();
  $('settings-dialog').close(); notify('가게가 새로 문을 열었습니다. 손님만 그대로네요.');
});
window.addEventListener('storage', event => {
  if (event.key === CONFIG.storageKey || event.key === null) {
    if (!hasControl) {
      const latest = loadGame(storage); state = latest.state; writable = latest.writable; warning(latest.message); render();
    } else {
      writable = false; warning('다른 곳에서 저장 기록이 변경되었습니다. 덮어쓰기를 중지했습니다. 새로고침하여 최신 기록을 불러오세요.');
      $('save-status').textContent = '자동 저장 중지';
    }
  }
});
document.addEventListener('pointerdown', () => { unlockSound(); }, { passive: true });
document.addEventListener('keydown', () => { unlockSound(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && busy) finishReveal(true); });
function prepareAction() {
  if (!ownership.isOwner()) { notify('다른 탭에서 게임이 진행 중입니다. 해당 탭을 닫으면 이 탭에서 이어집니다.'); return false; }
  settleWork(state); return true;
}
function commit(action) {
  if (!prepareAction()) return { ok: false };
  const result = action(); persist(); render();
  if (result?.message) notify(result.message);
  if (result?.ok) playSound('click');
  return result;
}
const management = createManagement({ getState: () => state, canEdit: () => hasControl, commit, notify, element, image, badge });
warning(loaded.message); render();
window.addEventListener('pagehide', () => { if (hasControl) { settleWork(state); if (writable) persist(); } });
const ownership = startOwnership(value => {
  hasControl = value;
  $('session-notice').hidden = value;
  $('session-notice').textContent = '다른 탭에서 게임이 진행 중입니다. 이 탭은 기록만 표시합니다. 진행 중인 탭을 닫으면 자동으로 이어집니다.';
  if (value) {
    const latest = loadGame(storage); state = latest.state; writable = latest.writable; warning(latest.message);
    state.work.updatedAt = Date.now();
    if (writable) persist();
  }
  render();
});
if (!hasControl) { $('session-notice').hidden = false; $('session-notice').textContent = '게임 진행 탭을 확인하는 중입니다.'; }
setInterval(() => {
  if (!ownership.isOwner()) return;
  const earned = settleWork(state);
  if (writable) persist();
  render({ collection: false });
  $('work-earned').classList.toggle('income-arrived', earned > 0 && !reduced());
}, 1000);
