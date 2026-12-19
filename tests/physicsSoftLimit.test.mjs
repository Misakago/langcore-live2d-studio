import test from 'node:test';
import assert from 'node:assert/strict';
import { Live2DPhysicsEngine } from '../src/engine/physics.ts';
import { MultiPendulumChain, softClamp } from '../src/engine/bezierWarp.ts';
import { mapIphoneHeadAngles } from '../src/engine/iphoneTracker.ts';
import { mapWebcamHeadAngles } from '../src/engine/faceTracker.ts';
import { createDefaultParams } from '../src/types/live2d.ts';

// App defaults (src/App.tsx DEFAULT_PHYSICS_CONFIG) with auto-blink and LED pulse off.
const CONFIG = {
  enabled: true,
  hairStiffness: 1.0,
  hairDamping: 0.72,
  eyeJellyIntensity: 1.15,
  clothIntensity: 1.15,
  earBounce: 1.1,
  bustIntensity: 1.0,
  bustSoftness: 1.0,
  breathEnabled: true,
  breathSpeed: 1.0,
  breathAmp: 1.0,
  autoBlink: false,
  blinkInterval: 3.4,
  ledPulse: false,
};
const QUIET = { ...CONFIG, breathEnabled: false };
const STRANDS = [
  'ParamHairFront', 'ParamHairSide1', 'ParamHairSide2', 'ParamHairBack1', 'ParamHairBack2',
  'ParamAhoge', 'ParamSkirtSway', 'ParamRibbonSway', 'ParamTailSway',
];

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (s, t0, t1, a, b) => a + (b - a) * ease((s - t0) / (t1 - t0));
// Head turns and a body sway that push hair tips, ribbons, skirt and tail past their range.
const DRIVES = {
  headturn: [5.5, (s) => ({
    ParamAngleX: s < 1.3 ? seg(s, 0.3, 1.3, 0, -30) : s < 2.5 ? seg(s, 1.3, 2.5, -30, 30)
      : s < 3.8 ? seg(s, 2.5, 3.3, 30, 0) : seg(s, 3.8, 3.95, 0, 30),
  })],
  bodySway: [6, (s) => {
    const w = s < 4 ? Math.sin(Math.PI * s) : 0;
    return { ParamBodyAngleX: 10 * w, ParamBodyAngleZ: 6 * w };
  }],
};

test('strands never freeze at the edge of their range while the head and body keep moving', () => {
  for (const [name, [seconds, drive]] of Object.entries(DRIVES)) {
    const engine = new Live2DPhysicsEngine();
    const base = createDefaultParams();
    for (let i = 0; i < 60; i++) engine.update(1 / 60, { ...base, ...drive(0) }, CONFIG, false);
    let prev = null;
    const frozenFor = Object.fromEntries(STRANDS.map((c) => [c, 0]));
    for (let i = 0; i < seconds * 60; i++) {
      const out = { ...engine.update(1 / 60, { ...base, ...drive(i / 60) }, CONFIG, false) };
      for (const c of STRANDS) {
        assert.ok(Math.abs(out[c]) <= 1.25, `${name}: ${c} left its range: ${out[c]}`);
        const frozen = prev && Math.abs(out[c]) > 1.1 && Math.abs(out[c] - prev[c]) < 0.002;
        frozenFor[c] = frozen ? frozenFor[c] + 1 : 0;
        // A strand turning around rests for a frame or two; 5 frames (83 ms) pinned is a stall.
        assert.ok(frozenFor[c] < 5, `${name}: ${c} pinned at ${out[c].toFixed(3)} for 5 frames ending at ${(i / 60).toFixed(2)} s`);
      }
      prev = out;
    }
  }
});

// Step response of one output (step run minus rest run), sampled at `hz`.
function stepResponse(hz, key, value, channel, seconds = 3) {
  const run = (v) => {
    const engine = new Live2DPhysicsEngine();
    const input = createDefaultParams();
    for (let i = 0; i < hz / 2; i++) engine.update(1 / hz, input, QUIET, false);
    input[key] = v;
    return Array.from({ length: seconds * hz }, () => engine.update(1 / hz, input, QUIET, false)[channel]);
  };
  const a = run(value);
  const b = run(0);
  return a.map((y, i) => y - b[i]);
}

// Frequency from zero crossings after the first peak; damping ratio from the log decrement of
// successive peaks once the motion is back inside the range.
function ringing(y, hz) {
  const n = y.length;
  const fin = y.slice(n - hz / 2).reduce((s, v) => s + v, 0) / (hz / 2);
  const e = y.map((v) => v - fin);
  let peakAt = 0;
  for (let k = 0; k < n; k++) if (Math.abs(e[k]) > Math.abs(e[peakAt])) peakAt = k;
  const zc = [];
  for (let k = peakAt + 1; k < n; k++) if ((e[k - 1] < 0) !== (e[k] < 0)) zc.push(k - 1 + e[k - 1] / (e[k - 1] - e[k]));
  const z = zc.slice(0, 6);
  const halfPeriod = (z[z.length - 1] - z[0]) / (z.length - 1) / hz;
  const peaks = [peakAt, ...zc.map(Math.ceil)].slice(0, 4).map((start, i, arr) => {
    const end = i + 1 < arr.length ? arr[i + 1] : Math.ceil(zc[3]);
    let m = 0;
    for (let k = start; k < end; k++) m = Math.max(m, Math.abs(e[k]));
    return m;
  });
  const d = Math.log(peaks[1] / peaks[3]);
  return { f: 1 / (2 * halfPeriod), zeta: d / Math.sqrt(4 * Math.PI * Math.PI + d * d), amp: Math.abs(e[peakAt]) };
}

const near = (a, b, tol, label) =>
  assert.ok(Math.abs(a - b) / Math.abs(b) <= tol, `${label}: ${a.toFixed(4)} vs ${b.toFixed(4)}`);

test('motion inside the range keeps its frequency and damping at every amplitude', () => {
  // Roots stay inside the range even for a full 30 deg head turn; tips reach the limit past ~20 deg.
  const cases = [
    ['ParamHairFront', 30], ['ParamHairSide1', 30], ['ParamHairBack1', 30],
    ['ParamHairSide2', 20], ['ParamHairBack2', 20], ['ParamAhoge', 20], ['ParamRibbonSway', 20],
  ];
  for (const [channel, big] of cases) {
    const small = ringing(stepResponse(240, 'ParamAngleX', 6, channel), 240);
    const large = ringing(stepResponse(240, 'ParamAngleX', big, channel), 240);
    near(large.f, small.f, 0.05, `${channel} frequency 6 vs ${big} deg`);
    near(large.zeta, small.zeta, 0.05, `${channel} damping ratio 6 vs ${big} deg`);
  }
});

test('a head snap past the range swings the same at 30, 60, 144 and 240 Hz', () => {
  for (const channel of ['ParamHairSide2', 'ParamHairBack2', 'ParamAhoge', 'ParamRibbonSway']) {
    const ref = ringing(stepResponse(240, 'ParamAngleX', 30, channel), 240);
    for (const hz of [30, 60, 144]) {
      const r = ringing(stepResponse(hz, 'ParamAngleX', 30, channel), hz);
      near(r.amp, ref.amp, 0.05, `${channel} peak at ${hz} Hz`);
      near(r.f, ref.f, 0.05, `${channel} frequency at ${hz} Hz`);
    }
  }
});

test('a tracker glitch on a stiff, slow frame stays bounded and leaves no lasting trace', () => {
  const base = createDefaultParams();
  const stiff = { ...QUIET, hairStiffness: 2.0, clothIntensity: 2.0 };
  const glitched = new Live2DPhysicsEngine();
  const clean = new Live2DPhysicsEngine();
  for (let i = 0; i < 30; i++) {
    glitched.update(1 / 60, base, stiff, false);
    clean.update(1 / 60, base, stiff, false);
  }
  // 60 deg yaw and 30 deg body flip inside 1 ms, then a stalled tab delivering 50 ms frames.
  glitched.update(0.001, { ...base, ParamAngleX: 30, ParamBodyAngleX: 15, ParamBodyPosX: 1 }, stiff, false);
  glitched.update(0.001, { ...base, ParamAngleX: -30, ParamBodyAngleX: -15, ParamBodyPosX: -1 }, stiff, false);
  clean.update(0.002, base, stiff, false);
  let out;
  let ref;
  for (let i = 0; i < 240; i++) {
    out = glitched.update(0.05, base, stiff, false);
    ref = clean.update(0.05, base, stiff, false);
    for (const c of STRANDS) assert.ok(Number.isFinite(out[c]) && Math.abs(out[c]) <= 1.25, `${c} = ${out[c]} at frame ${i}`);
  }
  for (const c of STRANDS) assert.ok(Math.abs(out[c] - ref[c]) < 0.02, `${c} still off by ${out[c] - ref[c]} after 12 s`);
});

test('a 30 Hz tracker swaying the body sways the tail the same at 60, 144 and 240 Hz', () => {
  // Body position from a 30 Hz tracker, held between samples: the tail root presses into its limit on every swing.
  const tailRms = (hz) => {
    const engine = new Live2DPhysicsEngine();
    const input = createDefaultParams();
    let sum = 0;
    let n = 0;
    for (let i = 1; i <= 8 * hz; i++) {
      const t = i / hz;
      input.ParamBodyPosX = 0.5 * Math.sin(2 * Math.PI * (Math.floor(t * 30 + 1e-9) / 30));
      const y = engine.update(1 / hz, input, QUIET, false).ParamTailSway;
      if (t > 2) {
        sum += y * y;
        n++;
      }
    }
    return Math.sqrt(sum / n);
  };
  const ref = tailRms(60);
  assert.ok(ref > 0.1, `tail barely moves: RMS ${ref}`);
  for (const hz of [144, 240]) near(tailRms(hz), ref, 0.03, `tail RMS at ${hz} Hz vs 60 Hz`);
});

// Strand chains as src/engine/physics.ts builds them: [stages, stiffness multiplier, damping multiplier].
const CHAINS = {
  hairSide: [[{ length: 0.95, reaction: 1.0, damping: 5.5, stiffness: 46, scale: 0.85 }, { length: 1.25, reaction: 1.15, damping: 4.4, stiffness: 36, scale: 1.15 }], 1, 1],
  ahoge: [[{ length: 0.65, reaction: 1.45, damping: 3.6, stiffness: 68, scale: 1.15 }], 1, 1],
  skirt: [[{ length: 1.45, reaction: 0.95, damping: 4.3, stiffness: 32, scale: 1.05 }], 0.9, 1],
  ribbon: [[{ length: 1.1, reaction: 1.15, damping: 3.8, stiffness: 34, scale: 0.85 }, { length: 1.4, reaction: 1.35, damping: 3.1, stiffness: 26, scale: 1.2 }], 0.85, 0.92],
  tail: [[{ length: 1.05, reaction: 0.9, damping: 3.4, stiffness: 28, scale: 0.85 }, { length: 1.35, reaction: 1.15, damping: 2.8, stiffness: 22, scale: 1.05 }, { length: 1.65, reaction: 1.35, damping: 2.3, stiffness: 17, scale: 1.2 }], 0.78, 0.82],
};

// Tip output of a chain swayed for 4 s (gravity tilt plus inertial push, `hz` Hz, `gain` x the sway), then released.
function sway([stages, kMult, dMult], hz, freq, gain) {
  const chain = new MultiPendulumChain(stages);
  const out = new Array(stages.length).fill(0);
  const tip = [];
  for (let i = 0; i < 6 * hz; i++) {
    const t = i / hz;
    const w = 2 * Math.PI * freq * t;
    chain.stepInto(1 / hz, t < 4 ? gain * Math.sin(w) : 0, t < 4 ? gain * 6 * Math.cos(w) : 0, kMult, dMult, out);
    tip.push(out[stages.length - 1]);
  }
  return tip;
}

// Turnarounds beyond |y| > above, ignoring wiggles smaller than tol.
function turnarounds(y, above, tol) {
  let n = 0;
  let ext = y[0];
  let dir = 0;
  for (const v of y) {
    if (dir >= 0 && v > ext) ext = v;
    else if (dir <= 0 && v < ext) ext = v;
    else if (Math.abs(v - ext) >= tol) {
      if (dir !== 0 && Math.abs(ext) > above) n++;
      dir = v > ext ? 1 : -1;
      ext = v;
    }
    if (dir === 0 && Math.abs(v - y[0]) >= tol) dir = v > y[0] ? 1 : -1;
  }
  return n;
}

test('a strand swung far past its range turns around no more often than it would without a limit', () => {
  // [chain, sway Hz, sway gain]: 0.5 Hz sways press the tips 1.3-15x past the range, 1.5 Hz ones whip them past it.
  const cases = [
    ['hairSide', 0.5, 1], ['hairSide', 0.5, 4], ['hairSide', 1.5, 3], ['ahoge', 0.5, 1], ['ahoge', 1.5, 3],
    ['skirt', 0.5, 1], ['skirt', 0.5, 4], ['skirt', 1.5, 3], ['ribbon', 0.5, 1], ['ribbon', 0.5, 4], ['ribbon', 1.5, 3],
    ['tail', 0.5, 1], ['tail', 0.5, 4],
  ];
  const small = 0.01; // far inside the range, so the response is the free (unlimited) one scaled down
  for (const hz of [30, 60, 144]) {
    for (const [name, freq, gain] of cases) {
      const free = sway(CHAINS[name], hz, freq, gain * small);
      const limited = sway(CHAINS[name], hz, freq, gain);
      assert.ok(Math.max(...free.map(Math.abs)) / small > 1.25, `${name} ${freq} Hz x${gain} never reaches the limit`);
      const want = turnarounds(free, 0.5 * small, 0.01 * small);
      const got = turnarounds(limited, 0.5, 0.01);
      assert.ok(got <= want, `${name} ${freq} Hz x${gain} at ${hz} Hz: ${got} turnarounds vs ${want} without a limit`);
    }
  }
});

test('a strand inside its linear core moves exactly as if it had no limit', () => {
  for (const [name, chain] of Object.entries(CHAINS)) {
    const probe = Math.max(...sway(chain, 60, 0.5, 0.01).map(Math.abs));
    const gain = (0.01 * 0.48) / probe; // peaks at 0.48, inside the 0.52 progressive cushion onset
    const half = sway(chain, 60, 0.5, gain / 2);
    const full = sway(chain, 60, 0.5, gain);
    const peak = Math.max(...full.map(Math.abs));
    assert.ok(peak > 0.44 && peak < 0.52, `${name} peak ${peak}`);
    full.forEach((y, i) => assert.ok(Math.abs(y - 2 * half[i]) <= 1e-12 * Math.max(1, Math.abs(y)), `${name} frame ${i}: ${y} vs ${2 * half[i]}`));
  }
});

test('all strands and bust decelerate progressively into their limits without a velocity-to-zero cliff', () => {
  // Fast head + body whip reproducing vigorous live tracking movement into max sweep.
  const engine = new Live2DPhysicsEngine();
  const base = createDefaultParams();
  for (let i = 0; i < 60; i++) engine.update(1 / 60, base, QUIET, false);

  const channels = [
    'ParamHairFront',
    'ParamHairSide1',
    'ParamHairSide2',
    'ParamHairSideL2',
    'ParamHairSideR2',
    'ParamHairBack2',
    'ParamAhoge',
    'ParamSkirtSway',
    'ParamRibbonSway',
    'ParamTailSway',
    'ParamBustX',
    'ParamBustY',
  ];
  const traces = Object.fromEntries(channels.map((c) => [c, []]));

  for (let i = 0; i < 120; i++) {
    const t = i / 60;
    const u = Math.min(1, t / 0.24);
    const s = u * u * (3 - 2 * u);
    const out = engine.update(
      1 / 60,
      {
        ...base,
        ParamAngleX: 30 * s,
        ParamAngleZ: -30 * s,
        ParamBodyAngleX: 15 * s,
        ParamBodyAngleZ: -12 * s,
        ParamBodyPosX: 0.9 * s,
        ParamBodyPosY: -0.7 * s,
      },
      QUIET,
      false
    );
    for (const c of channels) traces[c].push(out[c]);
  }

  for (const c of channels) {
    const ys = traces[c];
    const maxAbs = Math.max(...ys.map(Math.abs));
    assert.ok(Number.isFinite(maxAbs) && maxAbs <= 1.25, `${c} exceeded limit: ${maxAbs}`);
    // Verify smooth braking: no single 60 Hz frame loses more than 42% of peak speed while
    // approaching an extremity (a hard wall stop drops 65-85% of velocity in 1-2 frames).
    const vs = ys.map((y, i) => (i === 0 ? 0 : (y - ys[i - 1]) * 60));
    const maxV = Math.max(...vs.map(Math.abs));
    let maxFrameVelDrop = 0;
    for (let i = 2; i < vs.length; i++) {
      // Only measure deceleration toward zero when moving away from center near outer travel
      if (Math.abs(ys[i - 1]) > 0.55 && ys[i - 1] * vs[i - 1] > 0) {
        const drop = Math.abs(vs[i - 1]) - Math.abs(vs[i]);
        if (drop > maxFrameVelDrop) maxFrameVelDrop = drop;
      }
    }
    const maxAllowedDrop = Math.max(1.5, maxV * 0.42);
    assert.ok(
      maxFrameVelDrop <= maxAllowedDrop,
      `${c} decelerated too abruptly near limit: 1-frame velocity drop ${maxFrameVelDrop.toFixed(2)}/s > ${maxAllowedDrop.toFixed(2)}/s (peakV=${maxV.toFixed(2)}/s)`
    );
  }
});

test('softClamp and head trackers ease smoothly into +/-30 deg without abrupt wall stops', () => {
  // Exact identity inside knee, C1 smooth across knee, strictly bounded below limit
  assert.ok(Object.is(softClamp(0, 30, 0.65), 0));
  assert.ok(Object.is(softClamp(-0, 30, 0.65), 0));
  assert.equal(softClamp(19.5, 30, 0.65), 19.5);
  assert.equal(softClamp(-12, 30, 0.65), -12);
  assert.ok(softClamp(1000, 30, 0.65) <= 30 && softClamp(1000, 30, 0.65) > 29.99);

  // Check continuous slope (C1) across the knee at 19.5 deg
  const eps = 1e-4;
  const slopeLeft = (softClamp(19.5, 30, 0.65) - softClamp(19.5 - eps, 30, 0.65)) / eps;
  const slopeRight = (softClamp(19.5 + eps, 30, 0.65) - softClamp(19.5, 30, 0.65)) / eps;
  assert.ok(Math.abs(slopeLeft - 1) < 1e-4 && Math.abs(slopeRight - 1) < 1e-4);

  // Sweep raw roll from 0 -> 45 deg at steady 1 deg/frame: output velocity must taper smoothly,
  // never jumping directly from ~1.0 deg/frame to 0.0 deg/frame as a hard clamp does.
  const zeroCal = { yaw: 0, pitch: 0, roll: 0 };
  for (const [label, mapper] of [
    ['iphone', (r) => mapIphoneHeadAngles({ yaw: 0, pitch: 0, roll: -r }, zeroCal, 1, true).rollDeg],
    ['webcam', (r) => mapWebcamHeadAngles({ yaw: 0, pitch: 0, roll: r }, zeroCal, 1, true).rollDeg],
  ]) {
    const angles = Array.from({ length: 46 }, (_, deg) => mapper(deg));
    const steps = angles.slice(1).map((a, i) => a - angles[i]);
    let maxStepDrop = 0;
    for (let i = 1; i < steps.length; i++) {
      const drop = steps[i - 1] - steps[i];
      if (drop > maxStepDrop) maxStepDrop = drop;
    }
    assert.ok(angles[angles.length - 1] <= 30 && angles[angles.length - 1] > 28.5, `${label} end=${angles[angles.length - 1]}`);
    assert.ok(
      maxStepDrop < 0.12,
      `${label} head limit has abrupt velocity cliff: max slope drop ${maxStepDrop.toFixed(4)} deg/deg`
    );
  }
});
