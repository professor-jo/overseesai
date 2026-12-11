// Korean names for places shown on the map.

/** Korean names for the static MAJOR_CITIES labels in the wizard map. */
export const CITY_KO = {
  "New York": "뉴욕", London: "런던", Paris: "파리", Tokyo: "도쿄", Beijing: "베이징",
  Mumbai: "뭄바이", "São Paulo": "상파울루", "Mexico City": "멕시코시티", Cairo: "카이로",
  Dubai: "두바이", Sydney: "시드니", Moscow: "모스크바", "Buenos Aires": "부에노스아이레스",
  Lagos: "라고스", Seoul: "서울",

  "Los Angeles": "로스앤젤레스", Chicago: "시카고", Toronto: "토론토", Vancouver: "밴쿠버",
  Miami: "마이애미", "Bogotá": "보고타", Lima: "리마", Santiago: "산티아고", Madrid: "마드리드",
  Rome: "로마", Berlin: "베를린", Amsterdam: "암스테르담", Lisbon: "리스본", Athens: "아테네",
  Istanbul: "이스탄불", "Tel Aviv": "텔아비브", Riyadh: "리야드", Tehran: "테헤란", Delhi: "델리",
  Bangkok: "방콕", Singapore: "싱가포르", "Hong Kong": "홍콩", Osaka: "오사카", Jakarta: "자카르타",
  Melbourne: "멜버른", Auckland: "오클랜드", Nairobi: "나이로비", "Cape Town": "케이프타운",
  Johannesburg: "요하네스버그", Baku: "바쿠",

  "San Francisco": "샌프란시스코", Seattle: "시애틀", Boston: "보스턴", Houston: "휴스턴",
  Atlanta: "애틀랜타", Montreal: "몬트리올", Calgary: "캘거리", Caracas: "카라카스",
  Montevideo: "몬테비데오", Barcelona: "바르셀로나", Munich: "뮌헨", Hamburg: "함부르크",
  Vienna: "빈", Prague: "프라하", Budapest: "부다페스트", Warsaw: "바르샤바", Stockholm: "스톡홀름",
  Copenhagen: "코펜하겐", Oslo: "오슬로", Helsinki: "헬싱키", Brussels: "브뤼셀", Zurich: "취리히",
  Dublin: "더블린", Edinburgh: "에든버러", Bucharest: "부쿠레슈티", Belgrade: "베오그라드",
  Tashkent: "타슈켄트", Almaty: "알마티", Casablanca: "카사블랑카", Tunis: "튀니스",
  "Addis Ababa": "아디스아바바", Accra: "아크라", "Dar es Salaam": "다르에스살람",
  Kinshasa: "킨샤사", Doha: "도하", Amman: "암만", Beirut: "베이루트", Karachi: "카라치",
  Dhaka: "다카", Colombo: "콜롬보", Kathmandu: "카트만두", "Kuala Lumpur": "쿠알라룸푸르",
  Manila: "마닐라", Taipei: "타이베이", Shanghai: "상하이", Hanoi: "하노이", "Ho Chi Minh": "호찌민",
  Perth: "퍼스", Brisbane: "브리즈번",

  Guangzhou: "광저우", Shenzhen: "선전", Chengdu: "청두", "Xi'an": "시안", Hangzhou: "항저우",
  Chongqing: "충칭", Nanjing: "난징", Harbin: "하얼빈", Qingdao: "칭다오", Kunming: "쿤밍",

  Kyoto: "교토", Fukuoka: "후쿠오카", Sapporo: "삿포로", Nagoya: "나고야", Hiroshima: "히로시마",

  Busan: "부산", Ulaanbaatar: "울란바토르",

  Yangon: "양곤", "Phnom Penh": "프놈펜", "Chiang Mai": "치앙마이", Penang: "페낭", Bali: "발리",
};

// world-atlas names that Intl's English region names don't match: map to ISO codes,
// or straight to Korean for areas without one.
const ATLAS_CODES = {
  Vatican: "VA", "Marshall Is.": "MH", "N. Mariana Is.": "MP", "U.S. Virgin Is.": "VI",
  "United States of America": "US", "S. Geo. and the Is.": "GS", "Br. Indian Ocean Ter.": "IO",
  "Saint Helena": "SH", "Pitcairn Is.": "PN", "Falkland Is.": "FK", "Cayman Is.": "KY",
  "British Virgin Is.": "VG", "Turks and Caicos Is.": "TC", Turkey: "TR",
  "Trinidad and Tobago": "TT", eSwatini: "SZ", "S. Sudan": "SS", "Solomon Is.": "SB",
  "São Tomé and Principe": "ST", "St. Vin. and Gren.": "VC", "Saint Lucia": "LC",
  "St. Kitts and Nevis": "KN", "Cook Is.": "CK", "W. Sahara": "EH", Macedonia: "MK",
  Palestine: "PS", "St. Pierre and Miquelon": "PM", "Wallis and Futuna Is.": "WF",
  "St-Martin": "MF", "St-Barthélemy": "BL", "Fr. Polynesia": "PF", "Fr. S. Antarctic Lands": "TF",
  "Åland": "AX", "Eq. Guinea": "GQ", "Dominican Rep.": "DO", "Faeroe Is.": "FO",
  "Côte d'Ivoire": "CI", "Dem. Rep. Congo": "CD", Congo: "CG", Macao: "MO", "Hong Kong": "HK",
  "Central African Rep.": "CF", "Cabo Verde": "CV", Myanmar: "MM", "Bosnia and Herz.": "BA",
  "Heard I. and McDonald Is.": "HM", "Antigua and Barb.": "AG",
};
const ATLAS_KO = {
  Somaliland: "소말릴란드",
  "Dem. Rep. Congo": "콩고민주공화국",
  Congo: "콩고 공화국",
  "N. Cyprus": "북키프로스",
  "Indian Ocean Ter.": "인도양 호주령",
  "Ashmore and Cartier Is.": "애시모어 카르티에 제도",
  "Siachen Glacier": "시아첸 빙하",
};

let enNameToCode = null;
let koRegions = null;

function buildIndex() {
  enNameToCode = {};
  try {
    const en = new Intl.DisplayNames(["en"], { type: "region" });
    koRegions = new Intl.DisplayNames(["ko"], { type: "region" });
    for (let i = 65; i < 91; i++) {
      for (let j = 65; j < 91; j++) {
        const code = String.fromCharCode(i, j);
        try {
          const name = en.of(code);
          if (name && name !== code) enNameToCode[name] = code;
        } catch { /* invalid code */ }
      }
    }
  } catch {
    koRegions = null; // Intl.DisplayNames unsupported: fall back to English
  }
}

/** Korean name of a country given its English (world-atlas or common) name. */
export function koCountry(enName) {
  if (!enName) return enName;
  if (ATLAS_KO[enName]) return ATLAS_KO[enName];
  if (!enNameToCode) buildIndex();
  const code = ATLAS_CODES[enName] || enNameToCode[enName];
  if (!code || !koRegions) return enName;
  // "홍콩(중국 특별행정구)" → "홍콩"
  return koRegions.of(code).replace(/\s*\(.*\)\s*$/, "");
}

/** Korean name of a city label from the static map list. */
export const koCity = (enName) => CITY_KO[enName] ?? enName;
