// Picks the drawing quality from the time per frame. A device that caps the frame rate gains nothing from a lower quality, so it gets its first level back.
export class Quality {
  constructor(level) { this.level = this.first = level; this.at = 0; this.fixed = false; }
  next(seconds) {
    if (this.fixed || seconds <= 0.0245) return this.level;
    if (!this.at) this.at = seconds;
    if (this.level > 0) return --this.level;
    this.fixed = true;
    if (seconds > this.at * 0.9) this.level = this.first;
    return this.level;
  }
}

// The largest saved picture whose drawing buffers fit in the memory budget: 40 bytes for each pixel, and 12 more for each sample.
export function pictureSize(w, h, ratio, { budget, side, samples }) {
  for (const s of samples > 0 ? [samples, 0] : [0]) {
    const r = Math.min(3, Math.max(ratio, 2400 / Math.max(w, h)), side / Math.max(w, h), Math.sqrt(budget / (w * h * (40 + 12 * s))));
    if (r >= ratio || !s) return { ratio: r, samples: s };
  }
}
