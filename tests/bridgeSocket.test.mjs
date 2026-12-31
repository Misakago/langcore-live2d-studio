import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { createServer } from 'vite';
import { ObsBridgeSocket } from '../src/bridge/obsBridgeClient.ts';

const WORKSPACE = path.resolve(import.meta.dirname, '..');

class MockWebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  constructor(url) {
    super();
    this.url = url;
    this.readyState = MockWebSocket.CONNECTING;
    this.bufferedAmount = 0;
    this.sent = [];
    this.throwOnSend = false;
  }

  addEventListener(type, listener) {
    this.on(type, listener);
  }

  send(raw) {
    if (this.throwOnSend) throw new Error('send failed');
    this.sent.push(JSON.parse(raw));
  }

  close() {
    if (this.readyState === MockWebSocket.CLOSED) return;
    this.readyState = MockWebSocket.CLOSED;
    this.emit('close');
  }
}

function installBrowserEnv(t) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevWs = globalThis.WebSocket;
  const listeners = new Set();
  const sockets = [];

  globalThis.window = { location: { protocol: 'http:', host: '127.0.0.1:5173' } };
  globalThis.document = {
    hidden: false,
    addEventListener(type, fn) {
      if (type === 'visibilitychange') listeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === 'visibilitychange') listeners.delete(fn);
    },
  };
  globalThis.WebSocket = class extends MockWebSocket {
    constructor(url) {
      super(url);
      sockets.push(this);
    }
  };

  t.after(() => {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    globalThis.WebSocket = prevWs;
  });

  return { sockets, listeners };
}

test('ObsBridgeSocket replays pending state, respects replayPendingOnReconnect=false, and drops backpressured frames', (t) => {
  const { sockets, listeners } = installBrowserEnv(t);

  // Default replayPendingOnReconnect=true: buffers offline state & send errors, replays on open.
  const connEvents = [];
  const sock = new ObsBridgeSocket('studio', () => {}, (c) => connEvents.push(c));
  assert.equal(listeners.size, 1);

  sock.sendState({ characterId: 'langcore', seq: 1 });
  sock.sendState({ characterId: 'langcore', seq: 2 });
  sock.sendFrame({ params: { ParamAngleX: 10 } }); // dropped while closed
  assert.equal(sockets[0].sent.length, 0);

  sockets[0].readyState = MockWebSocket.OPEN;
  sockets[0].emit('open');
  assert.deepEqual(connEvents, [true]);
  assert.deepEqual(sockets[0].sent, [{ type: 'state:sync', state: { characterId: 'langcore', seq: 2 } }]);

  // Backpressure drop (> 64 KiB) vs normal frame send.
  sockets[0].bufferedAmount = 64 * 1024 + 1;
  sock.sendFrame({ params: { ParamAngleX: 20 } });
  assert.equal(sockets[0].sent.length, 1);
  sockets[0].bufferedAmount = 0;
  sock.sendFrame({ params: { ParamAngleX: 25 } });
  assert.deepEqual(sockets[0].sent.at(-1), { type: 'frame:params', frame: { params: { ParamAngleX: 25 } } });

  // Send throw re-caches state; clearPendingState cancels it.
  sockets[0].throwOnSend = true;
  sock.sendState({ characterId: 'langcore', seq: 3 });
  sock.clearPendingState();
  sockets[0].throwOnSend = false;
  sockets[0].emit('open');
  assert.equal(sockets[0].sent.length, 2);

  sock.dispose();
  assert.equal(listeners.size, 0, 'dispose detaches visibilitychange listener');

  // replayPendingOnReconnect=false drops offline pending state before notifying connected.
  const sockNoReplay = new ObsBridgeSocket('studio', () => {}, undefined, { replayPendingOnReconnect: false });
  t.after(() => sockNoReplay.dispose());
  sockNoReplay.sendState({ characterId: 'langcore', seq: 9 });
  sockets[1].readyState = MockWebSocket.OPEN;
  sockets[1].emit('open');
  assert.equal(sockets[1].sent.length, 0);
});

test('petBridgeClient POST helpers preserve DEV response and error contracts', async (t) => {
  const vite = await createServer({
    root: WORKSPACE,
    configFile: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    define: { 'import.meta.env.DEV': 'true' },
  });
  t.after(() => vite.close());

  const { requestOpenPet, requestClosePet, requestPetCommand } = await vite.ssrLoadModule(
    '/src/bridge/petBridgeClient.ts'
  );

  // 1. Successful JSON response across all three helpers
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ ok: true, status: { available: true, open: true } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const openRes = await requestOpenPet({ characterId: 'langcore' });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.status?.open, true);
  assert.equal(calls[0].url, '/api/pet/open');
  assert.equal(calls[0].init.body, JSON.stringify({ state: { characterId: 'langcore' } }));

  const closeRes = await requestClosePet();
  assert.equal(closeRes.ok, true);
  assert.equal(calls[1].url, '/api/pet/close');
  assert.equal(calls[1].init.body, undefined);

  const cmdRes = await requestPetCommand('toggle-lock');
  assert.equal(cmdRes.ok, true);
  assert.equal(calls[2].url, '/api/pet/command');
  assert.equal(calls[2].init.body, JSON.stringify({ action: 'toggle-lock' }));

  // 2. Non-JSON error: requestOpenPet reports HTTP_<status>, others return { ok: false, status: undefined }
  t.mock.method(globalThis, 'fetch', async () => new Response('bad gateway', { status: 502 }));
  assert.deepEqual(await requestOpenPet({}), { ok: false, error: 'HTTP_502' });
  assert.deepEqual(await requestClosePet(), { ok: false, status: undefined });

  // 3. Network throw: requestOpenPet preserves error message, others return { ok: false }
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('ECONNREFUSED');
  });
  assert.deepEqual(await requestOpenPet({}), { ok: false, error: 'ECONNREFUSED' });
  assert.deepEqual(await requestClosePet(), { ok: false });
  assert.deepEqual(await requestPetCommand('toggle-lock'), { ok: false });
});
