import { CHARACTERS, CHARACTER_BY_ID, RARITIES } from './characters.js';
import { createState } from './config.js';
import { getEffects, getDrawCost, getCoinReward } from './effects.js';
import { draw, collectCoins } from './gacha.js';
import { getCollection, getProgress } from './collection.js';
import { loadGame, saveGame } from './storage.js';

const $ = id => document.getElementById(id);
const number = value => value.toLocaleString('ko-KR');
const percent = value => `${Math.round(value * 100)}%`;
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const loaded = loadGame(storage);
let state = loaded.state;
let writable = loaded.writable;
let rarity = 'all';
let ownedOnly = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function badge(character) { return element('span', 'rarity-badge', RARITIES[character.rank].name); }
function card(character, count, result) {
  const owned = count > 0;
  const node = element('article', `character-card rarity-${character.rarity}${owned ? '' : ' locked'}`);
  node.append(badge(character));
  const portrait = element('div', 'character-portrait', owned ? character.emoji : '?');
  portrait.setAttribute('aria-hidden', 'true'); node.append(portrait);
  node.append(element('h3', '', owned ? character.name : '아직 만나지 못한 친구'));
  node.append(element('p', 'character-count', owned ? `${number(count)}명 함께하는 중` : '미발견'));
  if (owned) node.append(element('p', 'character-description', character.description));
  if (result) {
    const labels = [result.free ? '무료 추가 만남' : '', result.upgraded ? '등급 승급!' : '', result.reselected ? '더 높은 등급 선택!' : ''].filter(Boolean);
    if (labels.length) node.append(element('p', 'character-count', labels.join(' · ')));
  }
  return node;
}
function warning(message) {
  $('storage-warning').hidden = !message;
  $('storage-warning').textContent = message;
}
function persist() {
  if (!writable) { $('save-status').textContent = '자동 저장 중지'; return; }
  const result = saveGame(storage, state);
  $('save-status').textContent = result.ok ? result.message : '저장 실패';
  warning(result.ok ? '' : result.message);
}
function render() {
  const effects = getEffects(state);
  const cost = getDrawCost(effects);
  const progress = getProgress(state);
  $('coins').textContent = number(state.coins);
  $('draw-cost').textContent = `${number(cost)} 코인`;
  $('draw-button').disabled = state.coins < cost;
  $('draw-help').textContent = state.coins < cost ? '코인이 부족해요. 코인 모으기로 다음 만남을 준비하세요.' : '어떤 친구든 반가운, 꽝 없는 뽑기예요.';
  $('collect-reward').textContent = `+${getCoinReward(effects)}`;
  $('owned-count').textContent = progress.owned;
  $('progress-percent').textContent = `${progress.percent}%`;
  $('collection-progress').value = progress.owned;
  $('collection-progress').textContent = `${progress.owned} / ${progress.total}`;
  $('collection-progress').setAttribute('aria-label', `20종 중 ${progress.owned}종 수집`);
  $('draw-stat').textContent = state.stats.totalDraws ? `지금까지 ${number(state.stats.totalDraws)}번 만났어요. (유료 ${number(state.stats.paidDraws)}회)` : '아직 첫 만남을 기다리고 있어요.';
  const effectsList = $('effects-list'); effectsList.replaceChildren();
  const rows = [
    ['코인 획득량', effects.coin, `+${percent(effects.coin)}`],
    ['뽑기 비용 할인', effects.discount, `−${percent(effects.discount)}`],
    ['30% 환급 확률', effects.refund, percent(effects.refund)],
    ['일반 → 희귀 확률', effects.commonUpgrade, percent(effects.commonUpgrade)],
    ['일반·희귀 승급 확률', effects.lowUpgrade, percent(effects.lowUpgrade)],
    ['무료 추가 뽑기 확률', effects.extra, percent(effects.extra)],
    ['높은 결과 재선택 확률', effects.reroll, percent(effects.reroll)],
  ];
  for (const [label, value, formatted] of rows) {
    if (!value) continue;
    const row = element('div', 'effect-row'); row.append(element('span', '', label), element('strong', '', formatted)); effectsList.append(row);
  }
  if (!effectsList.children.length) effectsList.append(element('p', 'effect-empty', '아직 깨어난 능력이 없어요.'));
  const grid = $('collection-grid'); grid.replaceChildren();
  const collection = getCollection(state, rarity, ownedOnly);
  for (const character of collection) grid.append(card(character, character.count));
  if (!collection.length) grid.append(element('p', 'empty-collection', '이 조건에 맞는 친구가 아직 없어요. 새로운 만남을 시작해 보세요.'));
  for (const button of $('rarity-filters').children) button.setAttribute('aria-pressed', String(button.dataset.rarity === rarity));
  const history = $('history-list'); history.replaceChildren();
  for (const item of state.history.slice(0, 8)) {
    const character = CHARACTER_BY_ID.get(item.id);
    const row = element('li', `rarity-${character.rarity}`, `${character.emoji} ${character.name}${item.free ? ' · 추가' : ''}`);
    row.append(badge(character)); history.append(row);
  }
  if (!state.history.length) history.append(element('li', '', '첫 번째 친구가 이곳에 기록됩니다.'));
  $('reduced-motion').checked = state.settings.reducedMotion;
  document.body.classList.toggle('reduce-motion', state.settings.reducedMotion);
}

for (const item of [{ id: 'all', name: '전체' }, ...RARITIES]) {
  const button = element('button', 'filter', item.name);
  button.type = 'button'; button.dataset.rarity = item.id;
  button.addEventListener('click', () => { rarity = item.id; render(); });
  $('rarity-filters').append(button);
}
for (const item of RARITIES) {
  const row = element('div', 'probability-row'); row.append(element('span', '', item.name), element('strong', '', `${item.probability}%`));
  $('probability-list').append(row);
}
$('owned-only').addEventListener('change', event => { ownedOnly = event.target.checked; render(); });
$('collect-button').addEventListener('click', () => {
  const reward = collectCoins(state); persist(); render();
  $('game-message').textContent = reward ? `${reward}코인을 모았어요.` : '보유할 수 있는 최대 코인에 도달했어요.';
});
$('draw-button').addEventListener('click', () => {
  if ($('result-dialog').open) return;
  const outcome = draw(state);
  if (!outcome.ok) { $('game-message').textContent = outcome.message; return; }
  persist(); render();
  $('result-cards').replaceChildren(...outcome.results.map(result => card(CHARACTER_BY_ID.get(result.id), state.inventory[result.id], result)));
  $('result-summary').textContent = `${outcome.cost}코인 사용${outcome.refund ? ` · ${outcome.refund}코인 환급` : ''}${outcome.results.length > 1 ? ' · 무료 추가 뽑기 당첨!' : ''}`;
  $('result-dialog').showModal();
});
$('close-result').addEventListener('click', () => $('result-dialog').close());
$('reduced-motion').addEventListener('change', event => {
  state.settings.reducedMotion = event.target.checked; persist(); render();
});
$('reset-button').addEventListener('click', () => {
  if (!window.confirm('보유 코인과 모든 수집 기록을 지우고 새로 시작할까요? 이 작업은 되돌릴 수 없습니다.')) return;
  state = createState(); writable = true; persist(); render();
  $('game-message').textContent = '새로운 수집 여정을 시작했어요.';
});
window.addEventListener('storage', event => {
  if (event.key === 'hyojero-gacha-v1' || event.key === null) {
    writable = false; warning('다른 탭에서 저장 데이터가 바뀌었습니다. 이 탭의 자동 저장을 중지했습니다. 새로고침하여 최신 기록을 불러와 주세요.');
    $('save-status').textContent = '자동 저장 중지';
  }
});
warning(loaded.message);
render();
if (writable) persist(); else $('save-status').textContent = '자동 저장 중지';
