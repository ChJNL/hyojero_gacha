export const RARITIES = [
  { id: 'common', name: '일반', probability: 60 },
  { id: 'rare', name: '희귀', probability: 25 },
  { id: 'hero', name: '영웅', probability: 10 },
  { id: 'legend', name: '전설', probability: 4 },
  { id: 'transcendent', name: '초월', probability: 1 },
];

const groups = [
  [
    ['potato', '감자탕효제로', '🥔'], ['egg', '계란말이효제로', '🍳'],
    ['fish', '고등어효제로', '🐟'], ['washer', '세탁기효제로', '🫧'],
    ['microwave', '전자레인지효제로', '📦'],
  ],
  [
    ['radish', '치킨무실종효제로', '🍗'], ['bill', '미납요금효제로', '🧾'],
    ['deposit', '전세보증금효제로', '🏠'], ['bite', '마지막한입효제로', '🥄'],
    ['password', '비밀번호오류효제로', '🔐'],
  ],
  [
    ['tofu', '제3차두부내전효제로', '🧊', { coin: 0.05 }, '코인 획득량 +5%'],
    ['negotiator', '고등어협상단효제로', '🤝', { discount: 0.03 }, '뽑기 비용 3% 할인'],
    ['fridge', '냉장고문단속효제로', '🧊', { refund: 0.1 }, '10% 확률로 지불 비용의 30% 환급'],
    ['monday', '월요일출근거부효제로', '🛌', { commonUpgrade: 0.1 }, '일반 결과를 10% 확률로 희귀로 승급'],
  ],
  [
    ['expensive-fish', '전세보증금으로고등어산효제로', '👑', { coin: 0.15 }, '코인 획득량 +15%'],
    ['mother', '어머니가부르셔서퇴장한효제로', '📞', { discount: 0.1 }, '뽑기 비용 10% 할인'],
    ['president', '제7대전자레인지대통령효제로', '🎖️', { lowUpgrade: 0.1 }, '일반·희귀 결과를 10% 확률로 한 단계 승급'],
    ['pork', '대한민국제육볶음협회장효제로', '🍖', { extra: 0.05 }, '5% 확률로 무료 추가 뽑기 1회'],
  ],
  [
    ['origin', '효제로를낳은효제로', '🌌', { coin: 0.3, discount: 0.1 }, '코인 획득량 +30%, 뽑기 비용 10% 할인'],
    ['imposter', '사실효제로가아니었던효제로', '👽', { reroll: 0.1 }, '10% 확률로 후보를 하나 더 뽑고 높은 등급 선택'],
  ],
];

export const CHARACTERS = groups.flatMap((group, rank) => group.map(
  ([id, name, emoji, effect = {}, description = '고유 패시브 효과가 없습니다.']) =>
    ({ id, name, emoji, rank, rarity: RARITIES[rank].id, effect, description }),
));
export const CHARACTER_BY_ID = new Map(CHARACTERS.map(character => [character.id, character]));
