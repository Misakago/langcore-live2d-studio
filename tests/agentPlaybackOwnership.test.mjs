import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { WebSocket, WebSocketServer } from 'ws';
import { createAgentDriverCore, AGENT_WS_PATH } from '../server/agentDriverCore.ts';
import { AgentDriverEngine } from '../src/engine/agentDriver.ts';
import { AGENT_QUEUE_CAPACITY } from '../src/types/agentDriver.ts';
import { createDefaultParams } from '../src/types/live2d.ts';
import pack from '../src/characters/langcore/pack.json' with { type: 'json' };

async function until(predicate) {
  const end = Date.now() + 3000;
  while (!predicate()) {
    assert.ok(Date.now() < end, 'Timed out waiting for playback');
    await wait(10);
  }
}

async function bridge(t, coreOptions = {}) {
  const root = mkdtempSync(join(tmpdir(), 'agent-ownership-'));
  const core = createAgentDriverCore({ projectRoot: root, ...coreOptions });
  const server = createServer((req, res) => core.handleHttpRequest(req, res));
  const sockets = new WebSocketServer({ server, path: AGENT_WS_PATH });
  sockets.on('connection', (ws, req) => {
    core.handleWsConnection(ws, new URL(req.url, 'http://localhost').searchParams.get('role'));
  });
  const engines = [];
  t.after(async () => {
    for (const engine of engines) engine.dispose();
    for (const ws of sockets.clients) ws.terminate();
    sockets.close();
    await core.dispose();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const base = 'http://' + host + '/api/agent/';
  const url = (role) => 'ws://' + host + AGENT_WS_PATH + '?role=' + role;
  const status = core.getStatus;
  const post = async (path, body) => {
    const res = await fetch(base + path, { method: 'POST', body: JSON.stringify(body) });
    assert.equal(res.status, 200);
    return res.json();
  };
  const connect = async (role) => {
    const before = status().connectedClients;
    const engine = new AgentDriverEngine({
      role,
      getCapabilities: () => ({
        role, characterId: pack.id, availableCharacters: [pack.id],
        expressions: [], props: [], canRecord: typeof MediaRecorder !== 'undefined',
      }),
    });
    engines.push(engine);
    engine.connect(url(role));
    await until(() => status().clients.filter((c) => c.characterId === pack.id).length === before + 1);
    return engine;
  };
  return { base, url, server, root, status, post, connect, sockets };
}

test('the same renderer reconnects without replaying work from the lost connection', { timeout: 10000 }, async (t) => {
  const { connect, sockets, post, status } = await bridge(t);
  await connect('studio');
  const initial = status().primaryClientId;
  await post('perform', { requestId: 'old', durationSec: 30 });
  await post('perform', { requestId: 'pending', durationSec: 30 });
  await until(() => status().queueLength === 1);
  const [socket] = sockets.clients;
  socket.terminate();
  await until(() => status().connectedClients === 0);
  await until(() => status().clients.some((c) => c.clientId !== initial && c.characterId === pack.id));
  await post('perform', { requestId: 'new', durationSec: 30 });
  await until(() => status().lastEvent?.requestId === 'new');
  assert.equal(status().activeRequestId, 'new');
  assert.equal(status().queueLength, 0);
});

test('a primary interruption follows pending work across a handoff and preserves role-specific clips', { timeout: 10000 }, async (t) => {
  const { post, connect, status } = await bridge(t);
  const studio = await connect('studio');
  await post('perform', { requestId: 'old', durationSec: 30 });
  await post('perform', { requestId: 'pending', durationSec: 30 });
  await post('perform', { requestId: 'studio-only', target: 'studio', durationSec: 30 });
  await until(() => status().activeRequestId === 'old' && status().queueLength === 2);

  const pet = await connect('pet');
  await post('perform', { requestId: 'new', mode: 'interrupt', durationSec: 30 });
  await until(() => status().activeRequestId === 'new' && status().queueLength === 0);
  await post('interrupt', { target: 'pet' });
  await until(() => status().activeRequestId === 'studio-only');
  assert.equal(status().queueLength, 0);

  studio.setPaused(true);
  await until(() => status().clients.find((c) => c.role === 'studio').paused);
  await post('perform', { requestId: 'pet-active', durationSec: 30 });
  await post('perform', { requestId: 'pet-next', durationSec: 30 });
  await until(() => status().queueLength === 1);
  const state = await post('state', { target: 'studio', state: 'listening' });
  await until(() => status().lastEvent?.requestId === state.requestId);
  assert.equal(status().activeRequestId, 'pet-active');
  assert.equal(status().queueLength, 1);
  pet.dispose();
  await until(() => status().connectedClients === 1);
  assert.equal(status().activeRequestId, null);
  assert.equal(status().queueLength, 0);
});

test('a bystander leaving preserves the live queue and the final owner leaving clears it', { timeout: 10000 }, async (t) => {
  const { post, connect, status } = await bridge(t);
  const studio = await connect('studio');
  const pet = await connect('pet');
  for (const requestId of ['live', 'one', 'two']) {
    await post('perform', { target: 'studio', durationSec: 30, requestId });
  }
  await until(() => status().queueLength === 2);
  pet.dispose();
  await until(() => status().connectedClients === 1);
  assert.equal(status().activeRequestId, 'live');
  assert.equal(status().queueLength, 2);
  studio.dispose();
  await until(() => status().connectedClients === 0);
  assert.equal(status().activeRequestId, null);
  assert.equal(status().queueLength, 0);
});

test('a broadcast mirror finishing cannot clear the active clip of the owner', { timeout: 10000 }, async (t) => {
  const { post, connect, status } = await bridge(t);
  const mirror = await connect('studio');
  const owner = await connect('pet');
  const result = await post('perform', { target: 'all', durationSec: 0.25 });
  assert.equal(result.deliveredTo, 2);
  await until(() => status().lastEvent?.clientId === result.audioOwnerClientId && mirror.isActive());
  await wait(300);
  mirror.sample(createDefaultParams(), 0.016);
  // A same-socket state acknowledgement ensures the mirror's preceding events arrived.
  const ack = await post('state', { target: 'studio', state: 'listening' });
  await until(() => status().lastEvent?.requestId === ack.requestId);
  assert.equal(status().activeRequestId, result.requestId);
  owner.sample(createDefaultParams(), 0.016);
  await until(() => status().activeRequestId === null);
  assert.equal(status().lastEvent.clientId, result.audioOwnerClientId);
});

function recordings(t) {
  // Encode a frame from the default pack. The bridge itself does not require a local encoder.
  const encode = (size) => spawnSync('ffmpeg', [
    '-v', 'error', '-i', 'public/model/avatar.png', '-vf', 'scale=' + size + ':-2',
    '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', 'libvpx', '-threads', '2', '-f', 'webm', 'pipe:1',
  ]);
  const original = encode(96);
  if (original.error?.code === 'ENOENT') return t.skip('ffmpeg is unavailable');
  const newer = encode(128);
  for (const file of [original, newer]) assert.equal(file.status, 0, file.stderr.toString());
  return { original: original.stdout, newer: newer.stdout };
}

async function beginUpload(t, server, url, bytes) {
  const started = once(server, 'request', { signal: t.signal });
  const stream = request(url, { method: 'POST' });
  t.after(() => stream.destroy());
  const response = once(stream, 'response', { signal: t.signal });
  stream.write(bytes.subarray(0, 64));
  await started;
  return async () => {
    stream.end(bytes.subarray(64));
    const [res] = await response;
    res.resume();
    return res.statusCode;
  };
}

async function recordingClient(url, status, legacy = false) {
  const ws = new WebSocket(url('studio'));
  await once(ws, 'message');
  ws.send(JSON.stringify({
    type: 'hello',
    capabilities: {
      role: 'studio', characterId: pack.id, availableCharacters: [pack.id],
      expressions: [], props: [], canRecord: true, ...(!legacy && { supportsPlaybackId: true }),
    },
  }));
  await until(() => status().clients[0].characterId === pack.id);
  return ws;
}

test('a legacy renderer can acknowledge playback but cannot replace a recording by path alone', { timeout: 10000 }, async (t) => {
  const { base, url, status, post } = await bridge(t);
  const ws = await recordingClient(url, status, true);
  assert.equal(status().clients[0].canRecord, false);
  const incoming = once(ws, 'message', { signal: t.signal });
  await post('perform', { requestId: 'line' });
  const { requestId } = JSON.parse((await incoming)[0]);
  const report = (event) => ws.send(JSON.stringify({ type: 'event', requestId, event, ts: Date.now() }));
  report('started');
  await until(() => status().activeRequestId === requestId);
  const rejected = async (body) => {
    const res = await fetch(base + 'perform', { method: 'POST', body: JSON.stringify(body) });
    assert.equal(res.status, 409);
    return (await res.json()).error;
  };
  assert.equal(await rejected({ requestId }), 'REQUEST_ID_IN_USE');
  assert.equal(await rejected({ mode: 'interrupt', record: { outputPath: 'line.webm' } }), 'RECORDING_REQUIRES_PLAYBACK_ID');
  assert.equal(status().activeRequestId, requestId);
  report('done');
  await until(() => status().activeRequestId === null);
  assert.equal((await post('perform', { requestId })).deliveredTo, 1);
});

for (const [legacy, mode] of [[true, 'queue'], [false, 'queue'], [false, 'interrupt']]) {
  test(`a silent ${legacy ? 'legacy' : 'modern'} renderer cannot accumulate unacknowledged ${mode} requests`,
    { timeout: 10000 }, async (t) => {
      const { base, url, status, post } = await bridge(t);
      const ws = await recordingClient(url, status, legacy);
      const received = [];
      ws.on('message', (raw) => received.push(JSON.parse(raw)));
      for (let i = 0; i <= AGENT_QUEUE_CAPACITY; i++) await post('perform', { mode });
      for (const nextMode of ['queue', 'interrupt']) {
        const full = await fetch(base + 'perform', { method: 'POST', body: JSON.stringify({ mode: nextMode }) });
        assert.equal(full.status, 429);
        assert.equal((await full.json()).deliveredTo, 0);
      }
      const marker = await post('state', { state: 'listening' });
      await until(() => received.some((m) => m.requestId === marker.requestId));
      const sent = received.filter((m) => m.type === 'perform');
      assert.equal(sent.length, AGENT_QUEUE_CAPACITY + 1);
      // A rejected interrupt must not invalidate the last accepted request.
      const { requestId, playbackId } = sent.at(-1);
      ws.send(JSON.stringify({ type: 'event', event: 'started', requestId, playbackId: legacy ? undefined : playbackId }));
      await until(() => status().activeRequestId === requestId);
      if (!legacy) assert.equal((await post('perform', {})).deliveredTo, 1);
      ws.close();
      await until(() => status().connectedClients === 0);
      await recordingClient(url, status, legacy);
      assert.equal((await post('perform', {})).deliveredTo, 1);
    });
}

test('an acknowledged full queue still accepts replacements and can be interrupted', { timeout: 10000 }, async (t) => {
  const { connect, post, status } = await bridge(t);
  await connect('studio');
  await post('perform', { requestId: 'active', durationSec: 30 });
  for (let i = 0; i < AGENT_QUEUE_CAPACITY; i++) await post('perform', { durationSec: 30 });
  await until(() => status().activeRequestId === 'active' && status().queueLength === AGENT_QUEUE_CAPACITY);
  const extra = await post('perform', { durationSec: 30 });
  await until(() => status().lastEvent?.requestId === extra.requestId);
  assert.equal(status().queueLength, AGENT_QUEUE_CAPACITY);
  const replacement = await post('perform', { mode: 'interrupt', durationSec: 30 });
  await until(() => status().activeRequestId === replacement.requestId);
  assert.equal(status().queueLength, 0);
});

test('queued receipts alone cannot grow the live playback list indefinitely', { timeout: 10000 }, async (t) => {
  const { base, url, status } = await bridge(t);
  const ws = await recordingClient(url, status);
  ws.on('message', (raw) => {
    const { type, requestId, playbackId } = JSON.parse(raw);
    if (type === 'perform') ws.send(JSON.stringify({ type: 'event', requestId, playbackId, event: 'queued' }));
  });
  // Even a renderer that never retires a clip should fit within its own
  // active clip + FIFO and the bridge's outstanding delivery window.
  const capacity = AGENT_QUEUE_CAPACITY + 1;
  for (let i = 1; i <= 2 * capacity + 1; i++) {
    const response = await fetch(base + 'perform', { method: 'POST', body: '{}' });
    const reply = await response.json();
    if (response.status === 429) {
      assert.equal(reply.error, 'CLIENT_QUEUE_FULL');
      assert.equal(reply.deliveredTo, 0);
      return;
    }
    assert.equal(response.status, 200);
    if (i % capacity === 0) await until(() => status().lastEvent?.requestId === reply.requestId);
  }
  assert.fail('queued clips accumulated past both windows');
});

test('a superseded recording cannot publish even if its upload was already in progress', { timeout: 10000 }, async (t) => {
  const clips = recordings(t);
  if (!clips) return;
  const { base, server, url, root, post, status } = await bridge(t);
  const ws = await recordingClient(url, status);
  const take = async (outputPath) => {
    const incoming = once(ws, 'message', { signal: t.signal });
    await post('perform', { mode: 'interrupt', requestId: 'retry', record: { outputPath } });
    const [raw] = await incoming;
    const { playbackId } = JSON.parse(raw);
    return base + 'upload-export?' + new URLSearchParams({ path: outputPath, playbackId });
  };
  const oldUrl = await take('exports/take.webm');
  const finishOld = await beginUpload(t, server, oldUrl, clips.original);
  const nextUrl = await take('take.webm');
  const saved = await fetch(nextUrl, { method: 'POST', body: clips.newer });
  assert.equal(saved.status, 200);
  assert.equal(await finishOld(), 409);
  assert.equal((await fetch(oldUrl, { method: 'POST', body: clips.original })).status, 409);
  assert.deepEqual(readdirSync(join(root, 'exports')), ['take.webm']);
  assert.deepEqual(readFileSync(join(root, 'exports', 'take.webm')), clips.newer);
});

test('a direct stream cannot reclaim a completed export, and stop leaves finished clips saving', { timeout: 10000 }, async (t) => {
  const clips = recordings(t);
  if (!clips) return;
  const { base, server, url, root, post, status } = await bridge(t);
  const direct = base + 'upload-export?path=exports/take.webm';
  const finishDirect = await beginUpload(t, server, direct, clips.original);
  const ws = await recordingClient(url, status);
  const incoming = once(ws, 'message', { signal: t.signal });
  await post('perform', { record: { outputPath: 'take.webm' } });
  const { requestId, playbackId } = JSON.parse((await incoming)[0]);
  const report = (event) => ws.send(JSON.stringify({ type: 'event', requestId, playbackId, event, ts: Date.now() }));
  report('started');
  report('done');
  await until(() => status().lastEvent?.event === 'done');
  const finishManaged = await beginUpload(t, server, direct + '&playbackId=' + playbackId, clips.newer);
  // A finished take must neither occupy the playback window nor be revoked
  // by a replacement rejected before dispatch.
  for (let i = 0; i <= AGENT_QUEUE_CAPACITY; i++) await post('perform', {});
  const rejected = await fetch(base + 'perform', {
    method: 'POST',
    body: JSON.stringify({ mode: 'interrupt', record: { outputPath: 'take.webm' } }),
  });
  assert.equal(rejected.status, 429);
  assert.equal((await rejected.json()).deliveredTo, 0);
  await post('stop', {});
  assert.equal(await finishManaged(), 200);
  report('exported');
  await until(() => status().lastEvent?.event === 'exported');
  assert.equal(await finishDirect(), 409);
  assert.deepEqual(readdirSync(join(root, 'exports')), ['take.webm']);
  assert.deepEqual(readFileSync(join(root, 'exports', 'take.webm')), clips.newer);
  assert.equal((await fetch(direct, { method: 'POST', body: clips.original })).status, 200);
});

test('a disconnected owner may finish only a completed recording with no newer claim', { timeout: 10000 }, async (t) => {
  const clips = recordings(t);
  if (!clips) return;
  const { base, url, server, root, post, status } = await bridge(t);
  const take = async (ws, outputPath, done) => {
    const incoming = once(ws, 'message', { signal: t.signal });
    await post('perform', { record: { outputPath } });
    const { requestId, playbackId } = JSON.parse((await incoming)[0]);
    const report = (event) => ws.send(JSON.stringify({ type: 'event', requestId, playbackId, event, ts: Date.now() }));
    report('started');
    if (done) report('done');
    await until(() => status().lastEvent?.requestId === requestId && status().lastEvent.event === (done ? 'done' : 'started'));
    return base + 'upload-export?' + new URLSearchParams({ path: outputPath, playbackId });
  };
  const first = await recordingClient(url, status);
  const finished = await take(first, 'finished.webm', true);
  const finish = await beginUpload(t, server, finished, clips.original);
  const old = await take(first, 'retry.webm', true);
  const unfinished = await take(first, 'incomplete.webm', false);
  first.terminate();
  await until(() => status().connectedClients === 0);
  const second = await recordingClient(url, status);
  const replacement = await take(second, 'exports/retry.webm', true);
  const upload = async (endpoint, body) => (await fetch(endpoint, { method: 'POST', body })).status;
  assert.equal(await upload(unfinished, clips.original), 409);
  assert.equal(await upload(old, clips.original), 409);
  assert.equal(await finish(), 200);
  assert.equal(await upload(finished, clips.newer), 409);
  assert.equal(await upload(replacement, clips.newer), 200);
  assert.deepEqual(readdirSync(join(root, 'exports')).sort(), ['finished.webm', 'retry.webm']);
  assert.deepEqual(readFileSync(join(root, 'exports', 'finished.webm')), clips.original);
  assert.deepEqual(readFileSync(join(root, 'exports', 'retry.webm')), clips.newer);
});

test('connected done-without-upload claims are bounded and expire without breaking in-flight uploads', { timeout: 10000 }, async (t) => {
  const uploadGraceMs = 450;
  const { base, url, server, root, post, status } = await bridge(t, { uploadGraceMs });
  const ws = await recordingClient(url, status);

  const dispatchAndDone = async (outputPath, waitForDone = true) => {
    const incoming = once(ws, 'message', { signal: t.signal });
    await post('perform', { record: { outputPath } });
    const { requestId, playbackId } = JSON.parse((await incoming)[0]);
    const report = (event) => ws.send(JSON.stringify({ type: 'event', requestId, playbackId, event, ts: Date.now() }));
    report('started');
    report('done');
    if (waitForDone) {
      await until(() => status().lastEvent?.requestId === requestId && status().lastEvent.event === 'done');
    }
    return {
      requestId,
      playbackId,
      report,
      uploadUrl: base + 'upload-export?' + new URLSearchParams({ path: outputPath, playbackId }),
    };
  };

  // Start one real in-flight upload whose body will stay open longer than uploadGraceMs.
  const inflight = await dispatchAndDone('inflight.webm');
  const inflightPayload = Buffer.from('inflight-recording-payload');
  const finishInflight = await beginUpload(t, server, inflight.uploadUrl, inflightPayload);

  // Fill the remaining upload window with connected done-without-upload claims.
  const abandoned = [];
  for (let i = 0; i < AGENT_QUEUE_CAPACITY; i++) {
    abandoned.push(await dispatchAndDone(`stale-${i}.webm`, i === AGENT_QUEUE_CAPACITY - 1));
  }

  // Upload window is now saturated: another recording is rejected with 429,
  // while normal non-recording playback remains unaffected.
  const capped = await fetch(base + 'perform', {
    method: 'POST',
    body: JSON.stringify({ record: { outputPath: 'overflow.webm' } }),
  });
  assert.equal(capped.status, 429);
  assert.equal((await capped.json()).error, 'CLIENT_QUEUE_FULL');

  const nonRecording = await post('perform', { requestId: 'non-rec' });
  assert.equal(nonRecording.ok, true);
  ws.send(JSON.stringify({ type: 'event', requestId: 'non-rec', event: 'done', ts: Date.now() }));

  // Wait past uploadGraceMs so abandoned connected claims retire safely.
  await wait(uploadGraceMs + 150);

  // Retired claims can no longer publish, and the upload window has recovered.
  const lateRes = await fetch(abandoned[0].uploadUrl, { method: 'POST', body: Buffer.from('too-late') });
  assert.equal(lateRes.status, 409);
  assert.equal((await lateRes.json()).error, 'EXPORT_SUPERSEDED');

  const fresh = await dispatchAndDone('fresh.webm');
  const freshPayload = Buffer.from('fresh-recording-payload');
  assert.equal((await fetch(fresh.uploadUrl, { method: 'POST', body: freshPayload })).status, 200);
  fresh.report('exported');
  await until(() => status().lastEvent?.requestId === fresh.requestId && status().lastEvent.event === 'exported');

  // Meanwhile, the long-running in-flight upload kept its grace across expiry and still commits cleanly.
  assert.equal(await finishInflight(), 200);
  inflight.report('exported');
  await until(() => status().lastEvent?.requestId === inflight.requestId && status().lastEvent.event === 'exported');

  assert.deepEqual(readdirSync(join(root, 'exports')).sort(), ['fresh.webm', 'inflight.webm']);
  assert.deepEqual(readFileSync(join(root, 'exports', 'inflight.webm')), inflightPayload);
  assert.deepEqual(readFileSync(join(root, 'exports', 'fresh.webm')), freshPayload);
});

test('state replay isolates studio and pet roles, scopes look retirement, and tracks latestRecording independently', async (t) => {
  const { root, base, url, status, post } = await bridge(t);
  const openRaw = async (role) => {
    const ws = new WebSocket(url(role));
    const msgs = [];
    ws.on('message', (raw) => msgs.push(JSON.parse(raw.toString())));
    await once(ws, 'open');
    t.after(() => { if (ws.readyState === WebSocket.OPEN) ws.terminate(); });
    return { ws, msgs };
  };

  // Studio-only state must not replay to Pet, and Pet-only state must not replay to Studio
  await post('state', { target: 'studio', state: 'thinking', characterId: 'sori', expression: 'happy' });
  await post('state', { target: 'pet', state: 'listening', characterId: 'lana', expression: 'smile' });

  const { ws: petWs, msgs: petMsgs } = await openRaw('pet');
  await until(() => petMsgs.some((m) => m.type === 'state'));
  const petState = petMsgs.find((m) => m.type === 'state');
  assert.equal(petState.payload.characterId, 'lana');
  assert.equal(petState.payload.state, 'listening');

  const { ws: studioWs, msgs: studioMsgs } = await openRaw('studio');
  await until(() => studioMsgs.some((m) => m.type === 'state'));
  const studioState = studioMsgs.find((m) => m.type === 'state');
  assert.equal(studioState.payload.characterId, 'sori');
  assert.equal(studioState.payload.state, 'thinking');

  // Pet leaving 'lana' must retire Pet's cached look without touching Studio's cached 'sori' look
  petWs.send(JSON.stringify({ type: 'capabilities', capabilities: { characterId: 'lana', supportsPlaybackId: true } }));
  await until(() => status().clients.find((c) => c.role === 'pet')?.characterId === 'lana');
  petWs.send(JSON.stringify({ type: 'capabilities', capabilities: { characterId: 'kuroha', supportsPlaybackId: true } }));
  await until(() => status().clients.find((c) => c.role === 'pet')?.characterId === 'kuroha');

  const { msgs: pet2Msgs } = await openRaw('pet');
  await until(() => pet2Msgs.some((m) => m.type === 'state'));
  assert.equal(pet2Msgs.find((m) => m.type === 'state').payload.characterId, undefined);

  const { ws: studio2Ws, msgs: studio2Msgs } = await openRaw('studio');
  await until(() => studio2Msgs.some((m) => m.type === 'state'));
  assert.equal(studio2Msgs.find((m) => m.type === 'state').payload.characterId, 'sori');

  // Disconnect earlier studio sockets before testing offline reset -> reconnect replay and recording
  studioWs.close();
  studio2Ws.close();
  await until(() => status().clients.every((c) => c.role !== 'studio'));

  // Offline reset replays state:'idle' to reconnecting clients
  await post('interrupt', { target: 'studio', resetState: true });
  const { ws: studio3Ws, msgs: studio3Msgs } = await openRaw('studio');
  await until(() => studio3Msgs.some((m) => m.type === 'state'));
  assert.equal(studio3Msgs.find((m) => m.type === 'state').payload.state, 'idle');

  // latestRecording tracks pending -> exported independently of playback completion and ignores late receipts
  studio3Ws.send(JSON.stringify({ type: 'hello', capabilities: { characterId: 'sori', supportsPlaybackId: true } }));
  await until(() => status().clients.some((c) => c.characterId === 'sori' && c.supportsPlaybackId));
  const recPerform = await post('perform', { target: 'studio', requestId: 'rec-status-1', record: { outputPath: 'rec1.webm' } });
  assert.equal(recPerform.ok, true);
  assert.deepEqual(status().latestRecording, { requestId: 'rec-status-1', state: 'pending' });

  await until(() => studio3Msgs.some((m) => m.type === 'perform' && m.requestId === 'rec-status-1'));
  const pbId = studio3Msgs.find((m) => m.type === 'perform' && m.requestId === 'rec-status-1').playbackId;
  studio3Ws.send(JSON.stringify({ type: 'event', event: 'done', requestId: 'rec-status-1', playbackId: pbId, ts: Date.now() }));
  // Late 'started' receipt after entering uploading must not reopen active playback
  studio3Ws.send(JSON.stringify({ type: 'event', event: 'started', requestId: 'rec-status-1', playbackId: pbId, ts: Date.now() }));
  await wait(40);
  assert.equal(status().activeRequestId, null);
  assert.deepEqual(status().latestRecording, { requestId: 'rec-status-1', state: 'pending' });

  const uploadUrl = `${base}upload-export?path=rec1.webm&playbackId=${encodeURIComponent(pbId)}`;
  const upRes = await fetch(uploadUrl, { method: 'POST', body: Buffer.from('webm-bytes') });
  assert.equal(upRes.status, 200);
  assert.deepEqual(status().latestRecording, {
    requestId: 'rec-status-1',
    state: 'exported',
    outputPath: 'exports/rec1.webm',
  });
  assert.equal(readFileSync(join(root, 'exports', 'rec1.webm')).toString(), 'webm-bytes');

  // Verify recording error settles latestRecording to error state
  const recErr = await post('perform', { target: 'studio', requestId: 'rec-status-2', record: { outputPath: 'rec2.webm' } });
  assert.equal(recErr.ok, true);
  await until(() => studio3Msgs.some((m) => m.type === 'perform' && m.requestId === 'rec-status-2'));
  const pbId2 = studio3Msgs.find((m) => m.type === 'perform' && m.requestId === 'rec-status-2').playbackId;
  studio3Ws.send(JSON.stringify({
    type: 'event',
    event: 'error',
    component: 'recording',
    requestId: 'rec-status-2',
    playbackId: pbId2,
    detail: 'WebM unavailable',
    ts: Date.now(),
  }));
  await until(() => status().latestRecording?.state === 'error');
  assert.deepEqual(status().latestRecording, {
    requestId: 'rec-status-2',
    state: 'error',
    detail: 'WebM unavailable',
  });
});
