// Which points of the map are landmarks, and of which kind. Pure.
const CHRISTIAN = /kapelle|kirche|\bdom\b|münster|church|chapel|cathedral|kathedrale|minster|église|basili|kirik|kerk|kirke|kyrka/i;
const SIMPLE = { fire_station: 'fire', museum: 'museum', castle: 'castle', stadium: 'stadium', pitch: 'pitch', playground: 'playground', park: 'park', theatre: 'theatre', bakery: 'bakery', cemetery: 'cemetery' };
const BY_SUB = {
  town_hall: { townhall: 'townhall' }, school: { school: 'school', kindergarten: 'kindergarten' }, grocery: { supermarket: 'supermarket' }, library: { library: 'library' },
  railway: { station: 'station', halt: 'station', tram_stop: 'tram', subway: 'subway' }, bus: { bus_stop: 'bus', bus_station: 'bus' }, hospital: { hospital: 'hospital' }, college: { university: 'university', college: 'university' },
};
// The name of a sight makes it a church only if it ends with a church word. "Churchill War Rooms" and "Westminster Bridge" do not.
const ENDS = /(?:kapelle|kirche|kathedrale|basilika|kirik|kerk|kirke|kyrka|(?<!\p{L})(?:dom|church|chapel|cathedral|minster|basilica))$/iu;
// A place of worship is a church only if the map says so. Without a religion the name must say it.
export function landmarkOf({ kind, sub, name = '' }) {
  if (kind === 'place_of_worship') return { christian: 'church', chapel: 'church', muslim: 'mosque', jewish: 'synagogue' }[sub] ?? (sub && sub !== 'place_of_worship' ? 'temple' : CHRISTIAN.test(name) ? 'church' : 'temple');
  if (kind === 'attraction') return ENDS.test(name.trim()) ? 'church' : null;
  return SIMPLE[kind] ?? BY_SUB[kind]?.[sub] ?? null;
}
// How wide the model at the front of a house is, in metres.
export const FRONT_WIDTH = { school: 9, townhall: 9.6, fire: 12, supermarket: 11, synagogue: 3 };
// Landmarks by which people know a place, the best known kind first.
const RANK = ['church', 'castle', 'station', 'townhall', 'mosque', 'synagogue', 'temple', 'stadium', 'museum', 'theatre', 'school', 'university', 'hospital', 'fire', 'park', 'library'];
export const MAJOR = new Set(RANK);
export const rankOf = (type) => { const i = RANK.indexOf(type); return i < 0 ? RANK.length : i; };
