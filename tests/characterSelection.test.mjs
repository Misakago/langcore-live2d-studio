import test from 'node:test';
import assert from 'node:assert/strict';
import { Live2DWebGLRenderer } from 'banana-live2d-player';
import { resolveCharacterSelection, resolveLoadedSelectedRig } from '../src/characters/selection.ts';
import { composeStageSnapshot } from '../src/utils/stageSnapshot.ts';

test('an initial load can retry without offering a nonexistent previous character', () => {
  const initial = resolveCharacterSelection('a', null, false);
  assert.equal(initial.activeId, 'a');
  assert.equal(initial.isInitialLoading, true);
  const failure = resolveCharacterSelection('a', null, true);
  assert.equal(failure.isInitialLoading, false);
  assert.equal(failure.canReturn, false);
});

test('a replacement becomes active only after it loads, including after retry', () => {
  const loading = resolveCharacterSelection('b', 'a', false);
  assert.equal(loading.activeId, 'a');
  assert.equal(loading.isSwitchingCharacter, true);
  const failed = resolveCharacterSelection('b', 'a', true);
  assert.equal(failed.activeId, 'a');
  assert.equal(failed.isSwitchingCharacter, false);
  assert.equal(failed.canReturn, true);
  for (const id of ['a', 'b']) {
    const done = resolveCharacterSelection(id, id, false);
    assert.equal(done.activeId, id);
    assert.equal(done.isSwitchingCharacter, false);
    assert.equal(done.canReturn, false);
  }
});

test('resolveLoadedSelectedRig gates exports and look actions to the loaded selected rig', () => {
  const rigA = { packId: 'a' };
  const rigB = { packId: 'b' };

  assert.equal(resolveLoadedSelectedRig(null, 'a', null, false), null);
  assert.equal(resolveLoadedSelectedRig(rigA, 'b', 'a', false), null);
  assert.equal(resolveLoadedSelectedRig(rigA, 'b', 'a', true), null);
  assert.equal(resolveLoadedSelectedRig(rigA, 'a', 'a', true), null);
  assert.equal(resolveLoadedSelectedRig(rigA, 'b', 'b', false), null);
  assert.equal(resolveLoadedSelectedRig(rigA, 'a', 'a', false), rigA);
  assert.equal(resolveLoadedSelectedRig(rigB, 'b', 'b', false), rigB);
});

test('late textures cannot activate a cancelled rig, even before another load starts', async (t) => {
  const renderer = Object.create(Live2DWebGLRenderer.prototype);
  const installed = [];
  renderer.loadVersion = 0;
  renderer.rigCache = [];
  renderer.activateRigEntry = entry => installed.push(entry.key);
  const oldImage = globalThis.Image;
  t.after(() => {
    if (oldImage === undefined) delete globalThis.Image;
    else globalThis.Image = oldImage;
  });
  let finish;
  globalThis.Image = class {
    set src(url) {
      assert.equal(url, 'slow.png');
      finish = () => this.onload();
    }
  };
  const manifest = { packId: 'b', contentHash: 'v1', parts: [{ src: 'slow.png' }] };
  const controller = new AbortController();
  const pending = renderer.loadRig(manifest, undefined, controller.signal);
  controller.abort();
  // A cache hit on the second lookup would activate a cancelled rig without the guard.
  renderer.rigCache.push({ key: renderer.getRigCacheKey(manifest) });
  finish();
  await pending;
  await renderer.loadRig(manifest, undefined, controller.signal);
  assert.deepEqual(installed, []);
  await renderer.loadRig(manifest);
  assert.deepEqual(installed, [renderer.getRigCacheKey(manifest)]);
});

test('delayed backdrop snapshot freezes actor pixels before character switches complete', () => {
  const createCanvas = () => {
    const ops = [];
    const canvas = {
      width: 0,
      height: 0,
      ops,
      getContext(type) {
        if (type !== '2d') return null;
        return {
          fillStyle: '',
          fillRect(x, y, w, h) {
            ops.push({ kind: 'fill', fillStyle: this.fillStyle, x, y, w, h });
          },
          drawImage(image) {
            // Capture the pixels visible at draw time, mimicking a real 2D canvas blit.
            if (Array.isArray(image?.ops)) {
              ops.push({ kind: 'blit', snapshot: structuredClone(image.ops) });
            } else {
              ops.push({ kind: 'draw', label: image?.pixels ?? image?.src ?? 'unknown' });
            }
          },
        };
      },
      toDataURL() {
        return JSON.stringify(ops);
      },
    };
    return canvas;
  };

  let pendingBackdrop = null;
  const createImage = () => {
    const img = {
      width: 640,
      height: 360,
      crossOrigin: null,
      onload: null,
      onerror: null,
      _src: '',
      get src() {
        return this._src;
      },
      set src(url) {
        this._src = url;
        pendingBackdrop = img;
      },
    };
    return img;
  };

  const mainCanvas = { width: 800, height: 600, pixels: 'rig-a-main' };
  const backGuestCanvas = { width: 800, height: 600, pixels: 'rig-a-back-guest' };
  const frontGuestCanvas = { width: 800, height: 600, pixels: 'rig-a-front-guest' };

  const outputs = [];
  let errorCount = 0;

  composeStageSnapshot({
    mainCanvas,
    guests: [
      { front: true, canvas: frontGuestCanvas },
      { front: false, canvas: backGuestCanvas },
    ],
    solid: '#112233',
    backdropUrl: 'https://example.test/slow-backdrop.png',
    onComplete: (url) => outputs.push(url),
    onError: () => {
      errorCount++;
    },
    createCanvas,
    createImage,
  });

  assert.ok(pendingBackdrop);
  assert.equal(pendingBackdrop.crossOrigin, 'anonymous');
  assert.equal(outputs.length, 0);

  // Simulate switching characters while the backdrop image is still loading.
  mainCanvas.pixels = 'rig-b-main';
  backGuestCanvas.pixels = 'rig-b-back-guest';
  frontGuestCanvas.pixels = 'rig-b-front-guest';

  pendingBackdrop.onload();
  assert.equal(errorCount, 0);
  assert.equal(outputs.length, 1);

  const ops = JSON.parse(outputs[0]);
  assert.deepEqual(ops, [
    { kind: 'fill', fillStyle: '#112233', x: 0, y: 0, w: 800, h: 600 },
    { kind: 'draw', label: 'https://example.test/slow-backdrop.png' },
    {
      kind: 'blit',
      snapshot: [
        { kind: 'draw', label: 'rig-a-back-guest' },
        { kind: 'draw', label: 'rig-a-main' },
        { kind: 'draw', label: 'rig-a-front-guest' },
      ],
    },
  ]);

  // Backdrop load failure reports through onError without emitting a partial snapshot.
  pendingBackdrop = null;
  composeStageSnapshot({
    mainCanvas,
    guests: [],
    backdropUrl: 'https://example.test/broken-backdrop.png',
    onComplete: (url) => outputs.push(url),
    onError: () => {
      errorCount++;
    },
    createCanvas,
    createImage,
  });
  pendingBackdrop.onerror();
  assert.equal(errorCount, 1);
  assert.equal(outputs.length, 1);
});
