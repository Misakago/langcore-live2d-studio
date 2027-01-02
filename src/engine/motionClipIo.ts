import { PARAM_DEFINITIONS, type ParamId } from '../types/live2d.ts';
import { PACKAGE_LIMITS } from '../packages/packageProtocol.ts';
import { sanitizeLive2DParamPatch } from '../plugins/declarativePlugins.ts';
import { getKeyframesDurationSec } from './agentTimeline.ts';
import type { AgentEase, AgentKeyframe } from '../types/agentDriver.ts';

export const MOTION_CLIP_VERSION = 1;
export const MAX_MOTION_CLIP_BYTES = 256 * 1024;
export const MOTION_CLIP_SAMPLE_HZ = 20;
export const MAX_RECORDED_MOTION_DURATION_SEC = 30;
export const MIN_MOTION_DURATION_SEC = 0.2;
export const MAX_MOTION_KEYFRAMES = PACKAGE_LIMITS.maxMotionKeyframes;
export const MAX_SESSION_MOTION_CLIPS = 32;
const MAX_CLIP_DURATION_SEC = PACKAGE_LIMITS.maxMotionDurationSec;
const MAX_LABEL_LENGTH = 48;

const VALID_EASES = new Set<AgentEase>(['linear', 'easeIn', 'easeOut', 'easeInOut']);

const PARAM_RANGE = new Map<ParamId, number>(
  PARAM_DEFINITIONS.map((def) => [def.id, Math.max(1e-6, def.max - def.min)])
);

type ParamPatch = Partial<Record<ParamId, number>>;

export interface MotionClipData {
  label: string;
  durationSec: number;
  keyframes: AgentKeyframe[];
}

export interface LocalMotionClip extends MotionClipData {
  id: string;
  loop: boolean;
}

export function motionClipPlaybackKey(id: string): string {
  return `local-motion:${id}`;
}

export interface MotionRecording {
  samples: { t: number; params: ParamPatch }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function roundParams(params: ParamPatch): ParamPatch {
  const out: ParamPatch = {};
  for (const [k, v] of Object.entries(params)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k as ParamId] = round3(v);
    }
  }
  return out;
}

function sameParams(a: ParamPatch, b: ParamPatch): boolean {
  const keysA = Object.keys(a) as ParamId[];
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every((k) => a[k] === b[k]);
}

function cleanLabel(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
  return cleaned || fallback;
}

export function createMotionRecording(): MotionRecording {
  return { samples: [] };
}

export function appendMotionSample(
  rec: MotionRecording,
  tSec: number,
  rawParams: unknown,
  intervalSec = 1 / MOTION_CLIP_SAMPLE_HZ
): void {
  if (!Number.isFinite(tSec) || tSec < 0 || rec.samples.length >= 4000) return;
  const t = round3(Math.min(tSec, MAX_RECORDED_MOTION_DURATION_SEC));
  const last = rec.samples[rec.samples.length - 1];
  if (last && t <= last.t + 1e-6) return;
  if (last && t - last.t < intervalSec - 1e-6) return;
  const params = sanitizeLive2DParamPatch(rawParams);
  if (Object.keys(params).length === 0) return;
  rec.samples.push({ t: rec.samples.length === 0 ? 0 : t, params });
}

function chordError(prev: ParamPatch, cur: ParamPatch, next: ParamPatch, dtSpan: number, dtPrev: number): number {
  const alpha = dtSpan > 1e-6 ? dtPrev / dtSpan : 0;
  let worst = 0;
  const keys = new Set([...Object.keys(prev), ...Object.keys(cur), ...Object.keys(next)]);
  for (const key of keys) {
    const a = prev[key as ParamId];
    const b = next[key as ParamId];
    const c = cur[key as ParamId];
    if (typeof a !== 'number' || typeof b !== 'number' || typeof c !== 'number') return Infinity;
    const range = PARAM_RANGE.get(key as ParamId) ?? 10;
    const interp = a + (b - a) * alpha;
    worst = Math.max(worst, Math.abs(c - interp) / range);
  }
  return worst;
}

export function decimateMotionSamples<T extends { t: number; params: ParamPatch }>(
  samples: readonly T[],
  maxKeyframes = MAX_MOTION_KEYFRAMES
): T[] {
  const pts = samples.map((s) => ({ ...s })) as T[];
  if (pts.length <= maxKeyframes || pts.length <= 2) return pts;

  const errors: number[] = new Array(pts.length).fill(0);
  const computeAt = (i: number): number => {
    if (i <= 0 || i >= pts.length - 1) return Infinity;
    const span = pts[i + 1].t - pts[i - 1].t;
    return chordError(pts[i - 1].params, pts[i].params, pts[i + 1].params, span, pts[i].t - pts[i - 1].t);
  };
  for (let i = 1; i < pts.length - 1; i++) errors[i] = computeAt(i);

  const alive = pts.map(() => true);
  let remaining = pts.length;
  while (remaining > maxKeyframes) {
    let bestIdx = -1;
    let bestErr = Infinity;
    for (let i = 1; i < pts.length - 1; i++) {
      if (alive[i] && (bestIdx < 0 || errors[i] < bestErr)) {
        bestErr = errors[i];
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    alive[bestIdx] = false;
    remaining--;
    let prevIdx = bestIdx - 1;
    while (prevIdx > 0 && !alive[prevIdx]) prevIdx--;
    let nextIdx = bestIdx + 1;
    while (nextIdx < pts.length - 1 && !alive[nextIdx]) nextIdx++;
    for (const j of [prevIdx, nextIdx]) {
      if (j > 0 && j < pts.length - 1 && alive[j]) {
        let l = j - 1;
        while (l >= 0 && !alive[l]) l--;
        let r = j + 1;
        while (r < pts.length && !alive[r]) r++;
        errors[j] = chordError(pts[l].params, pts[j].params, pts[r].params, pts[r].t - pts[l].t, pts[j].t - pts[l].t);
      }
    }
  }
  return pts.filter((_, i) => alive[i]);
}

export function buildMotionClipData(
  rec: MotionRecording,
  endParams?: unknown,
  explicitEndSec?: number
): MotionClipData | null {
  if (rec.samples.length === 0) return null;
  const samples = rec.samples.map((s) => ({ t: s.t, params: s.params }));
  const lastSampleT = samples[samples.length - 1].t;
  const lastT = explicitEndSec !== undefined && Number.isFinite(explicitEndSec)
    ? Math.max(lastSampleT, explicitEndSec)
    : lastSampleT;
  const durationSec = round3(Math.min(
    MAX_RECORDED_MOTION_DURATION_SEC,
    Math.max(MIN_MOTION_DURATION_SEC, lastT)
  ));
  const finalParams = endParams !== undefined ? sanitizeLive2DParamPatch(endParams) : null;
  const finalSample = {
    t: durationSec,
    params: finalParams && Object.keys(finalParams).length > 0 ? finalParams : samples[samples.length - 1].params,
  };
  if (Math.abs(samples[samples.length - 1].t - durationSec) < 1e-6) {
    samples[samples.length - 1] = finalSample;
  } else {
    samples.push(finalSample);
  }

  const picked = decimateMotionSamples(samples, MAX_MOTION_KEYFRAMES).map((s) => ({
    t: round3(s.t),
    params: roundParams(s.params),
  }));
  const keyframes: AgentKeyframe[] = [];
  for (let i = 0; i < picked.length; i++) {
    const prev = picked[i - 1];
    const cur = picked[i];
    const next = picked[i + 1];
    if (prev && next && sameParams(prev.params, cur.params) && sameParams(cur.params, next.params)) continue;
    keyframes.push({ t: cur.t, ease: 'linear', params: cur.params });
  }
  if (keyframes.length === 1 || (keyframes.length >= 2 && keyframes[0].t === keyframes[keyframes.length - 1].t)) {
    keyframes.length = 0;
    const params = roundParams(samples[0].params);
    keyframes.push(
      { t: 0, ease: 'linear', params },
      { t: durationSec, ease: 'linear', params }
    );
  } else if (keyframes.length < 2) {
    return null;
  }
  return {
    label: '',
    durationSec: Math.max(durationSec, getKeyframesDurationSec(keyframes)),
    keyframes,
  };
}

export function serializeMotionClip(clip: MotionClipData): string {
  const label = cleanLabel(clip.label, 'Motion') || 'Motion';
  return JSON.stringify({
    version: MOTION_CLIP_VERSION,
    label,
    durationSec: clip.durationSec,
    keyframes: clip.keyframes,
  });
}

export function parseMotionClip(text: string): MotionClipData {
  if (typeof text !== 'string' || text.length > MAX_MOTION_CLIP_BYTES) {
    throw new Error('Oversized motion clip');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('Invalid motion clip JSON');
  }
  if (!isRecord(raw) || raw.version !== MOTION_CLIP_VERSION) {
    throw new Error('Unsupported motion clip version');
  }
  const label = cleanLabel(raw.label);
  if (!label) throw new Error('Missing motion clip label');
  const rawDuration = typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec)
    ? raw.durationSec
    : 0;
  const durationSec = Math.min(
    MAX_CLIP_DURATION_SEC,
    Math.max(MIN_MOTION_DURATION_SEC, rawDuration)
  );
  if (!Array.isArray(raw.keyframes)) throw new Error('Missing keyframes');

  const parsed: AgentKeyframe[] = [];
  for (const entry of raw.keyframes.slice(0, MAX_MOTION_KEYFRAMES * 4)) {
    if (!isRecord(entry)) continue;
    const t = entry.t;
    if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > durationSec + 1e-6) continue;
    const params = sanitizeLive2DParamPatch(entry.params);
    if (Object.keys(params).length === 0) continue;
    const ease: AgentEase =
      typeof entry.ease === 'string' && VALID_EASES.has(entry.ease as AgentEase)
        ? (entry.ease as AgentEase)
        : 'linear';
    parsed.push({ t: round3(Math.min(t, durationSec)), ease, params });
  }
  parsed.sort((a, b) => a.t - b.t);
  const deduped: AgentKeyframe[] = [];
  for (const kf of parsed) {
    if (deduped.length > 0 && deduped[deduped.length - 1].t === kf.t) {
      deduped[deduped.length - 1] = kf;
    } else {
      deduped.push(kf);
    }
  }
  if (deduped.length < 2) throw new Error('Motion clip needs at least two distinct keyframes');

  const limited = decimateMotionSamples(deduped, MAX_MOTION_KEYFRAMES);
  return {
    label,
    durationSec: Math.max(durationSec, getKeyframesDurationSec(limited)),
    keyframes: limited.map((kf) => ({ t: round3(kf.t), ease: kf.ease ?? 'linear', params: roundParams(kf.params) })),
  };
}
