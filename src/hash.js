import { goodCountry } from './country.js';

export const LIMITS = { street: 60, city: 40, greeting: 60 };

// The joiner inside a family emoji stays. All other invisible characters go.
const JOINED = /(\p{Extended_Pictographic}[\uFE0F\p{Emoji_Modifier}]?)\u200d(?=\p{Extended_Pictographic})/gu;
export const cleanText = (v, max) =>
  [...String(v ?? '').normalize('NFC').replace(/[<>]/g, ' ').replace(JOINED, '$1<').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/</g, '\u200d').replace(/\s+/g, ' ').trim()].slice(0, max).join('').replace(/\u200d$/, '').trim();

// The link holds six decimals. Building from the same number keeps the globe equal for sender and receiver.
export const roundPlace = (p) => ({ ...p, lat: Number(p.lat.toFixed(6)), lon: Number(p.lon.toFixed(6)) });

// The globe goes to a point of the map. moves: the visitor corrects the house, so the text goes along. Otherwise only the lines stay that the visitor wrote.
// A searched house number belongs to the searched house. It never goes along, so the door shows the number of the map or none.
export function movedPlace(place, { number, ...p }, moves) {
  const stays = (f) => moves || place?.own?.includes(f);
  return { ...p, street: stays('street') ? place.street : p.street, city: stays('city') ? place.city : p.city, ...(moves && { year: place.year }), greeting: place?.greeting, own: place?.own };
}

// A house number: short, with a digit.
export const goodNumber = (v) => (typeof v === 'string' && /^(?=.*\d)[\p{L}\d][\p{L}\d /.-]{0,7}$/u.test(v) ? v : undefined);

const goodYear = (y) => (Number.isInteger(y) && y >= 2020 && y <= 2099 ? y : undefined);

const OWN = [['s', 'street'], ['c', 'city']];

export function encodePlace(p) {
  const q = new URLSearchParams({ v: '1', at: `${p.lat.toFixed(6)},${p.lon.toFixed(6)}` });
  for (const [k, field] of [['s', 'street'], ['c', 'city'], ['g', 'greeting']]) {
    const t = cleanText(p[field], LIMITS[field]);
    // An empty first line is a wish of the visitor. A missing one is filled from the map.
    if (t || (k === 's' && p.street === '')) q.set(k, t);
  }
  // The lines that the visitor wrote. They go along when the globe moves.
  const own = OWN.filter(([, field]) => p.own?.includes(field)).map(([k]) => k).join('');
  if (own) q.set('o', own);
  if (goodNumber(p.number)) q.set('n', p.number);
  if (goodCountry(p.country)) q.set('cc', goodCountry(p.country));
  if (goodYear(p.year)) q.set('y', p.year);
  return '#' + q;
}

export function decodePlace(hash) {
  if (typeof hash !== 'string' || hash.length < 2 || hash.length > 4000) return null;
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  if (q.get('v') !== '1') return null;
  const m = /^(-?\d{1,2}(?:\.\d{1,9})?),(-?\d{1,3}(?:\.\d{1,9})?)$/.exec(q.get('at') || '');
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (Math.abs(lat) > 85 || Math.abs(lon) > 180) return null;
  const year = goodYear(/^\d{4}$/.test(q.get('y') ?? '') ? Number(q.get('y')) : NaN);
  const own = OWN.filter(([k]) => /^s?c?$/.test(q.get('o') ?? '') && q.get('o')?.includes(k)).map(([, field]) => field);
  const number = goodNumber(q.get('n')), country = goodCountry(q.get('cc'));
  return { lat, lon, ...(year && { year }), ...(number && { number }), ...(country && { country }), ...(own.length && { own }), ...(q.has('s') && { street: cleanText(q.get('s'), LIMITS.street) }), city: cleanText(q.get('c'), LIMITS.city), greeting: cleanText(q.get('g'), LIMITS.greeting) };
}
