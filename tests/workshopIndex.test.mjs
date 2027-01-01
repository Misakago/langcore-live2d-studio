import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const file = path => new URL('../' + path, import.meta.url);
const pieces = JSON.parse(readFileSync(file('src/workshop/pieces.json'), 'utf8'));

test('workshop entries have unique sources, creator credits, local covers and five titles', () => {
  for (const key of ['id', 'href']) assert.equal(new Set(pieces.map(p => p[key])).size, pieces.length);
  for (const p of pieces) {
    assert.equal(new URL(p.href).protocol, 'https:');
    assert.ok(p.author.trim() && !/^BV[0-9a-z]{10}$/i.test(p.author), p.id);
    assert.match(p.cover, /^[\w.-]+\.(jpg|jpeg|webp|png)$/);
    assert.ok(statSync(file('docs/workshop/' + p.cover)).size > 0);
    if (new URL(p.href).hostname === 'www.bilibili.com' && new URL(p.href).pathname.startsWith('/video/')) {
      assert.ok(Number.isFinite(p.frameSeconds) && p.frameSeconds >= 0, 'Missing video timestamp: ' + p.id);
    }
    for (const lang of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko']) assert.ok(p.title[lang]?.trim(), p.id);
  }
});

test('the closed workshop pill loads small crops of listed covers instead of full-size images', () => {
  const shelf = readFileSync(file('src/components/WorkshopShelf.tsx'), 'utf8');
  const paths = [...shelf.matchAll(/'\.\.\/\.\.\/(docs\/workshop\/[^']+)'/g)].map(m => m[1]);
  assert.equal(paths.length, 6);
  for (const path of paths) {
    const name = path.match(/^docs\/workshop\/pill\/([\w.-]+)$/)?.[1];
    assert.ok(pieces.some(p => p.cover === name), path);
    assert.ok(statSync(file(path)).size <= 8 * 1024, path);
  }
});

test('the workshop gallery shows the scaled-down cover copies and falls back to the full cover', async (t) => {
  const server = await createServer({
    root: fileURLToPath(file('')),
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const { WorkshopDrawer, resolveGalleryCover } = await server.ssrLoadModule('/src/components/WorkshopDrawer.tsx');
  const { I18nProvider } = await server.ssrLoadModule('/src/i18n/translations.tsx');
  const html = renderToStaticMarkup(createElement(I18nProvider, null, createElement(WorkshopDrawer, {
    placement: 'desktop', panelRef: { current: null }, panelStyle: {}, copy: {}, promptOpen: false,
  })));

  assert.equal(
    new Set(pieces.map(p => p.cover.replace(/\.\w+$/, ''))).size,
    pieces.length,
    'gallery WebP stems must be unique'
  );
  const covers = [...html.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(covers, pieces.map(({ cover }) => {
    const copy = `docs/workshop/gallery/${cover.replace(/\.\w+$/, '')}.webp`;
    return '/' + (existsSync(file(copy)) ? copy : 'docs/workshop/' + cover);
  }));
  const copies = readdirSync(file('docs/workshop/gallery/'));
  assert.ok(copies.length > 0);
  for (const name of copies) {
    assert.ok(covers.includes('/docs/workshop/gallery/' + name), `${name} has no listed cover`);
    assert.ok(statSync(file('docs/workshop/gallery/' + name)).size <= 64 * 1024, `${name} exceeds 64 KB`);
  }

  // Explicitly exercise the gallery-hit, full-cover fallback, and missing branches.
  const mockGallery = { '../../docs/workshop/gallery/sample.webp': '/gallery/sample.webp' };
  const mockCovers = {
    '../../docs/workshop/sample.jpg': '/full/sample.jpg',
    '../../docs/workshop/only-full.png': '/full/only-full.png',
  };
  assert.equal(resolveGalleryCover('sample.jpg', mockGallery, mockCovers), '/gallery/sample.webp');
  assert.equal(resolveGalleryCover('only-full.png', mockGallery, mockCovers), '/full/only-full.png');
  assert.equal(resolveGalleryCover('missing.jpg', mockGallery, mockCovers), '');
});

test('all five README indexes follow the same workshop order and attribution as Studio', () => {
  const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  for (const [lang, path] of Object.entries({
    'zh-CN': 'README.md', 'zh-TW': 'docs/README.zh-TW.md', en: 'README.en.md', ja: 'docs/README.ja.md', ko: 'docs/README.ko.md',
  })) {
    const text = readFileSync(file(path), 'utf8');
    const grid = text.split('<!-- WORKSHOP_GRID_START -->')[1].split('<!-- WORKSHOP_GRID_END -->')[0];
    const prefix = path.startsWith('docs/') ? './workshop/' : './docs/workshop/';
    const covers = [...grid.matchAll(/<a href="([^"]+)"><img src="([^"]+)"/g)].map(m => m.slice(1));
    assert.deepEqual(covers, pieces.map(p => [escape(p.href), prefix + p.cover]), path);
    const links = [...grid.matchAll(/<li><a href="([^"]+)">([^<]+)<\/a> · ([^<]+)<\/li>/g)].map(m => m.slice(1));
    assert.deepEqual(links, pieces.map(p => [p.href, p.title[lang], p.author].map(escape)), 'Run pnpm run workshop:sync');
  }
});
