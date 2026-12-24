// The words on the plate follow the country of the place, so sender and receiver read the same.
const GERMAN = 'Weihnachten';
export const WORDS = { DE: GERMAN, AT: GERMAN, LI: GERMAN, FR: 'Noël', IT: 'Natale', ES: 'Navidad', PT: 'Natal', NL: 'Kerstmis', DK: 'Jul', NO: 'Jul', SE: 'Jul', PL: 'Boże Narodzenie', CZ: 'Vánoce', EE: 'Jõulud', FI: 'Joulu' };
export const plateWord = (code) => (Object.hasOwn(WORDS, code ?? '') ? WORDS[code] : 'Christmas Eve');
export const plateForYou = (code) => (plateWord(code) === GERMAN ? 'Eine Schneekugel für dich' : 'A snow globe for you');

const CODES = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' '));
export const goodCountry = (v) => { const code = typeof v === 'string' ? v.toUpperCase() : ''; return CODES.has(code) ? code : undefined; };

export const SCALE = 1e4;
// A border is a text: the steps from point to point, five bits in each character, the lowest first.
export function pack(points) {
  let text = '', from = [0, 0];
  for (const p of points) { for (const k of [0, 1]) { const d = p[k] - from[k]; let v = d < 0 ? ~(d << 1) : d << 1; for (; v > 31; v >>>= 5) text += String.fromCharCode((v & 31) + 95); text += String.fromCharCode(v + 63); } from = p; }
  return text;
}
export function unpack(text) {
  const n = [];
  let v = 0, shift = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 63;
    v |= (c & 31) << shift; shift += 5;
    if (c < 32) { n.push((v & 1 ? ~(v >> 1) : v >> 1) + (n.at(-2) ?? 0)); v = shift = 0; }
  }
  return n;
}

// lines: [codes, border]. A place is in a country if a ray from it crosses the borders of that country an odd number of times.
export function countryAt(lat, lon, lines) {
  const y = lat * SCALE, x = lon * SCALE, inside = new Set();
  for (const [codes, border] of lines) {
    const n = unpack(border);
    let odd = false;
    for (let i = 2; i < n.length; i += 2) {
      const [a, b, c, d] = n.slice(i - 2, i + 2);
      if (a > y !== c > y && x < b + ((d - b) * (y - a)) / (c - a)) odd = !odd;
    }
    if (odd) for (const code of codes.split(' ')) if (!inside.delete(code)) inside.add(code);
  }
  return [...inside][0];
}
