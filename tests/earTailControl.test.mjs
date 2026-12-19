import test from 'node:test';
import assert from 'node:assert/strict';
import { Live2DPhysicsEngine } from '../src/engine/physics.ts';
import { createDefaultParams } from '../src/types/live2d.ts';
import { mirrorParams } from '../src/stage/castCore.ts';
import { filterParamDefinitionsForCapabilities } from '../src/components/studioPanelModel.ts';
import { deriveRigCapabilities } from '../src/characters/parseRig.ts';

const TEST_PHYSICS_CONFIG = {
  enabled: true,
  hairStiffness: 1.0,
  hairDamping: 1.0,
  eyeJellyIntensity: 1.0,
  clothIntensity: 1.0,
  earBounce: 1.0,
  bustIntensity: 1.0,
  bustSoftness: 1.0,
  breathEnabled: false,
  breathSpeed: 1.0,
  breathAmp: 0.5,
  autoBlink: false,
  blinkInterval: 4.0,
  ledPulse: false,
};

test('new ear and tail parameters default strictly to zero', () => {
  const def = createDefaultParams();
  for (const id of [
    'ParamEarL',
    'ParamEarR',
    'ParamEarTwitchL',
    'ParamEarTwitchR',
    'ParamTailSide',
    'ParamTailPos',
    'ParamTailHeight',
    'ParamTailWag',
  ]) {
    assert.equal(def[id], 0, `expected ${id} default === 0, got ${def[id]}`);
  }
});

test('triggerEarTwitch isolates left and right ears independently and decays back to zero', () => {
  const engine = new Live2DPhysicsEngine();
  const input = createDefaultParams();

  // Idle rest stays exact zero
  let out = engine.update(1 / 60, input, TEST_PHYSICS_CONFIG, false);
  assert.equal(out.ParamEarTwitchL, 0);
  assert.equal(out.ParamEarTwitchR, 0);

  // Trigger left ear only
  engine.triggerEarTwitch('L', 1.0);
  let peakL = 0;
  let maxAbsR = 0;
  for (let i = 0; i < 45; i++) {
    out = engine.update(1 / 60, input, TEST_PHYSICS_CONFIG, false);
    peakL = Math.max(peakL, Math.abs(out.ParamEarTwitchL));
    maxAbsR = Math.max(maxAbsR, Math.abs(out.ParamEarTwitchR));
  }
  assert.ok(peakL > 0.45, `expected strong left ear twitch peak (> 0.45), got ${peakL}`);
  assert.equal(maxAbsR, 0, `expected right ear strictly still (0) during left twitch, got ${maxAbsR}`);

  // Let left ear settle cleanly to exact zero
  for (let i = 0; i < 90; i++) {
    out = engine.update(1 / 60, input, TEST_PHYSICS_CONFIG, false);
  }
  assert.equal(out.ParamEarTwitchL, 0, `expected left ear twitch settled to 0, got ${out.ParamEarTwitchL}`);

  // Trigger right ear only
  engine.triggerEarTwitch('R', 1.0);
  let maxAbsL = 0;
  let peakR = 0;
  for (let i = 0; i < 45; i++) {
    out = engine.update(1 / 60, input, TEST_PHYSICS_CONFIG, false);
    maxAbsL = Math.max(maxAbsL, Math.abs(out.ParamEarTwitchL));
    peakR = Math.max(peakR, Math.abs(out.ParamEarTwitchR));
  }
  assert.equal(maxAbsL, 0, `expected left ear strictly still (0) during right twitch, got ${maxAbsL}`);
  assert.ok(peakR > 0.45, `expected strong right ear twitch peak (> 0.45), got ${peakR}`);

  // Trigger both ears simultaneously
  engine.reset();
  engine.triggerEarTwitch('both', 1.0);
  let bothPeakL = 0;
  let bothPeakR = 0;
  for (let i = 0; i < 45; i++) {
    out = engine.update(1 / 60, input, TEST_PHYSICS_CONFIG, false);
    bothPeakL = Math.max(bothPeakL, Math.abs(out.ParamEarTwitchL));
    bothPeakR = Math.max(bothPeakR, Math.abs(out.ParamEarTwitchR));
  }
  assert.ok(bothPeakL > 0.45 && bothPeakR > 0.45, `expected both ears to twitch, got L=${bothPeakL} R=${bothPeakR}`);
});

test('ParamTailWag drives continuous autonomous tail wagging and triggerTailWag fires a transient burst', () => {
  const engine = new Live2DPhysicsEngine();
  const wagInput = { ...createDefaultParams(), ParamTailWag: 0.85 };

  let minWag = Infinity;
  let maxWag = -Infinity;
  for (let i = 0; i < 120; i++) {
    const out = engine.update(1 / 60, wagInput, TEST_PHYSICS_CONFIG, false);
    minWag = Math.min(minWag, out.ParamTailSway);
    maxWag = Math.max(maxWag, out.ParamTailSway);
  }
  assert.ok(maxWag > 0.35 && minWag < -0.35, `expected wide symmetric auto-wag sway, got [${minWag}, ${maxWag}]`);

  // Turn off auto-wag and verify it converges right back to an idle baseline engine at the same elapsed time
  const baseline = new Live2DPhysicsEngine();
  const restInput = createDefaultParams();
  for (let i = 0; i < 120; i++) {
    baseline.update(1 / 60, restInput, TEST_PHYSICS_CONFIG, false);
  }
  let out = restInput;
  let baseOut = restInput;
  for (let i = 0; i < 480; i++) {
    out = engine.update(1 / 60, restInput, TEST_PHYSICS_CONFIG, false);
    baseOut = baseline.update(1 / 60, restInput, TEST_PHYSICS_CONFIG, false);
  }
  assert.ok(
    Math.abs(out.ParamTailSway - baseOut.ParamTailSway) < 0.05,
    `expected tail sway to converge to idle baseline after turning off auto-wag, got diff=${Math.abs(out.ParamTailSway - baseOut.ParamTailSway)}`
  );

  // One-shot tail wag burst
  engine.reset();
  engine.triggerTailWag(1.0);
  let burstMin = Infinity;
  let burstMax = -Infinity;
  for (let i = 0; i < 90; i++) {
    out = engine.update(1 / 60, restInput, TEST_PHYSICS_CONFIG, false);
    burstMin = Math.min(burstMin, out.ParamTailSway);
    burstMax = Math.max(burstMax, out.ParamTailSway);
  }
  assert.ok(burstMax > 0.35 && burstMin < -0.35, `expected lively one-shot tail wag burst, got [${burstMin}, ${burstMax}]`);
});

test('mirrorParams swaps ear L/R, negates tail horizontal position, and preserves tail height & wag', () => {
  const src = {
    ...createDefaultParams(),
    ParamEarL: -0.8,
    ParamEarR: 0.35,
    ParamEarTwitchL: 0.9,
    ParamEarTwitchR: -0.2,
    ParamTailSide: -1,
    ParamTailPos: 0.65,
    ParamTailHeight: 0.7,
    ParamTailWag: 0.8,
  };
  const dst = mirrorParams(src, createDefaultParams());
  assert.equal(dst.ParamEarL, 0.35);
  assert.equal(dst.ParamEarR, -0.8);
  assert.equal(dst.ParamEarTwitchL, -0.2);
  assert.equal(dst.ParamEarTwitchR, 0.9);
  assert.equal(dst.ParamTailSide, 1);
  assert.equal(dst.ParamTailPos, -0.65);
  assert.equal(dst.ParamTailHeight, 0.7);
  assert.equal(dst.ParamTailWag, 0.8);
});

test('studioPanelModel capability-gates ear and tail sliders cleanly', () => {
  const baseCaps = {
    eyes: true,
    brows: true,
    mouth: true,
    arms: true,
    skirt: true,
    ahoge: false,
    headFins: false,
    catEars: false,
    tail: false,
    wings: false,
    ribbon: false,
    bust: false,
    led: false,
    head9Axis: false,
    hasEyeExpressionLayers: false,
  };

  const bodyNone = filterParamDefinitionsForCapabilities('body', baseCaps).map((d) => d.id);
  const physNone = filterParamDefinitionsForCapabilities('physics', baseCaps).map((d) => d.id);
  assert.ok(!bodyNone.includes('ParamEarL'));
  assert.ok(!bodyNone.includes('ParamEarR'));
  assert.ok(!bodyNone.includes('ParamTailSide'));
  assert.ok(!bodyNone.includes('ParamTailPos'));
  assert.ok(!bodyNone.includes('ParamTailHeight'));
  assert.ok(!bodyNone.includes('ParamTailWag'));
  assert.ok(!physNone.includes('ParamEarTwitchL'));
  assert.ok(!physNone.includes('ParamEarTwitchR'));
  assert.ok(!physNone.includes('ParamTailSway'));

  const bodyBoth = filterParamDefinitionsForCapabilities('body', {
    ...baseCaps,
    headFins: true,
    tail: true,
  }).map((d) => d.id);
  const physBoth = filterParamDefinitionsForCapabilities('physics', {
    ...baseCaps,
    catEars: true,
    tail: true,
  }).map((d) => d.id);
  for (const id of ['ParamEarL', 'ParamEarR', 'ParamTailSide', 'ParamTailPos', 'ParamTailHeight', 'ParamTailWag']) {
    assert.ok(bodyBoth.includes(id), `expected body group to include ${id}`);
  }
  for (const id of ['ParamEarTwitchL', 'ParamEarTwitchR', 'ParamTailSway']) {
    assert.ok(physBoth.includes(id), `expected physics group to include ${id}`);
  }
});

test('deriveRigCapabilities detects tailNativeSide generically for right- and left-drawn tails', () => {
  const makePart = (id, pivot, bounds) => ({
    id,
    name: id,
    nameZh: id,
    group: 'accessory',
    zIndex: 1,
    pivot,
    meshCols: 4,
    meshRows: 4,
    src: `${id}.png`,
    bounds,
    visible: true,
    opacity: 1,
  });

  const rightCaps = deriveRigCapabilities([
    makePart('tail', [559, 788], { x: 539, y: 760, w: 244, h: 222 }),
  ]);
  assert.equal(rightCaps.tail, true);
  assert.equal(rightCaps.tailNativeSide, 1);

  const leftCaps = deriveRigCapabilities([
    makePart('tail_base', [609, 1020], { x: 316, y: 920, w: 349, h: 210 }),
  ]);
  assert.equal(leftCaps.tail, true);
  assert.equal(leftCaps.tailNativeSide, -1);

  const noTailCaps = deriveRigCapabilities([
    makePart('face_base', [500, 300], { x: 400, y: 200, w: 200, h: 200 }),
  ]);
  assert.equal(noTailCaps.tail, false);
  assert.equal(noTailCaps.tailNativeSide, undefined);
});
