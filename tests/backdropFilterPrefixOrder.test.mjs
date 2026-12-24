import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { build } from 'vite';
import tailwindcss from '@tailwindcss/vite';

const WORKSPACE = path.resolve(import.meta.dirname, '..');

const readRepoFile = (relPath) =>
  readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');

/**
 * Compiles a CSS entry through Vite + @tailwindcss/vite (LightningCSS production minification)
 * in memory (write: false) and returns the emitted minified CSS bundle text.
 */
async function compileProductionCss(cssEntryPath) {
  const result = await build({
    root: path.dirname(cssEntryPath),
    configFile: false,
    logLevel: 'silent',
    plugins: [tailwindcss()],
    build: {
      write: false,
      minify: true,
      cssMinify: true,
      rollupOptions: {
        input: cssEntryPath,
      },
    },
  });

  const outputs = Array.isArray(result) ? result : [result];
  const cssChunks = [];
  for (const out of outputs) {
    if (!('output' in out)) continue;
    for (const item of out.output) {
      if (item.type === 'asset' && item.fileName.endsWith('.css')) {
        cssChunks.push(String(item.source));
      }
    }
  }
  assert.ok(cssChunks.length > 0, 'Expected Vite + @tailwindcss/vite build to emit a CSS asset');
  return cssChunks.join('\n');
}

function extractRuleBody(emittedCss, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\{([^}]*)\\}`);
  const match = emittedCss.match(re);
  assert.ok(match, `Expected emitted CSS to contain rule "${selector}"`);
  return match[1];
}

function assertEmitsPairedBackdropFilter(ruleBody, label, expectedValuePattern) {
  assert.match(
    ruleBody,
    new RegExp(`-webkit-backdrop-filter:${expectedValuePattern}`),
    `Expected emitted ${label} to retain -webkit-backdrop-filter (Safari/WebKit), got: ${ruleBody}`
  );
  assert.match(
    ruleBody,
    new RegExp(`(?:^|;)backdrop-filter:${expectedValuePattern}`),
    `Expected emitted ${label} to retain standard unprefixed backdrop-filter (Chromium/Firefox), got: ${ruleBody}`
  );
}

test('src/index.css places -webkit-backdrop-filter before backdrop-filter in all paired declarations', () => {
  const css = readRepoFile('src/index.css');
  const blocks = css.match(/\{[^{}]*\}/g) ?? [];
  const pairedBlocks = blocks.filter(
    (block) =>
      block.includes('-webkit-backdrop-filter:') &&
      /(?:^|[;\s])backdrop-filter:/.test(block)
  );

  assert.ok(
    pairedBlocks.length >= 2,
    `Expected at least 2 paired backdrop-filter blocks (.hig-material, .hig-material-elevated), found ${pairedBlocks.length}`
  );

  for (const block of pairedBlocks) {
    const webkitIdx = block.indexOf('-webkit-backdrop-filter:');
    const stdMatch = block.match(/(?:^|[;\s])backdrop-filter:/);
    assert.ok(stdMatch && stdMatch.index !== undefined);
    assert.ok(
      webkitIdx < stdMatch.index,
      `Expected -webkit-backdrop-filter before standard backdrop-filter so LightningCSS does not drop standard backdrop-filter in dist/:\n${block}`
    );
  }
});

test('emitted production CSS from src/index.css preserves both -webkit-backdrop-filter and backdrop-filter', async () => {
  const emitted = await compileProductionCss(path.join(WORKSPACE, 'src', 'index.css'));

  const baseBody = extractRuleBody(emitted, '.hig-material');
  const elevatedBody = extractRuleBody(emitted, '.hig-material-elevated');

  assertEmitsPairedBackdropFilter(baseBody, '.hig-material', '(?:blur\\(|var\\(--hig-glass-blur\\))');
  assertEmitsPairedBackdropFilter(
    elevatedBody,
    '.hig-material-elevated',
    '(?:blur\\(|var\\(--hig-glass-elevated-blur\\))'
  );
});

test('emitted production CSS preserves paired backdrop-filter across all combined #573 panel, active-drag, and reduced-transparency rules', async () => {
  const tmpDir = mkdtempSync(path.join(tmpdir(), 'backdrop-prefix-combined-'));
  try {
    const combinedCssPath = path.join(tmpDir, 'combined.css');
    writeFileSync(
      combinedCssPath,
      `:root {
  --hig-glass-bg: rgba(255, 255, 255, 0.82);
  --hig-glass-elevated: rgba(255, 255, 255, 0.90);
  --hig-panel-bg: rgba(248, 250, 254, 0.92);
  --hig-glass-solid-bg: rgba(248, 250, 254, 0.96);
  --hig-glass-solid-elevated: rgba(252, 253, 255, 0.98);
}
.hig-material {
  background: var(--hig-glass-bg);
  -webkit-backdrop-filter: blur(12px) saturate(140%);
  backdrop-filter: blur(12px) saturate(140%);
  isolation: isolate;
}
.hig-material-elevated {
  background: var(--hig-glass-elevated);
  -webkit-backdrop-filter: blur(16px) saturate(150%);
  backdrop-filter: blur(16px) saturate(150%);
  isolation: isolate;
}
.hig-material-panel {
  background: var(--hig-panel-bg);
  -webkit-backdrop-filter: blur(8px) saturate(125%);
  backdrop-filter: blur(8px) saturate(125%);
  isolation: isolate;
}
.hig-material-panel:has(input[type="range"]:active) {
  background: var(--hig-glass-solid-bg);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
@media (prefers-reduced-transparency: reduce) {
  .hig-material,
  .hig-material-panel {
    background: var(--hig-glass-solid-bg);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
  .hig-material-elevated {
    background: var(--hig-glass-solid-elevated);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
`,
      'utf8'
    );

    const emitted = await compileProductionCss(combinedCssPath);

    assertEmitsPairedBackdropFilter(
      extractRuleBody(emitted, '.hig-material'),
      '.hig-material',
      'blur\\(12px\\)\\s*saturate\\(140%\\)'
    );
    assertEmitsPairedBackdropFilter(
      extractRuleBody(emitted, '.hig-material-elevated'),
      '.hig-material-elevated',
      'blur\\(16px\\)\\s*saturate\\(150%\\)'
    );
    assertEmitsPairedBackdropFilter(
      extractRuleBody(emitted, '.hig-material-panel'),
      '.hig-material-panel',
      'blur\\(8px\\)\\s*saturate\\(125%\\)'
    );
    assertEmitsPairedBackdropFilter(
      extractRuleBody(emitted, '.hig-material-panel:has(input[type=range]:active)'),
      '.hig-material-panel:has(input[type=range]:active)',
      'none'
    );

    const mediaMatch = emitted.match(
      /@media\s*\(prefers-reduced-transparency:\s*reduce\)\{([\s\S]*?)\}\}/
    );
    assert.ok(mediaMatch, `Expected emitted @media (prefers-reduced-transparency: reduce) block, got:\n${emitted}`);
    const mediaBody = mediaMatch[1] + '}';
    assertEmitsPairedBackdropFilter(
      extractRuleBody(mediaBody, '.hig-material,.hig-material-panel'),
      '@media reduced-transparency .hig-material,.hig-material-panel',
      'none'
    );
    assertEmitsPairedBackdropFilter(
      extractRuleBody(mediaBody, '.hig-material-elevated'),
      '@media reduced-transparency .hig-material-elevated',
      'none'
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
