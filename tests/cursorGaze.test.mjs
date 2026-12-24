import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import {
  applyCursorGazeParams,
  computeCursorGazeTargets,
  normalizeCursorTarget,
  resolveStageCursorEyeAnchor,
  stepCursorGaze,
} from '../src/engine/cursorGaze.ts';
import { applyLookShift, mirrorParams } from '../src/stage/castCore.ts';
import { createDefaultParams } from '../src/types/live2d.ts';
import { createObsBridgeCore } from '../server/obsBridgeCore.ts';
import { decodeParamValues, encodeParamValues } from '../src/types/obsBridge.ts';

const WORKSPACE = path.resolve(import.meta.dirname, '..');

test('demo cursor clamps pixel coordinates and centers only invalid axes', () => {
  assert.deepEqual(normalizeCursorTarget(720, 450), { x: 1, y: 1 });
  assert.deepEqual(normalizeCursorTarget(-720, -0.4), { x: -1, y: -0.4 });
  assert.deepEqual(normalizeCursorTarget(NaN, 0.25), { x: 0, y: 0.25 });
  assert.deepEqual(normalizeCursorTarget(Infinity, -Infinity), { x: 0, y: 0 });
});

test('computeCursorGazeTargets falls back to clamped cursorTarget without eye anchor', () => {
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 1.5, y: -0.5 },
    pointerClient: null,
    eyeAnchor: null,
    eyesOnly: false,
  });
  assert.equal(res.eyeTargetX, 1);
  assert.equal(res.eyeTargetY, -0.5);
  assert.equal(res.headTargetX, 1);
  assert.equal(res.headTargetY, -0.5);
});

test('computeCursorGazeTargets zeros headTarget when eyesOnly is enabled while keeping eyeTarget', () => {
  const anchor = { x: 500, y: 300, radiusX: 250, radiusY: 180 };
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 0.2, y: 0.2 },
    pointerClient: { x: 750, y: 120 },
    eyeAnchor: anchor,
    eyesOnly: true,
  });
  assert.ok(res.eyeTargetX > 0.7 && res.eyeTargetX <= 1);
  assert.ok(res.eyeTargetY > 0.7 && res.eyeTargetY <= 1);
  assert.equal(res.headTargetX, 0);
  assert.equal(res.headTargetY, 0);
});

test('computeCursorGazeTargets centers cleanly when pointer is on eye midpoint', () => {
  const res = computeCursorGazeTargets({
    cursorTarget: { x: 0.9, y: -0.9 },
    pointerClient: { x: 400, y: 260 },
    eyeAnchor: { x: 400, y: 260, radiusX: 200, radiusY: 160 },
    eyesOnly: false,
  });
  assert.equal(res.eyeTargetX, 0);
  assert.equal(res.eyeTargetY, 0);
  assert.equal(res.headTargetX, 0);
  assert.equal(res.headTargetY, 0);
});

test('stepCursorGaze and applyCursorGazeParams hold head/body steady at neutral in eyesOnly mode', () => {
  const eyeSmooth = { x: 0, y: 0 };
  const headSmooth = { x: 0.8, y: -0.6 };

  for (let i = 0; i < 60; i++) {
    const targets = computeCursorGazeTargets({
      cursorTarget: { x: 0.9, y: 0.5 },
      pointerClient: null,
      eyeAnchor: null,
      eyesOnly: true,
    });
    stepCursorGaze(eyeSmooth, headSmooth, targets, 1 / 30);
  }

  const working = createDefaultParams();
  applyCursorGazeParams(working, eyeSmooth, headSmooth);

  assert.ok(working.ParamEyeBallX > 0.85);
  assert.ok(working.ParamEyeBallY > 0.44);
  assert.equal(working.ParamAngleX, 0);
  assert.equal(working.ParamAngleY, 0);
  assert.equal(working.ParamAngleZ, 0);
  assert.equal(working.ParamBodyAngleX, 0);
  assert.equal(working.ParamArmL, 0);
  assert.equal(working.ParamArmR, 0);
});

test('applyCursorGazeParams preserves base head/body pose when eyesOnly and clamps additive cursor offsets', () => {
  const basePose = createDefaultParams();
  basePose.ParamAngleX = 18;
  basePose.ParamAngleY = -10;
  basePose.ParamBodyAngleX = 10;

  // In eyesOnly mode (headSmooth settled at 0), expression/manual head & body poses stay intact.
  const eyesOnlyFrame = { ...basePose };
  applyCursorGazeParams(eyesOnlyFrame, { x: 0.75, y: -0.5 }, { x: 0, y: 0 });
  assert.ok(Math.abs(eyesOnlyFrame.ParamEyeBallX - 0.72) < 1e-6);
  assert.ok(Math.abs(eyesOnlyFrame.ParamEyeBallY - -0.46) < 1e-6);
  assert.equal(eyesOnlyFrame.ParamAngleX, 18);
  assert.equal(eyesOnlyFrame.ParamAngleY, -10);
  assert.equal(eyesOnlyFrame.ParamBodyAngleX, 10);

  // In full follow mode, cursor offsets compose additively onto base pose and clamp within safe bounds.
  const followFrame = { ...basePose };
  applyCursorGazeParams(followFrame, { x: 1, y: -1 }, { x: 0.8, y: -0.9 });
  assert.equal(followFrame.ParamAngleX, 30);
  assert.ok(Math.abs(followFrame.ParamAngleY - (-10 + -0.9 * 16)) < 1e-6);
  assert.equal(followFrame.ParamBodyAngleX, 15);
});

test('resolveStageCursorEyeAnchor strips main offsetX in multi-actor cast so symmetric actors look inward at centered cursor', () => {
  const stageWidth = 1440;
  const stageHeight = 900;
  const stageZoom = 0.88;
  const mainOffsetX = -0.34;
  const guestOffsetX = 0.34;

  // Main actor rendered at panX = mainOffsetX * stageZoom shifts faceClientPoint().x left of stage center.
  const shiftedFacePoint = {
    x: stageWidth * 0.5 + mainOffsetX * stageZoom * 0.5 * stageWidth,
    y: 360,
  };

  // Solo mode keeps the raw faceClientPoint() unchanged.
  const soloAnchor = resolveStageCursorEyeAnchor({
    facePoint: shiftedFacePoint,
    stageWidth,
    stageHeight,
    castActive: false,
    mainOffsetX,
    stageZoom,
  });
  assert.ok(soloAnchor);
  assert.ok(Math.abs(soloAnchor.x - shiftedFacePoint.x) < 1e-6);

  // Multi-actor cast removes cast.main.offsetX so eyeAnchor sits at stage center (720px).
  const castAnchor = resolveStageCursorEyeAnchor({
    facePoint: shiftedFacePoint,
    stageWidth,
    stageHeight,
    castActive: true,
    mainOffsetX,
    stageZoom,
  });
  assert.ok(castAnchor);
  assert.ok(Math.abs(castAnchor.x - stageWidth * 0.5) < 1e-6);

  // Cursor at exact stage center yields symmetric inward gaze on Main (+) and Guest (-).
  const targets = computeCursorGazeTargets({
    cursorTarget: { x: 0, y: 0 },
    pointerClient: { x: stageWidth * 0.5, y: 360 },
    eyeAnchor: castAnchor,
    eyesOnly: false,
  });
  const shared = createDefaultParams();
  applyCursorGazeParams(shared, { x: targets.eyeTargetX, y: targets.eyeTargetY }, { x: targets.headTargetX, y: targets.headTargetY });

  const mainFrame = { ...shared };
  const guestFrame = { ...shared };
  applyLookShift(mainFrame, mainOffsetX * stageZoom, false);
  applyLookShift(guestFrame, guestOffsetX * stageZoom, false);

  assert.ok(mainFrame.ParamEyeBallX > 0.2, 'left-standing main actor looks right toward center cursor');
  assert.ok(guestFrame.ParamEyeBallX < -0.2, 'right-standing guest actor looks left toward center cursor');
  assert.ok(Math.abs(mainFrame.ParamEyeBallX + guestFrame.ParamEyeBallX) < 1e-6);
  assert.ok(Math.abs(mainFrame.ParamAngleX + guestFrame.ParamAngleX) < 1e-6);
});

test('applyLookShift respects eyesOnly mode by keeping head and body angles steady while shifting eyes', () => {
  const base = createDefaultParams();
  base.ParamAngleX = 4;
  base.ParamAngleZ = -2;
  base.ParamBodyAngleX = 3;
  base.ParamBodyAngleZ = -1;

  const eyesOnlyFrame = { ...base };
  applyLookShift(eyesOnlyFrame, -0.34 * 0.88, true);

  assert.ok(eyesOnlyFrame.ParamEyeBallX > 0.2);
  assert.equal(eyesOnlyFrame.ParamAngleX, base.ParamAngleX);
  assert.equal(eyesOnlyFrame.ParamAngleZ, base.ParamAngleZ);
  assert.equal(eyesOnlyFrame.ParamBodyAngleX, base.ParamBodyAngleX);
  assert.equal(eyesOnlyFrame.ParamBodyAngleZ, base.ParamBodyAngleZ);
});

class FakeObsWs extends EventEmitter {
  readyState = 1;
  sent = [];
  send(data) {
    this.sent.push(JSON.parse(String(data)));
  }
  receive(obj) {
    this.emit('message', JSON.stringify(obj));
  }
  close() {
    this.readyState = 3;
    this.emit('close');
  }
}

function createMockGlCanvas() {
  const gl = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'isContextLost') return () => false;
        if (prop === 'getProgramParameter' || prop === 'getShaderParameter') return () => true;
        if (prop === 'getUniformLocation') return () => ({});
        if (prop === 'getAttribLocation') return () => 0;
        if (prop === 'createShader' || prop === 'createProgram' || prop === 'createBuffer' || prop === 'createTexture' || prop === 'createVertexArray') {
          return () => ({});
        }
        if (prop === 'getParameter') return () => 4096;
        if (typeof prop === 'string' && /^[A-Z0-9_]+$/.test(prop)) return 1;
        return () => undefined;
      },
    }
  );
  return {
    width: 512,
    height: 512,
    clientWidth: 512,
    clientHeight: 512,
    ownerDocument: { defaultView: globalThis },
    getContext: (kind) => (kind === 'webgl2' ? gl : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 512, height: 512 }),
    addEventListener() {},
    removeEventListener() {},
  };
}

function makeMinimalPack(id) {
  return {
    id,
    rigUrl: '',
    assetBase: '',
    avatar: { candidates: [] },
    i18n: {
      en: { name: id, subtitle: '' },
      'zh-CN': { name: id, subtitle: '' },
      'zh-TW': { name: id, subtitle: '' },
      ja: { name: id, subtitle: '' },
      ko: { name: id, subtitle: '' },
    },
    license: 'CC0-1.0',
    props: [],
    render: {},
    localSource: {
      rigJson: {
        schema: 2,
        modelName: id,
        version: '1.0.0',
        canvasWidth: 1024,
        canvasHeight: 1536,
        headPivot: [512, 480],
        neckPivot: [512, 560],
        eyeLCenter: [430, 440],
        eyeRCenter: [594, 440],
        mouthCenter: [512, 510],
        parts: [
          {
            id: 'face_base',
            name: 'Face',
            group: 'face',
            zIndex: 10,
            pivot: [512, 480],
            meshCols: 4,
            meshRows: 4,
            src: 'parts/face_base.png',
            bounds: { x: 350, y: 300, w: 320, h: 320 },
          },
        ],
      },
      assetUrls: new Map([['parts/face_base.png', 'blob:face_base']]),
    },
  };
}

const PHYSICS_OFF = {
  enabled: false,
  hairStiffness: 1,
  hairDamping: 0.7,
  eyeJellyIntensity: 1,
  clothIntensity: 1,
  earBounce: 1,
  bustIntensity: 1,
  bustSoftness: 1,
  breathEnabled: false,
  breathSpeed: 1,
  breathAmp: 1,
  autoBlink: false,
  blinkInterval: 3.4,
  ledPulse: false,
};

let vite;
let GuestActorRuntime;
let createDefaultRenderOptions;
const origImage = globalThis.Image;
const origDpr = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio');

before(async () => {
  globalThis.Image = class MockImage {
    width = 128;
    height = 128;
    naturalWidth = 128;
    naturalHeight = 128;
    onload = null;
    onerror = null;
    set src(_url) {
      queueMicrotask(() => this.onload?.());
    }
    decode() {
      return Promise.resolve();
    }
  };
  Object.defineProperty(globalThis, 'devicePixelRatio', { value: 1, configurable: true });
  vite = await createServer({
    root: WORKSPACE,
    configFile: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  ({ GuestActorRuntime } = await vite.ssrLoadModule('/src/stage/guestRuntime.ts'));
  ({ createDefaultRenderOptions } = await vite.ssrLoadModule('/src/hooks/renderLoopCore.ts'));
});

after(async () => {
  await vite?.close();
  if (origImage === undefined) delete globalThis.Image;
  else globalThis.Image = origImage;
  if (origDpr) Object.defineProperty(globalThis, 'devicePixelRatio', origDpr);
  else delete globalThis.devicePixelRatio;
});

test('Studio -> OBS bridge end-to-end preserves lookAtCursorEyesOnly across unequal offsets/zoom, mirrored & unlinked guests, and legacy frames', async () => {
  const stageWidth = 1440;
  const stageHeight = 900;
  const stageZoom = 1.25;
  const mainActor = { offsetX: -0.22, offsetY: 0, scale: 1, linked: true, mirror: false };
  const guestNormal = { key: 'g-normal', characterId: 'c1', offsetX: 0.58, offsetY: 0, scale: 0.95, linked: true, mirror: false, front: false };
  const guestMirrored = { key: 'g-mirror', characterId: 'c2', offsetX: 0.44, offsetY: 0, scale: 0.9, linked: true, mirror: true, front: false };
  const guestUnlinked = { key: 'g-unlinked', characterId: 'c3', offsetX: -0.55, offsetY: 0, scale: 0.9, linked: false, mirror: false, front: false };
  const guests = [guestNormal, guestMirrored, guestUnlinked];

  const runtimes = new Map();
  const renderedByKey = new Map();
  for (const guest of guests) {
    const rt = new GuestActorRuntime(createMockGlCanvas(), () => {});
    await rt.load(makeMinimalPack(guest.characterId));
    const origRender = rt.renderer.render.bind(rt.renderer);
    rt.renderer.render = (params, view) => {
      renderedByKey.set(guest.key, { params: { ...params }, view: { ...view } });
      origRender(params, view);
    };
    runtimes.set(guest.key, rt);
  }

  const core = createObsBridgeCore();
  const studioWs = new FakeObsWs();
  const obsWs = new FakeObsWs();
  core.handleWsConnection(studioWs, 'studio');
  core.handleWsConnection(obsWs, 'obs');

  // Seed unlinked guest's held pose while it is momentarily linked so we can verify unlinked stays frozen.
  const stageView = { ...createDefaultRenderOptions('transparent'), zoom: stageZoom };
  const initialPose = createDefaultParams();
  initialPose.ParamAngleX = 6;
  initialPose.ParamEyeBallX = -0.15;
  runtimes.get(guestUnlinked.key).step(
    1 / 60,
    initialPose,
    { ...guestUnlinked, linked: true },
    stageView,
    PHYSICS_OFF,
    false,
    undefined,
    false,
    false
  );
  const unlinkedFrozen = { ...renderedByKey.get(guestUnlinked.key).params };

  // Sync cast state (unequal offsets + zoom 1.25) over the real bridge core.
  studioWs.receive({
    type: 'state:sync',
    state: {
      characterId: 'yuu',
      stageCast: { main: mainActor, guests },
      view: { zoom: stageZoom, panX: 0, panY: 0 },
    },
  });

  // Compute Studio shared control frame for an off-center cursor with unequal mainOffsetX (-0.22) and zoom (1.25).
  const shiftedMainFacePt = {
    x: stageWidth * 0.5 + mainActor.offsetX * stageZoom * 0.5 * stageWidth,
    y: 360,
  };
  const anchor = resolveStageCursorEyeAnchor({
    facePoint: shiftedMainFacePt,
    stageWidth,
    stageHeight,
    castActive: true,
    mainOffsetX: mainActor.offsetX,
    stageZoom,
  });
  assert.ok(anchor);
  assert.ok(Math.abs(anchor.x - stageWidth * 0.5) < 1e-6);

  const buildStudioFrame = (eyesOnly, omitFlag = false) => {
    const base = createDefaultParams();
    base.ParamAngleX = 5;
    base.ParamAngleZ = -2;
    base.ParamBodyAngleX = 3;
    base.ParamBodyAngleZ = -1;
    const targets = computeCursorGazeTargets({
      cursorTarget: { x: 0, y: 0 },
      pointerClient: { x: stageWidth * 0.62, y: 340 },
      eyeAnchor: anchor,
      eyesOnly,
    });
    const working = { ...base };
    applyCursorGazeParams(
      working,
      { x: targets.eyeTargetX, y: targets.eyeTargetY },
      { x: targets.headTargetX, y: targets.headTargetY }
    );
    const mainFinal = { ...working };
    applyLookShift(mainFinal, mainActor.offsetX * stageZoom, eyesOnly);
    return {
      working,
      mainFinal,
      msg: {
        type: 'frame:params',
        frame: {
          params: encodeParamValues(mainFinal),
          control: encodeParamValues(working),
          allowAutoBlink: false,
          lookAtCursor: true,
          ...(omitFlag ? {} : eyesOnly ? { lookAtCursorEyesOnly: true } : {}),
          ts: Date.now(),
        },
      },
    };
  };

  const stepObsFromBridge = (obsSocket) => {
    const frameMsgs = obsSocket.sent.filter((m) => m.type === 'frame:params');
    const latest = frameMsgs.at(-1)?.frame;
    assert.ok(latest, 'OBS client must receive frame:params');
    const decodedControl = decodeParamValues(latest.control);
    const guestLookAtCursor = latest.lookAtCursor ?? false;
    const guestLookAtCursorEyesOnly = latest.lookAtCursorEyesOnly ?? false;
    for (const guest of guests) {
      runtimes
        .get(guest.key)
        .step(
          1 / 60,
          decodedControl,
          guest,
          stageView,
          PHYSICS_OFF,
          false,
          undefined,
          guestLookAtCursor,
          guestLookAtCursorEyesOnly
        );
    }
    return { latest, decodedControl };
  };

  try {
    // 1. Toggle Eyes-Only ON: optional flag survives bridge AND replays to late-joining OBS source.
    const onFrame = buildStudioFrame(true);
    studioWs.receive(onFrame.msg);
    const { latest: obsOnFrame, decodedControl: onControl } = stepObsFromBridge(obsWs);
    assert.equal(obsOnFrame.lookAtCursor, true);
    assert.equal(obsOnFrame.lookAtCursorEyesOnly, true);

    const lateObsWs = new FakeObsWs();
    core.handleWsConnection(lateObsWs, 'obs');
    const replayed = lateObsWs.sent.find((m) => m.type === 'frame:params')?.frame;
    assert.equal(replayed?.lookAtCursorEyesOnly, true, 'cached frame replay preserves lookAtCursorEyesOnly');
    lateObsWs.close();

    // Verify normal & mirrored guests keep head/body angles steady in Eyes-Only while shifting eyes with unequal offsets/zoom.
    const normalOn = renderedByKey.get(guestNormal.key).params;
    const mirroredOn = renderedByKey.get(guestMirrored.key).params;
    const unlinkedOn = renderedByKey.get(guestUnlinked.key).params;
    const mirroredBaseOn = mirrorParams(onControl, createDefaultParams());

    assert.ok(Math.abs(normalOn.ParamAngleX - onControl.ParamAngleX) < 1e-4);
    assert.ok(Math.abs(normalOn.ParamAngleZ - onControl.ParamAngleZ) < 1e-4);
    assert.ok(Math.abs(normalOn.ParamBodyAngleX - onControl.ParamBodyAngleX) < 1e-4);
    assert.ok(Math.abs(normalOn.ParamBodyAngleZ - onControl.ParamBodyAngleZ) < 1e-4);
    assert.ok(normalOn.ParamEyeBallX < onControl.ParamEyeBallX - 0.3, 'right-standing guest shifts eyes leftward');

    assert.ok(Math.abs(mirroredOn.ParamAngleX - mirroredBaseOn.ParamAngleX) < 1e-4);
    assert.ok(Math.abs(mirroredOn.ParamAngleZ - mirroredBaseOn.ParamAngleZ) < 1e-4);
    assert.ok(Math.abs(mirroredOn.ParamBodyAngleX - mirroredBaseOn.ParamBodyAngleX) < 1e-4);
    assert.ok(Math.abs(mirroredOn.ParamBodyAngleZ - mirroredBaseOn.ParamBodyAngleZ) < 1e-4);
    assert.ok(mirroredOn.ParamEyeBallX > mirroredBaseOn.ParamEyeBallX + 0.3, 'mirrored right-standing guest applies inverted eye shift');

    assert.deepEqual(unlinkedOn, unlinkedFrozen, 'unlinked guest ignores cursor & Eyes-Only updates');

    // 2. Toggle Eyes-Only OFF: Studio omits lookAtCursorEyesOnly -> OBS shifts head, body, and eyes.
    const offFrame = buildStudioFrame(false);
    studioWs.receive(offFrame.msg);
    const { latest: obsOffFrame, decodedControl: offControl } = stepObsFromBridge(obsWs);
    assert.equal(obsOffFrame.lookAtCursorEyesOnly, undefined);

    const normalOff = renderedByKey.get(guestNormal.key).params;
    const mirroredOff = renderedByKey.get(guestMirrored.key).params;
    const unlinkedOff = renderedByKey.get(guestUnlinked.key).params;
    const mirroredBaseOff = mirrorParams(offControl, createDefaultParams());

    assert.ok(normalOff.ParamAngleX < offControl.ParamAngleX - 10, 'full follow turns normal guest head toward cursor');
    assert.ok(normalOff.ParamBodyAngleX < offControl.ParamBodyAngleX - 4, 'full follow turns normal guest body');
    assert.ok(mirroredOff.ParamAngleX > mirroredBaseOff.ParamAngleX + 10, 'full follow turns mirrored guest head with inverted shift');
    assert.ok(mirroredOff.ParamBodyAngleX > mirroredBaseOff.ParamBodyAngleX + 4, 'full follow turns mirrored guest body with inverted shift');
    assert.deepEqual(unlinkedOff, unlinkedFrozen, 'unlinked guest still holds frozen pose');

    // 3. Older Studio frame omitting lookAtCursorEyesOnly behaves identically to explicit false.
    const legacyFrame = buildStudioFrame(false, true);
    assert.equal('lookAtCursorEyesOnly' in legacyFrame.msg.frame, false);
    studioWs.receive(legacyFrame.msg);
    stepObsFromBridge(obsWs);
    assert.deepEqual(renderedByKey.get(guestNormal.key).params, normalOff);
    assert.deepEqual(renderedByKey.get(guestMirrored.key).params, mirroredOff);
    assert.deepEqual(renderedByKey.get(guestUnlinked.key).params, unlinkedFrozen);

    // Source-wiring guard: render loop tracks cast flag changes so toggling Eyes-Only pushes an OBS frame immediately.
    const loopSource = readFileSync(path.join(WORKSPACE, 'src/hooks/useMainStageRenderLoop.ts'), 'utf8');
    assert.match(loopSource, /obsLastSentCastFlags\s*!==\s*castFlags/);
  } finally {
    for (const rt of runtimes.values()) rt.dispose();
    obsWs.close();
    studioWs.close();
    core.dispose();
  }
});
