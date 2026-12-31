import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('mobile stage keeps core controls and moves secondary actions to More in every locale', async (t) => {
  const vite = await createServer({
    configFile: false,
    define: { 'import.meta.env.VITE_SOURCE_ZIP': JSON.stringify('source.zip') },
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const savedWindow = globalThis.window;
  t.after(async () => {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
    await vite.close();
  });
  const { I18nProvider, LOCALES, useI18n } = await vite.ssrLoadModule('/src/i18n/translations.tsx');
  const { MobileStudioChrome } = await vite.ssrLoadModule('/src/components/MobileStudioChrome.tsx');
  const { StudioTools } = await vite.ssrLoadModule('/src/components/StudioTools.tsx');
  const render = (component, props) => renderToStaticMarkup(createElement(I18nProvider, null, createElement(component, props)));
  const stage = { activeCharacterId: 'langcore', trackingMode: 'cursor', telemetry: {}, trackingConfig: {}, capabilities: {} };
  for (const { id } of LOCALES) {
    globalThis.window = { localStorage: { getItem: () => id } };
    let copy;
    render(() => { copy = useI18n().t; return null; });
    const home = render(MobileStudioChrome, stage);
    const tools = render(StudioTools, { mobile: true, render: { backgroundStyle: 'studio' }, music: 'off' });
    assert.ok(home.includes(copy.moreTools) && home.includes(copy.switchCharacter), id);
    for (const label of [copy.holoCardMode, copy.switchLanguage, copy.tourWorkshopTitle, copy.qqSupportTitle, copy.sourceZipHint]) {
      assert.ok(tools.includes(label), id + ' missing ' + label);
      assert.ok(!home.includes(label), id + ' duplicate ' + label);
    }
    const editing = render(MobileStudioChrome, { ...stage, activeSheet: 'expr', outfitAccessoryIds: [], characterProps: [] });
    for (const view of [home, editing]) {
      assert.ok(view.includes(copy.mobileSearch) && view.includes(copy.commandPalette), id);
      assert.ok(!view.includes('Ctrl+K') && !view.includes('⌘K'), id);
    }
    assert.ok(render(MobileStudioChrome, { ...stage, cameraStarting: true }).includes(copy.cancelTracking), id);
    assert.ok(render(MobileStudioChrome, { ...stage, webcamActive: true }).includes(copy.stopTracking), id);
  }
});
