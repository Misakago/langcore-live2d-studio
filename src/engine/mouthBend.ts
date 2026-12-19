import type { PartRect } from '../types/live2d.ts';
import { evalBezierPath1D } from './bezierWarp.ts';

/**
 * Pure continuous single-mouth rigging helpers (`render.mouthBend`).
 *
 * Eliminates opacity crossfades between closed, open, and rounded ("O"/"U") mouth states:
 * - `mouth_closed` stays opaque at all apertures and rides the cavity's top edge as the upper lip.
 * - `mouth_cavity` (and clipped `mouth_tongue`) opens smoothly from 0 height at `ParamMouthOpenY = 0`
 *   to full open / rounded "O" / "U", reaching full opacity while still sub-pixel (< 0.4 px).
 * - `mouth_lip_open` rides the cavity's bottom edge without vertical stroke squashing.
 */

export interface MouthAlphaMap {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;
}

export interface MouthBendEdges {
  readonly bounds: PartRect;
  readonly w: number;
  /** Canvas Y of cavity top edge per pixel column (only indices [i0..i1] populated). */
  readonly top: Float32Array;
  /** Canvas Y of cavity bottom edge per pixel column (only indices [i0..i1] populated). */
  readonly bot: Float32Array;
  readonly i0: number;
  readonly i1: number;
  readonly xLeft: number;
  readonly xRight: number;
  readonly cx: number;
  readonly hw: number;
  readonly seamY: number;
  readonly closedCenterY: number;
}

export interface MouthBendKinematics {
  scaleX: number;
  sTop: number;
  sBot: number;
  open: number;
  openAlpha: number;
  lowerLipAlpha: number;
  form: number;
  roundness: number;
  press: number;
  pressScale: number;
  shrug: number;
  mouthX: number;
  shiftX: number;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export function createMouthBendKinematics(): MouthBendKinematics {
  return {
    scaleX: 1,
    sTop: 0,
    sBot: 0,
    open: 0,
    openAlpha: 0,
    lowerLipAlpha: 0,
    form: 0,
    roundness: 0,
    press: 0,
    pressScale: 1,
    shrug: 0,
    mouthX: 0,
    shiftX: 0,
  };
}

/**
 * Computes per-frame continuous single-mouth kinematics into `out` (zero allocation).
 * Strictly closed (`sTop === 0`, `sBot === 0`, `openAlpha === 0`, `lowerLipAlpha === 0`) when `mouthOpen <= 0`.
 */
export function computeMouthBendKinematicsInto(
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthX: number,
  mouthPress: number,
  mouthShrug: number,
  mouthUpperUp: number,
  mouthLowerDown: number,
  out: MouthBendKinematics
): MouthBendKinematics {
  const open = clamp01(mouthOpen);
  const form = clamp(mouthForm, -1, 1);
  const funnel = clamp01(mouthFunnel);
  const pucker = clamp01(mouthPucker);
  const mx = clamp(mouthX, -1, 1);
  const press = clamp01(mouthPress);
  const shrug = clamp01(mouthShrug);
  const upperUp = clamp01(mouthUpperUp);
  const lowerDown = clamp01(mouthLowerDown);

  const roundness = Math.max(funnel, pucker);
  const scaleX = Math.max(
    0.48,
    0.94 +
      form * 0.18 -
      funnel * 0.26 -
      pucker * 0.30 -
      press * 0.12 -
      shrug * 0.08 +
      upperUp * 0.06 +
      lowerDown * 0.05
  );

  const openAct = smoothstep01(0, 0.18, open);
  const openCurve = open <= 0 ? 0 : Math.pow(open, 0.92);
  const sadArch = Math.max(0, -form);
  const smileOpenLift = Math.max(0, form) * 0.12;
  const roundBoost = Math.max(funnel, pucker * 0.75);
  const pressDamp = 1 - press * 0.35;

  const sTop =
    open <= 0
      ? 0
      : Math.min(
          1.02,
          (openCurve * (0.20 + smileOpenLift + roundBoost * 0.60 + sadArch * 0.30) +
            upperUp * 0.22 * openAct) *
            pressDamp
        );
  const sBot =
    open <= 0
      ? 0
      : Math.max(
          0,
          (openCurve * (0.96 - funnel * 0.06 - pucker * 0.22 - sadArch * 0.12) +
            lowerDown * 0.22 * openAct) *
            pressDamp
        );

  out.scaleX = scaleX;
  out.sTop = sTop;
  out.sBot = sBot;
  out.open = open;
  // Reaches 1.0 by open=0.035 (sub-pixel opening < 0.4px), eliminating ghost crossfade
  out.openAlpha = smoothstep01(0.005, 0.035, open);
  // Subtle lower-lip rim appears cleanly once the lower lip parts from the upper lip
  out.lowerLipAlpha = smoothstep01(0.04, 0.16, open);
  out.form = form;
  out.roundness = roundness;
  out.press = press;
  out.pressScale = Math.max(0.3, 1 - press * 0.40);
  out.shrug = shrug;
  out.mouthX = mx;
  out.shiftX = mx * 7.5;
  return out;
}

/** Shared closure seam Y offset (px) applied identically to upper lip, cavity, tongue, and lower lip. */
export function computeMouthBendSeamDy(u: number, k: MouthBendKinematics): number {
  const uc = clamp01(u);
  const s = uc * 2 - 1;
  // Pure s^2 corner curve (strictly 0 at center, 1 at corners) avoids uncanny downward center sag.
  const cornerS2 = s * s;
  const cornerDamp = 1 - k.roundness * 0.55;
  const centerArch = evalBezierPath1D(uc, -0.35, 1.0, 1.0, -0.35);
  // Closed smiles curve gently upward; open smiles flatten into a classic anime D-smile instead of a banana crescent.
  const smileOpenFlatten = 1 - smoothstep01(0.05, 0.42, k.open) * 0.54;
  const cornerLift =
    k.form >= 0
      ? (k.form * 2.4 + 0.55 * (1 - k.roundness)) * smileOpenFlatten
      : k.form * 3.4 + 0.55 * (1 - k.roundness) * (1 - Math.min(1, -k.form * 1.5));
  const dy =
    -cornerLift * cornerS2 * cornerDamp * (1 - k.press * 0.35) -
    k.mouthX * (uc - 0.5) * 4.8 -
    k.shrug * 3.6 * centerArch;
  return dy === 0 ? 0 : dy;
}

/**
 * Anatomically stable horizontal scale for a protruding tongue under `render.mouthBend`.
 * Stays nearly constant across normal/wide mouths, while smoothly compressing via `smoothMin`
 * whenever the mouth opening narrows below the tongue width so the tongue NEVER overflows
 * past the left/right corners of a tight "O" or "U" mouth.
 */
export function computeMouthBendTongueScaleX(
  mouthScaleX: number,
  tongueOut: number,
  mouthHalfW?: number,
  tongueHalfW?: number
): number {
  const t = clamp01(tongueOut);
  const clampedMouth = clamp(mouthScaleX, 0.45, 1.15);
  const natural = (0.96 + (clampedMouth - 0.85) * 0.16) * (0.90 + t * 0.12);
  if (
    typeof mouthHalfW === 'number' &&
    typeof tongueHalfW === 'number' &&
    mouthHalfW > 0 &&
    tongueHalfW > 0
  ) {
    // Hard anatomical ceiling: rendered tongue width must fit strictly inside 88% of live mouth opening
    const fitCap = (mouthHalfW * clampedMouth * 0.88) / tongueHalfW;
    // Smooth polynomial minimum (C1 continuous, never exceeds fitCap!)
    const k = 0.09;
    const h = Math.max(0, k - Math.abs(natural - fitCap)) / k;
    return Math.min(natural, fitCap) - h * h * k * 0.25;
  }
  return natural;
}

/**
 * Local-space vertex deformation for dedicated `mouth_tongue_out*` under `render.mouthBend`
 * (written into `out`, zero allocation). Anchors cleanly at the mouth closure seam with
 * stable width, strict narrow-mouth containment, and gentle `mouthX` sway.
 */
export function deformMouthBendTongueOutInto(
  x: number,
  y: number,
  v: number,
  edges: MouthBendEdges,
  k: MouthBendKinematics,
  tongueOut: number,
  out: Float32Array | [number, number],
  tongueBounds?: PartRect
): void {
  const t = clamp01(tongueOut);
  const vClamped = clamp01(v);
  // Estimate drawn rest tongue half-width (bounds minus 2px padding per side) so containment works for any rig
  const tongueHalfW = tongueBounds ? Math.max(2, (tongueBounds.w - 4) * 0.5) : undefined;
  const baseScaleX = computeMouthBendTongueScaleX(k.scaleX, t, edges.hw, tongueHalfW);
  // Subtle pinch right at the emerging root (v=0..0.42) so tongue tucks neatly inside narrow mouth corners
  const rootPinch = 1 - (1 - smoothstep01(0.0, 0.42, vClamped)) * 0.10;
  const tScaleX = baseScaleX * rootPinch;
  const tScaleY = 0.42 + t * 0.66;
  const seamDyCenter = computeMouthBendSeamDy(0.5, k);
  const topAnchorRest = edges.seamY + 0.3;
  const topAnchorLive = edges.seamY + seamDyCenter + k.sBot * 1.2;
  const swayX = k.mouthX * 2.8 * t * vClamped * vClamped;
  out[0] = edges.cx + (x - edges.cx) * tScaleX + k.shiftX * 0.96 + swayX;
  out[1] = topAnchorLive + (y - topAnchorRest) * tScaleY;
}

/**
 * Width-stable fallback tongue protrusion for `render.mouthBend` rigs lacking a dedicated
 * `mouth_tongue_out` layer (written into `out`, zero allocation).
 */
export function deformMouthBendFallbackTongueInto(
  x: number,
  y: number,
  v: number,
  bounds: PartRect,
  edges: MouthBendEdges,
  k: MouthBendKinematics,
  tongueOut: number,
  out: Float32Array | [number, number]
): void {
  const t = clamp01(tongueOut);
  const vClamped = clamp01(v);
  const vPow = Math.pow(vClamped, 1.35);
  const uM = clamp01(0.5 + ((x - edges.cx) / edges.hw) * 0.5);
  const seamDy = computeMouthBendSeamDy(uM, k);
  const dyFromSeam = y - edges.seamY;
  const baseY = edges.seamY + dyFromSeam * (dyFromSeam < 0 ? k.sTop : k.sBot) + seamDy;
  const stableScaleX =
    t <= 0
      ? k.scaleX
      : k.scaleX + (computeMouthBendTongueScaleX(k.scaleX, t) - k.scaleX) * smoothstep01(0.05, 0.35, t);
  const swayX = k.mouthX * 3.0 * t * vPow;
  const droopY = t * (bounds.h * 0.32 + 3.2) * vPow;
  out[0] = edges.cx + (x - edges.cx) * stableScaleX + k.shiftX + swayX;
  out[1] = baseY + droopY;
}

/**
 * Measures the cavity's rest top/bottom edges, corner span, and closure seam directly from
 * `mouth_cavity` (and optionally `mouth_closed`) alpha maps. Pure and rig-agnostic.
 */
export function computeMouthEdgesFromAlpha(
  cavityAlpha: MouthAlphaMap,
  cavityBounds: PartRect,
  closedAlpha?: MouthAlphaMap | null,
  closedBounds?: PartRect | null
): MouthBendEdges | null {
  const { w, h, data } = cavityAlpha;
  if (w < 2 || h < 2 || cavityBounds.w <= 0 || cavityBounds.h <= 0) return null;

  const topPx = new Float32Array(w).fill(NaN);
  const botPx = new Float32Array(w).fill(NaN);
  const colMax = new Uint8Array(w);
  let i0 = -1;
  let i1 = -1;

  for (let i = 0; i < w; i++) {
    let maxA = 0;
    for (let j = 0; j < h; j++) {
      const a = data[j * w + i];
      if (a > maxA) maxA = a;
    }
    colMax[i] = maxA;
    if (maxA <= 127) continue;
    for (let j = 0; j < h; j++) {
      const a1 = data[j * w + i];
      if (a1 > 127) {
        const a0 = j > 0 ? data[(j - 1) * w + i] : 0;
        topPx[i] = j + 0.5 - (a1 - 127.5) / Math.max(1, a1 - a0);
        if (i0 < 0) i0 = i;
        i1 = i;
        break;
      }
    }
    for (let j = h - 1; j >= 0; j--) {
      const a0 = data[j * w + i];
      if (a0 > 127) {
        const a1 = j + 1 < h ? data[(j + 1) * w + i] : 0;
        botPx[i] = j + 0.5 + (a0 - 127.5) / Math.max(1, a0 - a1);
        break;
      }
    }
  }
  if (i0 < 0 || i1 <= i0) return null;

  // Fill any single-column NaN gaps inside [i0..i1]
  for (let i = i0 + 1; i < i1; i++) {
    if (Number.isNaN(topPx[i])) topPx[i] = topPx[i - 1];
    if (Number.isNaN(botPx[i])) botPx[i] = botPx[i - 1];
  }

  // Light 1-pass binomial smoothing strictly on interior columns to keep corners sharp
  const smoothInterior = (ys: Float32Array) => {
    if (i1 - i0 < 3) return;
    const copy = new Float32Array(ys);
    for (let i = i0 + 1; i < i1; i++) {
      ys[i] = 0.25 * copy[i - 1] + 0.5 * copy[i] + 0.25 * copy[i + 1];
    }
  };
  smoothInterior(topPx);
  smoothInterior(botPx);

  const scaleX = cavityBounds.w / w;
  const scaleY = cavityBounds.h / h;
  const top = new Float32Array(w);
  const bot = new Float32Array(w);
  for (let i = i0; i <= i1; i++) {
    top[i] = cavityBounds.y + topPx[i] * scaleY;
    bot[i] = cavityBounds.y + botPx[i] * scaleY;
  }

  // Sub-pixel horizontal span of the cavity
  const leftPrev = i0 > 0 ? colMax[i0 - 1] : 0;
  const leftFrac = i0 + 0.5 - (colMax[i0] - 127.5) / Math.max(1, colMax[i0] - leftPrev);
  const rightNext = i1 + 1 < w ? colMax[i1 + 1] : 0;
  const rightFrac = i1 + 0.5 + (colMax[i1] - 127.5) / Math.max(1, colMax[i1] - rightNext);
  const xLeft = cavityBounds.x + leftFrac * scaleX;
  const xRight = cavityBounds.x + rightFrac * scaleX;
  const cx = (xLeft + xRight) * 0.5;
  const hw = Math.max(1, (xRight - xLeft) * 0.5);

  // Recover exact closure seamY even when upper and lower cavity spans are asymmetric:
  // If top(x) = seamY - hTop*f(x) and bot(x) = seamY + hBot*f(x), the ratio between center and corners
  // gives hTop / (hTop + hBot) exactly!
  const iMid = (i0 + i1) >> 1;
  const tM = top[iMid];
  const bM = bot[iMid];
  const tC = (top[i0] + top[i1]) * 0.5;
  const bC = (bot[i0] + bot[i1]) * 0.5;
  const dTop = Math.max(0, tC - tM);
  const dBot = Math.max(0, bM - bC);
  let seamY =
    dTop + dBot > 0.25
      ? tM + clamp(dTop / (dTop + dBot), 0.15, 0.85) * (bM - tM)
      : ((top[i0] + bot[i0]) * 0.5 + (top[i1] + bot[i1]) * 0.5) * 0.5;

  // Measure mouth_closed center Y (alpha-weighted mean in the middle half) so closed line aligns 0.00px with seamY
  let closedCenterY = seamY;
  if (closedAlpha && closedBounds && closedAlpha.w > 0 && closedAlpha.h > 0) {
    const cw = closedAlpha.w;
    const ch = closedAlpha.h;
    const cData = closedAlpha.data;
    const cScaleX = closedBounds.w / cw;
    const cScaleY = closedBounds.h / ch;
    let sumY = 0;
    let sumW = 0;
    for (let i = 0; i < cw; i++) {
      const px = closedBounds.x + (i + 0.5) * cScaleX;
      if (Math.abs(px - cx) > hw * 0.45) continue;
      for (let j = 0; j < ch; j++) {
        const a = cData[j * cw + i];
        if (a > 16) {
          sumY += (closedBounds.y + (j + 0.5) * cScaleY) * a;
          sumW += a;
        }
      }
    }
    if (sumW > 0) {
      closedCenterY = sumY / sumW;
      if (closedCenterY > tM && closedCenterY < bM) {
        seamY = closedCenterY;
      }
    }
  }
  for (let i = 0; i < i0; i++) {
    top[i] = seamY;
    bot[i] = seamY;
  }
  for (let i = i1 + 1; i < w; i++) {
    top[i] = seamY;
    bot[i] = seamY;
  }

  return {
    bounds: cavityBounds,
    w,
    top,
    bot,
    i0,
    i1,
    xLeft,
    xRight,
    cx,
    hw,
    seamY,
    closedCenterY,
  };
}

/**
 * Samples the cavity's rest top or bottom edge canvas Y at canvas `x`,
 * smoothly converging to `edges.seamY` at/past the left and right corners.
 */
export function sampleMouthEdgeY(edges: MouthBendEdges, x: number, bottom: boolean): number {
  if (x <= edges.xLeft || x >= edges.xRight) return edges.seamY;
  const ys = bottom ? edges.bot : edges.top;
  const xI0 = edges.bounds.x + ((edges.i0 + 0.5) / edges.w) * edges.bounds.w;
  const xI1 = edges.bounds.x + ((edges.i1 + 0.5) / edges.w) * edges.bounds.w;
  if (x <= xI0) {
    const t = clamp01((x - edges.xLeft) / Math.max(1e-4, xI0 - edges.xLeft));
    return edges.seamY + (ys[edges.i0] - edges.seamY) * t;
  }
  if (x >= xI1) {
    const t = clamp01((edges.xRight - x) / Math.max(1e-4, edges.xRight - xI1));
    return edges.seamY + (ys[edges.i1] - edges.seamY) * t;
  }
  const f = ((x - edges.bounds.x) / edges.bounds.w) * edges.w - 0.5;
  const k = Math.max(edges.i0, Math.min(edges.i1 - 1, Math.floor(f)));
  const t = clamp01(f - k);
  return ys[k] * (1 - t) + ys[k + 1] * t;
}

/**
 * Inserts a normalized break `vTarget` into an axis break array (if not already within `eps`),
 * ensuring a grid row lies cleanly on the mouth closure seam with zero straddling triangles.
 */
export function insertAxisBreak(
  existing: number[] | null,
  baseCount: number,
  vTarget: number,
  eps = 0.008
): number[] {
  const arr = existing
    ? existing.slice()
    : Array.from({ length: baseCount + 1 }, (_, i) => i / baseCount);
  if (!(vTarget > eps && vTarget < 1 - eps)) return arr;
  for (let i = 0; i < arr.length; i++) {
    if (Math.abs(arr[i] - vTarget) <= eps) {
      arr[i] = vTarget;
      return arr;
    }
  }
  arr.push(vTarget);
  arr.sort((a, b) => a - b);
  return arr;
}
