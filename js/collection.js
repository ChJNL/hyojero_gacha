import { CHARACTERS } from './characters.js';

export function getCollection(state, rarity = 'all', ownedOnly = false) {
  return CHARACTERS.filter(character => (rarity === 'all' || character.rarity === rarity)
    && (!ownedOnly || state.inventory[character.id] > 0))
    .map(character => ({ ...character, count: state.inventory[character.id] || 0, acquired: state.acquired[character.id] || 0 }));
}
export function getProgress(state) {
  const owned = CHARACTERS.filter(character => state.acquired[character.id] > 0).length;
  return { owned, total: CHARACTERS.length, percent: owned / CHARACTERS.length * 100 };
}
