import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readRepoFile = (relPath) =>
  readFileSync(new URL(`../${relPath}`, import.meta.url), 'utf8');

test('src/index.css places -webkit-backdrop-filter before backdrop-filter so LightningCSS preserves both in production builds', () => {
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
