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

const personalities = {
  potato: ['국물보다 자존심이 뜨겁다.', '뼈는 없지만 고집은 있습니다.', '또 저예요. 국물 리필은 안 됩니다.', '이 정도면 단골이 아니라 가족인데요.'],
  egg: ['말려 있는 건 계란뿐만이 아니다.', '제 인생도 잘 말렸습니다.', '또 말려들었네요?', '계란판 하나 채우실 생각인가요.'],
  fish: ['비린내 대신 당당함을 풍긴다.', '냉장고 한 칸 부탁합니다.', '또 왔습니다. 냉장고 자리 비워두세요.', '이 집 냉장고, 이제 제 겁니다.'],
  washer: ['양심은 세탁하지 않는다. 아마도.', '탈수는 제가 할게요.', '돌고 돌아 또 저네요.', '이쯤 되면 세탁소를 차리세요.'],
  microwave: ['30초만 기다리라는 말을 믿지 마라.', '삐. 준비됐습니다.', '데워 드릴까요. 아까 그 실망감.', '또 돌리셨어요? 저는 벌써 뜨겁습니다.'],
  radish: ['치킨은 있는데 무가 없다. 범인은 여기 있다.', '무슨 일 있었나요?', '무는 없고 저는 또 있습니다.', '치킨무 찾다가 저만 모으시네요.'],
  bill: ['봉투는 얇고 존재감은 두껍다.', '고객님, 반가운 소식은 아닙니다.', '납부는 안 하시고 또 뽑으셨네요.', '이 정도면 자동이체 걸어주세요.'],
  deposit: ['통장은 가볍지만 꿈은 자가다.', '돌려받을 수 있을 겁니다. 아마도.', '또 묶였네요. 저 말고 보증금이요.', '부동산보다 제가 더 많아졌네요.'],
  bite: ['양보하는 척하면서 이미 먹었다.', '마지막 한 입은 제가.', '아, 이번에도 제 몫이네요.', '양보라는 단어를 처음 듣습니다.'],
  password: ['분명 맞는데 세 번째 틀렸다.', '비밀번호가 틀렸습니다.', '또 틀리셨습니다. 뽑기는 맞고요.', '비밀번호에 제 이름 넣어보세요.'],
  tofu: ['연두부파와 순두부파 사이에서 흔들린다.', '두부의 평화를 위하여.', '또 두부입니다. 전쟁은 아직입니다.', '이 군대는 전부 두부인가요.'],
  negotiator: ['비린 조건에도 협상은 성사된다.', '3%면 꽤 큰 양보입니다.', '추가 할인은 곤란합니다.', '저를 몇 명 불러도 할인은 한 번입니다.'],
  fridge: ['불 끄는 일에도 책임자가 필요하다.', '문 닫았는지 확인하셨죠?', '또 열었네요. 냉기 나갑니다.', '그냥 냉장고 안에 사세요.'],
  monday: ['출근 대신 확률을 바꾸기로 했다.', '월요일은 없는 요일입니다.', '오늘도 결근입니다.', '저를 모아도 출근 인원은 안 늘어요.'],
  'expensive-fish': ['집은 없어졌지만 고등어는 커졌다.', '후회는 없습니다. 집도 없습니다.', '보증금을 또 쓰셨군요.', '이젠 바다가 집입니다.'],
  mother: ['결정적인 순간마다 전화가 온다.', '엄마가 밥 먹으래요.', '저 또 가봐야 합니다.', '어머니가 이제 그만 뽑으시랍니다.'],
  president: ['공약은 전 국민 무료 해동이다.', '여러분의 식사를 책임지겠습니다.', '재선에 성공했습니다.', '임기 제한이 없어서 다행이네요.'],
  pork: ['제육 앞에서는 모두가 한마음이다.', '추가 한 접시 가끔 드립니다.', '협회 인원이 또 늘었군요.', '정기총회 메뉴는 늘 제육입니다.'],
  origin: ['모든 효제로의 시작. 책임은 지지 않는다.', '이 모든 일의 원인입니다.', '제가 저를 또 낳았네요.', '가계도가 이제 원형입니다.'],
  imposter: ['끝까지 읽으면 이름부터 수상하다.', '들켰네요. 그래도 데려가세요.', '알면서 또 데려가시네요.', '이쯤 되면 제가 진짜 아닐까요.'],
};
for (const character of CHARACTERS) {
  const [story, first, duplicate, repeated] = personalities[character.id];
  Object.assign(character, { story, first, duplicate, repeated, image: `./assets/images/${character.id}.svg` });
}
export function getCharacterLine(character, count) {
  return count <= 1 ? character.first : count < 4 ? character.duplicate : character.repeated;
}
export function getCharacterImage(character, count = 1) {
  const suffix = count >= 4 ? '-repeated' : count > 1 ? '-duplicate' : '';
  return `./assets/images/${character.id}${suffix}.svg`;
}
