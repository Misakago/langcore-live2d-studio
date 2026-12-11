import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_EYE_GAZE_LAYERED,
  DEFAULT_EYE_GAZE_LEGACY,
  LEGACY_STARRY_GAZE_X,
  LEGACY_STARRY_GAZE_Y,
  resolveEyeGazeConfig,
  resolveStarryEyeGazeX,
  resolveStarryEyeGazeY,
} from '../src/engine/eyeGazeConfig.ts';

test('resolveEyeGazeConfig returns layered defaults for independent-pupil eyes without pack override', () => {
  const layered = resolveEyeGazeConfig(undefined, true);
  assert.equal(layered, DEFAULT_EYE_GAZE_LAYERED);
  assert.equal(layered.highlightMainX, 9.2);
  assert.equal(layered.highlightMainY, 5.8);
  assert.equal(layered.highlightSubX, 5.0);
  assert.equal(layered.highlightSubY, 3.2);
  // Sub-highlight travel stays tightly coupled to the layered outer iris
  assert.ok(Math.abs(layered.highlightSubX - layered.irisX) < 1.0);
  assert.ok(Math.abs(layered.highlightSubY - layered.irisDownY) < 1.0);
});

test('resolveEyeGazeConfig preserves legacy defaults for single-iris eyes without pack override', () => {
  const legacy = resolveEyeGazeConfig(undefined, false);
  assert.equal(legacy, DEFAULT_EYE_GAZE_LEGACY);
  assert.equal(legacy.highlightMainX, 10.0);
  assert.equal(legacy.highlightMainY, 6.8);
  assert.equal(legacy.highlightSubX, 9.0);
  assert.equal(legacy.highlightSubY, 6.0);
});

test('resolveEyeGazeConfig prefers explicit pack.json render.eyeGaze override regardless of pupil mode', () => {
  const custom = {
    irisX: 6.0,
    irisUpY: 3.5,
    irisDownY: 4.0,
    pupilX: 11.0,
    pupilUpY: 7.0,
    pupilDownY: 6.0,
    highlightMainX: 8.4,
    highlightMainY: 5.1,
    highlightSubX: 4.2,
    highlightSubY: 2.8,
  };
  assert.equal(resolveEyeGazeConfig(custom, false), custom);
  assert.equal(resolveEyeGazeConfig(custom, true), custom);
});

test('resolveStarryEyeGaze preserves legacy 9.6/6.5 while honoring layered defaults and custom overrides', () => {
  // Legacy single-iris without custom render.eyeGaze keeps original 9.6 / 6.5 travel
  assert.equal(resolveStarryEyeGazeX(undefined, false), LEGACY_STARRY_GAZE_X);
  assert.equal(resolveStarryEyeGazeY(undefined, false), LEGACY_STARRY_GAZE_Y);

  // Layered-pupil without custom render.eyeGaze follows DEFAULT_EYE_GAZE_LAYERED
  assert.equal(resolveStarryEyeGazeX(undefined, true), DEFAULT_EYE_GAZE_LAYERED.highlightMainX);
  assert.equal(resolveStarryEyeGazeY(undefined, true), DEFAULT_EYE_GAZE_LAYERED.highlightMainY);

  // Explicit custom render.eyeGaze overrides both
  const custom = {
    ...DEFAULT_EYE_GAZE_LAYERED,
    highlightMainX: 7.5,
    highlightMainY: 4.5,
  };
  assert.equal(resolveStarryEyeGazeX(custom, false), 7.5);
  assert.equal(resolveStarryEyeGazeY(custom, false), 4.5);
  assert.equal(resolveStarryEyeGazeX(custom, true), 7.5);
  assert.equal(resolveStarryEyeGazeY(custom, true), 4.5);
});
