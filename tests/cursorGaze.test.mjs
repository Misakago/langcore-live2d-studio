import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCursorGazeParams,
  computeCursorGazeTargets,
  normalizeCursorTarget,
  resolveStageCursorEyeAnchor,
  stepCursorGaze,
} from '../src/engine/cursorGaze.ts';
import { applyLookShift } from '../src/stage/castCore.ts';
import { createDefaultParams } from '../src/types/live2d.ts';

test('demo cursor clamps pixel coordinates and centers only invalid axes', () => {
  assert.deepEqual(normalizeCursorTarget(720, 450), { x: 1, y: 1 });
  assert.deepEqual(normalizeCursorTarget(-720, -0.4), { x: -1, y: -0.4 });
  assert.deepEqual(normalizeCursorTarget(NaN, 0.25), { x: 0, y: 0.25 });
  assert.deepEqual(normalizeCursorTarget(Infinity, -Infinity), { x: 0, y: 0 });
});

test('computeCursorGazeTargets falls back to clamped cursorTarget without eye anchor', () => {
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 1.5, y: -0.5 },
    pointerClient: null,
    eyeAnchor: null,
    eyesOnly: false,
  });
  assert.equal(res.eyeTargetX, 1);
  assert.equal(res.eyeTargetY, -0.5);
  assert.equal(res.headTargetX, 1);
  assert.equal(res.headTargetY, -0.5);
});

test('computeCursorGazeTargets zeros headTarget when eyesOnly is enabled while keeping eyeTarget', () => {
  const anchor = { x: 500, y: 300, radiusX: 250, radiusY: 180 };
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 0.2, y: 0.2 },
    pointerClient: { x: 750, y: 120 },
    eyeAnchor: anchor,
    eyesOnly: true,
  });
  assert.ok(res.eyeTargetX > 0.7 && res.eyeTargetX <= 1);
  assert.ok(res.eyeTargetY > 0.7 && res.eyeTargetY <= 1);
  assert.equal(res.headTargetX, 0);
  assert.equal(res.headTargetY, 0);
});

test('computeCursorGazeTargets centers cleanly when pointer is on eye midpoint', () => {
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 0.9, y: -0.9 },
    pointerClient: { x: 400, y: 260 },
    eyeAnchor: { x: 400, y: 260, radiusX: 200, radiusY: 160 },
    eyesOnly: false,
  });
  assert.equal(res.eyeTargetX, 0);
  assert.equal(res.eyeTargetY, 0);
  assert.equal(res.headTargetX, 0);
  assert.equal(res.headTargetY, 0);
});

test('stepCursorGaze and applyCursorGazeParams hold head/body steady at neutral in eyesOnly mode', () => {
  const eyeSmooth = { x: 0, y: 0 };
  const headSmooth = { x: 0.8, y: -0.6 };

  for (let i = 0; i < 60; i++) {
    const targets = computeCursorGazeTargets({
      cursorTarget: { x: 0.9, y: 0.5 },
      pointerClient: null,
      eyeAnchor: null,
      eyesOnly: true,
    });
    stepCursorGaze(eyeSmooth, headSmooth, targets, 1 / 30);
  }

  const working = createDefaultParams();
  applyCursorGazeParams(working, eyeSmooth, headSmooth);

  assert.ok(working.ParamEyeBallX > 0.85);
  assert.ok(working.ParamEyeBallY > 0.44);
  assert.equal(working.ParamAngleX, 0);
  assert.equal(working.ParamAngleY, 0);
  assert.equal(working.ParamAngleZ, 0);
  assert.equal(working.ParamBodyAngleX, 0);
  assert.equal(working.ParamArmL, 0);
  assert.equal(working.ParamArmR, 0);
});

test('applyCursorGazeParams preserves base head/body pose when eyesOnly and clamps additive cursor offsets', () => {
  const basePose = createDefaultParams();
  basePose.ParamAngleX = 18;
  basePose.ParamAngleY = -10;
  basePose.ParamBodyAngleX = 10;

  // In eyesOnly mode (headSmooth settled at 0), expression/manual head & body poses stay intact.
  const eyesOnlyFrame = { ...basePose };
  applyCursorGazeParams(eyesOnlyFrame, { x: 0.75, y: -0.5 }, { x: 0, y: 0 });
  assert.ok(Math.abs(eyesOnlyFrame.ParamEyeBallX - 0.72) < 1e-6);
  assert.ok(Math.abs(eyesOnlyFrame.ParamEyeBallY - -0.46) < 1e-6);
  assert.equal(eyesOnlyFrame.ParamAngleX, 18);
  assert.equal(eyesOnlyFrame.ParamAngleY, -10);
  assert.equal(eyesOnlyFrame.ParamBodyAngleX, 10);

  // In full follow mode, cursor offsets compose additively onto base pose and clamp within safe bounds.
  const followFrame = { ...basePose };
  applyCursorGazeParams(followFrame, { x: 1, y: -1 }, { x: 0.8, y: -0.9 });
  assert.equal(followFrame.ParamAngleX, 30);
  assert.ok(Math.abs(followFrame.ParamAngleY - (-10 + -0.9 * 16)) < 1e-6);
  assert.equal(followFrame.ParamBodyAngleX, 15);
});

test('resolveStageCursorEyeAnchor strips main offsetX in multi-actor cast so symmetric actors look inward at centered cursor', () => {
  const stageWidth = 1440;
  const stageHeight = 900;
  const stageZoom = 0.88;
  const mainOffsetX = -0.34;
  const guestOffsetX = 0.34;

  // Main actor rendered at panX = mainOffsetX * stageZoom shifts faceClientPoint().x left of stage center.
  const shiftedFacePoint = {
    x: stageWidth * 0.5 + mainOffsetX * stageZoom * 0.5 * stageWidth,
    y: 360,
  };

  // Solo mode keeps the raw faceClientPoint() unchanged.
  const soloAnchor = resolveStageCursorEyeAnchor({
    facePoint: shiftedFacePoint,
    stageWidth,
    stageHeight,
    castActive: false,
    mainOffsetX,
    stageZoom,
  });
  assert.ok(soloAnchor);
  assert.ok(Math.abs(soloAnchor.x - shiftedFacePoint.x) < 1e-6);

  // Multi-actor cast removes cast.main.offsetX so eyeAnchor sits at stage center (720px).
  const castAnchor = resolveStageCursorEyeAnchor({
    facePoint: shiftedFacePoint,
    stageWidth,
    stageHeight,
    castActive: true,
    mainOffsetX,
    stageZoom,
  });
  assert.ok(castAnchor);
  assert.ok(Math.abs(castAnchor.x - stageWidth * 0.5) < 1e-6);

  // Cursor at exact stage center yields symmetric inward gaze on Main (+) and Guest (-).
  const targets = computeCursorGazeTargets({
    cursorTarget: { x: 0, y: 0 },
    pointerClient: { x: stageWidth * 0.5, y: 360 },
    eyeAnchor: castAnchor,
    eyesOnly: false,
  });
  const shared = createDefaultParams();
  applyCursorGazeParams(shared, { x: targets.eyeTargetX, y: targets.eyeTargetY }, { x: targets.headTargetX, y: targets.headTargetY });

  const mainFrame = { ...shared };
  const guestFrame = { ...shared };
  applyLookShift(mainFrame, mainOffsetX * stageZoom, false);
  applyLookShift(guestFrame, guestOffsetX * stageZoom, false);

  assert.ok(mainFrame.ParamEyeBallX > 0.2, 'left-standing main actor looks right toward center cursor');
  assert.ok(guestFrame.ParamEyeBallX < -0.2, 'right-standing guest actor looks left toward center cursor');
  assert.ok(Math.abs(mainFrame.ParamEyeBallX + guestFrame.ParamEyeBallX) < 1e-6);
  assert.ok(Math.abs(mainFrame.ParamAngleX + guestFrame.ParamAngleX) < 1e-6);
});

test('applyLookShift respects eyesOnly mode by keeping head and body angles steady while shifting eyes', () => {
  const base = createDefaultParams();
  base.ParamAngleX = 4;
  base.ParamAngleZ = -2;
  base.ParamBodyAngleX = 3;
  base.ParamBodyAngleZ = -1;

  const eyesOnlyFrame = { ...base };
  applyLookShift(eyesOnlyFrame, -0.34 * 0.88, true);

  assert.ok(eyesOnlyFrame.ParamEyeBallX > 0.2);
  assert.equal(eyesOnlyFrame.ParamAngleX, base.ParamAngleX);
  assert.equal(eyesOnlyFrame.ParamAngleZ, base.ParamAngleZ);
  assert.equal(eyesOnlyFrame.ParamBodyAngleX, base.ParamBodyAngleX);
  assert.equal(eyesOnlyFrame.ParamBodyAngleZ, base.ParamBodyAngleZ);
});
