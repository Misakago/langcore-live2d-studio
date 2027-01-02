import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import {
  convertLegacyRigManifest,
  packLocalCharacterZip,
} from '../scripts/pack-local-character.mjs';
import { loadLocalCharacterZip } from '../src/packages/localCharacterPack.ts';
import { LOCAL_PACK_LIMITS, LocalPackLimitError } from '../src/packages/localZipEntries.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE_PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
const FAKE_WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

function makePackJson(id) {
  return {
    schema: 1,
    id,
    rig: 'rig.json',
    avatar: { candidates: ['avatar.png'], badgeStyle: 'portrait' },
    i18n: {
      'zh-CN': {
        name: '测试角色',
        studioTitle: '测试角色 Studio',
        tagline: '测试简介',
        featureHint: '测试特征',
        keywords: `${id} test`,
      },
      en: {
        name: 'Test Character',
        studioTitle: 'Test Character Studio',
        tagline: 'Test tagline',
        featureHint: 'Test feature',
        keywords: `${id} test`,
      },
    },
  };
}

function makeStandardRigJson(id) {
  return {
    schema: 2,
    modelName: id,
    canvasWidth: 1200,
    canvasHeight: 1600,
    headPivot: [600, 620],
    neckPivot: [600, 740],
    eyeLCenter: [660, 450],
    eyeRCenter: [520, 450],
    mouthCenter: [590, 580],
    parts: [
      {
        id: 'body_inner',
        name: 'Body',
        nameZh: '身体',
        group: 'body',
        zIndex: 0,
        pivot: [600, 900],
        meshCols: 8,
        meshRows: 8,
        src: `./characters/${id}/parts/Body_Inner.png`,
        bounds: { x: 300, y: 600, w: 600, h: 900 },
        visible: true,
        opacity: 1,
      },
      {
        id: 'hair_bangs',
        name: 'Bangs',
        nameZh: '刘海',
        group: 'hair',
        zIndex: 10,
        pivot: [600, 320],
        meshCols: 8,
        meshRows: 8,
        src: `./characters/${id}/parts/hair_bangs.webp`,
        bounds: { x: 420, y: 200, w: 360, h: 240 },
        visible: true,
        opacity: 1,
      },
    ],
  };
}

function makeLegacyRigJson() {
  return {
    version: '2.4',
    mode: 'nb3-hybrid-2k-clean',
    character: 'Sample Legacy',
    canvas: { width: 1800, height: 2400 },
    skeleton: {
      neckPivot: { x: 0.5, y: 0.2875 },
      headPivot: { x: 0.5, y: 0.265 },
      leftEyeCenter: { x: 0.5375, y: 0.2175 },
      rightEyeCenter: { x: 0.45875, y: 0.2175 },
      mouthCenter: { x: 0.5, y: 0.24875 },
    },
    parts: [
      {
        id: 'face_base',
        name: 'Face Base',
        nameZh: '脸部',
        group: 'face',
        zIndex: 5,
        pivot: { x: 0.5, y: 0.265 },
        meshCols: 8,
        meshRows: 8,
        src: './model/parts/Face_Base.png',
        bounds: { x: 700, y: 400, w: 400, h: 460 },
        visible: true,
        opacity: 1,
      },
    ],
  };
}

test('packLocalCharacterZip merges split pack.json + model dir, preserves PNG/WebP bytes, and round-trips through loadLocalCharacterZip', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-char-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const packDir = path.join(tmp, 'src', 'characters', 'demo-char');
  const modelDir = path.join(tmp, 'public', 'characters', 'demo-char');
  const partsDir = path.join(modelDir, 'parts');
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(partsDir, { recursive: true });

  const packPath = path.join(packDir, 'pack.json');
  fs.writeFileSync(packPath, JSON.stringify(makePackJson('demo-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'rig.json'), JSON.stringify(makeStandardRigJson('demo-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'avatar.png'), FAKE_PNG);
  fs.writeFileSync(path.join(partsDir, 'Body_Inner.png'), FAKE_PNG);
  fs.writeFileSync(path.join(partsDir, 'hair_bangs.webp'), FAKE_WEBP);

  const outPath = path.join(tmp, 'out', 'demo-char-character.zip');
  const result = packLocalCharacterZip({ packPath, modelDir, outPath });
  assert.equal(result.packId, 'demo-char');
  assert.equal(result.entryCount, 5);

  const zipBytes = fs.readFileSync(outPath);
  const unzipped = unzipSync(zipBytes);
  assert.deepEqual(unzipped['parts/Body_Inner.png'], FAKE_PNG);
  assert.deepEqual(unzipped['parts/hair_bangs.webp'], FAKE_WEBP);
  assert.deepEqual(unzipped['avatar.png'], FAKE_PNG);

  const packagedRig = JSON.parse(new TextDecoder().decode(unzipped['rig.json']));
  assert.deepEqual(
    packagedRig.parts.map((p) => p.src),
    ['parts/Body_Inner.png', 'parts/hair_bangs.webp']
  );

  const blob = new Blob([zipBytes], { type: 'application/zip' });
  Object.defineProperty(blob, 'name', { value: 'demo-char-character.zip' });
  const loaded = await loadLocalCharacterZip(blob);
  t.after(() => loaded.forEach((p) => p.localSource?.revoke()));
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'demo-char');
  assert.equal(loaded[0].avatar.candidates.length, 1);
});

test('packLocalCharacterZip rejects legacy rigs by default and converts them to schema 2 pixel space with convertLegacy', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-legacy-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const modelDir = path.join(tmp, 'model');
  const partsDir = path.join(modelDir, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });

  const packPath = path.join(tmp, 'pack.json');
  fs.writeFileSync(packPath, JSON.stringify(makePackJson('legacy-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'rig.json'), JSON.stringify(makeLegacyRigJson(), null, 2));
  fs.writeFileSync(path.join(partsDir, 'Face_Base.png'), FAKE_PNG);

  const outPath = path.join(tmp, 'legacy-char-character.zip');

  assert.throws(
    () => packLocalCharacterZip({ packPath, modelDir, outPath, convertLegacy: false }),
    /--convert-legacy/
  );

  const converted = convertLegacyRigManifest(makeLegacyRigJson());
  assert.equal(converted.schema, 2);
  assert.equal(converted.modelName, 'Sample Legacy');
  assert.equal(converted.canvasWidth, 1800);
  assert.equal(converted.canvasHeight, 2400);
  assert.deepEqual(converted.headPivot, [900, 636]);
  assert.deepEqual(converted.neckPivot, [900, 690]);
  assert.deepEqual(converted.eyeLCenter, [967.5, 522]);
  assert.deepEqual(converted.eyeRCenter, [825.75, 522]);
  assert.deepEqual(converted.mouthCenter, [900, 597]);
  assert.deepEqual(converted.parts[0].pivot, [900, 636]);
  assert.deepEqual(converted.parts[0].bounds, { x: 700, y: 400, w: 400, h: 460 });

  packLocalCharacterZip({ packPath, modelDir, outPath, convertLegacy: true });
  const zipBytes = fs.readFileSync(outPath);
  const blob = new Blob([zipBytes], { type: 'application/zip' });
  Object.defineProperty(blob, 'name', { value: 'legacy-char-character.zip' });
  const loaded = await loadLocalCharacterZip(blob);
  t.after(() => loaded.forEach((p) => p.localSource?.revoke()));
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'legacy-char');
});

test('CLI packs built-in langcore character into an importable ZIP', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-cli-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const outPath = path.join(tmp, 'langcore-character.zip');
  execFileSync(
    process.execPath,
    [path.join(REPO_ROOT, 'scripts', 'pack-local-character.mjs'), '--id', 'langcore', '--out', outPath],
    { cwd: REPO_ROOT, stdio: 'pipe' }
  );

  assert.ok(fs.existsSync(outPath));
  const blob = new Blob([fs.readFileSync(outPath)], { type: 'application/zip' });
  Object.defineProperty(blob, 'name', { value: 'langcore-character.zip' });
  const loaded = await loadLocalCharacterZip(blob);
  t.after(() => loaded.forEach((p) => p.localSource?.revoke()));
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, 'langcore');
});

test('CLI accepts one leading pnpm -- separator for help and packaging while rejecting invalid arguments and extra separators', async (t) => {
  const cliPath = path.join(REPO_ROOT, 'scripts', 'pack-local-character.mjs');
  const runCli = (args) =>
    spawnSync(process.execPath, [cliPath, ...args], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });

  // Both help invocation styles succeed
  for (const helpArgs of [['--help'], ['--', '--help']]) {
    const res = runCli(helpArgs);
    assert.equal(res.status, 0, `expected exit 0 for ${helpArgs.join(' ')}, stderr: ${res.stderr}`);
    assert.match(res.stdout, /Usage:/);
    assert.equal(res.stderr, '');
  }

  // Bare leading separator still exits 1 with usage, matching no-arg invocation
  const bareSep = runCli(['--']);
  assert.equal(bareSep.status, 1);
  assert.match(bareSep.stdout, /Usage:/);

  // Synthetic character fixture for documented pack command regressions
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-cli-sep-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const modelDir = path.join(tmp, 'model');
  const partsDir = path.join(modelDir, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });

  const packPath = path.join(tmp, 'pack.json');
  fs.writeFileSync(packPath, JSON.stringify(makePackJson('sep-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'rig.json'), JSON.stringify(makeStandardRigJson('sep-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'avatar.png'), FAKE_PNG);
  fs.writeFileSync(path.join(partsDir, 'Body_Inner.png'), FAKE_PNG);
  fs.writeFileSync(path.join(partsDir, 'hair_bangs.webp'), FAKE_WEBP);

  // Documented command style with one leading `--` and control without `--`
  for (const [label, prefix] of [
    ['with-separator', ['--']],
    ['without-separator', []],
  ]) {
    const outPath = path.join(tmp, `${label}-character.zip`);
    const res = runCli([...prefix, '--pack', packPath, '--model', modelDir, '--out', outPath]);
    assert.equal(res.status, 0, `${label} failed: ${res.stderr}`);
    assert.ok(fs.existsSync(outPath), `${label} should write ZIP`);

    const zipBytes = fs.readFileSync(outPath);
    const unzipped = unzipSync(zipBytes);
    assert.deepEqual(Object.keys(unzipped).sort(), [
      'avatar.png',
      'pack.json',
      'parts/Body_Inner.png',
      'parts/hair_bangs.webp',
      'rig.json',
    ]);
    assert.deepEqual(unzipped['avatar.png'], FAKE_PNG);
    assert.deepEqual(unzipped['parts/Body_Inner.png'], FAKE_PNG);
    assert.deepEqual(unzipped['parts/hair_bangs.webp'], FAKE_WEBP);

    const blob = new Blob([zipBytes], { type: 'application/zip' });
    Object.defineProperty(blob, 'name', { value: path.basename(outPath) });
    const loaded = await loadLocalCharacterZip(blob);
    t.after(() => loaded.forEach((p) => p.localSource?.revoke()));
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, 'sep-char');
  }

  // Repeated separators, non-leading separators, and unknown arguments stay invalid
  const invalidCases = [
    { args: ['--', '--', '--help'], pattern: /Unknown argument: --/ },
    { args: ['--help', '--'], pattern: /Unknown argument: --/ },
    { args: ['--', '--unknown'], pattern: /Unknown argument: --unknown/ },
    {
      args: ['--', '--pack', packPath, '--model', modelDir, '--out', path.join(tmp, 'unknown.zip'), '--unknown'],
      pattern: /Unknown argument: --unknown/,
      absentOut: path.join(tmp, 'unknown.zip'),
    },
    {
      args: ['--pack', packPath, '--', '--model', modelDir, '--out', path.join(tmp, 'mid-sep.zip')],
      pattern: /Unknown argument: --/,
      absentOut: path.join(tmp, 'mid-sep.zip'),
    },
  ];
  for (const { args, pattern, absentOut } of invalidCases) {
    const res = runCli(args);
    assert.equal(res.status, 1, `expected exit 1 for ${args.join(' ')}`);
    assert.match(res.stderr, pattern);
    if (absentOut) {
      assert.equal(fs.existsSync(absentOut), false, `must not write ${absentOut} on invalid args`);
    }
  }
});

test('packLocalCharacterZip enforces rig path boundaries, detects texture collisions, and honors rig over rigFile', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-sec-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  // 1. Reject pack.json rig path traversal
  const charDir = path.join(tmp, 'char');
  fs.mkdirSync(path.join(charDir, 'parts'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'escape.json'), JSON.stringify(makeStandardRigJson('esc')));
  fs.writeFileSync(
    path.join(charDir, 'pack.json'),
    JSON.stringify({ ...makePackJson('esc'), rig: '../escape.json' })
  );
  assert.throws(
    () =>
      packLocalCharacterZip({
        packPath: path.join(charDir, 'pack.json'),
        modelDir: charDir,
        outPath: path.join(tmp, 'esc.zip'),
      }),
    /Unsafe rig path/
  );

  // 2. Reject different-directory same-name texture collision under publicDir
  const pubDir = path.join(tmp, 'public');
  const rigDir = path.join(pubDir, 'model');
  fs.mkdirSync(path.join(pubDir, 'a', 'parts'), { recursive: true });
  fs.mkdirSync(path.join(pubDir, 'b', 'parts'), { recursive: true });
  fs.mkdirSync(rigDir, { recursive: true });
  fs.writeFileSync(path.join(pubDir, 'a', 'parts', 'eye.png'), FAKE_PNG);
  fs.writeFileSync(path.join(pubDir, 'b', 'parts', 'eye.png'), new Uint8Array([...FAKE_PNG, 99]));
  const collideRig = makeStandardRigJson('collide');
  collideRig.parts[0].src = './a/parts/eye.png';
  collideRig.parts[1].src = './b/parts/eye.png';
  fs.writeFileSync(path.join(rigDir, 'rig.json'), JSON.stringify(collideRig));
  fs.writeFileSync(path.join(tmp, 'collide-pack.json'), JSON.stringify(makePackJson('collide')));
  assert.throws(
    () =>
      packLocalCharacterZip({
        packPath: path.join(tmp, 'collide-pack.json'),
        modelDir: rigDir,
        publicDir: pubDir,
        outPath: path.join(tmp, 'collide.zip'),
      }),
    /Texture path collision/
  );

  // 3. Honor pack.json "rig" over "rigFile" and reject missing textures
  const prefDir = path.join(tmp, 'pref');
  fs.mkdirSync(path.join(prefDir, 'parts'), { recursive: true });
  fs.writeFileSync(
    path.join(prefDir, 'pack.json'),
    JSON.stringify({ ...makePackJson('pref'), rig: 'preferred.json', rigFile: 'missing.json' })
  );
  fs.writeFileSync(path.join(prefDir, 'preferred.json'), JSON.stringify(makeStandardRigJson('pref')));
  assert.throws(
    () =>
      packLocalCharacterZip({
        packPath: path.join(prefDir, 'pack.json'),
        modelDir: prefDir,
        outPath: path.join(tmp, 'pref.zip'),
      }),
    /Cannot package part.*missing/
  );
  fs.writeFileSync(path.join(prefDir, 'parts', 'Body_Inner.png'), FAKE_PNG);
  fs.writeFileSync(path.join(prefDir, 'parts', 'hair_bangs.webp'), FAKE_WEBP);
  const res = packLocalCharacterZip({
    packPath: path.join(prefDir, 'pack.json'),
    modelDir: prefDir,
    outPath: path.join(tmp, 'pref.zip'),
  });
  assert.equal(res.packId, 'pref');
});

test('convertLegacyRigManifest aligns legacyLocalPivots, null neckPivot, negative normalized coords, and rejects missing required keypoints', () => {
  // Missing required headPivot must throw instead of fabricating defaults
  const missingHead = makeLegacyRigJson();
  delete missingHead.skeleton.headPivot;
  assert.throws(() => convertLegacyRigManifest(missingHead), /skeleton\.headPivot/);

  // legacyLocalPivots (pixel headPivot > 1.5) + local normalized part pivot + null neckPivot + negative normalized eye
  const localPivotLegacy = {
    character: 'Local Pivot Rig',
    canvas: { width: 1000, height: 2000 },
    skeleton: {
      headPivot: { x: 500, y: 600 },
      neckPivot: null,
      leftEyeCenter: { x: -0.05, y: 0.25 },
      rightEyeCenter: { x: 0.45, y: 0.25 },
      mouthCenter: { x: 0.5, y: 0.3 },
    },
    parts: [
      {
        id: 'face_base',
        group: 'face',
        zIndex: 1,
        pivot: { x: 0.5, y: 0.25 },
        meshCols: 4,
        meshRows: 4,
        src: 'parts/face_base.png',
        bounds: { x: 300, y: 400, w: 400, h: 200 },
      },
    ],
  };
  const converted = convertLegacyRigManifest(localPivotLegacy);
  assert.equal(converted.schema, 2);
  assert.equal(converted.neckPivot, undefined);
  assert.deepEqual(converted.headPivot, [500, 600]);
  assert.deepEqual(converted.eyeLCenter, [-50, 500]);
  // Relative to bounds: [300 + 0.5 * 400, 400 + 0.25 * 200] = [500, 450]
  assert.deepEqual(converted.parts[0].pivot, [500, 450]);
});

test('packLocalCharacterZip enforces LOCAL_PACK_LIMITS matching loadLocalCharacterZip (totalBytes, entries, archiveBytes, fileBytes)', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'langcore-pack-limits-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const modelDir = path.join(tmp, 'model');
  const partsDir = path.join(modelDir, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });

  const packPath = path.join(tmp, 'pack.json');
  fs.writeFileSync(packPath, JSON.stringify(makePackJson('limit-char'), null, 2));
  fs.writeFileSync(path.join(modelDir, 'rig.json'), JSON.stringify(makeStandardRigJson('limit-char'), null, 2));

  const padPart = (header, size) => {
    const buf = new Uint8Array(size);
    buf.set(header);
    for (let i = header.length; i < size; i++) buf[i] = (i * 31) & 0xff;
    return buf;
  };
  fs.writeFileSync(path.join(modelDir, 'avatar.png'), FAKE_PNG);
  fs.writeFileSync(path.join(partsDir, 'Body_Inner.png'), padPart(FAKE_PNG, 2048));
  fs.writeFileSync(path.join(partsDir, 'hair_bangs.webp'), padPart(FAKE_WEBP, 2048));

  // Baseline valid archive (5 entries: pack.json, rig.json, avatar.png, 2 textures)
  const baselineOut = path.join(tmp, 'baseline.zip');
  const baseline = packLocalCharacterZip({ packPath, modelDir, outPath: baselineOut });
  assert.equal(baseline.entryCount, 5);
  const baselineBytes = fs.readFileSync(baselineOut);
  const baselineBlob = new Blob([baselineBytes], { type: 'application/zip' });
  Object.defineProperty(baselineBlob, 'name', { value: 'limit-char-character.zip' });

  // 1. totalBytes exceeded
  const tightTotalLimits = { ...LOCAL_PACK_LIMITS, totalBytes: 3500 };
  const totalOut = path.join(tmp, 'over-total.zip');
  assert.throws(
    () => packLocalCharacterZip({ packPath, modelDir, outPath: totalOut, limits: tightTotalLimits }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'totalBytes'
  );
  assert.equal(fs.existsSync(totalOut), false, 'over-total ZIP must not be written');
  await assert.rejects(
    () => loadLocalCharacterZip(baselineBlob, undefined, tightTotalLimits),
    (err) => err instanceof LocalPackLimitError && err.kind === 'totalBytes'
  );

  // 2. entries exceeded (5 entries vs limit 4)
  const tightEntryLimits = { ...LOCAL_PACK_LIMITS, entries: 4 };
  const entriesOut = path.join(tmp, 'over-entries.zip');
  assert.throws(
    () => packLocalCharacterZip({ packPath, modelDir, outPath: entriesOut, limits: tightEntryLimits }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'entries'
  );
  assert.equal(fs.existsSync(entriesOut), false, 'over-entries ZIP must not be written');
  await assert.rejects(
    () => loadLocalCharacterZip(baselineBlob, undefined, tightEntryLimits),
    (err) => err instanceof LocalPackLimitError && err.kind === 'entries'
  );
  const exactEntryLoaded = await loadLocalCharacterZip(baselineBlob, undefined, { ...LOCAL_PACK_LIMITS, entries: 5 });
  t.after(() => exactEntryLoaded.forEach((p) => p.localSource?.revoke()));
  assert.equal(exactEntryLoaded[0].id, 'limit-char');

  // 3. archiveBytes exceeded
  const tightArchiveLimits = { ...LOCAL_PACK_LIMITS, archiveBytes: baseline.byteLength - 1 };
  const archiveOut = path.join(tmp, 'over-archive.zip');
  assert.throws(
    () => packLocalCharacterZip({ packPath, modelDir, outPath: archiveOut, limits: tightArchiveLimits }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'archiveBytes'
  );
  assert.equal(fs.existsSync(archiveOut), false, 'over-archive ZIP must not be written');
  await assert.rejects(
    () => loadLocalCharacterZip(baselineBlob, undefined, tightArchiveLimits),
    (err) => err instanceof LocalPackLimitError && err.kind === 'archiveBytes'
  );
  const exactArchiveLoaded = await loadLocalCharacterZip(baselineBlob, undefined, {
    ...LOCAL_PACK_LIMITS,
    archiveBytes: baseline.byteLength,
  });
  t.after(() => exactArchiveLoaded.forEach((p) => p.localSource?.revoke()));
  assert.equal(exactArchiveLoaded[0].id, 'limit-char');

  // 4. fileBytes exceeded (single part larger than fileBytes limit)
  const tightFileLimits = { ...LOCAL_PACK_LIMITS, fileBytes: 1500 };
  const fileOut = path.join(tmp, 'over-file.zip');
  assert.throws(
    () => packLocalCharacterZip({ packPath, modelDir, outPath: fileOut, limits: tightFileLimits }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'fileBytes'
  );
  assert.equal(fs.existsSync(fileOut), false, 'over-file ZIP must not be written');
  await assert.rejects(
    () => loadLocalCharacterZip(baselineBlob, undefined, tightFileLimits),
    /Missing local part texture/i
  );

  // 5. Raw pack.json and rig.json exceeding fileBytes must fail before reading/JSON.parse
  const rawJsonLimits = { ...LOCAL_PACK_LIMITS, fileBytes: 1024 };

  const oversizedPackPath = path.join(tmp, 'oversized-pack.json');
  fs.writeFileSync(oversizedPackPath, `${' '.repeat(1200)}{broken-json`);
  const oversizedPackOut = path.join(tmp, 'over-pack.zip');
  assert.throws(
    () =>
      packLocalCharacterZip({
        packPath: oversizedPackPath,
        modelDir,
        outPath: oversizedPackOut,
        limits: rawJsonLimits,
      }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'fileBytes' && err.path === 'pack.json'
  );
  assert.equal(fs.existsSync(oversizedPackOut), false, 'over-pack ZIP must not be written');

  const oversizedRigPath = path.join(modelDir, 'oversized-rig.json');
  fs.writeFileSync(oversizedRigPath, `${' '.repeat(1200)}{broken-json`);
  const oversizedRigOut = path.join(tmp, 'over-rig.zip');
  assert.throws(
    () =>
      packLocalCharacterZip({
        packPath,
        modelDir,
        rigPath: oversizedRigPath,
        outPath: oversizedRigOut,
        limits: rawJsonLimits,
      }),
    (err) => err instanceof LocalPackLimitError && err.kind === 'fileBytes' && err.path === 'rig.json'
  );
  assert.equal(fs.existsSync(oversizedRigOut), false, 'over-rig ZIP must not be written');
});
