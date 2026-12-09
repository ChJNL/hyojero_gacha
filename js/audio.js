let context;
let bus;
let enabled = true;
let volume = 0.45;
let lastCoin = 0;
let active = 0;
const voices = new Set();

export function configureSound(settings) {
  enabled = settings.soundEnabled; volume = settings.volume;
  if (bus && context) bus.gain.setTargetAtTime(enabled ? volume * 0.28 : 0, context.currentTime, 0.02);
}
export async function unlockSound() {
  if (!enabled) return;
  try {
    if (!context) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      context = new Audio(); bus = context.createGain();
      bus.gain.value = volume * 0.28; bus.connect(context.destination);
    }
    if (context.state === 'suspended') await context.resume();
  } catch { /* Audio availability must not interrupt gameplay. */ }
}
function note(frequency, delay, length, type = 'triangle', end = frequency) {
  if (!enabled || !context || context.state !== 'running' || active > 18) return;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, end), start + length);
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(0.45, start + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(envelope); envelope.connect(bus);
  active++; voices.add(oscillator);
  oscillator.onended = () => { active--; voices.delete(oscillator); oscillator.disconnect(); envelope.disconnect(); };
  oscillator.start(start); oscillator.stop(start + length + 0.02);
}
export function playSound(name, value = 0) {
  if (!enabled) return;
  if (name === 'coin') {
    const now = performance.now(); if (now - lastCoin < 65) return; lastCoin = now;
    note(650 + Math.min(value, 8) * 55, 0, 0.07, 'sine'); note(1100, 0.045, 0.1, 'sine');
  } else if (name === 'click') note(330, 0, 0.045, 'triangle', 220);
  else if (name === 'spin') {
    for (let i = 0; i < 7; i++) note(130 + i * 18, i * 0.085, 0.055, 'square', 85);
  } else if (name === 'drop') { note(150, 0, 0.12, 'sine', 55); note(270, 0.12, 0.08, 'triangle', 100); }
  else if (name === 'open') { note(360, 0, 0.08, 'triangle', 720); note(720, 0.06, 0.09, 'sine'); }
  else if (name === 'duplicate') { note(280, 0, 0.14, 'triangle', 240); note(180, 0.14, 0.23, 'triangle', 95); }
  else if (name === 'reveal') {
    const melodies = [[330, 260], [392, 494, 587], [440, 554, 659, 880], [523, 659, 784, 1047], [523, 659, 784, 988, 1047, 1319], [262, 392, 523, 659, 784, 1047, 1568]];
    melodies[value].forEach((frequency, i) => note(frequency, i * 0.085, 0.24, value >= 3 ? 'triangle' : 'sine'));
  } else if (name === 'reward') [523, 659, 784, 1047].forEach((frequency, i) => note(frequency, i * 0.1, 0.22, 'sine'));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && context?.state === 'running') {
    for (const voice of voices) { try { voice.stop(); } catch { /* Already stopped. */ } }
    context.suspend().catch(() => {});
  }
});
