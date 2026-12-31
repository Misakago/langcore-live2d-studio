export type ScenicBackdropId =
  | 'sunlit-town'
  | 'cozy-cafe'
  | 'sunset-lane'
  | 'twilight-city'
  | 'transparent';

export interface ScenicBackdropSpec {
  readonly id: ScenicBackdropId;
  readonly fallbackCss: string;
  readonly thumbFallbackCss: string;
  readonly tone: 'light' | 'dark' | 'transparent';
}

export const SCENIC_BACKDROPS: readonly ScenicBackdropSpec[] = [
  {
    id: 'sunlit-town',
    tone: 'light',
    fallbackCss:
      'radial-gradient(circle at 24% 18%, rgba(255,255,255,0.92) 0%, rgba(164,210,248,0.82) 34%, rgba(126,184,236,0.9) 62%, rgba(226,204,182,0.95) 100%)',
    thumbFallbackCss:
      'linear-gradient(155deg, #74b8f2 0%, #c6e5ff 42%, #e9dac8 72%, #8fb17a 100%)',
  },
  {
    id: 'cozy-cafe',
    tone: 'light',
    fallbackCss:
      'radial-gradient(circle at 72% 24%, rgba(255,238,196,0.95) 0%, rgba(214,174,132,0.92) 45%, rgba(132,96,70,0.96) 100%)',
    thumbFallbackCss:
      'linear-gradient(155deg, #f3deb8 0%, #cfa476 48%, #7b553b 100%)',
  },
  {
    id: 'sunset-lane',
    tone: 'dark',
    fallbackCss:
      'radial-gradient(circle at 52% 28%, rgba(255,212,158,0.95) 0%, rgba(235,134,116,0.9) 42%, rgba(112,72,96,0.95) 78%, rgba(56,39,58,1) 100%)',
    thumbFallbackCss:
      'linear-gradient(160deg, #ffce96 0%, #e47d6e 48%, #583752 100%)',
  },
  {
    id: 'twilight-city',
    tone: 'dark',
    fallbackCss:
      'radial-gradient(circle at 65% 22%, rgba(86,124,198,0.85) 0%, rgba(36,52,102,0.94) 48%, rgba(18,24,48,1) 100%)',
    thumbFallbackCss:
      'linear-gradient(160deg, #3c5da8 0%, #1d2b5b 52%, #0e142a 100%)',
  },
  {
    id: 'transparent',
    tone: 'transparent',
    fallbackCss: '',
    thumbFallbackCss: '',
  },
] as const;

const renderedBackdropCache = new Map<ScenicBackdropId, string>();

function paintBokehCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createRadialGradient(x, y, r * 0.08, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(0.7, color);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintSunlitTown(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  // Bright European anime daylight sky
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#5ea8eb');
  sky.addColorStop(0.45, '#9ed0fa');
  sky.addColorStop(0.82, '#dff0ff');
  sky.addColorStop(1, '#f4ede4');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit cumulus clouds
  ctx.save();
  ctx.filter = 'blur(18px)';
  const clouds: Array<[number, number, number, number]> = [
    [0.18, 0.16, 0.22, 0.1],
    [0.34, 0.14, 0.2, 0.11],
    [0.52, 0.18, 0.24, 0.1],
    [0.74, 0.12, 0.18, 0.08],
    [0.24, 0.28, 0.26, 0.09],
  ];
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  for (const [cx, cy, rx, ry] of clouds) {
    ctx.beginPath();
    ctx.ellipse(cx * w, cy * h, rx * w, ry * h, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant soft blue-teal hills
  const hill = ctx.createLinearGradient(0, h * 0.28, 0, h * 0.64);
  hill.addColorStop(0, '#6a94bc');
  hill.addColorStop(1, '#8db2c8');
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.42);
  ctx.quadraticCurveTo(w * 0.22, h * 0.29, w * 0.46, h * 0.45);
  ctx.quadraticCurveTo(w * 0.68, h * 0.52, w, h * 0.48);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Warm stone / cream street perspective floor
  const road = ctx.createLinearGradient(0, h * 0.58, 0, h);
  road.addColorStop(0, '#d8d0cb');
  road.addColorStop(0.55, '#e8dfd8');
  road.addColorStop(1, '#c9c2c6');
  ctx.fillStyle = road;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);

  // Right-side terracotta roof & cream villa walls (shallow DOF)
  ctx.fillStyle = '#c5876b';
  ctx.beginPath();
  ctx.moveTo(w * 0.62, h * 0.14);
  ctx.lineTo(w * 1.02, h * 0.02);
  ctx.lineTo(w * 1.02, h * 0.24);
  ctx.lineTo(w * 0.66, h * 0.34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#ebd7c3';
  ctx.fillRect(w * 0.68, h * 0.22, w * 0.34, h * 0.58);
  ctx.fillStyle = '#c9a68b';
  ctx.fillRect(w * 0.72, h * 0.36, w * 0.11, h * 0.18);
  ctx.fillStyle = '#796256';
  ctx.fillRect(w * 0.86, h * 0.42, w * 0.1, h * 0.24);

  // Left-side soft blue-grey tram / town wall silhouette
  ctx.fillStyle = '#9aa8b4';
  ctx.fillRect(0, h * 0.48, w * 0.22, h * 0.34);
  ctx.fillStyle = '#5f736d';
  ctx.fillRect(0, h * 0.6, w * 0.18, h * 0.18);

  // Lush sunlit green ivy & bushes on right wall
  const greens: Array<[number, number, number, string]> = [
    [0.86, 0.26, 0.14, '#5a8e4e'],
    [0.95, 0.36, 0.16, '#487941'],
    [0.78, 0.33, 0.1, '#79ac5e'],
    [0.12, 0.48, 0.11, '#68935c'],
    [0.92, 0.54, 0.12, '#5a864d'],
  ];
  for (const [gx, gy, gr, col] of greens) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(gx * w, gy * h, gr * w, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Soft sunlit depth-of-field bokeh & atmospheric air veil
  const veil = ctx.createRadialGradient(w * 0.48, h * 0.42, w * 0.08, w * 0.48, h * 0.48, w * 0.68);
  veil.addColorStop(0, 'rgba(255, 255, 255, 0.38)');
  veil.addColorStop(1, 'rgba(255, 250, 244, 0.08)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);

  paintBokehCircle(ctx, w * 0.18, h * 0.22, w * 0.08, '#ffffff', 0.34);
  paintBokehCircle(ctx, w * 0.82, h * 0.18, w * 0.06, '#fff8dc', 0.32);
  paintBokehCircle(ctx, w * 0.74, h * 0.68, w * 0.09, '#fff4de', 0.22);
}

function paintCozyCafe(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#5a3d2b');
  bg.addColorStop(0.45, '#8c6143');
  bg.addColorStop(1, '#3d281c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.filter = 'blur(20px)';
  // Bright sunlit cafe window on right
  const win = ctx.createLinearGradient(w * 0.56, 0, w * 0.96, h * 0.72);
  win.addColorStop(0, '#fff7e0');
  win.addColorStop(0.6, '#f6d5a4');
  win.addColorStop(1, '#d39f6e');
  ctx.fillStyle = win;
  ctx.fillRect(w * 0.58, h * 0.06, w * 0.36, h * 0.56);

  // Warm wooden shelves & counter silhouettes
  ctx.fillStyle = '#472c1e';
  ctx.fillRect(0, h * 0.22, w * 0.5, h * 0.05);
  ctx.fillRect(0, h * 0.44, w * 0.48, h * 0.05);
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  // Soft sunlit beam across room
  ctx.fillStyle = 'rgba(255, 240, 200, 0.26)';
  ctx.beginPath();
  ctx.moveTo(w * 0.62, h * 0.08);
  ctx.lineTo(w * 0.96, h * 0.14);
  ctx.lineTo(w * 0.44, h);
  ctx.lineTo(w * 0.08, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Warm pendant bulb bokeh
  paintBokehCircle(ctx, w * 0.24, h * 0.18, w * 0.075, '#ffe7a8', 0.65);
  paintBokehCircle(ctx, w * 0.46, h * 0.14, w * 0.055, '#ffd98e', 0.55);
  paintBokehCircle(ctx, w * 0.78, h * 0.26, w * 0.11, '#fff5d8', 0.48);
  paintBokehCircle(ctx, w * 0.15, h * 0.58, w * 0.09, '#f2b872', 0.26);
  paintBokehCircle(ctx, w * 0.86, h * 0.76, w * 0.08, '#ffda9e', 0.24);
}

function paintSunsetLane(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.75);
  sky.addColorStop(0, '#4f3a65');
  sky.addColorStop(0.32, '#a3566d');
  sky.addColorStop(0.62, '#e88b6b');
  sky.addColorStop(0.88, '#ffd08f');
  sky.addColorStop(1, '#f4a57c');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.filter = 'blur(18px)';
  // Low golden setting sun glow
  const sun = ctx.createRadialGradient(w * 0.5, h * 0.52, w * 0.02, w * 0.5, h * 0.52, w * 0.42);
  sun.addColorStop(0, 'rgba(255, 248, 212, 0.95)');
  sun.addColorStop(0.45, 'rgba(255, 190, 118, 0.55)');
  sun.addColorStop(1, 'rgba(255, 130, 96, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // Warm shadowed alley buildings on left and right
  ctx.fillStyle = '#3f2839';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.14);
  ctx.lineTo(w * 0.28, h * 0.34);
  ctx.lineTo(w * 0.24, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#4b2d3c';
  ctx.beginPath();
  ctx.moveTo(w, h * 0.1);
  ctx.lineTo(w * 0.72, h * 0.32);
  ctx.lineTo(w * 0.76, h);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Warm dusk ground reflection
  const floor = ctx.createLinearGradient(0, h * 0.65, 0, h);
  floor.addColorStop(0, '#7c4c57');
  floor.addColorStop(1, '#362133');
  ctx.fillStyle = floor;
  ctx.fillRect(w * 0.2, h * 0.68, w * 0.6, h * 0.32);

  // Autumn leaves silhouette at top corners
  ctx.fillStyle = '#82343f';
  ctx.beginPath();
  ctx.arc(w * 0.12, h * 0.12, w * 0.18, 0, Math.PI * 2);
  ctx.arc(w * 0.88, h * 0.15, w * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  paintBokehCircle(ctx, w * 0.18, h * 0.48, w * 0.055, '#ffd78a', 0.55);
  paintBokehCircle(ctx, w * 0.84, h * 0.52, w * 0.06, '#ffc27a', 0.52);
  paintBokehCircle(ctx, w * 0.34, h * 0.22, w * 0.07, '#ffe0a8', 0.25);
  paintBokehCircle(ctx, w * 0.68, h * 0.76, w * 0.08, '#ffaf78', 0.28);
}

function paintTwilightCity(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0d152e');
  sky.addColorStop(0.42, '#1c2f63');
  sky.addColorStop(0.75, '#2b4078');
  sky.addColorStop(1, '#121933');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.filter = 'blur(16px)';
  // Soft distant city skyline blocks
  ctx.fillStyle = '#111b3b';
  const towers: Array<[number, number, number, number]> = [
    [0.0, 0.38, 0.18, 0.62],
    [0.16, 0.48, 0.16, 0.52],
    [0.34, 0.56, 0.18, 0.44],
    [0.54, 0.5, 0.18, 0.5],
    [0.72, 0.34, 0.28, 0.66],
  ];
  for (const [x, y, bw, bh] of towers) {
    ctx.fillRect(x * w, y * h, bw * w, bh * h);
  }

  // Horizon cyan/violet city glow
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.68, w * 0.05, w * 0.5, h * 0.68, w * 0.55);
  glow.addColorStop(0, 'rgba(116, 178, 255, 0.34)');
  glow.addColorStop(0.6, 'rgba(138, 108, 224, 0.18)');
  glow.addColorStop(1, 'rgba(16, 22, 48, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // Twinkling stars
  const stars: Array<[number, number, number]> = [
    [0.14, 0.12, 2.2], [0.28, 0.08, 1.8], [0.42, 0.16, 2.4], [0.61, 0.1, 2.0],
    [0.76, 0.18, 1.6], [0.88, 0.11, 2.3], [0.22, 0.24, 1.5], [0.54, 0.22, 1.7],
  ];
  ctx.fillStyle = 'rgba(235, 245, 255, 0.8)';
  for (const [sx, sy, sr] of stars) {
    ctx.beginPath();
    ctx.arc(sx * w, sy * h, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Streetlamp & neon city bokeh orbs
  paintBokehCircle(ctx, w * 0.16, h * 0.62, w * 0.06, '#ffcf7d', 0.62);
  paintBokehCircle(ctx, w * 0.84, h * 0.56, w * 0.068, '#ffbe6e', 0.58);
  paintBokehCircle(ctx, w * 0.76, h * 0.74, w * 0.052, '#7ce0ff', 0.48);
  paintBokehCircle(ctx, w * 0.26, h * 0.76, w * 0.048, '#a6b8ff', 0.44);
  paintBokehCircle(ctx, w * 0.62, h * 0.64, w * 0.038, '#ff98b6', 0.42);
  paintBokehCircle(ctx, w * 0.38, h * 0.68, w * 0.042, '#ffe09e', 0.45);
}

/**
 * Lazily paints and caches a soft-focus anime scenic backdrop onto a Canvas2D data URL.
 * Purely offline (zero external URLs, zero extra image files in the source ZIP).
 */
export function getScenicBackdropUrl(id: ScenicBackdropId): string | null {
  if (id === 'transparent') return null;
  const cached = renderedBackdropCache.get(id);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (id === 'sunlit-town') paintSunlitTown(ctx, 960, 960);
  else if (id === 'cozy-cafe') paintCozyCafe(ctx, 960, 960);
  else if (id === 'sunset-lane') paintSunsetLane(ctx, 960, 960);
  else if (id === 'twilight-city') paintTwilightCity(ctx, 960, 960);

  const url = canvas.toDataURL('image/jpeg', 0.86);
  renderedBackdropCache.set(id, url);
  return url;
}

export function findScenicBackdrop(id: string | null | undefined): ScenicBackdropSpec | null {
  if (!id) return null;
  return SCENIC_BACKDROPS.find((item) => item.id === id) ?? null;
}
