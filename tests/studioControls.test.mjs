import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let vite, I18nProvider, MobileStudioChrome, TrackingDock, props, labels;

before(async () => {
  vite = await createServer({
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const i18n = await vite.ssrLoadModule('/src/i18n/translations.tsx');
  I18nProvider = i18n.I18nProvider;
  function ReadLabels() {
    labels = i18n.useI18n().t;
    return null;
  }
  renderToStaticMarkup(h(I18nProvider, null, h(ReadLabels)));
  ({ MobileStudioChrome } = await vite.ssrLoadModule('/src/components/MobileStudioChrome.tsx'));
  ({ TrackingDock } = await vite.ssrLoadModule('/src/components/TrackingDock.tsx'));
  const { createDefaultTrackingConfig } = await vite.ssrLoadModule('/src/types/live2d.ts');
  const { getAllCharacterPacks } = await vite.ssrLoadModule('/src/characters/registry.ts');
  props = {
    activeCharacterId: getAllCharacterPacks()[0].id,
    capabilities: {},
    activeExpressionId: 'custom',
    extraExpressions: [{ id: 'custom', name: 'Custom', nameZh: '自定义长表情名称', params: {} }],
    characterProps: [], partStates: {}, outfitAccessoryIds: [],
    trackingConfig: createDefaultTrackingConfig(),
    telemetry: { active: true, headYaw: 10, headPitch: 20, headRoll: -30 },
    webcamActive: false, micDevices: [],
    trackingSource: 'iphone',
    iphoneStatus: { connected: true, receiving: true, pcIps: [] },
  };
});

after(() => vite.close());

function render(panel, changes = {}) {
  return renderToStaticMarkup(h(I18nProvider, null, h(panel, { ...props, ...changes })));
}

test('both panels select pack expressions and long mobile labels wrap', () => {
  const button = (html) => html.match(/<button [^>]*data-expr-id="custom".*?<\/button>/)[0];
  const desktop = button(render(TrackingDock));
  const mobile = button(render(MobileStudioChrome, { activeSheet: 'expr' }));
  for (const view of [desktop, mobile]) {
    assert.match(view, /aria-pressed="true"/);
    assert.match(view, /自定义长表情名称/);
  }
  assert.match(mobile, /\bmin-h-10\b/);
  assert.match(mobile, /\bwrap-anywhere\b/);
  assert.doesNotMatch(mobile, /\b(?:truncate|whitespace-nowrap|line-clamp-\d+)\b/);
});

test('the dock accepts iPhone telemetry while mobile calibration requires a webcam', () => {
  const calibrationButton = (html) => html.match(/<button .*?<\/button>/g).find((b) => b.includes(`>${labels.calibrate}<`));
  const dock = render(TrackingDock);
  const mobile = render(MobileStudioChrome, { activeSheet: 'tracking' });
  const webcam = render(MobileStudioChrome, {
    activeSheet: 'tracking', webcamActive: true, audioActive: true,
  });
  assert.doesNotMatch(calibrationButton(dock), / disabled=/);
  assert.match(calibrationButton(mobile), / disabled=/);
  assert.doesNotMatch(calibrationButton(webcam), / disabled=/);
  assert.doesNotMatch(mobile, /YAW/);
  for (const view of [dock, webcam]) assert.match(view, /YAW.*10\.0°.*PITCH.*20\.0°.*ROLL.*-30\.0°/);
  assert.equal(webcam.match(/type="range"/g).length, mobile.match(/type="range"/g).length + 1);
});
