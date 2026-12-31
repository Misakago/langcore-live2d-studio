import type { Live2DWebGLRenderer } from 'banana-live2d-player';
import type { ExpressionPreset, ParamValues, RenderOptions, RigManifest } from '../types/live2d.ts';
import { buildExpressionPreviewParams } from './liveStudioExpressions.ts';

function resolveCoord(pair: readonly [number, number] | undefined, canvasW: number, canvasH: number, schema?: number): [number, number] | null {
  if (!pair || pair.length < 2) return null;
  const [x, y] = pair;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (schema === 2 || x > 1.5 || y > 1.5) return [x, y];
  return [x * canvasW, y * canvasH];
}

/**
 * Synchronously captures face-framed circular thumbnails for every expression preset
 * using the active WebGL2 renderer, then immediately restores the live stage frame
 * before the browser composites (zero extra WebGL contexts, zero flicker).
 */
export function captureExpressionThumbnails(options: {
  renderer: Live2DWebGLRenderer;
  webglCanvas: HTMLCanvasElement;
  manifest: RigManifest;
  presets: readonly ExpressionPreset[];
  restoreParams: ParamValues;
  restoreRenderOptions: RenderOptions;
  thumbSize?: number;
}): Record<string, string> {
  const {
    renderer,
    webglCanvas,
    manifest,
    presets,
    restoreParams,
    restoreRenderOptions,
    thumbSize = 160,
  } = options;

  if (typeof document === 'undefined' || webglCanvas.width < 16 || webglCanvas.height < 16) {
    return {};
  }

  const cw = manifest.canvasWidth || 1000;
  const ch = manifest.canvasHeight || 1333;
  const eyeL = resolveCoord(manifest.eyeLCenter, cw, ch, manifest.schema);
  const eyeR = resolveCoord(manifest.eyeRCenter, cw, ch, manifest.schema);
  const mouth = resolveCoord(manifest.mouthCenter, cw, ch, manifest.schema);

  // Compute face center in normalized rig coordinates (0..1)
  const faceCx =
    eyeL && eyeR ? (eyeL[0] + eyeR[0]) * 0.5 / cw : 0.5;
  const eyeY =
    eyeL && eyeR ? (eyeL[1] + eyeR[1]) * 0.5 / ch : 0.26;
  const mouthY = mouth ? mouth[1] / ch : eyeY + 0.05;
  const faceCy = eyeY * 0.7 + mouthY * 0.3;

  const srcW = webglCanvas.width;
  const srcH = webglCanvas.height;
  const aspectCanvas = srcW / srcH;
  const aspectRig = cw / ch;
  const sxFit = aspectCanvas >= aspectRig ? aspectRig / aspectCanvas : 1;
  const syFit = aspectCanvas >= aspectRig ? 1 : aspectCanvas / aspectRig;

  const cropSide = Math.min(srcW, srcH) * 0.58;
  const sx = (srcW - cropSide) * 0.5;
  const sy = (srcH - cropSide) * 0.5;

  // Frame the face close-up inside the centered square crop so eyes/mouth read vividly
  const eyeSpanNorm =
    eyeL && eyeR ? Math.hypot(eyeL[0] - eyeR[0], eyeL[1] - eyeR[1]) / ch : 0.065;
  const desiredZoom = (cropSide * 0.78) / Math.max(1, eyeSpanNorm * 2.85 * syFit * srcH);
  const targetZoom = Math.max(2.3, Math.min(5.5, desiredZoom));

  // In banana-live2d-player:
  //   clipX = (ex/cw * 2 - 1) * sxFit * zoom + panX
  //   clipY = -(ey/ch * 2 - 1) * syFit * zoom + panY
  // Solve for clipX = 0, clipY = 0 at (faceCx, faceCy) with a slight upward headroom offset.
  const panX = (1 - 2 * faceCx) * sxFit * targetZoom;
  const panY = (2 * (faceCy - 0.008) - 1) * syFit * targetZoom;

  const previewOpts: RenderOptions = {
    ...restoreRenderOptions,
    showMeshWireframe: false,
    backgroundStyle: 'transparent',
    zoom: targetZoom,
    panX,
    panY,
  };

  const outCanvas = document.createElement('canvas');
  outCanvas.width = thumbSize;
  outCanvas.height = thumbSize;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return {};

  const results: Record<string, string> = {};
  try {
    for (const preset of presets) {
      const params = buildExpressionPreviewParams(preset);
      renderer.render(params, previewOpts);
      ctx.clearRect(0, 0, thumbSize, thumbSize);
      // Soft neutral portrait backdrop so pale/silver hair reads crisply inside the card
      const grad = ctx.createRadialGradient(
        thumbSize * 0.5,
        thumbSize * 0.42,
        thumbSize * 0.08,
        thumbSize * 0.5,
        thumbSize * 0.5,
        thumbSize * 0.65
      );
      grad.addColorStop(0, '#f8fafc');
      grad.addColorStop(1, '#e8eef7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, thumbSize, thumbSize);
      ctx.drawImage(webglCanvas, sx, sy, cropSide, cropSide, 0, 0, thumbSize, thumbSize);
      results[preset.id] = outCanvas.toDataURL('image/webp', 0.86);
    }
  } finally {
    // Always restore live canvas immediately before next paint
    renderer.render(restoreParams, restoreRenderOptions);
  }
  return results;
}
