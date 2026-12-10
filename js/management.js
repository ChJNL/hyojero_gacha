import { CHARACTERS, RARITIES, CHARACTER_BY_ID, getCharacterImage } from './characters.js';
import { assignedCount, availableCount, assignWorker, sellCharacters } from './work.js';
import { getEffects } from './effects.js';
import { CONFIG } from './config.js';

export function createManagement({ getState, canEdit, commit, notify, element, image, badge }) {
  const $ = id => document.getElementById(id);
  let bagRarity = 'all', search = '', saleId = null;
  const smallButton = (text, handler) => {
    const button = element('button', 'secondary compact-button', text); button.type = 'button';
    button.disabled = !canEdit(); button.addEventListener('click', handler); return button;
  };
  function chooseWorker(index) {
    $('worker-title').textContent = `${index + 1}번 슬롯 · 효제로 선택`;
    $('worker-help').textContent = '완료된 수익을 정산한 뒤 새 효제로의 작업을 시작합니다.';
    const state = getState();
    const options = CHARACTERS.filter(character => availableCount(state, character.id) > 0).map(character => {
      const rarity = RARITIES[character.rank];
      const option = element('button', `worker-option rarity-${character.rarity}`); option.type = 'button'; option.disabled = !canEdit();
      const info = element('span', 'worker-option-info');
      info.append(badge(character), element('strong', '', character.name), element('small', '', `배치 가능 ${availableCount(state, character.id)} · ${rarity.workPeriod / 1000}초당 기본 ${rarity.workCoins}코인`));
      option.append(image(getCharacterImage(character, state.acquired[character.id]), '', '', true), info);
      option.addEventListener('click', () => { const result = commit(() => assignWorker(getState(), index, character.id)); if (result?.ok) $('worker-dialog').close(); else $('worker-help').textContent = result?.message || '현재 탭에서는 배치할 수 없습니다.'; });
      return option;
    });
    $('worker-options').replaceChildren(...options);
    if (!options.length) $('worker-options').append(element('p', 'empty-collection', '배치 가능한 개체가 없습니다. 가방 수량을 확인해 주세요.'));
    $('worker-dialog').showModal();
  }
  function chooseSlot(id) {
    $('worker-title').textContent = '배치할 슬롯 선택';
    $('worker-help').textContent = CHARACTER_BY_ID.get(id).name;
    $('worker-options').replaceChildren(...getState().work.slots.map((slot, index) => {
      const label = slot.id ? `${index + 1}번 · ${CHARACTER_BY_ID.get(slot.id).name} 교체` : `${index + 1}번 · 빈 슬롯에 배치`;
      const button = smallButton(label, () => { const result = commit(() => assignWorker(getState(), index, id)); if (result?.ok) $('worker-dialog').close(); else $('worker-help').textContent = result?.message || '현재 탭에서는 배치할 수 없습니다.'; });
      button.disabled ||= slot.id === id; return button;
    }));
    $('worker-dialog').showModal();
  }
  function updateSale() {
    if (!saleId) return;
    const state = getState();
    const available = availableCount(state, saleId);
    const quantity = Number($('sale-quantity').value);
    const totalHeld = Object.values(state.inventory).reduce((sum, count) => sum + count, 0);
    const valid = Number.isSafeInteger(quantity) && quantity >= 1 && quantity <= available && totalHeld - quantity >= 1;
    $('sale-quantity').max = available;
    $('sale-available').textContent = `보유 ${state.inventory[saleId] || 0} · 작업 중 ${assignedCount(state, saleId)} · 판매 가능 ${available}`;
    $('sale-total').textContent = valid ? `${(quantity * CONFIG.salePrice).toLocaleString('ko-KR')}코인` : '수량을 확인해 주세요';
    $('confirm-sale').disabled = !canEdit() || !valid;
    const character = CHARACTER_BY_ID.get(saleId);
    $('sale-warning').textContent = Number.isSafeInteger(quantity) && totalHeld - quantity < 1 ? '마지막 보유 효제로 1개체는 판매할 수 없습니다. 작업장에 배치하여 수익을 얻을 수 있습니다.' : valid && quantity === state.inventory[saleId] && Object.keys(character.effect).length
      ? '마지막 개체를 판매하면 이 효제로의 패시브가 비활성화됩니다.' : '작업 중인 개체는 먼저 작업장에서 해제해야 판매할 수 있습니다.';
  }
  function openSale(id) {
    if (availableCount(getState(), id) < 1) { notify('작업 중인 개체는 먼저 해제해 주세요.'); return; }
    saleId = id; $('sale-character').textContent = CHARACTER_BY_ID.get(id).name;
    $('sale-quantity').value = 1; updateSale(); $('sale-dialog').showModal();
  }
  function updateWork() {
    const state = getState();
    const effects = getEffects(state);
    let perMinute = 0;
    state.work.slots.forEach((slot, index) => {
      if (!slot.id) return;
      const rarity = RARITIES[CHARACTER_BY_ID.get(slot.id).rank];
      const progress = $(`work-progress-${index}`);
      if (progress) progress.value = slot.progressMs;
      const countdown = $(`work-countdown-${index}`);
      if (countdown) countdown.textContent = `${Math.max(1, Math.ceil((rarity.workPeriod - slot.progressMs) / 1000))}초 후 지급`;
      perMinute += rarity.workCoins * 60000 / rarity.workPeriod * (1 + effects.coin);
    });
    $('work-count').textContent = `${state.work.slots.filter(slot => slot.id).length} / ${CONFIG.workSlots}`;
    $('work-rate').textContent = `분당 환산 약 ${perMinute.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}코인`;
    $('work-earned').textContent = `누적 수익 ${state.stats.workCoins.toLocaleString('ko-KR')}코인`;
  }
  function render() {
    const state = getState();
    $('work-slots').replaceChildren(...state.work.slots.map((slot, index) => {
      const box = element('article', `work-slot${slot.id ? ` rarity-${CHARACTER_BY_ID.get(slot.id).rarity}` : ' empty'}`);
      box.append(element('span', 'slot-number', `작업 슬롯 ${index + 1}`));
      if (slot.id) {
        const character = CHARACTER_BY_ID.get(slot.id), rarity = RARITIES[character.rank];
        box.append(badge(character), image(getCharacterImage(character, state.acquired[slot.id]), '', 'worker-portrait'), element('h3', '', character.name));
        box.append(element('p', 'work-income', `${rarity.workPeriod / 1000}초당 기본 ${rarity.workCoins.toLocaleString('ko-KR')}코인`));
        const progress = element('progress'); progress.id = `work-progress-${index}`; progress.max = rarity.workPeriod; progress.value = slot.progressMs;
        progress.setAttribute('aria-label', `${character.name} 작업 진행`);
        const countdown = element('p', 'work-countdown'); countdown.id = `work-countdown-${index}`;
        const actions = element('div', 'slot-actions');
        actions.append(smallButton('교체', () => chooseWorker(index)), smallButton('해제', () => commit(() => assignWorker(getState(), index, null))));
        box.append(progress, countdown, actions);
      } else {
        box.append(element('div', 'empty-slot-icon', '＋'), element('h3', '', '빈 작업 슬롯'), element('p', 'muted', '가방에서 개체를 배치하세요.'));
        box.append(smallButton('효제로 배치', () => chooseWorker(index)));
      }
      return box;
    }));
    const count = Object.values(state.inventory).reduce((sum, value) => sum + value, 0);
    $('bag-count').textContent = `${count.toLocaleString('ko-KR')}개체`;
    const assigned = state.work.slots.filter(slot => slot.id).length;
    $('bag-summary-total').textContent = count.toLocaleString('ko-KR');
    $('bag-summary-assigned').textContent = assigned.toLocaleString('ko-KR');
    $('bag-summary-available').textContent = (count - assigned).toLocaleString('ko-KR');
    const characters = CHARACTERS.filter(character => state.inventory[character.id] > 0 && (bagRarity === 'all' || character.rarity === bagRarity) && character.name.includes(search));
    $('bag-grid').replaceChildren(...characters.map(character => {
      const box = element('article', `bag-card rarity-${character.rarity}`), rarity = RARITIES[character.rank];
      const heading = element('div', 'bag-card-heading');
      heading.append(badge(character), element('h3', '', character.name));
      box.append(heading, image(getCharacterImage(character, state.acquired[character.id]), '', 'character-portrait'));
      const quantities = element('dl', 'bag-quantities');
      for (const [label, quantity, kind] of [['보유', state.inventory[character.id], 'held'], ['작업 중', assignedCount(state, character.id), 'assigned'], ['배치 가능', availableCount(state, character.id), 'available']]) {
        const item = element('div', `bag-quantity quantity-${kind}`);
        const text = quantity >= 100000000 ? `${(quantity / 100000000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}억` : quantity >= 10000 ? `${(quantity / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만` : quantity.toLocaleString('ko-KR');
        const value = element('dd', quantity >= 10000 ? 'compact-quantity' : '', text);
        value.title = `${quantity.toLocaleString('ko-KR')}개체`; value.setAttribute('aria-label', value.title);
        item.append(element('dt', '', label), value); quantities.append(item);
      }
      box.append(quantities);
      const income = element('div', 'bag-income');
      income.append(element('span', '', '기본 작업 수익'), element('strong', '', `${rarity.workPeriod / 1000}초당 ${rarity.workCoins.toLocaleString('ko-KR')}코인`));
      box.append(income);
      const actions = element('div', 'bag-actions');
      const place = smallButton('배치', () => chooseSlot(character.id)), sell = smallButton('판매', () => openSale(character.id));
      place.disabled ||= availableCount(state, character.id) < 1; sell.disabled ||= availableCount(state, character.id) < 1 || count <= 1;
      if (count <= 1) sell.title = '마지막 보유 개체는 판매할 수 없습니다.';
      actions.append(place, sell); box.append(actions); return box;
    }));
    if (!characters.length) $('bag-grid').append(element('p', 'empty-collection', count ? '조건에 맞는 효제로가 없습니다.' : '가방이 비어 있습니다. 뽑기로 효제로를 만나 보세요.'));
    $('sale-history-list').replaceChildren(...state.sales.slice(0, 8).map(sale => element('li', '', `${CHARACTER_BY_ID.get(sale.id).name} · ${sale.quantity}개체 · +${sale.amount}코인`)));
    if (!state.sales.length) $('sale-history-list').append(element('li', '', '판매 내역이 없습니다.'));
    updateWork(); if ($('sale-dialog').open) updateSale();
  }
  for (const rarity of RARITIES) {
    const option = element('option', '', rarity.name); option.value = rarity.id; $('bag-rarity').append(option);
    const row = element('div', `income-rate rarity-${rarity.id}`);
    row.append(badge({ rank: RARITIES.indexOf(rarity) }), element('span', '', `${rarity.workPeriod / 1000}초당 ${rarity.workCoins.toLocaleString('ko-KR')}코인`)); $('income-rates').append(row);
  }
  $('bag-search').addEventListener('input', event => { search = event.target.value.trim(); render(); });
  $('bag-rarity').addEventListener('change', event => { bagRarity = event.target.value; render(); });
  $('close-worker').addEventListener('click', () => $('worker-dialog').close());
  $('close-sale').addEventListener('click', () => $('sale-dialog').close());
  $('sale-quantity').addEventListener('input', updateSale);
  $('confirm-sale').addEventListener('click', () => {
    const result = commit(() => sellCharacters(getState(), saleId, Number($('sale-quantity').value)));
    if (result?.ok) $('sale-dialog').close(); else { updateSale(); $('sale-warning').textContent = result?.message || '현재 탭에서는 판매할 수 없습니다.'; }
  });
  return { render, updateWork };
}
