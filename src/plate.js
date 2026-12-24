// Where each line on the brass plate goes. measure(text, italic) gives the width of a text at a size of one pixel.
export const PLATE = { w: 1536, h: 512, room: 1316 };

export const halves = (text) => {
  const list = [...text.matchAll(/ |(?<=[^\s-]-)(?=[^\s-])/g)].map((m) => [text.slice(0, m.index), text.slice(m.index + m[0].length)]);
  if (list.length) return list;
  // A text without a gap breaks in its middle, but never inside a number.
  const c = [...text], m = Math.ceil(c.length / 2), at = c.map((_, i) => i).slice(1).filter((i) => !(/\d/.test(c[i - 1]) && /\d/.test(c[i]))).sort((a, b) => Math.abs(a - m) - Math.abs(b - m))[0] ?? m;
  return c.length > 1 ? [[c.slice(0, at).join(''), c.slice(at).join('')]] : [];
};

export function plateRows([street, place, greeting], measure) {
  const fit = (list, most, italic = false) => Math.min(most, PLATE.room / Math.max(...list.map((l) => measure(l, italic)), 1e-6));
  const best = (text, most, italic) => halves(text).map((pair) => ({ pair, px: fit(pair, most, italic) })).sort((a, b) => b.px - a.px)[0];
  if (!street && !greeting) return [{ text: place, y: 256, px: fit([place], 150) }];
  if (!greeting) {
    const px = fit([street], 150), two = px < 84 && best(street, 96, false);
    const foot = { text: place, y: 366, px: fit([place], 82) };
    return two && two.px > px ? [{ text: two.pair[0], y: 178 - two.px * 0.52, px: two.px }, { text: two.pair[1], y: 178 + two.px * 0.52, px: two.px }, foot] : [{ text: street, y: 178, px }, foot];
  }
  const foot = [street, place].filter(Boolean).join(' · '), split = street && fit([foot], 54) < 38, one = fit([greeting], 168, true), two = one < 104 && best(greeting, split ? 112 : 128, true);
  const feet = split ? [{ text: street, y: 390, px: fit([street], 46) }, { text: place, y: 442, px: fit([place], 46) }] : [{ text: foot, y: 424, px: fit([foot], 54) }];
  return [...(two && two.px > one ? [{ text: two.pair[0], y: 134, px: two.px, italic: true }, { text: two.pair[1], y: 134 + two.px * 1.14, px: two.px, italic: true }] : [{ text: greeting, y: 206, px: one, italic: true }]), ...feet];
}
