import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BEATS, SCREEN, TEXT, cameraAt, cityCamera, domAt, expansion, frameRect, growth, promptAt, stateAt, veilAt, worldAt } from '../src/timeline.js';

const ASPECTS = [16 / 9, 1, 0.8, 9 / 16];

test('the cursor is visible on the very first frame and nothing is typed yet', () => {
  assert.deepEqual(promptAt(0), { typed: 0, caret: true, press: 0, opacity: 1 });
});

test('the whole prompt is typed before enter, then leaves before the bang', () => {
  assert.equal(TEXT, 'make me a universe,make no mistakes');
  assert.equal(promptAt(BEATS.enter - 0.1).typed, TEXT.length);
  assert.equal(promptAt(BEATS.promptGone).opacity, 0);
  assert.ok(BEATS.bang - BEATS.promptGone >= 0.3, 'a beat of nothing');
});

test('nothing exists before the bang, and the universe only ever grows', () => {
  const before = stateAt(BEATS.bang - 0.01);
  for (const k of ['a', 'spark', 'plasma', 'web', 'mist', 'heroLight', 'dive']) assert.equal(before[k], 0, k);
  for (let u = 0; u < 12; u += 0.05) {
    assert.ok(expansion(u + 0.05) >= expansion(u));
    assert.ok(growth(u + 0.05) >= growth(u));
  }
});

test('the camera never jumps inside a world', () => {
  // Movement is judged against the distance to what is being looked at, since the scale changes all the time.
  for (const aspect of ASPECTS) for (let t = 0; t < BEATS.end - 1 / 60; t += 1 / 60) {
    if (worldAt(t) !== worldAt(t + 1 / 60) || t > BEATS.star - 0.02 && t < BEATS.star) continue;
    const a = cameraAt(t, aspect), b = cameraAt(t + 1 / 60, aspect);
    const reach = Math.hypot(...a.position.map((v, i) => v - a.target[i])), move = Math.hypot(...a.position.map((v, i) => v - b.position[i]));
    assert.ok(move < 0.35 * Math.max(reach, 0.02), `aspect ${aspect.toFixed(2)} t=${t.toFixed(3)} moved ${move} of ${reach}`);
  }
});

test('changes of world are hidden behind the star and the clouds', () => {
  assert.ok(veilAt(BEATS.star - 0.001).sun[2] > 0.5, 'star fills the lens before');
  assert.ok(veilAt(BEATS.star).sun[2] > 0.5, 'and after');
  assert.ok(veilAt(BEATS.clouds - 0.001).cloud > 0.99);
  assert.ok(veilAt(BEATS.clouds).cloud > 0.99);
});

test('the loop closes: the monitor picture fills the frame square on, and the page has taken over', () => {
  for (const aspect of ASPECTS) for (const t of [BEATS.screen, BEATS.end - 1 / 60]) {
    const c = cityCamera(t, aspect), h = 2 * c.distance * Math.tan(c.fov / 2 * Math.PI / 180);
    assert.ok(Math.abs(h - frameRect(aspect).h) < 1e-6);
    assert.ok(Math.abs(c.position[0] - SCREEN.x) < 1e-9 && Math.abs(c.position[1] - SCREEN.y) < 1e-9 && Math.abs(c.roll) < 1e-9);
    assert.equal(domAt(t), 1);
  }
  assert.ok(Number.isInteger(BEATS.end), 'the cursor blink also loops');
});

test('capture.json quotes the real beats', () => {
  const { beats, shots } = JSON.parse(readFileSync(new URL('../capture.json', import.meta.url)));
  assert.deepEqual(Object.values(beats), Object.values(BEATS));
  for (const id of ['loop', 'sequence']) assert.equal(shots.find(s => s.id === id).duration, BEATS.end);
});
