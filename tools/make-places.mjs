// Rebuilds the ready-made places from live data: node tools/make-places.mjs
import { writeFile } from 'node:fs/promises';
import { loadPlace } from '../src/tiles.js';
import { PLACES } from '../src/places.js';
import { landmarkOf } from '../src/landmarks.js';

// A tenth of a metre is enough for the globe, and the files stay small.
const tenths = (key, v) => (typeof v === 'number' && key !== 'lat' && key !== 'lon' ? Math.round(v * 10) / 10 : v);

for (const p of PLACES) {
  const data = await loadPlace(p.lat, p.lon);
  const poi = data.poi.filter((q) => landmarkOf(q) || ['marketplace', 'shop', 'cafe', 'restaurant', 'grocery', 'bar', 'clothing_store'].includes(q.kind));
  // The tiles do not know the chapel.
  if (p.chapel) poi.push({ kind: 'place_of_worship', sub: 'chapel', name: p.street, at: [0, 0] });
  await writeFile(new URL(`../places/${p.id}.json`, import.meta.url), JSON.stringify({ ...data, poi }, tenths));
  console.log(p.id, data.buildings.length, 'buildings');
}
