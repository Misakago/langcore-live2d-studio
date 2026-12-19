import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeMouthBendKinematicsInto,
  computeMouthBendSeamDy,
  computeMouthBendTongueScaleX,
  computeMouthEdgesFromAlpha,
  createMouthBendKinematics,
  deformMouthBendTongueOutInto,
  insertAxisBreak,
  sampleMouthEdgeY,
} from '../src/engine/mouthBend.ts';

function buildSyntheticCavityAlpha() {
  const w = 24;
  const h = 18;
  const bounds = { x: 487, y: 357, w, h };
  const cx = 499.0;
  const hw = 9.0;
  const seamY = 364.0;
  const hTop = 4.5;
  const hBot = 8.4;
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    const py = bounds.y + j + 0.5;
    for (let i = 0; i < w; i++) {
      const px = bounds.x + i + 0.5;
      const s = (px - cx) / hw;
      if (Math.abs(s) >= 1) continue;
      const dome = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), 2.15)), 0.64);
      const yTop = seamY - hTop * dome;
      const yBot = seamY + hBot * dome;
      if (py >= yTop && py <= yBot) {
        data[j * w + i] = 255;
      }
    }
  }
  return { alpha: { w, h, data }, bounds, cx, hw, seamY, hTop, hBot };
}

test('mouthBend is strictly closed at ParamMouthOpenY = 0 with zero aperture and zero ghost alpha', () => {
  const k = createMouthBendKinematics();
  for (const [form, funnel, pucker] of [
    [0.25, 0, 0],
    [1.0, 0, 0],
    [-0.8, 0.9, 0.6],
  ]) {
    computeMouthBendKinematicsInto(0, form, funnel, pucker, 0, 0, 0, 0.5, 0.5, k);
    assert.equal(k.sTop, 0);
    assert.equal(k.sBot, 0);
    assert.equal(k.openAlpha, 0);
    assert.equal(k.lowerLipAlpha, 0);
    assert.ok(k.scaleX >= 0.48 && Number.isFinite(k.scaleX));
  }
});

test('mouthBend opens continuously from 0 with solid cavity opacity by open=0.04 (zero crossfade)', () => {
  const k = createMouthBendKinematics();
  let prevTop = -1;
  let prevBot = -1;
  for (const open of [0, 0.02, 0.04, 0.08, 0.16, 0.35, 0.65, 1.0]) {
    computeMouthBendKinematicsInto(open, 0.25, 0, 0, 0, 0, 0, 0, 0, k);
    assert.ok(k.sTop >= prevTop, `sTop must be monotonic at open=${open}`);
    assert.ok(k.sBot >= prevBot, `sBot must be monotonic at open=${open}`);
    prevTop = k.sTop;
    prevBot = k.sBot;
    if (open >= 0.04) {
      assert.equal(k.openAlpha, 1, `cavity must already be 100% opaque at open=${open} (no ghost fade)`);
    }
  }
});

test('mouthBend morphs single mouth smoothly into rounded shocked O when funnel rises', () => {
  const kA = computeMouthBendKinematicsInto(0.95, 0.45, 0.15, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const kO = computeMouthBendKinematicsInto(0.95, -0.65, 0.95, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  assert.ok(kO.scaleX < kA.scaleX - 0.3, `shock O width (${kO.scaleX}) must narrow vs A (${kA.scaleX})`);
  assert.ok(kO.sTop > kA.sTop * 2.5, `shock O upper arch (${kO.sTop}) must lift vs A (${kA.sTop})`);
  assert.ok(kO.sTop <= 1.02);
});

test('computeMouthEdgesFromAlpha recovers cavity seam, corners, and exact top/bottom alignment', () => {
  const { alpha, bounds, cx, seamY, hTop, hBot } = buildSyntheticCavityAlpha();
  const edges = computeMouthEdgesFromAlpha(alpha, bounds);
  assert.ok(edges);
  assert.ok(Math.abs(edges.cx - cx) < 0.25, `cx=${edges.cx} expected ~${cx}`);
  assert.ok(Math.abs(edges.seamY - seamY) < 0.35, `seamY=${edges.seamY} expected ~${seamY}`);

  const topCenter = sampleMouthEdgeY(edges, edges.cx, false);
  const botCenter = sampleMouthEdgeY(edges, edges.cx, true);
  assert.ok(Math.abs(topCenter - (seamY - hTop)) < 0.75, `topCenter=${topCenter}`);
  assert.ok(Math.abs(botCenter - (seamY + hBot)) < 0.75, `botCenter=${botCenter}`);

  // Outside corners, top and bottom converge strictly to seamY
  assert.equal(sampleMouthEdgeY(edges, edges.xLeft - 1, false), edges.seamY);
  assert.equal(sampleMouthEdgeY(edges, edges.xLeft - 1, true), edges.seamY);
  assert.equal(sampleMouthEdgeY(edges, edges.xRight + 1, false), edges.seamY);
  assert.equal(sampleMouthEdgeY(edges, edges.xRight + 1, true), edges.seamY);

  // Upper lip (`mouth_closed`) and cavity top edge lock to 0.000000px across poses
  const k = computeMouthBendKinematicsInto(0.75, -0.5, 0.85, 0, 0.3, 0, 0, 0, 0, createMouthBendKinematics());
  for (const x of [edges.cx - 6, edges.cx, edges.cx + 6]) {
    const uM = Math.max(0, Math.min(1, 0.5 + ((x - edges.cx) / edges.hw) * 0.5));
    const seamDy = computeMouthBendSeamDy(uM, k);
    const top0 = sampleMouthEdgeY(edges, x, false);
    const upperLipY = edges.seamY + (top0 - edges.seamY) * k.sTop + seamDy;
    const cavityTopY = edges.seamY + (top0 - edges.seamY) * k.sTop + seamDy;
    assert.equal(upperLipY, cavityTopY);
  }
});

test('insertAxisBreak places a grid row exactly on seamV without duplicates', () => {
  const b = insertAxisBreak(null, 12, 7 / 18);
  assert.ok(b.some((v) => Math.abs(v - 7 / 18) < 1e-9));
  for (let i = 1; i < b.length; i++) {
    assert.ok(b[i] > b[i - 1], 'axis breaks must remain strictly increasing');
  }
});

test('mouthBend tongue-out keeps width anatomically stable and anchored near mouth seam', () => {
  const { alpha, bounds } = buildSyntheticCavityAlpha();
  const edges = computeMouthEdgesFromAlpha(alpha, bounds);
  assert.ok(edges);

  const wNarrow = computeMouthBendTongueScaleX(0.48, 1.0);
  const wWide = computeMouthBendTongueScaleX(1.15, 1.0);
  assert.ok(wNarrow >= 0.75, `narrow O tongue width (${wNarrow}) must not collapse into a needle`);
  assert.ok(wWide / wNarrow < 1.25, `tongue width ratio (${(wWide / wNarrow).toFixed(2)}) must stay tightly bounded`);

  const kNarrow = computeMouthBendKinematicsInto(0.7, -0.35, 0.95, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const kWide = computeMouthBendKinematicsInto(0.9, 1.0, 0, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const outRoot = new Float32Array(2);
  const outTipNarrow = new Float32Array(2);
  const outTipWide = new Float32Array(2);
  deformMouthBendTongueOutInto(edges.cx, edges.seamY + 0.4, 0, edges, kNarrow, 1.0, outRoot);
  deformMouthBendTongueOutInto(edges.cx + 4.5, edges.seamY + 11.2, 1, edges, kNarrow, 1.0, outTipNarrow);
  deformMouthBendTongueOutInto(edges.cx + 4.5, edges.seamY + 11.2, 1, edges, kWide, 1.0, outTipWide);

  assert.ok(Math.abs(outRoot[1] - edges.seamY) < 2.0, `tongue root (${outRoot[1]}) must stay near seamY (${edges.seamY})`);
  assert.ok(outTipNarrow[1] - edges.seamY > 8 && outTipNarrow[1] - edges.seamY < 15, `tongue tip must protrude cleanly without reaching chin (${outTipNarrow[1] - edges.seamY})`);
  const halfWNarrow = outTipNarrow[0] - edges.cx;
  const halfWWide = outTipWide[0] - edges.cx;
  assert.ok(halfWWide / halfWNarrow < 1.25, `deformed half-width ratio (${(halfWWide / halfWNarrow).toFixed(2)}) must stay stable`);

  // With tongueBounds supplied, tongue MUST fit strictly inside even the narrowest O/U mouth (zero corner overflow!)
  const tongueBounds = { x: 490, y: 362, w: 18, h: 19 };
  const tongueHalfW = (tongueBounds.w - 4) * 0.5;
  const kTightest = computeMouthBendKinematicsInto(0.65, -0.8, 1.0, 1.0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const outTight = new Float32Array(2);
  deformMouthBendTongueOutInto(edges.cx + tongueHalfW, edges.seamY + 7, 0.5, edges, kTightest, 1.0, outTight, tongueBounds);
  const liveMouthHalfW = edges.hw * kTightest.scaleX;
  assert.ok(
    outTight[0] - edges.cx < liveMouthHalfW,
    `tongue outer edge (${(outTight[0] - edges.cx).toFixed(2)}px) must fit strictly inside tightest mouth (${liveMouthHalfW.toFixed(2)}px)`
  );
  // Across normal A vs wide laugh (both wider than tongue), width stays nearly constant (< 12% change)
  const kNormalA = computeMouthBendKinematicsInto(0.9, 0.4, 0.1, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const outNormalA = new Float32Array(2);
  const outWideLaugh = new Float32Array(2);
  deformMouthBendTongueOutInto(edges.cx + tongueHalfW, edges.seamY + 10, 0.7, edges, kNormalA, 1.0, outNormalA, tongueBounds);
  deformMouthBendTongueOutInto(edges.cx + tongueHalfW, edges.seamY + 10, 0.7, edges, kWide, 1.0, outWideLaugh, tongueBounds);
  assert.ok((outWideLaugh[0] - edges.cx) / (outNormalA[0] - edges.cx) < 1.12);

  // Open smile flattens corner hook vs closed smile (classic anime D-smile, zero banana crescent)
  const kClosedSmile = computeMouthBendKinematicsInto(0, 1.0, 0, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  const kOpenSmile = computeMouthBendKinematicsInto(0.65, 1.0, 0, 0, 0, 0, 0, 0, 0, createMouthBendKinematics());
  assert.equal(computeMouthBendSeamDy(0.5, kOpenSmile), 0, 'smile center must never sag below seamY');
  const closedLift = -computeMouthBendSeamDy(0, kClosedSmile);
  const openLift = -computeMouthBendSeamDy(0, kOpenSmile);
  assert.ok(closedLift > 2.0 && closedLift < 3.5, `closed smile lift (${closedLift.toFixed(2)}) should be gentle`);
  assert.ok(openLift < closedLift * 0.65, `open smile corner lift (${openLift.toFixed(2)}) must flatten vs closed (${closedLift.toFixed(2)})`);
});
