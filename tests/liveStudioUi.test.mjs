import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LIVE_STUDIO_EXPRESSIONS,
  buildExpressionPreviewParams,
  findLiveStudioExpression,
} from '../src/engine/liveStudioExpressions.ts';
import { applySimulatedSpeechParams } from '../src/engine/simulatedSpeech.ts';
import { SCENIC_BACKDROPS, findScenicBackdrop } from '../src/stage/scenicBackdrops.ts';
import { LIVE_STUDIO_I18N } from '../src/i18n/liveStudioI18n.ts';
import { createDefaultParams } from '../src/types/live2d.ts';

test('LIVE_STUDIO_EXPRESSIONS provides the 3x3 expression grid with viewer-correct winks', () => {
  assert.equal(LIVE_STUDIO_EXPRESSIONS.length, 9);
  const ids = LIVE_STUDIO_EXPRESSIONS.map((e) => e.id);
  assert.deepEqual(ids, [
    'default',
    'happy',
    'wink_l',
    'wink_r',
    'surprised',
    'confused',
    'sad',
    'shy',
    'sleepy',
  ]);

  const winkL = findLiveStudioExpression('wink_l');
  const winkR = findLiveStudioExpression('wink_r');
  assert.ok(winkL && winkR);
  // Viewer left eye corresponds to character right eye (ParamEyeR), and vice versa.
  assert.equal(winkL.params.ParamEyeROpen, 0);
  assert.ok((winkL.params.ParamEyeLOpen ?? 0) > 0.5);
  assert.equal(winkR.params.ParamEyeLOpen, 0);
  assert.ok((winkR.params.ParamEyeROpen ?? 0) > 0.5);

  for (const preset of LIVE_STUDIO_EXPRESSIONS) {
    const preview = buildExpressionPreviewParams(preset);
    for (const [key, val] of Object.entries(preview)) {
      assert.ok(Number.isFinite(val), `${preset.id}.${key} must be finite`);
    }
  }
});

test('applySimulatedSpeechParams stays bounded and oscillates with pauses', () => {
  let maxOpen = 0;
  let minOpen = 1;
  for (let ms = 0; ms <= 8000; ms += 40) {
    const working = createDefaultParams();
    applySimulatedSpeechParams(working, ms);
    assert.ok(working.ParamMouthOpenY >= 0 && working.ParamMouthOpenY <= 1);
    assert.ok(working.ParamMouthForm >= -1 && working.ParamMouthForm <= 1);
    assert.ok(working.ParamMouthFunnel >= 0 && working.ParamMouthFunnel <= 1);
    assert.ok(working.ParamMouthPucker >= 0 && working.ParamMouthPucker <= 1);
    maxOpen = Math.max(maxOpen, working.ParamMouthOpenY);
    minOpen = Math.min(minOpen, working.ParamMouthOpenY);
  }
  assert.ok(maxOpen > 0.35, `expected clear speech peak, got ${maxOpen}`);
  assert.ok(minOpen < 0.05, `expected natural speech pause, got ${minOpen}`);
});

test('SCENIC_BACKDROPS provides 4 scenic presets plus transparent', () => {
  assert.equal(SCENIC_BACKDROPS.length, 5);
  assert.equal(findScenicBackdrop('transparent')?.tone, 'transparent');
  for (const item of SCENIC_BACKDROPS) {
    assert.ok(item.id.length > 0);
    if (item.tone !== 'transparent') {
      assert.ok(item.fallbackCss.length > 0);
      assert.ok(item.thumbFallbackCss.length > 0);
    }
  }
});

test('LIVE_STUDIO_I18N stays in sync across all 5 locales', () => {
  const locales = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko'];
  const baseKeys = Object.keys(LIVE_STUDIO_I18N['zh-TW']).sort();
  for (const loc of locales) {
    const dict = LIVE_STUDIO_I18N[loc];
    assert.ok(dict, `missing locale ${loc}`);
    assert.deepEqual(Object.keys(dict).sort(), baseKeys, `key mismatch in ${loc}`);
    for (const preset of LIVE_STUDIO_EXPRESSIONS) {
      assert.ok(
        typeof dict.expressions[preset.id] === 'string' && dict.expressions[preset.id].length > 0,
        `missing expression label ${preset.id} in ${loc}`
      );
    }
    for (const backdrop of SCENIC_BACKDROPS) {
      assert.ok(
        typeof dict.backdrops[backdrop.id] === 'string' && dict.backdrops[backdrop.id].length > 0,
        `missing backdrop label ${backdrop.id} in ${loc}`
      );
    }
  }
});
