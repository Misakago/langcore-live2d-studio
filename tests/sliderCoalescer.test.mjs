import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  computeSliderFillTransform,
  createSliderRafCoalescer,
} from '../src/components/sliderCoalescer.ts';

const readRepoFile = (relPath) =>
  readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');

function createManualRafHarness() {
  let nextId = 1;
  const pending = new Map();
  return {
    schedule(cb) {
      const id = nextId++;
      pending.set(id, cb);
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    get queuedCount() {
      return pending.size;
    },
    stepFrame() {
      const entries = Array.from(pending.entries());
      pending.clear();
      for (const [, cb] of entries) {
        cb();
      }
    },
  };
}

test('createSliderRafCoalescer emits leading edge immediately and coalesces intra-frame drag events to one per rAF', () => {
  const raf = createManualRafHarness();
  const emitted = [];
  const coalescer = createSliderRafCoalescer(
    (v) => emitted.push(v),
    raf.schedule,
    raf.cancel
  );

  // Leading edge fires synchronously with 0ms latency
  coalescer.push(1);
  assert.deepEqual(emitted, [1]);
  assert.equal(raf.queuedCount, 1);

  // Burst of rapid pointermove events within the same frame keeps only the latest value
  coalescer.push(2);
  coalescer.push(3);
  coalescer.push(4);
  assert.deepEqual(emitted, [1]);
  assert.equal(raf.queuedCount, 1);

  // Next display frame delivers only the latest coalesced value and arms the next cooldown frame
  raf.stepFrame();
  assert.deepEqual(emitted, [1, 4]);
  assert.equal(raf.queuedCount, 1);

  // Quiet frame with no new input returns to idle without re-emitting
  raf.stepFrame();
  assert.deepEqual(emitted, [1, 4]);
  assert.equal(raf.queuedCount, 0);

  // Next interaction after idle emits synchronously on leading edge again
  coalescer.push(10);
  assert.deepEqual(emitted, [1, 4, 10]);
  assert.equal(raf.queuedCount, 1);
});

test('createSliderRafCoalescer flush delivers pending release value synchronously and avoids double emit', () => {
  const raf = createManualRafHarness();
  const emitted = [];
  const coalescer = createSliderRafCoalescer(
    (v) => emitted.push(v),
    raf.schedule,
    raf.cancel
  );

  coalescer.push(0.2);
  coalescer.push(0.5);
  coalescer.push(0.85);
  assert.deepEqual(emitted, [0.2]);

  // Pointer release flushes pending value immediately and cancels scheduled rAF
  coalescer.flush();
  assert.deepEqual(emitted, [0.2, 0.85]);
  assert.equal(raf.queuedCount, 0);

  // Subsequent idle flush or frame tick is a no-op
  coalescer.flush();
  raf.stepFrame();
  assert.deepEqual(emitted, [0.2, 0.85]);
});

test('createSliderRafCoalescer cancel drops queued frame without emitting on unmount', () => {
  const raf = createManualRafHarness();
  const emitted = [];
  const coalescer = createSliderRafCoalescer(
    (v) => emitted.push(v),
    raf.schedule,
    raf.cancel
  );

  coalescer.push(5);
  coalescer.push(9);
  coalescer.cancel();
  assert.equal(raf.queuedCount, 0);
  raf.stepFrame();
  assert.deepEqual(emitted, [5]);
});

test('computeSliderFillTransform maps monotonic and zero-centered ranges to GPU translate3d + scaleX', () => {
  const mono = computeSliderFillTransform(40, false, 0);
  assert.equal(mono.startPct, 0);
  assert.equal(mono.spanRatio, 0.4);
  assert.equal(mono.transform, 'translate3d(0%, 0, 0) scaleX(0.4)');

  const positive = computeSliderFillTransform(75, true, 50);
  assert.equal(positive.startPct, 50);
  assert.equal(positive.spanRatio, 0.25);
  assert.equal(positive.transform, 'translate3d(50%, 0, 0) scaleX(0.25)');

  const negative = computeSliderFillTransform(20, true, 50);
  assert.equal(negative.startPct, 20);
  assert.equal(negative.spanRatio, 0.3);
  assert.equal(negative.transform, 'translate3d(20%, 0, 0) scaleX(0.3)');

  const clamped = computeSliderFillTransform(140, false, 0);
  assert.equal(clamped.spanRatio, 1);
  assert.equal(clamped.transform, 'translate3d(0%, 0, 0) scaleX(1)');
});

test('StudioSlider and StudioEditors wire rAF coalescing, GPU track transform, and memoized PhysicsSliderRow', () => {
  const sliderSrc = readRepoFile('src/components/StudioSlider.tsx');
  const editorsSrc = readRepoFile('src/components/StudioEditors.tsx');

  assert.match(sliderSrc, /createSliderRafCoalescer/);
  assert.match(sliderSrc, /computeSliderFillTransform/);
  assert.match(sliderSrc, /transform:\s*fillTransform/);
  assert.doesNotMatch(sliderSrc, /width:\s*`\$\{pct\}%`/);
  assert.doesNotMatch(sliderSrc, /width:\s*`\$\{Math\.abs\(pct - zeroPct\)\}%`/);

  assert.match(editorsSrc, /createSliderRafCoalescer/);
  assert.match(editorsSrc, /const PhysicsSliderRow:/);
  assert.doesNotMatch(editorsSrc, /onChange=\{\(v\) => onChangePhysics\(/);
});
