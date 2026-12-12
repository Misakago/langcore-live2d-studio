import { findCharacterPack } from '../characters/registry';
import type { CharacterId } from '../characters/types';
import type { ParamId, ParamValues, RenderOptions } from '../types/live2d';

/**
 * Stage cast: the main character plus up to MAX_GUESTS guest characters that share one stage.
 *
 * Every actor carries a `linked` flag. The studio keeps producing ONE control frame per tick
 * (sliders, expressions, cursor, webcam / iPhone tracking, speech, agent driver); every linked
 * actor is driven by that frame at the same time, every unlinked actor holds the pose it had
 * when it was unlinked and keeps breathing / blinking on its own physics.
 */
export interface StageActorLayout {
  /** Horizontal offset in clip units at zoom 1 (scales with the stage zoom). */
  offsetX: number;
  /** Vertical offset in clip units at zoom 1. */
  offsetY: number;
  /** Size multiplier on top of the stage zoom; the actor stays anchored at its bottom edge. */
  scale: number;
  /** Mirror left/right motion so two actors lean and look toward each other. */
  mirror: boolean;
  /** Follows the live control frame. */
  linked: boolean;
}

export interface GuestActor extends StageActorLayout {
  /** Stable key for React and the runtime registry (the same pack may appear more than once). */
  key: string;
  characterId: CharacterId;
  /** Drawn in front of the main character instead of behind it. */
  front: boolean;
}

export interface StageCast {
  main: StageActorLayout;
  guests: GuestActor[];
}

/** Each guest owns a WebGL2 context; browsers cap live contexts, and phones run out of GPU first. */
export const MAX_GUESTS = 3;

export const OFFSET_X_RANGE = 1.4;
export const OFFSET_Y_RANGE = 0.6;
export const SCALE_MIN = 0.5;
export const SCALE_MAX = 1.5;

const SOLO_LAYOUT: StageActorLayout = { offsetX: 0, offsetY: 0, scale: 1, mirror: false, linked: true };

export function createSoloCast(): StageCast {
  return { main: { ...SOLO_LAYOUT }, guests: [] };
}

let guestKeySeq = 0;
function nextGuestKey(): string {
  guestKeySeq += 1;
  return `guest-${Date.now().toString(36)}-${guestKeySeq}`;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Evenly spread slots across the stage, left to right, for `count` actors. */
function slotOffsets(count: number): { xs: number[]; scale: number } {
  if (count <= 1) return { xs: [0], scale: 1 };
  if (count === 2) return { xs: [-0.34, 0.34], scale: 1 };
  if (count === 3) return { xs: [-0.6, 0, 0.6], scale: 0.92 };
  return { xs: [-0.84, -0.28, 0.28, 0.84], scale: 0.82 };
}

/**
 * Re-space every actor. The main character keeps the centre-most slot; guests fill the rest in
 * order, alternating right / left so the first guest lands on the main character's right.
 */
export function arrangeCast(cast: StageCast): StageCast {
  const count = cast.guests.length + 1;
  const { xs, scale } = slotOffsets(count);
  const mainSlot = count === 2 ? 0 : Math.floor((count - 1) / 2);
  const rest = xs.map((_, i) => i).filter((i) => i !== mainSlot);
  // Nearest slots first, right side before left.
  rest.sort((a, b) => Math.abs(a - mainSlot) - Math.abs(b - mainSlot) || b - a);
  return {
    main: { ...cast.main, offsetX: xs[mainSlot], offsetY: 0, scale },
    guests: cast.guests.map((g, i) => ({ ...g, offsetX: xs[rest[i]], offsetY: 0, scale })),
  };
}

export function addGuest(cast: StageCast, characterId: CharacterId): StageCast {
  if (cast.guests.length >= MAX_GUESTS) return cast;
  const guest: GuestActor = {
    ...SOLO_LAYOUT,
    key: nextGuestKey(),
    characterId,
    front: false,
  };
  return arrangeCast({ main: cast.main, guests: [...cast.guests, guest] });
}

export function removeGuest(cast: StageCast, key: string): StageCast {
  const guests = cast.guests.filter((g) => g.key !== key);
  if (guests.length === cast.guests.length) return cast;
  if (guests.length === 0) return createSoloCast();
  return arrangeCast({ main: cast.main, guests });
}

/** `key === null` addresses the main character. */
export function patchActor(
  cast: StageCast,
  key: string | null,
  patch: Partial<StageActorLayout> & { front?: boolean }
): StageCast {
  const clean: Partial<StageActorLayout> & { front?: boolean } = { ...patch };
  if (clean.offsetX !== undefined) clean.offsetX = clamp(clean.offsetX, -OFFSET_X_RANGE, OFFSET_X_RANGE);
  if (clean.offsetY !== undefined) clean.offsetY = clamp(clean.offsetY, -OFFSET_Y_RANGE, OFFSET_Y_RANGE);
  if (clean.scale !== undefined) clean.scale = clamp(clean.scale, SCALE_MIN, SCALE_MAX);
  if (key === null) {
    const { front: _front, ...layout } = clean;
    return { ...cast, main: { ...cast.main, ...layout } };
  }
  return { ...cast, guests: cast.guests.map((g) => (g.key === key ? { ...g, ...clean } : g)) };
}

/** Link every actor: one control frame drives the whole cast. */
export function linkAll(cast: StageCast): StageCast {
  return {
    main: { ...cast.main, linked: true },
    guests: cast.guests.map((g) => ({ ...g, linked: true })),
  };
}

/** Link only one actor (`null` = main); everyone else holds their current pose. */
export function linkOnly(cast: StageCast, key: string | null): StageCast {
  return {
    main: { ...cast.main, linked: key === null },
    guests: cast.guests.map((g) => ({ ...g, linked: g.key === key })),
  };
}

export function isEveryoneLinked(cast: StageCast): boolean {
  return cast.main.linked && cast.guests.every((g) => g.linked);
}

/**
 * Write the actor's own view into `out` (no allocation). Offsets are multiplied by the stage zoom
 * so the whole cast zooms and pans as one picture; a scaled actor keeps its bottom edge in place.
 */
export function applyActorView(base: RenderOptions, layout: StageActorLayout, out: RenderOptions): RenderOptions {
  out.showMeshWireframe = base.showMeshWireframe;
  out.showPivots = base.showPivots;
  out.showBounds = base.showBounds;
  out.backgroundStyle = base.backgroundStyle;
  out.zoom = base.zoom * layout.scale;
  out.panX = base.panX + layout.offsetX * base.zoom;
  out.panY = base.panY + (layout.offsetY - (1 - layout.scale)) * base.zoom;
  return out;
}

const NEGATE_ON_MIRROR: readonly ParamId[] = [
  'ParamAngleX',
  'ParamAngleZ',
  'ParamBodyAngleX',
  'ParamBodyAngleZ',
  'ParamEyeBallX',
  'ParamMouthX',
];

const SWAP_ON_MIRROR: ReadonlyArray<readonly [ParamId, ParamId]> = [
  ['ParamEyeLOpen', 'ParamEyeROpen'],
  ['ParamEyeLSmile', 'ParamEyeRSmile'],
  ['ParamBrowLY', 'ParamBrowRY'],
  ['ParamBrowLAngle', 'ParamBrowRAngle'],
  ['ParamBrowLForm', 'ParamBrowRForm'],
  ['ParamArmL', 'ParamArmR'],
];

/** Copy `src` into `out` with left/right motion mirrored. `out` must not alias `src`. */
export function mirrorParams(src: ParamValues, out: ParamValues): ParamValues {
  Object.assign(out, src);
  for (const id of NEGATE_ON_MIRROR) out[id] = -src[id];
  for (const [l, r] of SWAP_ON_MIRROR) {
    out[l] = src[r];
    out[r] = src[l];
  }
  return out;
}

/**
 * In cursor-follow mode every actor should look at the pointer from where it stands. `shift` is
 * the actor's horizontal stage position in clip units; the gains match the cursor mapping in App.
 */
export function applyLookShift(params: ParamValues, shift: number): void {
  if (shift === 0) return;
  const s = clamp(-shift, -1, 1);
  params.ParamAngleX = clamp(params.ParamAngleX + s * 24, -30, 30);
  params.ParamEyeBallX = clamp(params.ParamEyeBallX + s * 0.88, -1, 1);
}

// ---------------------------------------------------------------------------
// Persistence: compact `cast=` URL value (share links, OBS browser sources) + localStorage.
// Format: actors joined by ",", fields joined by "~":  <charId|_>~x~y~scale~flags
// "_" is the main character; flags: l = linked, m = mirror, f = front.
// ---------------------------------------------------------------------------

const CAST_STORAGE_KEY = 'live2d-studio-stage-cast';

function encodeLayout(id: string, a: StageActorLayout, front: boolean): string {
  const flags = `${a.linked ? 'l' : ''}${a.mirror ? 'm' : ''}${front ? 'f' : ''}`;
  return [id, a.offsetX.toFixed(2), a.offsetY.toFixed(2), a.scale.toFixed(2), flags].join('~');
}

export function encodeCast(cast: StageCast): string {
  return [
    encodeLayout('_', cast.main, false),
    ...cast.guests.map((g) => encodeLayout(g.characterId, g, g.front)),
  ].join(',');
}

function decodeLayout(fields: string[]): (StageActorLayout & { front: boolean }) | null {
  const x = Number.parseFloat(fields[1] ?? '');
  const y = Number.parseFloat(fields[2] ?? '');
  const s = Number.parseFloat(fields[3] ?? '');
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(s)) return null;
  const flags = fields[4] ?? '';
  return {
    offsetX: clamp(x, -OFFSET_X_RANGE, OFFSET_X_RANGE),
    offsetY: clamp(y, -OFFSET_Y_RANGE, OFFSET_Y_RANGE),
    scale: clamp(s, SCALE_MIN, SCALE_MAX),
    linked: flags.includes('l'),
    mirror: flags.includes('m'),
    front: flags.includes('f'),
  };
}

/** Returns null for anything malformed, so callers fall back to a solo cast. */
export function decodeCast(raw: string | null | undefined): StageCast | null {
  if (!raw) return null;
  const cast = createSoloCast();
  let sawMain = false;
  for (const chunk of raw.split(',')) {
    const fields = chunk.split('~');
    const layout = decodeLayout(fields);
    if (!layout) return null;
    const { front, ...rest } = layout;
    if (fields[0] === '_') {
      cast.main = rest;
      sawMain = true;
      continue;
    }
    const pack = findCharacterPack(fields[0]);
    // Unknown or disabled pack: skip the actor rather than discarding the whole cast.
    if (!pack || cast.guests.length >= MAX_GUESTS) continue;
    cast.guests.push({ ...rest, key: nextGuestKey(), characterId: pack.id, front });
  }
  if (!sawMain) return null;
  if (cast.guests.length === 0) return createSoloCast();
  // A cast where nobody listens to the controls is a dead stage; recover by linking everyone.
  if (!cast.main.linked && cast.guests.every((g) => !g.linked)) return linkAll(cast);
  return cast;
}

export function loadStoredCast(): StageCast | null {
  try {
    return decodeCast(window.localStorage.getItem(CAST_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function storeCast(cast: StageCast): void {
  try {
    if (cast.guests.length === 0) window.localStorage.removeItem(CAST_STORAGE_KEY);
    else window.localStorage.setItem(CAST_STORAGE_KEY, encodeCast(cast));
  } catch {
    // ignore storage errors
  }
}
