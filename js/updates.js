const READ_KEY = 'hyojero-gacha-update-read';
const VERSION = /^\d+\.\d+\.\d+$/;
const $ = id => document.getElementById(id);
const compare = (a, b) => {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
};
function element(tag, className, text) {
  const node = document.createElement(tag); if (className) node.className = className;
  if (text !== undefined) node.textContent = text; return node;
}
function validManifest(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.releases) || !data.releases.length) throw Error('업데이트 내역 형식을 확인해 주세요.');
  let previous = null;
  for (const release of data.releases) {
    if (!VERSION.test(release.version) || typeof release.title !== 'string' || !Array.isArray(release.changes)
      || (previous && compare(previous, release.version) <= 0)) throw Error('업데이트 버전 형식을 확인해 주세요.');
    for (const group of release.changes) {
      if (!['추가', '개선', '수정'].includes(group.type) || !Array.isArray(group.items) || !group.items.every(item => typeof item === 'string')) throw Error('변경 내용을 확인해 주세요.');
    }
    previous = release.version;
  }
  return data;
}

export function createUpdates({ beforeReload, resetRequired = () => false, canReset = () => false, performReset }) {
  const current = document.querySelector('meta[name="app-version"]')?.content;
  const dialog = $('updates-dialog');
  let manifest = null, request = null, lastChecked = 0, shownVersion = null;
  let mode = 'manual', returnToSettings = false, dismissedRemote = null, showing = false;
  let rememberedRead = null;
  let postponedReset = false, resetting = false;
  function refreshResetState() {
    const required = resetRequired();
    $('updates-reset-panel').hidden = !required;
    $('updates-reset-actions').hidden = !required;
    $('acknowledge-updates').hidden = required;
    $('reset-for-update').disabled = resetting || !canReset();
    $('reset-update-guidance').textContent = canReset() ? '초기화를 완료하기 전까지 게임 진행과 작업 수익이 중지됩니다.' : '진행 중인 다른 게임 탭을 닫으면 이 탭에서 초기화할 수 있습니다.';
  }
  function readVersion() {
    try {
      const value = localStorage.getItem(READ_KEY);
      if (VERSION.test(value || '')) {
        if (!rememberedRead || compare(value, rememberedRead) > 0) rememberedRead = value;
      }
    } catch { /* Confirmation remains remembered for this page session. */ }
    return rememberedRead;
  }
  function markRead(version) {
    if (!version || !VERSION.test(version)) return;
    const old = readVersion();
    if (old && compare(old, version) >= 0) return;
    rememberedRead = version;
    try { localStorage.setItem(READ_KEY, version); } catch { /* Keep the game usable without persistent storage. */ }
    updateButtons();
  }
  const compatible = () => manifest?.releases.filter(release => VERSION.test(current || '') && compare(release.version, current) <= 0) || [];
  function unread() {
    const read = readVersion(); return compatible().filter(release => !read || compare(release.version, read) > 0);
  }
  function updateButtons() {
    const hasUnread = unread().length > 0;
    for (const id of ['open-updates-footer', 'open-updates-settings']) {
      $(id).classList.toggle('has-update', hasUnread);
      $(id).setAttribute('aria-label', hasUnread ? '업데이트 내역, 확인하지 않은 소식이 있습니다' : '업데이트 내역');
    }
  }
  function renderHistory() {
    const read = readVersion();
    const list = $('updates-list'); list.replaceChildren();
    $('updates-loading').hidden = true; $('retry-updates').hidden = true;
    $('updates-description').textContent = mode === 'auto' ? '새로 달라진 내용을 확인해 보세요. 확인한 소식은 다시 자동으로 열리지 않습니다.' : `현재 실행 중인 버전은 v${current || '알 수 없음'}입니다.`;
    $('updates-title').textContent = mode === 'auto' ? '업데이트 안내' : '업데이트 내역';
    const visible = mode === 'auto' ? compatible() : manifest.releases;
    for (const [index, release] of visible.entries()) {
      const newer = VERSION.test(current || '') && compare(release.version, current) > 0;
      const fresh = !read || compare(release.version, read) > 0;
      const entry = element('details', 'release-entry');
      entry.open = index === 0 || (mode === 'auto' && read && fresh && !newer);
      const summary = element('summary', 'release-heading');
      const heading = element('span', 'release-heading-main');
      heading.append(element('span', 'release-version', `v${release.version}`), element('strong', 'release-title', release.title));
      const label = newer ? '새로고침 후 적용' : fresh ? '새 소식' : '확인한 소식';
      summary.append(heading, element('span', `release-label${fresh ? ' fresh' : ''}`, label));
      entry.append(summary);
      for (const group of release.changes) {
        const section = element('section', 'release-group');
        section.append(element('h3', `release-category category-${group.type}`, group.type));
        const items = element('ul');
        for (const text of group.items) items.append(element('li', '', text));
        section.append(items); entry.append(section);
      }
      list.append(entry);
    }
    shownVersion = compatible()[0]?.version || null;
    if (resetRequired()) $('updates-description').textContent = '아래 변경 내용과 초기화할 데이터를 확인한 뒤 초기화하고 시작해 주세요.';
    refreshResetState();
    updateButtons();
  }
  function showHistory(automatic) {
    if (dialog.open) return;
    showing = true; mode = automatic ? 'auto' : 'manual'; shownVersion = null;
    returnToSettings = !automatic && $('settings-dialog').open;
    if (returnToSettings) $('settings-dialog').close();
    $('updates-title').textContent = automatic ? '업데이트 안내' : '업데이트 내역';
    $('updates-description').textContent = `현재 버전 v${current || '알 수 없음'}`;
    $('updates-list').replaceChildren(); $('updates-loading').hidden = false;
    $('updates-loading').textContent = '업데이트 내역을 불러오는 중입니다.';
    $('retry-updates').hidden = true;
    dialog.showModal(); showing = false;
    refreshResetState();
    if (manifest) renderHistory();
    else check(true).then(() => {
      if (!dialog.open) return;
      if (manifest) renderHistory();
      else { $('updates-loading').textContent = '업데이트 내역을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'; $('retry-updates').hidden = false; }
    });
  }
  function maybeShowAutomatic() {
    updateButtons();
    const required = resetRequired() && !postponedReset;
    if ((!required && !unread().length) || (resetRequired() && postponedReset) || document.hidden || showing || dialog.open || document.querySelector('dialog[open]')) return;
    showHistory(true);
  }
  function showNewVersion() {
    const latest = manifest?.releases[0]?.version;
    const newer = latest && VERSION.test(current || '') && compare(latest, current) > 0;
    $('new-version-banner').hidden = !newer || dismissedRemote === latest;
    if (newer) $('new-version-message').textContent = `새 버전 v${latest}이 준비되었습니다. 저장한 뒤 새로고침하여 적용할 수 있습니다.`;
  }
  async function check(force = false) {
    if (request) return request;
    if (!force && Date.now() - lastChecked < 30000) return;
    request = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(new URL('../releases.json', import.meta.url), { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw Error('업데이트 정보를 불러오지 못했습니다.');
        manifest = validManifest(await response.json());
        lastChecked = Date.now();
        showNewVersion(); updateButtons();
        if (dialog.open && !shownVersion) renderHistory();
        maybeShowAutomatic();
      } catch { if (dialog.open) $('updates-network-status').textContent = '새 소식을 확인하지 못했습니다. 연결 후 다시 시도해 주세요.'; }
      finally { clearTimeout(timeout); }
    })();
    try { await request; } finally { request = null; }
  }
  for (const id of ['open-updates-footer', 'open-updates-settings']) $(id).addEventListener('click', () => showHistory(false));
  function closeWithConfirmation() { if (resetRequired()) postponedReset = true; else markRead(shownVersion); dialog.close(); }
  $('close-updates').addEventListener('click', closeWithConfirmation);
  $('acknowledge-updates').addEventListener('click', closeWithConfirmation);
  dialog.addEventListener('cancel', () => { if (resetRequired()) postponedReset = true; else markRead(shownVersion); });
  dialog.addEventListener('close', () => {
    if (resetRequired()) postponedReset = true; else markRead(shownVersion);
    shownVersion = null;
    if (returnToSettings) { returnToSettings = false; $('settings-dialog').showModal(); $('open-updates-settings').focus(); }
  });
  $('retry-updates').addEventListener('click', async () => {
    $('retry-updates').disabled = true; await check(true); $('retry-updates').disabled = false;
    if (manifest) renderHistory();
  });
  $('check-updates-now').addEventListener('click', async () => {
    $('check-updates-now').disabled = true;
    $('updates-network-status').textContent = '새 소식을 확인하는 중입니다.';
    const before = lastChecked;
    await check(true);
    $('check-updates-now').disabled = false;
    if (lastChecked !== before) {
      $('updates-network-status').textContent = '최신 업데이트 내역을 확인했습니다.';
      if (dialog.open) renderHistory();
    }
  });
  $('dismiss-new-version').addEventListener('click', () => { dismissedRemote = manifest?.releases[0]?.version; $('new-version-banner').hidden = true; });
  $('reload-new-version').addEventListener('click', async () => {
    $('reload-new-version').disabled = true;
    try {
      if (await beforeReload()) {
        const target = new URL(location.href); target.searchParams.set('v', manifest.releases[0].version);
        location.replace(target.href);
      } else $('new-version-message').textContent = '현재 진행을 저장하지 못했습니다. 저장 상태를 확인한 뒤 다시 시도해 주세요.';
    } catch { $('new-version-message').textContent = '새로고침을 준비하지 못했습니다. 잠시 후 다시 시도해 주세요.'; }
    finally { $('reload-new-version').disabled = false; }
  });
  for (const other of document.querySelectorAll('dialog')) if (other !== dialog) other.addEventListener('close', () => setTimeout(maybeShowAutomatic, 0));
  window.addEventListener('storage', event => {
    if (event.key !== READ_KEY && event.key !== null) return;
    updateButtons();
    if (mode === 'auto' && dialog.open && !resetRequired() && !unread().length) { returnToSettings = false; dialog.close(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(); maybeShowAutomatic(); } });
  setInterval(() => { if (!document.hidden) check(); }, 5 * 60 * 1000);
  $('app-version-label').textContent = `v${current || '알 수 없음'}`;
  function showRequiredReset() { postponedReset = false; showHistory(false); }
  $('open-updates-reset').addEventListener('click', showRequiredReset);
  $('postpone-reset').addEventListener('click', closeWithConfirmation);
  $('reset-for-update').addEventListener('click', async () => {
    if (resetting || !resetRequired()) return;
    resetting = true; refreshResetState(); $('reset-update-error').textContent = '';
    try {
      const result = await performReset();
      if (result?.ok) { returnToSettings = false; postponedReset = false; markRead(current); dialog.close(); }
      else { $('reset-update-error').textContent = result?.message || '초기화하지 못했습니다. 저장 상태를 확인해 주세요.'; $('reset-update-error').scrollIntoView({ block: 'center' }); }
    } catch { $('reset-update-error').textContent = '초기화하지 못했습니다. 기존 기록은 보존됩니다.'; $('reset-update-error').scrollIntoView({ block: 'center' }); }
    finally { resetting = false; refreshResetState(); }
  });
  refreshResetState(); maybeShowAutomatic();
  check(true);
  return { refreshResetState, showRequiredReset };
}
