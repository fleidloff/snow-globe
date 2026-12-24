// A music box, wind and bells, all made with Web Audio. The melodies are old and in the public domain.
const N = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const midi = (s) => { const m = /^([a-g])([#b]?)(\d)$/.exec(s); return 12 * (Number(m[3]) + 1) + N[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };

// Each token: note:beats, "-" is a pause. Chords: root notes for each bar.
export const SONGS = [
  { beat: 0.62, bar: 3, // Stille Nacht, Franz Xaver Gruber, 1818
    tune: 'g4:1.5 a4:.5 g4:1 e4:3 g4:1.5 a4:.5 g4:1 e4:3 d5:2 d5:1 b4:3 c5:2 c5:1 g4:3 a4:2 a4:1 c5:1.5 b4:.5 a4:1 g4:1.5 a4:.5 g4:1 e4:3 a4:2 a4:1 c5:1.5 b4:.5 a4:1 g4:1.5 a4:.5 g4:1 e4:3 d5:2 d5:1 f5:1.5 d5:.5 b4:1 c5:3 e5:3 c5:1.5 g4:.5 e4:1 g4:1.5 f4:.5 d4:1 c4:3 -:3',
    chords: 'c c c c g g c c f f c c f f c c g g c c c g c c' },
  { beat: 0.5, bar: 3, // O Tannenbaum, folk tune, 16th century
    tune: '-:2 c4:1 f4:.75 f4:.25 f4:1.5 g4:.5 a4:.75 a4:.25 a4:1.5 a4:.5 g4:.5 a4:.5 bb4:1 e4:1 g4:1 f4:1 c5:.5 c5:.5 a4:.5 d5:1.5 c5:.5 c5:.5 bb4:.5 bb4:1.5 bb4:.5 bb4:.5 g4:.5 c5:1.5 bb4:.5 bb4:.5 a4:.5 a4:1 -:.5 c4:1 f4:.75 f4:.25 f4:1.5 g4:.5 a4:.75 a4:.25 a4:1.5 a4:.5 g4:.5 a4:.5 bb4:1 e4:1 g4:1 f4:2 -:2',
    chords: 'f f f c f f bb c f f f c f' },
  { beat: 0.36, bar: 4, // Jingle Bells, James Lord Pierpont, 1857
    tune: 'e5:1 e5:1 e5:2 e5:1 e5:1 e5:2 e5:1 g5:1 c5:1.5 d5:.5 e5:4 f5:1 f5:1 f5:1.5 f5:.5 f5:1 e5:1 e5:1 e5:.5 e5:.5 e5:1 d5:1 d5:1 e5:1 d5:2 g5:2 e5:1 e5:1 e5:2 e5:1 e5:1 e5:2 e5:1 g5:1 c5:1.5 d5:.5 e5:4 f5:1 f5:1 f5:1.5 f5:.5 f5:1 e5:1 e5:1 e5:.5 e5:.5 g5:1 g5:1 f5:1 d5:1 c5:4',
    chords: 'c c c c f c g g c c c c f c g c' },
  { beat: 0.6, bar: 4, // Es ist ein Ros entsprungen, 1599
    tune: 'c5:2 c5:1 c5:1 d5:1 c5:1 c5:1 a4:2 bb4:2 a4:2 g4:1 f4:2 e4:1 f4:2 -:1 c5:2 c5:1 c5:1 d5:1 c5:1 c5:1 a4:2 bb4:2 a4:2 g4:1 f4:2 e4:1 f4:2 -:1 a4:1 g4:1 e4:1 f4:1 d4:1 c4:2 -:1 c5:1 c5:1 c5:1 d5:1 c5:1 c5:1 a4:2 bb4:2 a4:2 g4:1 f4:2 e4:1 f4:3',
    chords: 'f f bb f f f f bb f f c c f f bb f f' },
  { beat: 0.34, bar: 4, // Deck the Halls, Welsh tune, 16th century
    tune: 'c5:1.5 bb4:.5 a4:1 g4:1 f4:1 g4:1 a4:1 f4:1 g4:.5 a4:.5 bb4:.5 g4:.5 a4:1.5 g4:.5 f4:1 e4:1 f4:2 c5:1.5 bb4:.5 a4:1 g4:1 f4:1 g4:1 a4:1 f4:1 g4:.5 a4:.5 bb4:.5 g4:.5 a4:1.5 g4:.5 f4:1 e4:1 f4:2 g4:1.5 a4:.5 bb4:1 g4:1 a4:1.5 bb4:.5 c5:1 g4:1 a4:.5 b4:.5 c5:1 d5:.5 e5:.5 f5:1 e5:1 d5:1 c5:2 c5:1.5 bb4:.5 a4:1 g4:1 f4:1 g4:1 a4:1 f4:1 d5:.5 d5:.5 d5:.5 d5:.5 c5:1.5 bb4:.5 a4:1 g4:1 f4:2 -:2',
    chords: 'f f c f f f c f c f c c f f bb f f' },
];

export class Sound {
  constructor() { this.on = false; this.song = 0; }

  async toggle() {
    this.on = !this.on;
    if (!this.ctx) this.setup();
    await this.ctx.resume().catch(() => {});
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(this.on ? 0.8 : 0, t, 0.25);
    clearTimeout(this.timer); clearTimeout(this.quiet);
    if (this.on) this.play(); else this.quiet = setTimeout(() => { if (!this.on) this.ctx.suspend().catch(() => {}); }, 1500);
    return this.on;
  }

  // The clock of the sound stands still in a hidden tab, so the timer for the next song has to stop too.
  pause(hidden) {
    this.away = hidden; clearTimeout(this.timer);
    if (!this.ctx || !this.on) return;
    if (hidden) this.ctx.suspend().catch(() => {}); else this.ctx.resume().then(() => { if (this.on && !this.away) this.play(); }).catch(() => {});
  }

  // Goes on after the notes that are already set, or starts the next song.
  play() {
    clearTimeout(this.timer);
    const left = this.next - this.ctx.currentTime;
    if (left > 1.5) { this.timer = setTimeout(() => this.on && this.play(), (left - 1.4) * 1000); return; }
    if (!(left > 0)) this.next = this.ctx.currentTime + 0.4;
    this.schedule(); this.play();
  }

  setup() {
    const c = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = c.createGain(); this.master.gain.value = 0;
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -14; this.master.connect(limit).connect(c.destination);
    const len = c.sampleRate * 3.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
    this.hall = c.createConvolver(); this.hall.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.42; this.hall.connect(wet).connect(this.master);
    const noise = c.createBuffer(1, c.sampleRate * 6, c.sampleRate), n = noise.getChannelData(0); let b = 0;
    for (let i = 0; i < n.length; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.12; n[i] = b; }
    for (let i = 0; i < 4000; i++) { const k = i / 4000; n[i] = n[i] * k + n[n.length - 4000 + i] * (1 - k); }
    const src = c.createBufferSource(); src.buffer = noise; src.loop = true; src.loopEnd = 6 - 4000 / c.sampleRate;
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 340; low.Q.value = 1.4; this.wind = c.createGain(); this.wind.gain.value = 0.11;
    const lfo = c.createOscillator(), depth = c.createGain(); lfo.frequency.value = 0.07; depth.gain.value = 130; lfo.connect(depth).connect(low.frequency); lfo.start();
    src.connect(low).connect(this.wind).connect(this.master); src.start();
  }

  schedule() {
    const c = this.ctx, S = SONGS[this.song], beat = S.beat;
    let t = this.next;
    const jitter = () => (Math.random() - 0.5) * 0.012;
    for (const tok of S.tune.split(' ')) { const [n, d] = tok.split(':'); if (n !== '-') this.pluck(midi(n) + 12, t + jitter(), 0.15); t += Number(d) * beat; }
    const total = t - this.next;
    S.chords.split(' ').forEach((ch, i) => {
      const root = midi((ch.length > 1 ? ch : ch[0]) + '3') + 12, third = 'dea'.includes(ch) ? 3 : 4;
      for (let k = 0; k < S.bar; k++) { const at = this.next + (i * S.bar + k) * beat; if (at < this.next + total) this.pluck(root + [0, 7, 12 + third, 7][k % 4], at + jitter(), 0.05); }
    });
    this.next = t + 2.2; this.song = (this.song + 1) % SONGS.length;
  }

  pluck(note, t, vol) {
    const c = this.ctx, f = 440 * 2 ** ((note - 69) / 12), g = c.createGain(); t = Math.max(t, c.currentTime);
    g.connect(this.master); g.connect(this.hall);
    for (const [r, a, d] of [[1, 1, 1.9], [2.005, 0.22, 0.9], [3.93, 0.2, 0.42], [6.7, 0.07, 0.16]]) {
      const o = c.createOscillator(), e = c.createGain(); o.frequency.value = f * r; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol * a, t + 0.003); e.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(e).connect(g); o.start(t); o.stop(t + d + 0.05);
      if (r === 1) o.onended = () => g.disconnect();
    }
  }

  bells(strokes = 5) {
    if (!this.on) return;
    const c = this.ctx;
    for (let i = 0; i < strokes; i++) for (const [f0, off, vol] of [[196, 0, 0.055], [247, 0.95, 0.038]]) {
      const t = c.currentTime + 0.1 + i * 2.1 + off;
      for (const [r, a, d] of [[0.5, 0.6, 7], [1, 1, 5], [1.19, 0.55, 4], [1.5, 0.3, 3], [2, 0.55, 2.4], [2.74, 0.24, 1.4], [3.76, 0.12, 0.8]]) { const o = c.createOscillator(), e = c.createGain(); o.frequency.value = f0 * r; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol * a, t + 0.012); e.gain.exponentialRampToValueAtTime(0.00005, t + d); o.connect(e); e.connect(this.hall); o.start(t); o.stop(t + d); }
    }
  }

  gust(p) { if (!this.on) return; const g = this.wind.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.11 + 0.38 * p, t, 0.12); g.setTargetAtTime(0.11, t + 0.7, 1.6); for (let i = 0; i < 7; i++) this.pluck(96 + [0, 4, 7, 12, 16, 19, 24][i], t + i * 0.05 + Math.random() * 0.03, 0.025); }
}
