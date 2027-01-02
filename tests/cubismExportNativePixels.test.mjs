import assert from 'node:assert/strict';
import test from 'node:test';
import { readNativePixels } from '../src/export/cubismExport.ts';

function withMockVideoFrame(Ctor, fn) {
  const prev = globalThis.VideoFrame;
  globalThis.VideoFrame = Ctor;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prev === undefined) delete globalThis.VideoFrame;
      else globalThis.VideoFrame = prev;
    });
}

test('readNativePixels returns null when VideoFrame is unavailable', async () => {
  await withMockVideoFrame(undefined, async () => {
    const res = await readNativePixels({ width: 2, height: 1 });
    assert.equal(res, null);
  });
});

test('readNativePixels copies RGBA directly and closes the VideoFrame', async () => {
  let closed = 0;
  const srcBytes = new Uint8Array([10, 20, 30, 255, 40, 50, 60, 0]);
  class FakeVideoFrame {
    constructor(bitmap) {
      this.format = 'RGBA';
      this.visibleRect = { width: bitmap.width, height: bitmap.height };
    }
    async copyTo(dst) {
      dst.set(srcBytes);
    }
    close() {
      closed++;
    }
  }

  await withMockVideoFrame(FakeVideoFrame, async () => {
    const out = await readNativePixels({ width: 2, height: 1 });
    assert.deepEqual(out, srcBytes);
    assert.equal(closed, 1);
  });
});

test('readNativePixels swaps R/B for BGRA including alpha=0 pixels and falls back on NotSupportedError', async () => {
  let closed = 0;
  // BGRA: pixel0 = (B=30, G=20, R=10, A=255), pixel1 = (B=60, G=50, R=40, A=0)
  const bgra = new Uint8Array([30, 20, 10, 255, 60, 50, 40, 0]);
  class BgraVideoFrame {
    constructor(bitmap) {
      this.format = 'BGRA';
      this.visibleRect = { width: bitmap.width, height: bitmap.height };
    }
    async copyTo(dst) {
      dst.set(bgra);
    }
    close() {
      closed++;
    }
  }

  await withMockVideoFrame(BgraVideoFrame, async () => {
    const out = await readNativePixels({ width: 2, height: 1 });
    assert.deepEqual(out, new Uint8Array([10, 20, 30, 255, 40, 50, 60, 0]));
    assert.equal(closed, 1);
  });

  let closedOnErr = 0;
  class UnsupportedVideoFrame {
    constructor(bitmap) {
      this.format = 'RGBA';
      this.visibleRect = { width: bitmap.width, height: bitmap.height };
    }
    async copyTo() {
      throw new DOMException('unsupported', 'NotSupportedError');
    }
    close() {
      closedOnErr++;
    }
  }

  await withMockVideoFrame(UnsupportedVideoFrame, async () => {
    const out = await readNativePixels({ width: 2, height: 1 });
    assert.equal(out, null);
    assert.equal(closedOnErr, 1);
  });
});
