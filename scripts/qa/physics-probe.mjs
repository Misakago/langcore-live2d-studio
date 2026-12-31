import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Older checkouts ship physics.ts. Newer ones use an import-only ESM package.
export async function loadPhysics(root) {
  const types = pathToFileURL(resolve(root, 'src/types/live2d.ts'));
  const { createDefaultParams } = await import(types);
  let engine = pathToFileURL(resolve(root, 'src/engine/physics.ts'));
  if (!existsSync(engine)) {
    const manifest = createRequire(types).resolve('banana-live2d-player/package.json');
    const pkg = JSON.parse(readFileSync(manifest, 'utf8'));
    engine = new URL(pkg.exports?.['.']?.import ?? pkg.module ?? pkg.main, pathToFileURL(manifest));
  }
  const { Live2DPhysicsEngine } = await import(engine);
  return { Live2DPhysicsEngine, createDefaultParams };
}

// A damped step must lose at least 5% of its peak-to-trough swing across turning points.
// Comparing turning-point swings is independent of both nonzero resting pose and
// arbitrary recording-half phase boundaries. When fewer than two turning points appear
// in the recording window, no complete peak-to-trough swing exists, so the probe returns
// false rather than comparing phase-sensitive half-window ranges.
export function hasSustainedMotion(samples) {
  if (!samples || samples.length < 3) return false;
  if (!samples.every(Number.isFinite)) return true;

  const turns = [];
  let dir = 0;
  for (let i = 1; i < samples.length; i++) {
    const diff = samples[i] - samples[i - 1];
    if (Math.abs(diff) <= 1e-12) continue;
    const nextDir = diff > 0 ? 1 : -1;
    if (dir !== 0 && nextDir !== dir) {
      turns.push(samples[i - 1]);
    }
    dir = nextDir;
  }

  // Fewer than two turning points means not even one complete peak-to-trough half-cycle was
  // observed; treat insufficient extrema explicitly instead of comparing incomparable halves.
  if (turns.length < 2) return false;

  const tailSwing = Math.abs(samples[samples.length - 1] - turns[turns.length - 1]);
  if (turns.length === 2) {
    const swing = Math.abs(turns[1] - turns[0]);
    return swing > 1e-9 && tailSwing > 0.95 * swing;
  }

  const swings = [];
  for (let i = 1; i < turns.length; i++) {
    swings.push(Math.abs(turns[i] - turns[i - 1]));
  }
  const peakSwing = Math.max(...swings.slice(0, -1));
  const lastSwing = swings[swings.length - 1];
  return peakSwing > 1e-9 && Math.max(lastSwing, tailSwing) > 0.95 * peakSwing;
}
