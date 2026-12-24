export type RafScheduleFn = (cb: () => void) => number;
export type RafCancelFn = (id: number) => void;

export interface SliderRafCoalescer<T> {
  /** Submit a new slider value; emits immediately on leading edge, then at most once per animation frame. */
  push(value: T): void;
  /** Synchronously deliver any pending coalesced value (e.g. on pointerup/blur) and cancel the queued frame. */
  flush(): void;
  /** Cancel any queued frame without delivering pending values (e.g. on unmount). */
  cancel(): void;
}

const defaultScheduleRaf: RafScheduleFn = (cb) =>
  typeof globalThis.requestAnimationFrame === 'function'
    ? globalThis.requestAnimationFrame(() => cb())
    : (globalThis.setTimeout(cb, 16) as unknown as number);

const defaultCancelRaf: RafCancelFn = (id) => {
  if (typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(id);
  } else {
    globalThis.clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
  }
};

/**
 * Coalesces high-frequency range slider input events (125Hz–1000Hz pointer streams)
 * to at most one update per display frame while keeping leading-edge input latency at 0ms
 * and flushing the final value synchronously on release.
 */
export function createSliderRafCoalescer<T>(
  emit: (value: T) => void,
  scheduleRaf: RafScheduleFn = defaultScheduleRaf,
  cancelRaf: RafCancelFn = defaultCancelRaf
): SliderRafCoalescer<T> {
  let rafId: number | null = null;
  let inFrame = false;
  let hasPending = false;
  let pendingValue: T | undefined;

  const onFrame = () => {
    rafId = null;
    if (!hasPending) {
      inFrame = false;
      return;
    }
    const next = pendingValue as T;
    hasPending = false;
    pendingValue = undefined;
    inFrame = true;
    rafId = scheduleRaf(onFrame);
    emit(next);
  };

  return {
    push(value: T): void {
      if (!inFrame) {
        inFrame = true;
        hasPending = false;
        pendingValue = undefined;
        rafId = scheduleRaf(onFrame);
        emit(value);
        return;
      }
      pendingValue = value;
      hasPending = true;
    },

    flush(): void {
      if (rafId !== null) {
        cancelRaf(rafId);
        rafId = null;
      }
      inFrame = false;
      if (!hasPending) return;
      const next = pendingValue as T;
      hasPending = false;
      pendingValue = undefined;
      emit(next);
    },

    cancel(): void {
      if (rafId !== null) {
        cancelRaf(rafId);
        rafId = null;
      }
      inFrame = false;
      hasPending = false;
      pendingValue = undefined;
    },
  };
}

export interface SliderFillTransform {
  startPct: number;
  spanRatio: number;
  transform: string;
}

/**
 * Computes a GPU-composited `translate3d + scaleX` transform for a full-width
 * slider fill bar (`left: 0; right: 0; transform-origin: left center`), avoiding
 * per-frame CSS `left`/`width` layout reflow inside blurred inspector panels.
 */
export function computeSliderFillTransform(
  pct: number,
  hasZeroCenter: boolean,
  zeroPct: number
): SliderFillTransform {
  const clampedPct = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
  const clampedZero = Math.max(0, Math.min(100, Number.isFinite(zeroPct) ? zeroPct : 0));
  const startPct = hasZeroCenter ? Math.min(clampedZero, clampedPct) : 0;
  const spanPct = hasZeroCenter ? Math.abs(clampedPct - clampedZero) : clampedPct;
  const spanRatio = spanPct / 100;
  return {
    startPct,
    spanRatio,
    transform: `translate3d(${startPct}%, 0, 0) scaleX(${spanRatio})`,
  };
}
