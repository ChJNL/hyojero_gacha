import { CONFIG } from './config.js';

// One tab owns gameplay; other tabs observe until the owner closes.
export function startOwnership(onChange) {
  const token = crypto.randomUUID();
  const key = `${CONFIG.storageKey}-owner`;
  let owner = null, pending = false, ended = false, release;
  let fallback = !navigator.locks;
  const change = value => { if (owner !== value) { owner = value; onChange(value); } };
  async function attempt() {
    if (ended || pending) return;
    if (!fallback) {
      pending = true;
      try {
        await navigator.locks.request(`${CONFIG.storageKey}-gameplay`, { ifAvailable: true }, async lock => {
          if (!lock || ended) { if (!ended) change(false); return; }
          change(true);
          await new Promise(resolve => { release = resolve; });
          change(false);
        });
      } catch { fallback = true; }
      finally { pending = false; }
      return;
    }
    try {
      const current = JSON.parse(localStorage.getItem(key) || 'null');
      if (current?.token !== token && current?.expires > Date.now()) { change(false); return; }
      localStorage.setItem(key, JSON.stringify({ token, expires: Date.now() + 5000 }));
      if (!owner) {
        pending = true;
        setTimeout(() => {
          pending = false;
          if (!ended) { try { change(JSON.parse(localStorage.getItem(key))?.token === token); } catch { change(false); } }
        }, 100);
      }
    } catch { change(true); }
  }
  const heartbeat = setInterval(attempt, 1000);
  attempt();
  function isOwner() {
    if (fallback && owner) {
      try { if (JSON.parse(localStorage.getItem(key))?.token !== token) change(false); } catch { /* Memory-only session. */ }
    }
    return owner;
  }
  function stop() {
    ended = true; clearInterval(heartbeat);
    if (fallback) { try { if (JSON.parse(localStorage.getItem(key))?.token === token) localStorage.removeItem(key); } catch { /* Storage unavailable. */ } }
    release?.(); owner = false;
  }
  window.addEventListener('pagehide', stop, { once: true });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  return { isOwner, stop };
}
