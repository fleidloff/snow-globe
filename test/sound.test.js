import test from 'node:test';
import assert from 'node:assert/strict';
import { SONGS, Sound } from '../src/sound.js';

test('melody and chords of each song have the same length', () => {
  for (const { tune, chords, bar } of SONGS) {
    const beats = tune.split(' ').reduce((n, tok) => n + Number(tok.split(':')[1]), 0), bars = chords.split(' ').length;
    assert.ok(Math.abs(beats / bar - bars) < 1, `${beats} beats, ${bars} chords`);
  }
});

test('a hidden tab queues no songs, and a refused start is no error', async () => {
  const s = new Sound(); let songs = 0;
  s.on = true; s.next = 0; s.ctx = { currentTime: 10, suspend: async () => {}, resume: async () => {} };
  s.schedule = () => { songs++; s.next += 60; };
  s.play(); assert.equal(songs, 1);
  s.pause(true); assert.ok(s.timer._destroyed);
  s.pause(false); await new Promise((r) => setTimeout(r)); assert.equal(songs, 1); assert.ok(!s.timer._destroyed);
  s.ctx.currentTime = 100; s.pause(false); await new Promise((r) => setTimeout(r)); assert.equal(songs, 2);
  s.pause(true); s.ctx.resume = s.ctx.suspend = () => Promise.reject(new Error('refused')); s.pause(false); s.pause(true); await new Promise((r) => setTimeout(r)); assert.equal(songs, 2);
});
