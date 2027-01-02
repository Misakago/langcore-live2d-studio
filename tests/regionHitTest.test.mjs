import assert from 'node:assert/strict';
import test from 'node:test';
import { createRegionHitTester, findHitParts } from '../src/components/regionHitTest.ts';

const box = { x: 0, y: 0, w: 10, h: 10 };

function select(sources) {
  const parts = sources.map((src, zIndex) => ({ src, zIndex, visible: true, bounds: box }));
  return findHitParts({ parts }, box);
}

function mockImages(t, load) {
  let image;
  const ctx = {
    clearRect() {},
    drawImage(img) { image = img; },
    getImageData(x, y, w, h) {
      if (image.blocked) throw new Error('Unreadable image');
      return { data: new Uint8ClampedArray(w * h * 4).fill(image.alpha) };
    },
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  globalThis.Image = class {
    naturalWidth = 10;
    naturalHeight = 10;
    alpha = 255;
    set src(value) { load(value, this); }
  };
  t.after(() => {
    delete globalThis.Image;
    delete globalThis.document;
  });
}

test('overlapping selections share loads and keep front-to-back order even when images finish in reverse', async (t) => {
  const pending = [];
  mockImages(t, (src, img) => pending.push(img));
  const hits = select(['rear', 'front', 'front']);
  const measure = createRegionHitTester();
  const first = measure(hits, box);
  const second = measure(hits, box);
  assert.equal(pending.length, 2);
  pending.reverse().forEach((img) => img.onload());
  for (const result of await Promise.all([first, second])) {
    assert.deepEqual(result.map((hit) => hit.part.zIndex), [2, 1, 0]);
  }
  await measure(hits, box);
  assert.equal(pending.length, 2);
  const nextSession = createRegionHitTester()(hits, box);
  assert.equal(pending.length, 4);
  pending.slice(2).forEach((img) => img.onload());
  await nextSession;
});

test('a failed texture falls back to bounds, then retries while transparent pixels are excluded', async (t) => {
  let attempts = 0;
  mockImages(t, (src, img) => queueMicrotask(() => {
    if (src === 'missing' && ++attempts === 1) return img.onerror();
    img.blocked = src === 'blocked';
    img.alpha = src === 'visible' ? 25 : 24;
    img.onload();
  }));
  const hits = select(['missing', 'transparent', 'blocked', 'visible']);
  const measure = createRegionHitTester();
  const names = async () => (await measure(hits, box)).map((hit) => hit.part.src);
  assert.deepEqual(await names(), ['visible', 'blocked', 'missing']);
  assert.deepEqual(await names(), ['visible', 'blocked']);
  assert.equal(attempts, 2);
});

test('a large selection limits concurrent decodes and includes the final partial batch', async (t) => {
  let active = 0;
  let peak = 0;
  mockImages(t, (src, img) => {
    peak = Math.max(peak, ++active);
    queueMicrotask(() => {
      active--;
      img.onload();
    });
  });
  const hits = select(Array.from({ length: 19 }, (_, i) => String(i)));
  assert.deepEqual(await createRegionHitTester()(hits, box), hits);
  assert.ok(peak > 1 && peak < hits.length);
});
