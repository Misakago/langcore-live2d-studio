#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { isWithinDir, resolvePartFile } from './packPaths.mjs';
import { parseLocalCharacterFiles } from '../src/packages/localCharacterPack.ts';
import { LOCAL_PACK_LIMITS, LocalPackLimitError } from '../src/packages/localZipEntries.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SAFE_PACK_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;
const SAFE_ZIP_PART_PATH_RE = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.(?:png|webp)$/i;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const STANDARD_RIG_ROOT_FIELDS = [
  'modelName',
  'canvasWidth',
  'canvasHeight',
  'headPivot',
  'eyeLCenter',
  'eyeRCenter',
  'mouthCenter',
];

function isRecord(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readPoint(raw, field) {
  if (Array.isArray(raw) && raw.length === 2 && Number.isFinite(raw[0]) && Number.isFinite(raw[1])) {
    return [raw[0], raw[1]];
  }
  if (isRecord(raw) && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
    return [raw.x, raw.y];
  }
  throw new Error(`Invalid point "${field}" in legacy rig.json (expected [x, y] or { x, y })`);
}

function toSchema2PixelPoint(point, canvasWidth, canvasHeight) {
  const [x, y] = point;
  if (x <= 1.5 && y <= 1.5 && canvasWidth > 1.5 && canvasHeight > 1.5) {
    return [x * canvasWidth, y * canvasHeight];
  }
  return [x, y];
}

function resolveSafeRelativeFile(baseDir, rawRel, label) {
  const trimmed = String(rawRel ?? '').trim();
  if (
    !trimmed ||
    CONTROL_CHAR_RE.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.includes('\\') ||
    trimmed.includes(':')
  ) {
    throw new Error(`Unsafe ${label} path "${rawRel}"`);
  }
  const stripped = trimmed.replace(/^(?:\.\/)+/, '');
  const segments = stripped.split('/');
  if (segments.length === 0 || segments.some((s) => s === '' || s === '.' || s === '..')) {
    throw new Error(`Unsafe ${label} path "${rawRel}"`);
  }
  const baseAbs = path.resolve(baseDir);
  const target = path.resolve(baseAbs, ...segments);
  if (!isWithinDir(baseAbs, target)) {
    throw new Error(`${label} path "${rawRel}" escapes base directory`);
  }
  if (fs.existsSync(target)) {
    const baseReal = fs.realpathSync(baseAbs);
    const targetReal = fs.realpathSync(target);
    if (!isWithinDir(baseReal, targetReal)) {
      throw new Error(`${label} path "${rawRel}" escapes base directory via symlink`);
    }
  }
  return target;
}

export function isLegacyStandaloneRig(rawRig) {
  if (!isRecord(rawRig)) return false;
  const hasLegacy =
    rawRig.character !== undefined || rawRig.canvas !== undefined || rawRig.skeleton !== undefined;
  const missingStandard = STANDARD_RIG_ROOT_FIELDS.some((k) => rawRig[k] === undefined);
  return hasLegacy && missingStandard;
}

/**
 * Explicitly converts a recognizable standalone legacy rig.json (`character`, `canvas`, `skeleton`,
 * `{ x, y }` pivots) into a standard schema 2 `banana-live2d-player` rig manifest using canvas pixel
 * coordinates. Throws on missing required fields instead of fabricating default coordinates.
 */
export function convertLegacyRigManifest(rawRig) {
  if (!isRecord(rawRig)) {
    throw new Error('Legacy rig.json root must be an object');
  }
  const modelName =
    typeof rawRig.modelName === 'string' && rawRig.modelName.trim()
      ? rawRig.modelName.trim()
      : typeof rawRig.character === 'string' && rawRig.character.trim()
        ? rawRig.character.trim()
        : '';
  if (!modelName) {
    throw new Error('Legacy rig.json is missing a non-empty "character" or "modelName" string');
  }

  const canvasWidth = Number.isFinite(rawRig.canvasWidth)
    ? rawRig.canvasWidth
    : isRecord(rawRig.canvas) && Number.isFinite(rawRig.canvas.width)
      ? rawRig.canvas.width
      : NaN;
  const canvasHeight = Number.isFinite(rawRig.canvasHeight)
    ? rawRig.canvasHeight
    : isRecord(rawRig.canvas) && Number.isFinite(rawRig.canvas.height)
      ? rawRig.canvas.height
      : NaN;
  if (!(canvasWidth > 0) || !(canvasHeight > 0)) {
    throw new Error('Legacy rig.json must define positive canvas.width and canvas.height');
  }

  const skel = isRecord(rawRig.skeleton) ? rawRig.skeleton : {};
  const rawHead = readPoint(rawRig.headPivot ?? skel.headPivot, 'skeleton.headPivot');
  const legacyLocalPivots = rawHead[0] > 1.5 || rawHead[1] > 1.5;
  const headPivot = toSchema2PixelPoint(rawHead, canvasWidth, canvasHeight);
  const rawNeck = rawRig.neckPivot ?? skel.neckPivot;
  const neckPivot =
    rawNeck != null
      ? toSchema2PixelPoint(readPoint(rawNeck, 'skeleton.neckPivot'), canvasWidth, canvasHeight)
      : undefined;
  const eyeLCenter = toSchema2PixelPoint(
    readPoint(rawRig.eyeLCenter ?? skel.leftEyeCenter, 'skeleton.leftEyeCenter'),
    canvasWidth,
    canvasHeight
  );
  const eyeRCenter = toSchema2PixelPoint(
    readPoint(rawRig.eyeRCenter ?? skel.rightEyeCenter, 'skeleton.rightEyeCenter'),
    canvasWidth,
    canvasHeight
  );
  const mouthCenter = toSchema2PixelPoint(
    readPoint(rawRig.mouthCenter ?? skel.mouthCenter, 'skeleton.mouthCenter'),
    canvasWidth,
    canvasHeight
  );

  if (!Array.isArray(rawRig.parts) || rawRig.parts.length === 0) {
    throw new Error('Legacy rig.json must include a non-empty parts array');
  }

  const parts = rawRig.parts.map((entry, idx) => {
    if (!isRecord(entry)) {
      throw new Error(`Invalid part entry at index ${idx} in legacy rig.json`);
    }
    const rawPivot = readPoint(entry.pivot, `parts[${idx}].pivot`);
    let pivot;
    if (rawPivot[0] > 1.5 || rawPivot[1] > 1.5) {
      pivot = [rawPivot[0], rawPivot[1]];
    } else if (legacyLocalPivots) {
      if (
        !isRecord(entry.bounds) ||
        !Number.isFinite(entry.bounds.x) ||
        !Number.isFinite(entry.bounds.y) ||
        !Number.isFinite(entry.bounds.w) ||
        !Number.isFinite(entry.bounds.h)
      ) {
        throw new Error(`Invalid bounds on parts[${idx}] for legacy local pivot conversion`);
      }
      pivot = [
        entry.bounds.x + rawPivot[0] * entry.bounds.w,
        entry.bounds.y + rawPivot[1] * entry.bounds.h,
      ];
    } else {
      pivot = [rawPivot[0] * canvasWidth, rawPivot[1] * canvasHeight];
    }
    return {
      ...entry,
      pivot,
    };
  });

  const {
    character: _character,
    canvas: _canvas,
    skeleton: _skeleton,
    mode: _mode,
    ...rest
  } = rawRig;

  return {
    ...rest,
    schema: 2,
    modelName,
    canvasWidth,
    canvasHeight,
    headPivot,
    ...(neckPivot ? { neckPivot } : {}),
    eyeLCenter,
    eyeRCenter,
    mouthCenter,
    parts,
  };
}

function normalizeZipTexturePath(rawSrc) {
  const raw = String(rawSrc || '').trim();
  if (!raw || raw.includes('\\') || raw.includes(':') || CONTROL_CHAR_RE.test(raw)) {
    throw new Error(`Unsafe part texture path "${rawSrc}"`);
  }
  const cleaned = raw.replace(/^(?:\.\/)+/, '');
  if (!cleaned || cleaned.startsWith('/') || cleaned.includes('..')) {
    throw new Error(`Unsafe part texture path "${rawSrc}"`);
  }
  const partsIdx = cleaned.lastIndexOf('/parts/');
  const rel = partsIdx >= 0 ? cleaned.slice(partsIdx + 1) : cleaned;
  if (!SAFE_ZIP_PART_PATH_RE.test(rel)) {
    throw new Error(`Invalid part texture path "${rawSrc}" (expected relative .png or .webp path)`);
  }
  return rel;
}

function readJsonFile(filePath, label, limits = LOCAL_PACK_LIMITS) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    throw new Error(`Cannot read ${label} at "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!stat.isFile()) {
    throw new Error(`Expected a regular file for ${label} at "${filePath}"`);
  }
  if (stat.size > limits.fileBytes) {
    throw new LocalPackLimitError('fileBytes', limits.fileBytes, label);
  }
  let rawBytes;
  try {
    rawBytes = fs.readFileSync(filePath);
  } catch (err) {
    throw new Error(`Cannot read ${label} at "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
  if (rawBytes.byteLength > limits.fileBytes) {
    throw new LocalPackLimitError('fileBytes', limits.fileBytes, label);
  }
  const raw = rawBytes.toString('utf8');
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new Error(`Invalid JSON in ${label} at "${filePath}": ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Collects `pack.json`, normalized `rig.json`, optional avatar image, and all referenced texture
 * bytes into an in-memory entry list, then validates the result through Studio's own
 * `parseLocalCharacterFiles` boundary parser.
 */
export function collectLocalCharacterEntries({
  packPath,
  modelDir,
  rigPath,
  publicDir,
  convertLegacy = false,
  limits = LOCAL_PACK_LIMITS,
}) {
  const absPackPath = path.resolve(packPath);
  const rawPack = readJsonFile(absPackPath, 'pack.json', limits);
  if (!isRecord(rawPack)) {
    throw new Error(`pack.json at "${absPackPath}" must be a JSON object`);
  }

  const rigFileName =
    (typeof rawPack.rig === 'string' && rawPack.rig.trim()) ||
    (typeof rawPack.rigFile === 'string' && rawPack.rigFile.trim()) ||
    'rig.json';
  const rigBaseDir = modelDir ? path.resolve(modelDir) : path.dirname(absPackPath);
  const resolvedRigPath = rigPath
    ? path.resolve(rigPath)
    : resolveSafeRelativeFile(rigBaseDir, rigFileName, 'rig');
  const resolvedModelDir = modelDir ? path.resolve(modelDir) : path.dirname(resolvedRigPath);

  let rawRig = readJsonFile(resolvedRigPath, 'rig.json', limits);
  if (isLegacyStandaloneRig(rawRig)) {
    if (!convertLegacy) {
      throw new Error(
        `rig.json at "${resolvedRigPath}" uses an incompatible legacy standalone format (found character/canvas/skeleton instead of modelName/canvasWidth/canvasHeight). Re-generate a standard schema 2 rig.json or pass --convert-legacy to convert explicitly.`
      );
    }
    rawRig = convertLegacyRigManifest(rawRig);
  }

  if (!isRecord(rawRig) || !Array.isArray(rawRig.parts) || rawRig.parts.length === 0) {
    throw new Error(`rig.json at "${resolvedRigPath}" must include a non-empty parts array`);
  }

  const fileMap = new Map();
  const zipRelSource = new Map();
  const zipRelLower = new Map();
  let assetBytes = 0;

  const registerZipAsset = (zipRel, filePath) => {
    const realFile = fs.realpathSync(filePath);
    const lower = zipRel.toLowerCase();
    const existingRel = zipRelLower.get(lower);
    if (existingRel !== undefined) {
      const existingReal = zipRelSource.get(existingRel);
      if (existingRel !== zipRel) {
        throw new Error(
          `Case-colliding archive texture path "${zipRel}" conflicts with "${existingRel}"`
        );
      }
      if (existingReal !== realFile) {
        throw new Error(
          `Texture path collision at "${zipRel}": "${realFile}" conflicts with "${existingReal}"`
        );
      }
      return;
    }
    const stat = fs.statSync(realFile);
    if (!stat.isFile()) {
      throw new Error(`Expected a regular file for "${zipRel}" at "${realFile}"`);
    }
    if (stat.size > limits.fileBytes) {
      throw new LocalPackLimitError('fileBytes', limits.fileBytes, zipRel);
    }
    if (fileMap.size + 3 > limits.entries) {
      throw new LocalPackLimitError('entries', limits.entries, zipRel);
    }
    if (assetBytes + stat.size > limits.totalBytes) {
      throw new LocalPackLimitError('totalBytes', limits.totalBytes, zipRel);
    }
    const bytes = new Uint8Array(fs.readFileSync(realFile));
    if (bytes.byteLength > limits.fileBytes) {
      throw new LocalPackLimitError('fileBytes', limits.fileBytes, zipRel);
    }
    if (assetBytes + bytes.byteLength > limits.totalBytes) {
      throw new LocalPackLimitError('totalBytes', limits.totalBytes, zipRel);
    }
    assetBytes += bytes.byteLength;
    zipRelLower.set(lower, zipRel);
    zipRelSource.set(zipRel, realFile);
    fileMap.set(zipRel, bytes);
  };

  const rewrittenParts = rawRig.parts.map((part) => {
    if (!isRecord(part) || typeof part.src !== 'string') return part;
    const resolved = resolvePartFile({
      rigFile: resolvedRigPath,
      src: part.src,
      publicDir,
    });
    if (resolved.kind !== 'local') {
      throw new Error(
        `Cannot package part "${String(part.id ?? '')}" texture "${part.src}" (${resolved.kind})`
      );
    }
    const zipRel = normalizeZipTexturePath(part.src);
    registerZipAsset(zipRel, resolved.filePath);
    return {
      ...part,
      src: zipRel,
    };
  });

  const normalizedRig = {
    ...rawRig,
    parts: rewrittenParts,
  };

  // Copy optional avatar images referenced by pack.json or standard avatar.png/avatar.webp next to rig.json.
  const avatarCandidates = [];
  if (isRecord(rawPack.avatar) && Array.isArray(rawPack.avatar.candidates)) {
    for (const c of rawPack.avatar.candidates) {
      if (typeof c === 'string' && c.trim()) avatarCandidates.push(c.trim());
    }
  }
  for (const fallback of ['avatar.png', 'avatar.webp']) {
    if (!avatarCandidates.includes(fallback)) avatarCandidates.push(fallback);
  }
  const realModelDir = fs.existsSync(resolvedModelDir) ? fs.realpathSync(resolvedModelDir) : null;
  for (const candidate of avatarCandidates) {
    if (CONTROL_CHAR_RE.test(candidate) || candidate.includes('\\') || candidate.includes(':')) {
      continue;
    }
    const cleaned = candidate.replace(/^(?:\.\/)+/, '');
    if (!cleaned || cleaned.startsWith('/') || cleaned.includes('..') || !SAFE_ZIP_PART_PATH_RE.test(cleaned)) {
      continue;
    }
    const absCandidate = path.resolve(resolvedModelDir, cleaned);
    if (!isWithinDir(resolvedModelDir, absCandidate)) continue;
    if (!fs.existsSync(absCandidate)) continue;
    let realCandidate;
    try {
      realCandidate = fs.realpathSync(absCandidate);
    } catch {
      continue;
    }
    if (!realModelDir || !isWithinDir(realModelDir, realCandidate)) continue;
    if (!fs.statSync(realCandidate).isFile()) continue;
    registerZipAsset(cleaned, realCandidate);
  }

  const normalizedPack = {
    ...rawPack,
    assetBase: '.',
    rig: 'rig.json',
  };
  delete normalizedPack.rigFile;

  const encoder = new TextEncoder();
  const packEntry = { path: 'pack.json', bytes: encoder.encode(`${JSON.stringify(normalizedPack, null, 2)}\n`) };
  const rigEntry = { path: 'rig.json', bytes: encoder.encode(`${JSON.stringify(normalizedRig, null, 2)}\n`) };
  for (const manifestEntry of [packEntry, rigEntry]) {
    if (manifestEntry.bytes.byteLength > limits.fileBytes) {
      throw new LocalPackLimitError('fileBytes', limits.fileBytes, manifestEntry.path);
    }
  }
  const entries = [
    packEntry,
    rigEntry,
    ...Array.from(fileMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([entryPath, bytes]) => ({ path: entryPath, bytes })),
  ];
  if (entries.length > limits.entries) {
    throw new LocalPackLimitError('entries', limits.entries);
  }
  const totalBytes = entries.reduce((sum, entry) => sum + entry.bytes.byteLength, 0);
  if (totalBytes > limits.totalBytes) {
    throw new LocalPackLimitError('totalBytes', limits.totalBytes);
  }

  // Validate using Studio's own local character boundary parser (zero schema drift).
  let seq = 0;
  const validated = parseLocalCharacterFiles(entries, {
    sourceId: 'pack-cli:validate',
    label: path.basename(absPackPath),
    createObjectUrl: () => `blob:validate/${++seq}`,
    revokeObjectUrl: () => {},
  });

  return {
    entries,
    pack: validated[0],
  };
}

export function packLocalCharacterZip({
  packPath,
  modelDir,
  rigPath,
  publicDir,
  outPath,
  convertLegacy = false,
  limits = LOCAL_PACK_LIMITS,
}) {
  const { entries, pack } = collectLocalCharacterEntries({
    packPath,
    modelDir,
    rigPath,
    publicDir,
    convertLegacy,
    limits,
  });

  const zipInput = {};
  for (const entry of entries) {
    const isCompressedImage = /\.(?:png|webp)$/i.test(entry.path);
    zipInput[entry.path] = [entry.bytes, { level: isCompressedImage ? 0 : 6 }];
  }
  const zipBytes = zipSync(zipInput);
  if (zipBytes.byteLength > limits.archiveBytes) {
    throw new LocalPackLimitError('archiveBytes', limits.archiveBytes);
  }
  const absOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, zipBytes);

  return {
    outPath: absOut,
    packId: pack.id,
    entryCount: entries.length,
    byteLength: zipBytes.byteLength,
  };
}

function resolveRepoCharacterPaths(id, repoRoot = REPO_ROOT) {
  if (!SAFE_PACK_ID_RE.test(String(id ?? ''))) {
    throw new Error(`Invalid repository character id "${id}"`);
  }
  const charsRoot = path.join(repoRoot, 'src', 'characters');
  const packPath = path.resolve(charsRoot, id, 'pack.json');
  if (!isWithinDir(charsRoot, packPath) || !fs.existsSync(packPath)) {
    throw new Error(`Cannot find repo character pack.json at "${packPath}"`);
  }
  const rawPack = readJsonFile(packPath, 'pack.json');
  const assetBase = typeof rawPack.assetBase === 'string' ? rawPack.assetBase.trim() : `./characters/${id}`;
  const relBase = assetBase.replaceAll('\\', '/').replace(/^(?:\.\/)+/, '').replace(/^\/+/, '');
  const publicDir = path.join(repoRoot, 'public');
  const modelDir = path.resolve(publicDir, relBase);
  if (relBase.split('/').includes('..') || !isWithinDir(publicDir, modelDir)) {
    throw new Error(`Character "${id}" assetBase "${assetBase}" escapes public/`);
  }
  return { packPath, modelDir, publicDir };
}

function parseCliArgs(argv) {
  const opts = {
    id: null,
    dir: null,
    pack: null,
    model: null,
    rig: null,
    out: null,
    convertLegacy: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    // Unlike npm, pnpm passes the `--` separator on to the script.
    if (i === 0 && arg === '--') continue;
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--convert-legacy') opts.convertLegacy = true;
    else if (arg === '--id') opts.id = argv[++i] ?? null;
    else if (arg === '--dir') opts.dir = argv[++i] ?? null;
    else if (arg === '--pack') opts.pack = argv[++i] ?? null;
    else if (arg === '--model') opts.model = argv[++i] ?? null;
    else if (arg === '--rig') opts.rig = argv[++i] ?? null;
    else if (arg === '--out' || arg === '-o') opts.out = argv[++i] ?? null;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function printUsage() {
  console.log(`Usage:
  node scripts/pack-local-character.mjs --id <repo-char-id> [--out <id>-character.zip]
  node scripts/pack-local-character.mjs --dir <char-dir> [--out <id>-character.zip] [--convert-legacy]
  node scripts/pack-local-character.mjs --pack <pack.json> --model <model-dir> [--rig <rig.json>] [--out <id>-character.zip] [--convert-legacy]

Packages a verified local character ZIP (<id>-character.zip) for:
  Extensions -> Accessories -> Import Pack (.zip)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseCliArgs(process.argv.slice(2));
    if (opts.help || (!opts.id && !opts.dir && !opts.pack)) {
      printUsage();
      process.exit(opts.help ? 0 : 1);
    }

    let packPath = opts.pack;
    let modelDir = opts.model;
    let publicDir;

    if (opts.id) {
      const resolved = resolveRepoCharacterPaths(opts.id);
      packPath = packPath ?? resolved.packPath;
      modelDir = modelDir ?? resolved.modelDir;
      publicDir = resolved.publicDir;
    } else if (opts.dir) {
      const absDir = path.resolve(opts.dir);
      packPath = packPath ?? path.join(absDir, 'pack.json');
      modelDir = modelDir ?? absDir;
    }

    if (!packPath) {
      throw new Error('Missing --pack <pack.json> (or pass --id <id> / --dir <dir>)');
    }

    const rawPack = readJsonFile(path.resolve(packPath), 'pack.json');
    const defaultId =
      (isRecord(rawPack) && typeof rawPack.id === 'string' && rawPack.id.trim().toLowerCase()) ||
      opts.id ||
      'character';
    const outPath = opts.out ?? `${defaultId}-character.zip`;

    const result = packLocalCharacterZip({
      packPath,
      modelDir,
      rigPath: opts.rig ?? undefined,
      publicDir,
      outPath,
      convertLegacy: opts.convertLegacy,
    });

    console.log(
      `Packed verified local character "${result.packId}" (${result.entryCount} files, ${(
        result.byteLength /
        (1024 * 1024)
      ).toFixed(2)} MB) -> ${result.outPath}`
    );
  } catch (err) {
    console.error(`pack-local-character failed: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
