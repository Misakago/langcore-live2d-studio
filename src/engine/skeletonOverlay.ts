import type { Live2DPartMeta, RenderOptions, RigManifest } from '../types/live2d';
import { isPartDrawnInMainPass } from './bangsPassPlan.ts';
import { sampleGridInto, type GripGridMesh } from './gripBinding.ts';

type Point = readonly [number, number];
type Group = 'spine' | 'limb' | 'hair' | 'head' | 'cloth';
interface Bone {
  from: Point;
  to: Point;
  group: Group;
  parent?: Point;
  grip?: boolean;
}

const colors = {
  spine: '#38e0ff',
  limb: '#5bf5b1',
  hair: '#bc9cff',
  head: '#ffce63',
  cloth: '#ff89b6',
};

interface Part {
  meta: Live2DPartMeta;
  grid: GripGridMesh;
  liveOpacity: number;
}

/**
 * Studio rigs drive meshes directly. Show the actual body/neck/head chain and
 * sample each moving branch on its final mesh, including any grip correction.
 * For parts without an authored endpoint, estimate one opposite the pivot.
 */
export function skeletonBones<T extends Part>(
  body: Point, neck: Point, head: Point, parts: readonly T[],
  groupOf: (part: T) => Exclude<Group, 'spine'> | 'face' | 'skirt' | null
): Bone[] {
  const bones: Bone[] = [
    { from: body, to: neck, group: 'spine' },
    { from: neck, to: head, group: 'spine' },
  ];
  const out = new Float32Array(2);
  function sample(grid: GripGridMesh, x: number, y: number): Point {
    sampleGridInto(grid, x, y, out);
    return [out[0], out[1]];
  }
  for (const part of parts) {
    const { meta, grid } = part;
    if (!isPartDrawnInMainPass(meta.visible, part.liveOpacity)) continue;
    const group = groupOf(part);
    if (!group) continue;
    const { x, y, w, h } = grid;
    if (group === 'face') {
      bones.push({ from: head, to: sample(grid, x + w / 2, y + h * 0.16), group: 'spine' });
      continue;
    }
    const [px, py] = meta.pivot;
    const from = sample(grid, px, py);
    if (group === 'skirt') {
      // Two sides of the same cloth field can move in opposite directions.
      for (const u of [0.18, 0.82]) {
        bones.push({ from, to: sample(grid, x + w * u, y + h * 0.84), group: 'cloth' });
      }
      continue;
    }
    let to: Point;
    if (meta.grip) {
      to = sample(grid, ...meta.grip.at);
    } else {
      const dx = x + w / 2 - px;
      const dy = y + h / 2 - py;
      // Keep the tip inside the mesh even for off-centre and external pivots.
      const span = Math.max(Math.abs(dx / w), Math.abs(dy / h));
      if (span < 0.08) {
        // A central pivot has no preferred direction. Show the longer axis.
        to = sample(grid, x + w * (w > h ? 0.86 : 0.5), y + h * (w > h ? 0.5 : 0.86));
      } else {
        const reach = Math.min(1, 0.38 / span);
        to = sample(grid, x + w / 2 + dx * reach, y + h / 2 + dy * reach);
      }
    }
    const parent = group === 'hair' || group === 'head' ? head : group === 'limb' ? neck : body;
    bones.push({ from, to, parent, group, grip: !!meta.grip });
  }
  return bones;
}

export function drawSkeletonOverlay(
  canvas: HTMLCanvasElement, width: number, height: number, dpr: number,
  rig: Pick<RigManifest, 'canvasWidth' | 'canvasHeight'>,
  view: Pick<RenderOptions, 'zoom' | 'panX' | 'panY'>,
  bones: readonly Bone[]
): void {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.resetTransform();
  ctx.clearRect(0, 0, width, height);

  // Same aspect fit and clip-space pan as VERT_SRC. Keep strokes in CSS pixels.
  const scale = Math.min(width / rig.canvasWidth, height / rig.canvasHeight) * view.zoom;
  const unit = dpr / scale;
  ctx.setTransform(scale, 0, 0, scale,
    (width * (1 + view.panX) - rig.canvasWidth * scale) / 2,
    (height * (1 - view.panY) - rig.canvasHeight * scale) / 2);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const { from, parent } of bones) {
    if (!parent) continue;
    ctx.moveTo(...parent);
    ctx.lineTo(...from);
  }
  ctx.setLineDash([3 * unit, 3 * unit]);
  ctx.strokeStyle = '#17203388';
  ctx.lineWidth = 2 * unit;
  ctx.stroke();
  ctx.strokeStyle = '#ffffffcc';
  ctx.lineWidth = unit;
  ctx.stroke();
  ctx.setLineDash([]);

  for (const { from: [x, y], to: [tx, ty], group } of bones) {
    const dx = tx - x;
    const dy = ty - y;
    const length = Math.hypot(dx, dy);
    if (length < 5 * unit) continue;
    const k = Math.min(8 * unit, Math.max(3 * unit, length * 0.14)) / length;
    const mx = x + dx * 0.22;
    const my = y + dy * 0.22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(mx - dy * k, my + dx * k);
    ctx.lineTo(tx, ty);
    ctx.lineTo(mx + dy * k, my - dx * k);
    ctx.closePath();
    ctx.fillStyle = colors[group] + '55';
    ctx.fill();
    ctx.strokeStyle = '#0f172acc';
    ctx.lineWidth = 3.5 * unit;
    ctx.stroke();
    ctx.strokeStyle = colors[group];
    ctx.lineWidth = 1.7 * unit;
    ctx.stroke();
  }

  ctx.lineWidth = 1.7 * unit;
  for (const { from, to, group, grip } of bones) {
    ctx.beginPath();
    ctx.arc(...from, 3.6 * unit, 0, 2 * Math.PI);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = colors[group];
    ctx.stroke();
    if (grip) {
      ctx.beginPath();
      ctx.arc(...to, 5 * unit, 0, 2 * Math.PI);
      ctx.strokeStyle = '#ff477e';
      ctx.stroke();
    }
  }
}
