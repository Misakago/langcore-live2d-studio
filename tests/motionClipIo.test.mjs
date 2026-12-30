import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAM_DEFINITIONS } from 'banana-live2d-player';
import {
  MAX_MOTION_KEYFRAMES,
  MAX_RECORDED_MOTION_DURATION_SEC,
  appendMotionSample,
  buildMotionClipData,
  createMotionRecording,
  parseMotionClip,
  serializeMotionClip,
} from '../src/engine/motionClipIo.ts';
import { evaluateAgentKeyframes } from '../src/engine/agentTimeline.ts';
import { MOTION_CLIP_COPY } from '../src/components/motionClipCopy.ts';

const pose = (x, y = 0, mouth = 0) => ({
  ParamAngleX: x,
  ParamAngleY: y,
  ParamMouthOpenY: mouth,
});

const angleDef = PARAM_DEFINITIONS.find((d) => d.id === 'ParamAngleX');

test('motion recording throttles samples, clamps params and caps duration', () => {
  const rec = createMotionRecording();
  appendMotionSample(rec, 0, pose(0));
  appendMotionSample(rec, 0.01, pose(20));
  assert.equal(rec.samples.length, 1);
  appendMotionSample(rec, 0.06, { ParamAngleX: 999, ParamUnknown: 3 });
  assert.equal(rec.samples.length, 2);
  assert.equal(rec.samples[1].params.ParamAngleX, angleDef.max);
  assert.equal('ParamUnknown' in rec.samples[1].params, false);

  appendMotionSample(rec, 120, pose(-30));
  assert.equal(rec.samples.at(-1).t, MAX_RECORDED_MOTION_DURATION_SEC);
  appendMotionSample(rec, 130, pose(10));
  assert.equal(rec.samples.at(-1).t, MAX_RECORDED_MOTION_DURATION_SEC);
});

test('still-pose recording yields a two-keyframe hold clip and survives round-trip', () => {
  const rec = createMotionRecording();
  appendMotionSample(rec, 0, pose(5, 3, 0.4));
  appendMotionSample(rec, 1.0, pose(5.0004, 3, 0.4));
  const clip = buildMotionClipData(rec, pose(5, 3, 0.4), 1.2);
  assert.ok(clip);
  assert.equal(clip.keyframes.length, 2);
  assert.equal(clip.durationSec, 1.2);
  assert.equal(clip.keyframes[0].ease, 'linear');

  clip.label = '  Greeting\u0007  wave  ';
  const json = serializeMotionClip(clip);
  const parsed = parseMotionClip(json);
  assert.equal(parsed.label, 'Greeting wave');
  assert.equal(parsed.durationSec, 1.2);
  assert.deepEqual(parsed.keyframes[0].params, parsed.keyframes[1].params);
  const mid = evaluateAgentKeyframes(parsed.keyframes, 0.6);
  assert.equal(mid.ParamAngleX, 5);
});

test('explicit end before last sample keeps final keyframe timestamps monotonic', () => {
  const rec = createMotionRecording();
  appendMotionSample(rec, 0, pose(0));
  appendMotionSample(rec, 1.5, pose(20));
  const clip = buildMotionClipData(rec, pose(25), 1.2);
  assert.ok(clip);
  assert.equal(clip.durationSec, 1.5);
  assert.equal(clip.keyframes.at(-1).t, 1.5);
  for (let i = 1; i < clip.keyframes.length; i++) {
    assert.ok(clip.keyframes[i].t >= clip.keyframes[i - 1].t);
  }
  const roundTrip = parseMotionClip(serializeMotionClip(clip));
  assert.equal(roundTrip.durationSec, 1.5);
});

test('chord decimation preserves gesture fidelity within max keyframe budget', () => {
  const rec = createMotionRecording();
  const sampleParams = (t) => pose(Math.sin(t * 4) * 25, Math.cos(t * 3) * 15);
  for (let i = 0; i <= 100; i++) {
    appendMotionSample(rec, i * 0.05, sampleParams(i * 0.05), 0.02);
  }
  const clip = buildMotionClipData(rec, undefined, 5);
  assert.ok(clip);
  assert.ok(clip.keyframes.length <= MAX_MOTION_KEYFRAMES);
  assert.equal(clip.keyframes[0].t, 0);
  assert.equal(clip.durationSec, 5);

  let maxErr = 0;
  for (let i = 0; i <= 200; i++) {
    const t = i * 0.025;
    const actual = evaluateAgentKeyframes(clip.keyframes, t).ParamAngleX;
    maxErr = Math.max(maxErr, Math.abs(actual - sampleParams(t).ParamAngleX));
  }
  assert.ok(maxErr < 0.5, `expected 5s gesture fidelity < 0.5 deg, got ${maxErr}`);
});

test('parseMotionClip rejects oversized, malformed or out-of-bounds payloads safely', () => {
  assert.throws(() => parseMotionClip('x'.repeat(256 * 1024 + 1)));
  assert.throws(() => parseMotionClip('{bad json'));
  assert.throws(() => parseMotionClip(JSON.stringify({ version: 2, label: 'x', keyframes: [] })));
  assert.throws(() => parseMotionClip(JSON.stringify({ version: 1, label: '   ', keyframes: [] })));
  assert.throws(() =>
    parseMotionClip(JSON.stringify({
      version: 1,
      label: 'a',
      durationSec: 5,
      keyframes: [{ t: 0, params: { ParamAngleX: 1 } }],
    }))
  );

  const parsed = parseMotionClip(JSON.stringify({
    version: 1,
    label: 'curve',
    durationSec: 4,
    keyframes: [
      { t: 2, ease: 'easeOut', params: { ParamAngleX: 10 } },
      { t: 0, params: { ParamAngleX: 9999, ParamEyeLOpen: NaN } },
      { t: 2, params: { ParamAngleX: 20 } },
      { t: 99, params: { ParamAngleX: 50 } },
      null,
    ],
  }));
  assert.equal(parsed.keyframes.length, 2);
  assert.deepEqual(parsed.keyframes.map((k) => k.t), [0, 2]);
  assert.equal(parsed.keyframes[0].ease, 'linear');
  assert.equal(parsed.keyframes[1].params.ParamAngleX, 20);
  assert.equal(parsed.keyframes[1].ease, 'linear');
});

test('buildMotionClipData preserves hold plateaus and drops only interior duplicates', () => {
  const rec = createMotionRecording();
  appendMotionSample(rec, 0, pose(0));
  appendMotionSample(rec, 1, pose(20));
  appendMotionSample(rec, 1.5, pose(20));
  appendMotionSample(rec, 2, pose(20));
  const clip = buildMotionClipData(rec, pose(0), 3);
  assert.ok(clip);
  assert.deepEqual(clip.keyframes.map((k) => k.t), [0, 1, 2, 3]);
  assert.equal(evaluateAgentKeyframes(clip.keyframes, 1.5).ParamAngleX, 20);
});

test('sparse per-channel keyframes survive decimation over redundant frames', () => {
  const keyframes = Array.from({ length: 200 }, (_, i) => ({
    t: i * 0.05,
    params: i === 40 || i === 41 ? { ParamAngleX: 0, ParamMouthOpenY: 0.8 } : { ParamAngleX: 0 },
  }));
  const parsed = parseMotionClip(JSON.stringify({ version: 1, label: 'sparse', durationSec: 10, keyframes }));
  assert.equal(parsed.keyframes.length, MAX_MOTION_KEYFRAMES);
  const sparseTs = parsed.keyframes.filter((k) => k.params.ParamMouthOpenY === 0.8).map((k) => k.t);
  assert.ok(sparseTs.includes(2) && sparseTs.includes(2.05), `missing sparse timestamps in ${sparseTs}`);
});

test('MOTION_CLIP_COPY keeps all 5 locales in exact non-empty key parity', () => {
  const locales = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'];
  assert.deepEqual(Object.keys(MOTION_CLIP_COPY).sort(), [...locales].sort());
  const baselineKeys = Object.keys(MOTION_CLIP_COPY['zh-CN']).sort();
  assert.ok(baselineKeys.length > 0);
  for (const locale of locales) {
    const dict = MOTION_CLIP_COPY[locale];
    assert.deepEqual(Object.keys(dict).sort(), baselineKeys, locale);
    for (const key of baselineKeys) {
      assert.equal(typeof dict[key], 'string', `${locale}.${key}`);
      assert.ok(dict[key].trim().length > 0, `${locale}.${key} is empty`);
    }
  }
});
