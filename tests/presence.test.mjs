import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_PRESENCE_SESSIONS, PRESENCE_TTL_MS, touchPresence } from '../server/presenceCore.ts';
import {
  PRESENCE_ID_KEY,
  PRESENCE_ID_PATTERN,
  createPresenceId,
  getOrCreatePresenceId,
} from '../src/bridge/presenceId.ts';

test('presence counts a live session and drops an expired one', () => {
  const sessions = new Map([
    ['stale-session', 1_000],
    ['kept-session1', 50_000],
  ]);
  const count = touchPresence(sessions, 'fresh-session', 50_000);
  assert.equal(count, 2);
  assert.equal(sessions.has('stale-session'), false);
  assert.equal(PRESENCE_TTL_MS, 45_000);
});

test('presence ignores ids that are not a session token', () => {
  const sessions = new Map();
  assert.equal(touchPresence(sessions, 'no', 1), 0);
  assert.equal(touchPresence(sessions, '', 1), 0);
});

test('presence caps active sessions to prevent unbounded DO storage growth', () => {
  const sessions = new Map();
  for (let i = 0; i < MAX_PRESENCE_SESSIONS + 25; i++) {
    touchPresence(sessions, `session-${String(i).padStart(6, '0')}`, 100_000 + i);
  }
  assert.equal(sessions.size, MAX_PRESENCE_SESSIONS);
  assert.equal(sessions.has('session-000000'), false);
  assert.equal(sessions.has(`session-${String(MAX_PRESENCE_SESSIONS + 24).padStart(6, '0')}`), true);
});

test('createPresenceId falls back cleanly when crypto.randomUUID is unavailable (non-HTTPS LAN)', () => {
  const uuidV4Re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  const fromRandomUuid = createPresenceId({
    randomUUID: () => '11111111-2222-4333-8444-555555555555',
  });
  assert.equal(fromRandomUuid, '11111111-2222-4333-8444-555555555555');

  const fromGetRandomValues = createPresenceId({
    randomUUID: undefined,
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      for (let i = 0; i < view.length; i++) view[i] = i + 1;
      return arr;
    },
  });
  assert.match(fromGetRandomValues, uuidV4Re);
  assert.match(fromGetRandomValues, PRESENCE_ID_PATTERN);

  const fromMathRandom = createPresenceId(undefined);
  assert.match(fromMathRandom, uuidV4Re);
  assert.match(fromMathRandom, PRESENCE_ID_PATTERN);

  const sessions = new Map();
  assert.equal(touchPresence(sessions, fromGetRandomValues, 10_000), 1);
  assert.equal(touchPresence(sessions, fromMathRandom, 10_000), 2);
});

test('getOrCreatePresenceId persists valid IDs and survives storage + insecure-context errors', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
  const insecureCrypto = {
    randomUUID: undefined,
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      view.fill(0xab);
      return arr;
    },
  };

  const first = getOrCreatePresenceId(storage, insecureCrypto);
  const second = getOrCreatePresenceId(storage, insecureCrypto);
  assert.equal(first, second);
  assert.equal(map.get(PRESENCE_ID_KEY), first);

  map.set(PRESENCE_ID_KEY, 'bad!');
  const replaced = getOrCreatePresenceId(storage, insecureCrypto);
  assert.match(replaced, PRESENCE_ID_PATTERN);
  assert.equal(map.get(PRESENCE_ID_KEY), replaced);

  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const fallbackId = getOrCreatePresenceId(throwingStorage, { randomUUID: undefined });
  assert.match(fallbackId, PRESENCE_ID_PATTERN);
});
