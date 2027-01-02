import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRigPartIds, parseReviewArgs } from '../scripts/qa/review-motion.mjs';
import { parseCaptureArgs } from '../scripts/qa/capture-motion.mjs';
import { createServerContentProcessor } from '../scripts/agent-gemini-live.mjs';
import { createDefaultParams, createDefaultPhysicsConfig, Live2DPhysicsEngine } from 'banana-live2d-player';
import { hasSustainedMotion, loadPhysics } from '../scripts/qa/physics-probe.mjs';

const captureScript = fileURLToPath(new URL('../scripts/qa/capture-motion.mjs', import.meta.url));
const script = fileURLToPath(new URL('../scripts/qa/check-physics.mjs', import.meta.url));
const run = (...args) => {
  const r = spawnSync(process.execPath, [script, '--json', ...args], { encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, report: JSON.parse(r.stdout) };
};

let cachedRun;
const getBaseRun = () => (cachedRun ??= run());

test('checking a second checkout uses its own installed player and parameter defaults', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'qa-player-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pkg = new URL('.', import.meta.resolve('banana-live2d-player/package.json'));
  cpSync(pkg, join(root, 'node_modules/banana-live2d-player'), { recursive: true });
  cpSync(new URL('../src/types/live2d.ts', import.meta.url), join(root, 'src/types/live2d.ts'));
  const current = await import('banana-live2d-player');
  const target = await loadPhysics(root);
  assert.notEqual(target.Live2DPhysicsEngine, current.Live2DPhysicsEngine);
  assert.notEqual(target.createDefaultParams, current.createDefaultParams);
  assert.deepEqual(target.createDefaultParams(), current.createDefaultParams());
});

test('30 Hz step distinguishes settling hair from sustained and growing motion', () => {
  const response = (hairDamping) => {
    const engine = new Live2DPhysicsEngine();
    const config = { ...createDefaultPhysicsConfig(), hairDamping, breathEnabled: false, autoBlink: false };
    const input = createDefaultParams();
    for (let i = 0; i < 15; i++) engine.update(1 / 30, input, config, false);
    input.ParamAngleX = 30;
    return Array.from({ length: 91 }, () => engine.update(1 / 30, input, config, false).ParamHairFront);
  };
  const settling = response(createDefaultPhysicsConfig().hairDamping);
  assert.equal(hasSustainedMotion(settling), false);
  assert.equal(hasSustainedMotion(settling.toReversed()), true);
  assert.equal(hasSustainedMotion(response(0)), true);

  // Decay detection must be independent of oscillation phase on slow 3-second recordings,
  // including sub-cycle responses with fewer than three turning points.
  for (const phase of [-Math.PI, -Math.PI / 2, -Math.PI / 4, 0, Math.PI / 4, Math.PI / 2]) {
    const damped = Array.from({ length: 91 }, (_, i) => {
      const t = i / 30;
      return Math.exp(-0.1 * t) * Math.sin(Math.PI * t + phase);
    });
    const undamped = Array.from({ length: 91 }, (_, i) => Math.sin(Math.PI * (i / 30) + phase));
    assert.equal(hasSustainedMotion(damped), false, `damped wave should settle for phase=${phase}`);
    assert.equal(hasSustainedMotion(undamped), true, `undamped wave should fail for phase=${phase}`);

    for (const omega of [0.25 * Math.PI, 0.5 * Math.PI, 0.75 * Math.PI]) {
      const slowDamped = Array.from({ length: 91 }, (_, i) => {
        const t = i / 30;
        return Math.exp(-0.1 * t) * Math.sin(omega * t + phase);
      });
      assert.equal(
        hasSustainedMotion(slowDamped),
        false,
        `slow damped wave should not false-positive (omega=${omega / Math.PI}pi, phase=${phase})`
      );
    }
  }
  // A 2-turning-point growing oscillation still exceeds 95% of its completed swing on the tail.
  const slowGrowing = Array.from({ length: 91 }, (_, i) => {
    const t = i / 30;
    return Math.exp(0.2 * t) * Math.sin(0.75 * Math.PI * t - Math.PI);
  });
  assert.equal(hasSustainedMotion(slowGrowing), true);
  assert.equal(hasSustainedMotion(Array.from({ length: 91 }, () => 12.5)), false);
  assert.equal(hasSustainedMotion([0, 1, Number.NaN]), true);
});

test('check-physics --json reports every gate condition and exits with its verdict', () => {
  const { status, report } = getBaseRun();
  assert.equal(report.tool, 'check-physics');
  assert.deepEqual(report.config.rates, [30, 60, 120, 144, 240]);
  const kinds = new Set(report.checks.map((c) => c.id.split(':')[0]));
  assert.deepEqual([...kinds].sort(), ['amplitude', 'damping', 'freq', 'lead', 'stable30', 'trackerRms']);
  for (const c of report.checks) {
    assert.equal(typeof c.pass, 'boolean', c.id);
    assert.ok(c.value === null || Number.isFinite(c.value), c.id);
  }
  assert.ok(Object.keys(report.step.angleX).includes('ParamHairFront'));
  assert.deepEqual(report.failures, report.checks.filter((c) => !c.pass).map((c) => c.id));
  assert.equal(report.pass, report.newFailures.length === 0);
  assert.equal(status, report.pass ? 0 : 1);
  assert.ok(report.reference.breathsPerMin > 0);
});

test('check-physics is deterministic and --baseline turns known failures into a pass', () => {
  const a = getBaseRun();
  const dir = mkdtempSync(join(tmpdir(), 'qa-physics-'));
  try {
    const base = join(dir, 'base.json');
    writeFileSync(base, a.stdout);
    const c = run('--baseline', base);
    assert.equal(c.status, 0);
    assert.equal(c.report.pass, true);
    assert.deepEqual(c.report.known, a.report.failures);
    assert.deepEqual(c.report.newFailures, []);
    const { baseline: _b, known: _k, newFailures: _n, pass: _p, summary: cSummary, ...cCore } = c.report;
    const { baseline: _b2, known: _k2, newFailures: _n2, pass: _p2, summary: aSummary, ...aCore } = a.report;
    assert.deepEqual(cCore, aCore);
    assert.equal(cSummary.checks, aSummary.checks);
    assert.equal(cSummary.failed, aSummary.failed);
    assert.equal(cSummary.newFailures, 0);
    assert.equal(cSummary.known, a.report.failures.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture-motion refuses a pack the app would replace with the default character', () => {
  const root = mkdtempSync(join(tmpdir(), 'qa-capture-'));
  try {
    const dir = join(root, 'repo', 'src', 'characters', 'off');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'pack.json'), JSON.stringify({ id: 'off', disabled: true }));
    for (const [pack, message] of [['missing', /unknown pack "missing"/], ['off', /pack "off" is disabled/]]) {
      const r = spawnSync(process.execPath, [captureScript, '--scenario', 'idle', '--pack', pack,
        '--repo', join(root, 'repo'), '--out', join(root, 'out')], { encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stderr, message);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('review-motion parseReviewArgs rejects missing flag values and invalid --sheet-fps cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-review-args-'));
  try {
    const clip = join(dir, 'idle.mp4');
    writeFileSync(clip, 'stub');

    for (const flag of ['--clip', '--master', '--rig', '--model', '--timeout', '--sheet-fps', '--crop', '--out']) {
      const args = flag === '--clip' ? [flag] : ['--clip', clip, flag];
      assert.throws(() => parseReviewArgs(args), new RegExp(`missing value for ${flag}`));
    }

    for (const badFps of ['0', '-5', 'abc', 'Infinity']) {
      assert.throws(() => parseReviewArgs(['--clip', clip, '--sheet-fps', badFps]), /invalid --sheet-fps/);
    }

    const parsed = parseReviewArgs(['--clip', clip, '--sheet-fps', '12', '--dry-run']);
    assert.equal(parsed.clip, clip);
    assert.equal(parsed.sheetFps, 12);
    assert.equal(parsed.dry, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('capture-motion parseCaptureArgs rejects missing/malformed values early and keeps defaults', () => {
  for (const flag of ['--repo', '--pack', '--scenario', '--out', '--fps', '--duration', '--size', '--warmup', '--query', '--compare', '--label', '--gl']) {
    const args = flag === '--scenario' ? [flag] : ['--scenario', 'idle', flag];
    assert.throws(() => parseCaptureArgs(args), new RegExp(`missing value for ${flag}`));
  }
  for (const [flag, nextFlag] of [['--out', '--no-hud'], ['--pack', '--fps']]) {
    assert.throws(() => parseCaptureArgs(['--scenario', 'idle', flag, nextFlag]), new RegExp(`missing value for ${flag}`));
  }
  assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--fps', '']), /missing value for --fps/);

  for (const badFps of ['0', '-5', 'abc', 'NaN', 'Infinity']) {
    assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--fps', badFps]), /--fps must be a finite positive number/);
  }
  for (const badDuration of ['0', '-1', 'abc', 'Infinity']) {
    assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--duration', badDuration]), /--duration must be > 0 seconds/);
  }
  for (const badSize of ['abc', '720', '720x', '0x0', '-4x6', '720x961', '720.5x960']) {
    assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--size', badSize]), /--size/);
  }
  for (const badWarmup of ['-1', 'abc', 'Infinity']) {
    assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--warmup', badWarmup]), /--warmup must be a non-negative number/);
  }

  const out = join(tmpdir(), `qa-capture-args-out-${process.pid}`);
  const defaults = parseCaptureArgs(['--scenario', 'idle', '--out', out]);
  assert.equal(defaults.fps, 60);
  assert.equal(defaults.width, 720);
  assert.equal(defaults.height, 960);
  assert.equal(defaults.warmup, 1);
  assert.equal(defaults.hud, true);

  const custom = parseCaptureArgs([
    '--scenario', 'idle', '--fps', '24.5', '--duration', '2.5', '--size', '1280x720',
    '--warmup', '0', '--out', out, '--compare', join(tmpdir(), 'other-checkout'), '--no-hud', '--compose-only',
  ]);
  assert.equal(custom.fps, 24.5);
  assert.equal(custom.duration, 2.5);
  assert.equal(custom.width, 1280);
  assert.equal(custom.height, 720);
  assert.equal(custom.warmup, 0);
  assert.equal(custom.hud, false);
  assert.equal(custom.composeOnly, true);

  assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--gl', 'vulkan']), /--gl must be gpu or swiftshader/);
  assert.throws(() => parseCaptureArgs(['--scenario', 'idle', '--compose-only']), /--compose-only requires --compare/);
  assert.throws(
    () => parseCaptureArgs(['--scenario', 'idle', '--compose-only', '--compare', join(tmpdir(), 'other-checkout')]),
    /--compose-only requires --compare/
  );
});

test('review-motion rejects flag-as-value, directory --master, and invalid explicit --rig', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-review-strict-'));
  try {
    const clip = join(dir, 'idle.mp4');
    writeFileSync(clip, 'stub');
    assert.throws(() => parseReviewArgs(['--clip', clip, '--model', '--dry-run']), /missing value for --model/);
    assert.throws(() => parseReviewArgs(['--clip', clip, '--master', dir]), /master reference image not found/);

    const badRig = join(dir, 'bad-rig.json');
    writeFileSync(badRig, JSON.stringify({ parts: [] }));
    assert.throws(() => loadRigPartIds({ rigPath: badRig }), /Cannot read review rig/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('agent-gemini-live surfaces rejected bridge playback and interrupt responses', async () => {
  let finished = 0;
  const proc = createServerContentProcessor({
    sendBridge: async () => ({ ok: false, status: 503, data: { error: 'no renderer connected' } }),
    onFinishTurn: () => { finished++; },
    log: () => {},
  });
  await assert.rejects(
    () => proc.handleServerContent({ interrupted: true }),
    /Bridge returned HTTP 503: no renderer connected/
  );
  assert.equal(finished, 1);

  await assert.rejects(
    () => proc.handleServerContent({
      modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(16).toString('base64') } }] },
      turnComplete: true,
    }),
    /Bridge returned HTTP 503: no renderer connected/
  );
  assert.equal(finished, 2);
});
