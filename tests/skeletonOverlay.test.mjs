import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSkeletonOverlay, skeletonBones } from '../src/engine/skeletonOverlay.ts';
import { applyActorView } from '../src/stage/castCore.ts';

function part(group, pivot = [50, 10]) {
  return {
    group,
    meta: { visible: true, pivot },
    liveOpacity: 1,
    grid: {
      x: 0, y: 0, w: 100, h: 100, cols: 1, rows: 1, uBreaks: null, vBreaks: null,
      positions: new Float32Array([0, 0, 100, 0, 0, 100, 100, 100]),
    },
  };
}

const body = [50, 90];
const neck = [51, 35];
const head = [49, 30];
const collect = (...parts) => skeletonBones(body, neck, head, parts, p => p.group);

test('the live spine connects to the head and skips hidden, transparent and non-rig layers', () => {
  const hidden = part('hair');
  hidden.meta.visible = false;
  const transparent = part('limb');
  transparent.liveOpacity = 0;
  const bones = collect(hidden, transparent, part(null), part('face'));
  assert.deepEqual(bones, [
    { from: body, to: neck, group: 'spine' },
    { from: neck, to: head, group: 'spine' },
    { from: head, to: [50, 16], group: 'spine' },
  ]);
});

test('branch roots and grips follow the deformed surface, even after a pose change', () => {
  const arm = part('limb', [20, 10]);
  arm.meta.grip = { part: 'skirt', at: [80, 90] };
  const hair = part('hair', [50, 50]);
  const before = collect(arm, hair);
  assert.deepEqual(before[2].to, [80, 90]);
  assert.deepEqual(before[3].parent, head);
  assert.notDeepEqual(before[3].from, before[3].to);
  arm.grid.positions.set([5, 10, 105, 10, 5, 110, 125, 130]);
  const moved = collect(arm)[2];
  assert.deepEqual(moved.from, [25, 20]);
  assert.deepEqual(moved.to, [99, 114]);
  assert.equal(moved.grip, true);
  assert.deepEqual(moved.parent, neck);
});

test('skirt branches share a waist pivot and sample both sides of the hem', () => {
  const skirt = part('skirt');
  skirt.grid.positions[7] = 150;
  const [, , left, right] = collect(skirt);
  assert.deepEqual(left.from, right.from);
  assert.ok(left.to[0] < left.from[0] && right.to[0] > right.from[0]);
  assert.ok(right.to[1] > left.to[1]);
});

test('overlay fits the same backing pixels, cast zoom and inverted pan Y as WebGL', () => {
  const view = applyActorView(
    { showSkeleton: true, zoom: 2, panX: 0, panY: 0.25 },
    { scale: 0.5, offsetX: 0.125, offsetY: 0.5 },
    {}
  );
  assert.equal(view.showSkeleton, true);
  let transform;
  const ctx = {
    resetTransform() {}, clearRect() {}, beginPath() {}, setLineDash() {}, stroke() {},
    setTransform(...args) { transform = args; },
  };
  const canvas = { getContext: () => ctx };
  const rig = { canvasWidth: 100, canvasHeight: 200 };
  drawSkeletonOverlay(canvas, 800, 400, 2, rig, view, []);
  assert.deepEqual([canvas.width, canvas.height], [800, 400]);
  assert.deepEqual(transform, [2, 0, 0, 2, 400, -50]);
  drawSkeletonOverlay(canvas, 200, 800, 2, rig, view, []);
  assert.deepEqual(transform, [2, 0, 0, 2, 25, 100]);
});
