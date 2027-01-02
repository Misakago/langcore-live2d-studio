import test from 'node:test';
import assert from 'node:assert/strict';
import { SpeechEngine, splitCloudText } from '../src/engine/speech.ts';

function createFakeAudioBuffer(durationSec = 0.5, sampleRate = 16000) {
  const length = Math.max(1, Math.round(durationSec * sampleRate));
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    // 440 Hz tone with leading/trailing silence so VAD finds a voiced island
    const t = i / sampleRate;
    data[i] = t > 0.08 && t < durationSec - 0.08 ? Math.sin(2 * Math.PI * 440 * t) * 0.45 : 0;
  }
  return {
    duration: durationSec,
    length,
    numberOfChannels: 1,
    sampleRate,
    getChannelData: () => data,
  };
}

function createMockAudioContextHarness(behavior = {}) {
  const instances = [];

  class MockAudioContext {
    constructor() {
      this.state = behavior.initialState ?? 'suspended';
      this.currentTime = 0;
      this.sampleRate = 16000;
      this.destination = { kind: 'destination' };
      this.resumeCalls = 0;
      this.closeCalls = 0;
      this.startedSources = [];
      this.createdAtSeq = behavior.trace ? behavior.trace.push('ctx:new') : 0;
      instances.push(this);
    }

    resume() {
      this.resumeCalls += 1;
      if (behavior.trace) behavior.trace.push('ctx:resume');
      if (behavior.onResume) {
        return behavior.onResume(this);
      }
      if (behavior.hangResume) {
        return new Promise(() => {});
      }
      if (behavior.keepSuspendedOnResume) {
        return Promise.resolve();
      }
      this.state = 'running';
      return Promise.resolve();
    }

    close() {
      this.closeCalls += 1;
      this.state = 'closed';
      if (behavior.trace) behavior.trace.push('ctx:close');
      return Promise.resolve();
    }

    decodeAudioData(buffer) {
      if (behavior.onDecode) {
        return behavior.onDecode(buffer, this);
      }
      if (behavior.decodeRejectWith !== undefined) {
        return Promise.reject(behavior.decodeRejectWith);
      }
      return Promise.resolve(createFakeAudioBuffer());
    }

    createBufferSource() {
      const ctx = this;
      const source = {
        buffer: null,
        onended: null,
        connect() {},
        start(when = 0) {
          ctx.startedSources.push({ source, when });
        },
        stop() {},
      };
      return source;
    }

    createAnalyser() {
      return {
        fftSize: 2048,
        smoothingTimeConstant: 0.45,
        frequencyBinCount: 1024,
        connect() {},
        getFloatFrequencyData(arr) {
          arr.fill(-100);
        },
      };
    }
  }

  return { MockAudioContext, instances };
}

function makeCloudEngine(options = {}) {
  const engine = new SpeechEngine({
    cloudTimeoutMs: 120,
    audioResumeTimeoutMs: 50,
    ...options,
  });
  engine.updateSettings({
    engine: 'cloud',
    cloudBaseUrl: 'https://mock-tts.example/v1',
    cloudApiKey: 'test-key',
    cloudModel: 'tts-1',
    cloudVoice: 'alloy',
  });
  return engine;
}

test('creates and resumes AudioContext synchronously before async fetch resolves (Safari/iOS gesture unlock)', async () => {
  const trace = [];
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'suspended',
    trace,
  });

  let resolveFetch;
  const fetchImpl = (_url, init) => {
    trace.push('fetch:called');
    assert.ok(init?.signal instanceof AbortSignal, 'fetch should receive an AbortSignal');
    return new Promise((resolve) => {
      resolveFetch = () =>
        resolve({
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(16),
        });
    });
  };

  const engine = makeCloudEngine({ fetchImpl, audioContextCtor: MockAudioContext });
  const speakPromise = engine.speak('Hello world');

  // Still in the synchronous turn after speak() was called — fetch has not resolved yet
  assert.deepEqual(trace, ['ctx:new', 'ctx:resume', 'fetch:called']);
  assert.equal(instances.length, 1);
  assert.equal(instances[0].resumeCalls, 1);
  assert.equal(engine.getSnapshot().status, 'preparing');

  resolveFetch();
  await speakPromise;

  assert.equal(engine.getSnapshot().status, 'speaking');
  assert.equal(instances[0].startedSources.length, 1);
  assert.equal(instances[0].closeCalls, 0);

  // Trigger natural playback end
  instances[0].startedSources[0].source.onended();
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(instances[0].closeCalls, 1);
});

test('does not hang when Safari/iOS AudioContext.resume() never settles, and closes the context', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'suspended',
    hangResume: true,
  });

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(16),
  });

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    audioResumeTimeoutMs: 35,
  });

  const t0 = performance.now();
  await engine.speak('Hello Safari');
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 1000, `expected bounded resume wait, took ${elapsed}ms`);
  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'timeout');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].startedSources.length, 0);
  assert.equal(instances[0].closeCalls, 1);
});

test('refuses to start playback when AudioContext stays suspended even if resume() resolves', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'suspended',
    keepSuspendedOnResume: true,
  });

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(16),
  });

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    audioResumeTimeoutMs: 30,
  });

  await engine.speak('Blocked autoplay');

  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'timeout');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].startedSources.length, 0);
  assert.equal(instances[0].closeCalls, 1);
});

test('closes AudioContext on every decodeAudioData failure (including Safari null rejections)', async () => {
  let attempt = 0;
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
    onDecode: () => {
      attempt += 1;
      return Promise.reject(attempt % 2 === 0 ? null : new Error('Unable to decode audio data'));
    },
  });

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(8),
  });

  const engine = makeCloudEngine({ fetchImpl, audioContextCtor: MockAudioContext });

  for (let i = 0; i < 5; i++) {
    await engine.speak(`bad audio ${i}`);
    const snap = engine.getSnapshot();
    assert.equal(snap.status, 'error');
    assert.ok(snap.error && snap.error.message.length > 0 && snap.error.message !== 'null');
  }

  assert.equal(instances.length, 5);
  for (const ctx of instances) {
    assert.equal(ctx.closeCalls, 1);
  }
});

test('closes AudioContext on HTTP error and on downstream analysis error', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
    onDecode: () =>
      Promise.resolve({
        duration: 1,
        length: 100,
        numberOfChannels: 1,
        sampleRate: 16000,
        getChannelData() {
          throw new Error('corrupt channel buffer');
        },
      }),
  });

  let step = 0;
  const fetchImpl = async () => {
    step += 1;
    if (step === 1) {
      return {
        ok: false,
        status: 502,
        text: async () => 'bad gateway',
      };
    }
    return {
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    };
  };

  const engine = makeCloudEngine({ fetchImpl, audioContextCtor: MockAudioContext });

  await engine.speak('first fail http');
  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'network');
  assert.equal(instances[0].closeCalls, 1);

  await engine.speak('second fail analysis');
  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(instances[1].closeCalls, 1);
});

test('stop() aborts in-flight fetch and closes AudioContext immediately', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  let capturedSignal = null;
  const fetchImpl = (_url, init) => {
    capturedSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 5000,
  });

  const p = engine.speak('cancel me');
  assert.equal(capturedSignal.aborted, false);
  assert.equal(engine.getSnapshot().status, 'preparing');

  engine.stop();
  await p;

  assert.equal(capturedSignal.aborted, true);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(engine.getSnapshot().error, null);
  assert.equal(instances.length, 1);
  assert.equal(instances[0].closeCalls, 1);
});

test('rapid re-speak aborts the previous request, closes its context, and plays only the latest', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  const signals = [];
  let resolveSecond;
  const fetchImpl = (_url, init) => {
    signals.push(init.signal);
    if (signals.length === 1) {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    return new Promise((resolve) => {
      resolveSecond = () =>
        resolve({
          ok: true,
          status: 200,
          arrayBuffer: async () => new ArrayBuffer(16),
        });
    });
  };

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 5000,
  });

  const first = engine.speak('first');
  const second = engine.speak('second');

  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
  assert.equal(instances[0].closeCalls, 1);
  assert.equal(instances[1].closeCalls, 0);

  resolveSecond();
  await Promise.all([first, second]);

  assert.equal(engine.getSnapshot().status, 'speaking');
  assert.equal(instances[0].startedSources.length, 0);
  assert.equal(instances[1].startedSources.length, 1);

  instances[1].startedSources[0].source.onended();
  assert.equal(instances[1].closeCalls, 1);
  assert.equal(engine.getSnapshot().status, 'idle');
});

test('stalled fetch and stalled response body both time out cleanly and close AudioContext', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  let call = 0;
  const fetchImpl = (_url, init) => {
    call += 1;
    if (call === 1) {
      // Stalled before headers
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    // Headers arrive immediately, body stalls
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('body aborted')));
        }),
    });
  };

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 40,
  });

  await engine.speak('hang headers');
  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'timeout');
  assert.equal(instances[0].closeCalls, 1);

  await engine.speak('hang body');
  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'timeout');
  assert.equal(instances[1].closeCalls, 1);
});

test('stop() during hanging AudioContext.resume() cancels immediately without waiting for resume timeout', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'suspended',
    hangResume: true,
  });

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(16),
  });

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    audioResumeTimeoutMs: 5000,
  });

  const t0 = performance.now();
  const p = engine.speak('abort during resume');
  await new Promise((r) => setTimeout(r, 20));
  engine.stop();
  await p;
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 500, `expected immediate stop cancellation, took ${elapsed}ms`);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(instances[0].closeCalls, 1);
});

test('missing cloud endpoint or API key fails before allocating an AudioContext', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness();
  const engine = new SpeechEngine({ audioContextCtor: MockAudioContext });
  engine.updateSettings({ engine: 'cloud', cloudBaseUrl: 'https://api.openai.com/v1', cloudApiKey: '' });

  await engine.speak('no key');

  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'config');
  assert.equal(instances.length, 0);
});

test('default globalThis.fetch is invoked with globalThis receiver (avoids browser Illegal invocation)', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });
  const origFetch = globalThis.fetch;
  let seenThis = null;
  globalThis.fetch = function () {
    seenThis = this;
    return Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(16),
    });
  };
  try {
    const engine = makeCloudEngine({ audioContextCtor: MockAudioContext });
    await engine.speak('receiver check');
    assert.equal(seenThis, globalThis);
    assert.equal(engine.getSnapshot().status, 'speaking');
    engine.stop();
    assert.equal(instances[0].closeCalls, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('response resolving after cloud timeout still surfaces timeout error and closes AudioContext', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  // Simulates a fetch/response that resolves once timeout fires instead of rejecting on abort
  const fetchImpl = (_url, init) =>
    Promise.resolve({
      ok: true,
      status: 200,
      arrayBuffer: () =>
        new Promise((resolve) => {
          init.signal.addEventListener('abort', () => resolve(new ArrayBuffer(16)), { once: true });
        }),
    });

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 20,
  });

  await engine.speak('late body resolve');

  assert.equal(engine.getSnapshot().status, 'error');
  assert.equal(engine.getSnapshot().error?.code, 'timeout');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].startedSources.length, 0);
  assert.equal(instances[0].closeCalls, 1);
});

test('cancels response body if stop() happens right as headers resolve', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  let resolveFetch;
  let bodyCanceled = false;
  let arrayBufferCalled = false;
  const fetchImpl = () =>
    new Promise((resolve) => {
      resolveFetch = () =>
        resolve({
          ok: true,
          status: 200,
          body: {
            cancel: async () => {
              bodyCanceled = true;
            },
          },
          arrayBuffer: async () => {
            arrayBufferCalled = true;
            return new ArrayBuffer(16);
          },
        });
    });

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 5000,
  });

  const p = engine.speak('stop on headers');
  engine.stop();
  resolveFetch();
  await p;

  assert.equal(bodyCanceled, true);
  assert.equal(arrayBufferCalled, false);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(instances[0].closeCalls, 1);
});

test('switching engine via updateSettings during cloud preparing aborts fetch and closes AudioContext', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({
    initialState: 'running',
  });

  let capturedSignal = null;
  const fetchImpl = (_url, init) => {
    capturedSignal = init.signal;
    return new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    });
  };

  const engine = makeCloudEngine({
    fetchImpl,
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 5000,
  });

  const p = engine.speak('switch engine mid-flight');
  assert.equal(engine.getSnapshot().status, 'preparing');

  engine.updateSettings({ engine: 'browser' });
  await p;

  assert.equal(capturedSignal.aborted, true);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(engine.getSnapshot().settings.engine, 'browser');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].closeCalls, 1);
});

test('switching providers cancels the request and clears its key, equivalent speech URLs keep it', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({ initialState: 'running' });
  let request;
  const engine = makeCloudEngine({
    audioContextCtor: MockAudioContext,
    fetchImpl: (url, options) => new Promise((_, reject) => {
      request = { url, ...options };
      options.signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
    }),
  });
  engine.updateSettings({ cloudBaseUrl: 'https://mock-tts.example/v1/audio/speech/' });
  const pending = engine.speak('Hello');
  assert.equal(request.url, 'https://mock-tts.example/v1/audio/speech');
  assert.equal(request.headers.Authorization, 'Bearer test-key');
  engine.updateSettings({ cloudBaseUrl: 'https://next.example/v1' });
  await pending;
  assert.equal(request.signal.aborted, true);
  assert.equal(engine.getSnapshot().settings.cloudApiKey, '');
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(instances[0].closeCalls, 1);
  engine.stop();
});

test('failed authorization reports the status and never reads the provider error body', async () => {
  const { MockAudioContext, instances } = createMockAudioContextHarness({ initialState: 'running' });
  let bodyRead = false;
  const engine = makeCloudEngine({
    audioContextCtor: MockAudioContext,
    fetchImpl: async () => ({
      ok: false,
      status: 401,
      text: async () => {
        bodyRead = true;
        return 'test-key';
      },
    }),
  });
  await engine.speak('Hello');
  assert.equal(engine.getSnapshot().error?.code, 'auth');
  assert.equal(engine.getSnapshot().error?.message, 'HTTP 401');
  assert.equal(bodyRead, false);
  assert.equal(instances[0].closeCalls, 1);
  engine.stop();
});

const withoutSpace = (s) => s.replace(/\s+/g, '');
const pieceLimit = (i) => Math.min(400, 100 * 2 ** i);

function assertPieces(text, pieces, limit = pieceLimit) {
  assert.ok(pieces.length > 1);
  pieces.forEach((piece, i) => assert.ok(piece.length <= limit(i), `piece ${i} has ${piece.length}`));
  assert.equal(withoutSpace(pieces.join('')), withoutSpace(text));
}

test('splitCloudText keeps short text in one piece', () => {
  assert.deepEqual(splitCloudText('Hello world.'), ['Hello world.']);
  assert.deepEqual(splitCloudText('  Hi there.\nHow are you?  '), ['Hi there.\nHow are you?']);
});

test('splitCloudText cuts long English and Chinese text at sentence boundaries', () => {
  const english = 'Version 3.5 of the narrator keeps talking for a while longer. '.repeat(30);
  const englishPieces = splitCloudText(english);
  assertPieces(english, englishPieces);
  for (const piece of englishPieces) assert.match(piece, /^Version 3\.5 .*longer\.$/);

  const chinese = '这是一段用来测试云端语音分段的中文句子。'.repeat(60);
  const chinesePieces = splitCloudText(chinese);
  assertPieces(chinese, chinesePieces);
  for (const piece of chinesePieces) assert.match(piece, /^这是.*句子。$/);
});

test('splitCloudText breaks an oversized sentence between words', () => {
  const text = 'alpha '.repeat(300).trim();
  const pieces = splitCloudText(text);
  assertPieces(text, pieces, () => 400);
  for (const piece of pieces) assert.match(piece, /^alpha( alpha)*$/);
});

test('splitCloudText never makes a piece out of bare punctuation or emoji', () => {
  for (const tail of ['……', '😀']) {
    const text = `${'好'.repeat(99)}。\n${tail}`;
    assert.deepEqual(splitCloudText(text), [text]);
  }
  const ruled = `${'='.repeat(60)}\n${'好'.repeat(50)}。`;
  assert.deepEqual(splitCloudText(ruled), [ruled]);
});

test('splitCloudText keeps a title and the name after it in one piece', () => {
  const text = `The whole research team travelled for two days to meet Dr. Smith at the ${'old '.repeat(10)}school. `;
  for (const piece of splitCloudText(text.repeat(4))) assert.doesNotMatch(piece, /Dr\.$/);
});

test('splitCloudText does not send a very short opening sentence on its own', () => {
  const long = `The ${'word '.repeat(23)}end.`;
  assert.deepEqual(splitCloudText(`Sure! ${long} ${long}`), [`Sure! ${long}`, long]);
});

const LONG_TEXT = Array.from(
  { length: 10 },
  (_, i) => `Sentence number ${i} keeps the narrator talking for a while longer.`
).join(' ');

const okResponse = () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) });
const flush = () => new Promise((r) => setTimeout(r, 10));
const hangUntilAbort = (signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });

function startLongSpeech(respond = okResponse, options = {}) {
  const { MockAudioContext, instances } = createMockAudioContextHarness({ initialState: 'running' });
  const calls = [];
  const engine = makeCloudEngine({
    audioContextCtor: MockAudioContext,
    cloudTimeoutMs: 5000,
    fetchImpl: async (_url, init) => {
      calls.push({ input: JSON.parse(init.body).input, signal: init.signal });
      return respond(calls.length, init.signal);
    },
    ...options,
  });
  const done = engine.speak(LONG_TEXT);
  const endCurrent = async () => {
    instances[0].startedSources.at(-1).source.onended();
    await flush();
  };
  return { engine, instances, calls, done, endCurrent };
}

test('long text is requested in pieces, one ahead of playback, on a single AudioContext', async () => {
  const { engine, instances, calls, done, endCurrent } = startLongSpeech();
  assert.equal(calls.length, 1);
  assert.ok(calls[0].input.length <= 100 && LONG_TEXT.startsWith(calls[0].input));

  await done;
  assert.equal(engine.getSnapshot().status, 'speaking');
  await flush();
  assert.equal(calls.length, 2);
  assert.equal(instances[0].startedSources.length, 1);

  let played = 1;
  while (engine.getSnapshot().status === 'speaking') {
    await endCurrent();
    if (engine.getSnapshot().status !== 'speaking') break;
    played += 1;
    assert.equal(instances[0].startedSources.length, played);
    assert.ok(calls.length <= played + 1);
  }

  assert.ok(calls.length >= 3);
  assert.equal(played, calls.length);
  assert.equal(calls.map((c) => c.input).join(' '), LONG_TEXT);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(instances.length, 1);
  assert.equal(instances[0].closeCalls, 1);
});

test('waits in speaking status when the next piece is not ready yet', async () => {
  let resolveSecond;
  const { engine, instances, done, endCurrent } = startLongSpeech((n) =>
    n === 2 ? new Promise((resolve) => (resolveSecond = () => resolve(okResponse()))) : okResponse()
  );
  await done;

  await endCurrent();
  assert.equal(engine.getSnapshot().status, 'speaking');
  assert.equal(engine.isSpeaking(), false);
  assert.equal(instances[0].startedSources.length, 1);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(engine.sampleMouth({ open: 0, form: 0, funnel: 0, pucker: 0 }, 0.016), true);

  resolveSecond();
  await flush();
  assert.equal(engine.isSpeaking(), true);
  assert.equal(instances[0].startedSources.length, 2);
  engine.stop();
});

for (const [label, code, respond, options] of [
  ['HTTP 500', 'network', () => ({ ok: false, status: 500 }), {}],
  ['timeout', 'timeout', (signal) => hangUntilAbort(signal), { cloudTimeoutMs: 40 }],
]) {
  test(`a later piece failing with ${label} surfaces only after the current piece ends`, async () => {
    const { engine, instances, calls, done, endCurrent } = startLongSpeech(
      (n, signal) => (n === 2 ? respond(signal) : okResponse()),
      options
    );
    await done;
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(calls.length, 2);
    assert.equal(engine.getSnapshot().status, 'speaking');
    assert.equal(engine.getSnapshot().error, null);

    await endCurrent();
    assert.equal(engine.getSnapshot().status, 'error');
    assert.equal(engine.getSnapshot().error?.code, code);
    assert.equal(calls.length, 2);
    assert.equal(instances[0].startedSources.length, 1);
    assert.equal(instances[0].closeCalls, 1);
  });
}

test('stop() during the first piece aborts the prefetch and plays nothing else', async () => {
  const { engine, instances, calls, done } = startLongSpeech((n, signal) =>
    n === 2 ? hangUntilAbort(signal) : okResponse()
  );
  await done;
  assert.equal(calls.length, 2);

  engine.stop();
  await flush();
  assert.equal(calls[1].signal.aborted, true);
  assert.equal(calls.length, 2);
  assert.equal(instances[0].startedSources.length, 1);
  assert.equal(engine.getSnapshot().status, 'idle');
  assert.equal(engine.getSnapshot().error, null);
  assert.equal(instances[0].closeCalls, 1);
});
