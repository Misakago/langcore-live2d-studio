export interface SnapshotContext2DLike {
  fillStyle: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(image: unknown, dx: number, dy: number, dw?: number, dh?: number): void;
}

export interface SnapshotCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): SnapshotContext2DLike | null;
  toDataURL(type?: string): string;
}

export interface SnapshotImageLike {
  width: number;
  height: number;
  crossOrigin: string | null;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  src: string;
}

export interface StageSnapshotGuestLayer {
  front: boolean;
  canvas: { width: number; height: number } | null;
}

export interface ComposeStageSnapshotOptions {
  mainCanvas: { width: number; height: number };
  guests: readonly StageSnapshotGuestLayer[];
  solid?: string;
  backdropUrl?: string | null;
  onComplete: (dataUrl: string) => void;
  onError: () => void;
  createCanvas?: () => SnapshotCanvasLike;
  createImage?: () => SnapshotImageLike;
}

const defaultCreateCanvas = (): SnapshotCanvasLike =>
  document.createElement('canvas') as unknown as SnapshotCanvasLike;

const defaultCreateImage = (): SnapshotImageLike =>
  new Image() as unknown as SnapshotImageLike;

/**
 * Freeze all stage actor layers (back guests -> main actor -> front guests) onto
 * an offscreen canvas immediately so later character switches cannot alter an
 * in-flight snapshot while an asynchronous backdrop image is still loading.
 */
export function freezeStageActors(
  mainCanvas: { width: number; height: number },
  guests: readonly StageSnapshotGuestLayer[],
  createCanvas: () => SnapshotCanvasLike = defaultCreateCanvas
): SnapshotCanvasLike | null {
  if (mainCanvas.width <= 0 || mainCanvas.height <= 0) return null;
  const actors = createCanvas();
  actors.width = mainCanvas.width;
  actors.height = mainCanvas.height;
  const ctx = actors.getContext('2d');
  if (!ctx) return null;

  const drawGuests = (front: boolean) => {
    for (const guest of guests) {
      if (guest.front !== front) continue;
      const el = guest.canvas;
      if (el && el.width > 0 && el.height > 0) {
        ctx.drawImage(el, 0, 0, actors.width, actors.height);
      }
    }
  };

  drawGuests(false);
  ctx.drawImage(mainCanvas, 0, 0);
  drawGuests(true);
  return actors;
}

/**
 * Compose a stage snapshot from synchronously frozen actor pixels plus optional
 * solid/image backdrop, invoking `onComplete` with the resulting PNG data URL.
 */
export function composeStageSnapshot(options: ComposeStageSnapshotOptions): void {
  const {
    mainCanvas,
    guests,
    solid,
    backdropUrl,
    onComplete,
    onError,
    createCanvas = defaultCreateCanvas,
    createImage = defaultCreateImage,
  } = options;

  // Every actor canvas covers the whole stage at the same pixel size, so they stack 1:1.
  // Freeze actor pixels synchronously before awaiting any async backdrop image.
  const frozenActors = freezeStageActors(mainCanvas, guests, createCanvas);
  if (!frozenActors) {
    onError();
    return;
  }

  const compose = (backdrop: { width: number; height: number } | null) => {
    const out = createCanvas();
    out.width = frozenActors.width;
    out.height = frozenActors.height;
    const ctx = out.getContext('2d');
    if (!ctx) {
      onError();
      return;
    }
    if (solid) {
      ctx.fillStyle = solid;
      ctx.fillRect(0, 0, out.width, out.height);
    }
    if (backdrop && backdrop.width > 0 && backdrop.height > 0) {
      const scale = Math.max(out.width / backdrop.width, out.height / backdrop.height);
      const w = backdrop.width * scale;
      const h = backdrop.height * scale;
      ctx.drawImage(backdrop, (out.width - w) / 2, (out.height - h) / 2, w, h);
    }
    ctx.drawImage(frozenActors, 0, 0);
    try {
      onComplete(out.toDataURL('image/png'));
    } catch {
      onError();
    }
  };

  if (!backdropUrl) {
    compose(null);
    return;
  }

  const backdrop = createImage();
  backdrop.crossOrigin = 'anonymous';
  backdrop.onload = () => compose(backdrop);
  backdrop.onerror = () => onError();
  backdrop.src = backdropUrl;
}
