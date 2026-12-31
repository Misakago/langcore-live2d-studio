import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'vite';

const WORKSPACE = path.resolve(import.meta.dirname, '..');

let vite;
let subscribeOnlineCount;

before(async () => {
  vite = await createServer({
    root: WORKSPACE,
    configFile: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  ({ subscribeOnlineCount } = await vite.ssrLoadModule('/src/components/BrandLinkWithGuide.tsx'));
});

after(async () => {
  await vite?.close();
});

function jsonResponse(body, status = 200, contentType = 'application/json') {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': contentType }),
    async json() {
      if (body instanceof Error) throw body;
      return body;
    },
  };
}

function flushMicrotasks() {
  return new Promise((resolve) => setImmediate(resolve));
}

function withPresenceEnv({ search = '', hidden = false, startTime = 1_000_000, fetchImpl }) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevFetch = globalThis.fetch;
  const prevDateNow = Date.now;

  let now = startTime;
  let nextTimerId = 1;
  const intervals = new Map();
  const docListeners = new Map();
  const storage = new Map();

  const mockWindow = {
    location: { search },
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, val) => storage.set(key, String(val)),
    },
    setInterval(fn, ms) {
      const id = nextTimerId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
  };

  const mockDocument = {
    hidden,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
  };

  globalThis.window = mockWindow;
  globalThis.document = mockDocument;
  globalThis.fetch = fetchImpl;
  Date.now = () => now;

  return {
    advance(ms) {
      now += ms;
    },
    setHidden(value) {
      mockDocument.hidden = value;
    },
    activeIntervalCount() {
      return intervals.size;
    },
    visibilityListenerCount() {
      return docListeners.get('visibilitychange')?.size ?? 0;
    },
    async triggerInterval() {
      for (const { fn } of [...intervals.values()]) {
        await fn();
      }
      await flushMicrotasks();
    },
    async triggerVisibilityChange() {
      for (const fn of [...(docListeners.get('visibilitychange') ?? [])]) {
        await fn();
      }
      await flushMicrotasks();
    },
    restore() {
      globalThis.window = prevWindow;
      globalThis.document = prevDocument;
      globalThis.fetch = prevFetch;
      Date.now = prevDateNow;
    },
  };
}

test('useOnlineCount does not emit redundant null on initial beat and updates on valid response', async () => {
  const counts = [];
  let fetchCalls = 0;
  let resolveFetch;

  const env = withPresenceEnv({
    fetchImpl: () => {
      fetchCalls += 1;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    },
  });

  try {
    const stop = subscribeOnlineCount((value) => counts.push(value));
    assert.equal(fetchCalls, 1);
    assert.deepEqual(counts, [], 'initial beat should not redundantly emit null');

    resolveFetch(jsonResponse({ count: 12 }));
    await flushMicrotasks();
    assert.deepEqual(counts, [12]);

    stop();
    assert.equal(env.activeIntervalCount(), 0);
    assert.equal(env.visibilityListenerCount(), 0);
  } finally {
    env.restore();
  }
});

for (const [label, response] of [
  ['404 Not Found', jsonResponse({ error: 'missing' }, 404)],
  ['405 Method Not Allowed', jsonResponse({ error: 'method' }, 405)],
  ['501 Not Implemented', jsonResponse({ error: 'unimplemented' }, 501)],
  ['200 text/html SPA fallback', jsonResponse('<!doctype html>', 200, 'text/html; charset=utf-8')],
]) {
  test(`useOnlineCount permanently stops heartbeats on static host (${label}) before first valid response`, async () => {
    const counts = [];
    let fetchCalls = 0;

    const env = withPresenceEnv({
      fetchImpl: async () => {
        fetchCalls += 1;
        return response;
      },
    });

    try {
      const stop = subscribeOnlineCount((value) => counts.push(value));
      await flushMicrotasks();

      assert.equal(fetchCalls, 1);
      assert.deepEqual(counts, []);
      assert.equal(env.activeIntervalCount(), 0, 'interval should be cleared');
      assert.equal(env.visibilityListenerCount(), 0, 'visibility listener should be removed');

      env.advance(95_000);
      await env.triggerInterval();
      await env.triggerVisibilityChange();
      assert.equal(fetchCalls, 1, 'no further heartbeats after static-host stop');
      stop();
    } finally {
      env.restore();
    }
  });
}

test('useOnlineCount clears stale count on errors/malformed replies and recovers after server support is confirmed', async () => {
  const counts = [];
  const responses = [
    () => Promise.resolve(jsonResponse({ count: 7 })),
    () => Promise.resolve(jsonResponse({ error: 'not found' }, 404)),
    () => Promise.resolve(jsonResponse({ count: 9 })),
    () => Promise.resolve(jsonResponse('<!doctype html>', 200, 'text/html')),
    () => Promise.resolve(jsonResponse({ count: -1 })),
    () => Promise.resolve(jsonResponse(new SyntaxError('bad json'))),
    () => Promise.reject(new Error('offline')),
    () => Promise.resolve(jsonResponse({ count: 15 })),
  ];
  let idx = 0;

  const env = withPresenceEnv({
    fetchImpl: () => responses[idx++](),
  });

  try {
    const stop = subscribeOnlineCount((value) => counts.push(value));
    await flushMicrotasks();
    assert.deepEqual(counts, [7]);

    // 404 after a real backend responded clears stale count but keeps polling.
    env.advance(90_000);
    await env.triggerInterval();
    assert.deepEqual(counts, [7, null]);
    assert.equal(env.activeIntervalCount(), 1);

    // Recovers on next healthy beat.
    env.advance(90_000);
    await env.triggerInterval();
    assert.deepEqual(counts, [7, null, 9]);

    // HTML response, negative count, malformed JSON, and network error all clear stale count without stopping.
    for (let i = 0; i < 4; i++) {
      env.advance(90_000);
      await env.triggerInterval();
      assert.equal(counts.at(-1), null);
      assert.equal(env.activeIntervalCount(), 1);
    }

    // Recovers again when backend comes back.
    env.advance(90_000);
    await env.triggerInterval();
    assert.equal(counts.at(-1), 15);

    stop();
  } finally {
    env.restore();
  }
});

test('useOnlineCount clears stale count immediately after a long resume gap and throttles short resume gaps', async () => {
  const counts = [];
  let fetchCalls = 0;
  let pendingResolve;

  const env = withPresenceEnv({
    fetchImpl: () => {
      fetchCalls += 1;
      if (fetchCalls === 1) return Promise.resolve(jsonResponse({ count: 5 }));
      return new Promise((resolve) => {
        pendingResolve = resolve;
      });
    },
  });

  try {
    const stop = subscribeOnlineCount((value) => counts.push(value));
    await flushMicrotasks();
    assert.deepEqual(counts, [5]);

    // Short visibility resume (< 20s) is throttled.
    env.advance(10_000);
    await env.triggerVisibilityChange();
    assert.equal(fetchCalls, 1);
    assert.deepEqual(counts, [5]);

    // Long resume gap (> 2 * 90s) clears stale count immediately before the fetch resolves.
    env.advance(185_000);
    const resumePromise = env.triggerVisibilityChange();
    assert.equal(fetchCalls, 2);
    assert.deepEqual(counts, [5, null]);

    pendingResolve(jsonResponse({ count: 8 }));
    await resumePromise;
    assert.deepEqual(counts, [5, null, 8]);

    stop();
  } finally {
    env.restore();
  }
});

test('useOnlineCount aborts in-flight requests on overlapping beats and unmount without mutating state', async () => {
  const counts = [];
  const signals = [];
  const resolvers = [];

  const env = withPresenceEnv({
    fetchImpl: (_url, init) => {
      signals.push(init.signal);
      return new Promise((resolve) => {
        resolvers.push(resolve);
      });
    },
  });

  try {
    const stop = subscribeOnlineCount((value) => counts.push(value));
    assert.equal(signals.length, 1);
    assert.equal(signals[0].aborted, false);

    // Next beat aborts the first in-flight request.
    env.advance(90_000);
    const secondBeat = env.triggerInterval();
    assert.equal(signals.length, 2);
    assert.equal(signals[0].aborted, true);
    assert.equal(signals[1].aborted, false);

    // Late resolution of aborted first request is ignored.
    resolvers[0](jsonResponse({ count: 99 }));
    await flushMicrotasks();
    assert.deepEqual(counts, []);

    // Unmount aborts the second request and late resolution is ignored.
    stop();
    assert.equal(signals[1].aborted, true);
    resolvers[1](jsonResponse({ count: 42 }));
    await secondBeat;
    assert.deepEqual(counts, []);
  } finally {
    env.restore();
  }
});

test('useOnlineCount skips presence heartbeats in OBS mode', async () => {
  let fetchCalls = 0;
  const env = withPresenceEnv({
    search: '?obs=1',
    fetchImpl: async () => {
      fetchCalls += 1;
      return jsonResponse({ count: 1 });
    },
  });

  try {
    const stop = subscribeOnlineCount(() => {});
    await flushMicrotasks();
    assert.equal(fetchCalls, 0);
    assert.equal(env.activeIntervalCount(), 0);
    assert.equal(env.visibilityListenerCount(), 0);
    stop();
  } finally {
    env.restore();
  }
});
