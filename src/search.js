import { ServiceError, limited } from './tiles.js';
import { goodCountry } from './country.js';
import { LIMITS, cleanText, goodNumber } from './hash.js';

export async function search(query, signal) {
  const url = 'https://photon.komoot.io/api/?' + new URLSearchParams({ q: query, limit: '6' });
  let res;
  try {
    res = await fetch(url, { signal: limited(signal, 10000), referrerPolicy: 'no-referrer' });
  } catch (e) {
    if (signal.aborted) throw signal.reason;
    throw new ServiceError(e.message);
  }
  if (!res.ok) throw new ServiceError(`HTTP ${res.status}`);
  let json;
  try { json = await res.json(); } catch { throw new ServiceError('bad answer'); }
  return toResults(json, query);
}

const bare = (v) => String(v ?? '').toLowerCase().replace(/\s/g, '');
// True if the visitor typed this house number: "41c", "41 c", "12-14". A postcode stands before the town, not behind the street.
export function typedNumber(query, { housenumber, postcode }) {
  if (!bare(housenumber)) return false;
  const words = String(query ?? '').toLowerCase().replace(/(\d)\s+(?=[a-z](?![\p{L}\d]))/gu, '$1').split(/[\s,;]+/), at = words.indexOf(bare(housenumber));
  if (at < 0) return false;
  return bare(housenumber) !== bare(postcode) || words.indexOf(bare(housenumber), at + 1) > 0;
}

export function toResults(json, query = '') {
  const seen = new Set(), out = [];
  for (const f of Array.isArray(json?.features) ? json.features : []) {
    const [lon, lat] = f?.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
    const p = f.properties ?? {};
    const town = p.city || p.town || p.village || p.county || p.state || p.country, way = p.street || (p.housenumber && !p.name && (p.locality || town));
    const address = way ? [way, p.housenumber].filter(Boolean).join(' ') : '';
    const street = cleanText(address && (!p.name || typedNumber(query, p)) ? address : p.name, LIMITS.street);
    const city = cleanText(town === p.name ? p.state || p.country : town, LIMITS.city);
    if (!street) continue;
    const detail = cleanText([...new Set([p.name && (street === cleanText(p.name, LIMITS.street) ? address : p.name), [p.postcode, town].filter(Boolean).join(' '), p.country].filter(Boolean))].join(', '), 120);
    const key = street + '|' + detail;
    if (seen.has(key)) continue;
    seen.add(key);
    const number = goodNumber(cleanText(p.housenumber, 9)), country = goodCountry(p.countrycode);
    out.push({ lat, lon, street, city, detail, ...(number && { number }), ...(country && { country }) });
  }
  return out;
}
