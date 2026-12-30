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
// Comparing consecutive turning-point swings is independent of both nonzero resting pose
// and arbitrary recording-half phase boundaries.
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

  if (turns.length >= 3) {
    const swings = [];
    for (let i = 1; i < turns.length; i++) {
      swings.push(Math.abs(turns[i] - turns[i - 1]));
    }
    const peakSwing = Math.max(...swings.slice(0, -1));
    const lastSwing = swings[swings.length - 1];
    return peakSwing > 1e-9 && lastSwing > 0.95 * peakSwing;
  }

  const half = Math.ceil(samples.length / 2);
  const range = (window) => Math.max(...window) - Math.min(...window);
  const early = range(samples.slice(0, half));
  const late = range(samples.slice(-half));
  return early > 1e-9 && late > 0.95 * early;
}
