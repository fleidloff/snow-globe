// The film for a shared link, as plain numbers: when the candle burns, how much is engraved, when the plate may go.
const clamp = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

export const WRITE_AT = 1.7;
export const writeTime = (letters) => Math.max(1.5, Math.min(3.6, letters * 0.06));

export function plateScene(t, letters) {
  const flare = t < 0.7 ? 0 : smooth((t - 0.7) / 0.5) * (1 + 0.7 * Math.exp(-(t - 0.7) * 2.6));
  const w = (t - WRITE_AT) / writeTime(letters);
  return { candle: flare, room: 0.05 + 0.95 * smooth((t - 0.75) / 1.5), written: w < 1 ? Math.max(0, w) : Math.min(2, 1 + (w - 1) * writeTime(letters)) };
}

// Long enough to read the whole plate once.
export const plateTime = (letters) => WRITE_AT + writeTime(letters) + 1.3 + letters * 0.022;

// Seconds until the next try for a shared street that the map did not deliver.
export const retryAfter = (tries) => Math.min(120, 9 * 2 ** tries);

// The time of the scene. With reduced motion it stands still, for the train, the walkers and the twinkling lights.
export const sceneTime = (calm, time, town) => (calm && town ? town.still : time);

// The hidden text that describes the globe: the names that one can read, and the number at the door.
export const describe = (t, names, number) => [names.length && t.names(names), number && t.number(number)].filter(Boolean).join(' ');
