import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// Read the same values a Studio component receives, including locale selection.
export async function loadStudioTranslations() {
  const vite = await createServer({
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
  });
  const previousWindow = globalThis.window;
  try {
    const { I18nProvider, LOCALES, useI18n } = await vite.ssrLoadModule('/src/i18n/translations.tsx');
    const locales = LOCALES.map(({ id }) => id);
    const dictionaries = {};
    function Probe() {
      const { locale, t } = useI18n();
      dictionaries[locale] = t;
      return null;
    }
    for (const locale of locales) {
      globalThis.window = { localStorage: { getItem: () => locale } };
      renderToStaticMarkup(createElement(I18nProvider, null, createElement(Probe)));
    }
    return { locales, dictionaries };
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    await vite.close();
  }
}
