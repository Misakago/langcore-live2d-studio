import type { PartRect } from '../types/live2d';

// The hair and head ornaments share one depth at the crown. Only the head
// projection is blended, so authored sway and strand lag still run independently.
export const CROWN_DEPTH_X = 0.38;
export const CROWN_DEPTH_Y = 0.68;
export const CROWN_PERSPECTIVE = 0.048;

export interface HairRootBand {
  fixedUntil: number;
  freeFrom: number;
}

/** Measure in rest-pose canvas coordinates, shared by segmented and single-layer hair. */
export function hairRootBand(
  bangs: PartRect | undefined,
  back: PartRect | undefined,
  eyeY: number,
): HairRootBand | null {
  if (!bangs || !back) return null;
  const top = Math.max(bangs.y, back.y);
  const bottom = Math.min(bangs.y + bangs.h, back.y + back.h, eyeY);
  const overlap = Math.min(bangs.x + bangs.w, back.x + back.w) - Math.max(bangs.x, back.x);
  if (overlap <= 0 || bottom <= top || !Number.isFinite(bottom - top)) return null;

  const height = bottom - top;
  // Keep a small margin below the temple for meshes with widely spaced rows.
  return { fixedUntil: bottom + height * 0.08, freeFrom: bottom + height * 0.68 };
}

/** strandV spans the parent strand, never the individual mesh segment. */
export function hairRootWeight(band: HairRootBand | null, y: number, strandV: number): number {
  if (!band || y >= band.freeFrom || strandV >= 1) return 0;
  // Short bangs may end above the eyes. Ease out along their final fifth too.
  const release = (y - band.fixedUntil) / (band.freeFrom - band.fixedUntil);
  const t = Math.max(release, (strandV - 0.8) / 0.2);
  if (t <= 0) return 1;
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Cheek / temple support for side-attached hair strands (used on outer side bangs and as a
 * fallback when split L/R side-hair physics channels are absent).
 * Uses a smooth rational curve (`cap * inward / (inward + cap)`) instead of a sharp `tanh` wall
 * so velocity eases progressively all the way across the tilt range with C1 unit slope at 0.
 */
export function dampInwardHairSway(raw: number, sideSign: number, inwardCap = 0.22): number {
  if (!Number.isFinite(raw) || raw === 0 || sideSign === 0 || inwardCap <= 0) return raw;
  const outward = raw * sideSign;
  if (outward >= 0) return raw;
  const inward = -outward;
  return -((inwardCap * inward) / (inward + inwardCap)) * sideSign;
}
