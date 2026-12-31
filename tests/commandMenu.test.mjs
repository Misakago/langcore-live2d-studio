import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMMAND_TABS, findCommands, nextCommandTab } from '../src/components/commandMenu.ts';

const commands = [
  { group: 'share', title: '分享', keywords: 'share link' },
  { group: 'expressions', title: '表情 · 开心', keywords: 'happy smile' },
  { group: 'edit', title: '重置参数', keywords: 'reset pose' },
  { group: 'help', title: '框选提意见', keywords: 'feedback AI' },
  { group: 'modes', title: '跟随', keywords: 'follow' },
  { group: 'stage', title: '绿幕', keywords: 'chroma green' },
  { group: 'edit', title: '参数', keywords: 'parameters' },
];
const parameters = [
  { group: 'edit', title: '左眉上下', subtitle: '眉毛 · ParamBrowLY', keywords: 'Brow Y' },
];
const titles = (tab, query = '') => findCommands(commands, parameters, tab, query).map(({ title }) => title);

test('command tabs group actions in order without including a character switcher', () => {
  assert.deepEqual(COMMAND_TABS, ['all', 'expressions', 'modes', 'stage', 'edit', 'share', 'help']);
  assert.deepEqual(titles('all'), ['表情 · 开心', '跟随', '绿幕', '重置参数', '参数', '分享', '框选提意见']);
  assert.deepEqual(titles('help'), ['框选提意见']);
  assert.deepEqual(titles('edit'), ['重置参数', '参数', '左眉上下']);
});

test('commands search the selected tab and recover the same query in All', () => {
  assert.deepEqual(titles('stage', 'ParamBrowLY'), []);
  assert.deepEqual(titles('all', '  PARAMBROWLY '), ['左眉上下']);
  assert.deepEqual(titles('edit', '眉毛 Y'), ['左眉上下']);
  assert.deepEqual(titles('all', '参数'), ['参数', '重置参数']);
  assert.deepEqual(titles('expressions', 'hpy'), ['表情 · 开心']);
  assert.deepEqual(titles('help', 'smile'), []);
  assert.deepEqual(titles('share', '   '), ['分享']);
});

test('command tab navigation wraps both ways and leaves other keys to the search field', () => {
  assert.equal(nextCommandTab('all', 'ArrowLeft'), 'help');
  assert.equal(nextCommandTab('help', 'ArrowRight'), 'all');
  assert.equal(nextCommandTab('edit', 'ArrowLeft'), 'stage');
  assert.equal(nextCommandTab('edit', 'ArrowRight'), 'share');
  assert.equal(nextCommandTab('edit', 'Home'), 'all');
  assert.equal(nextCommandTab('edit', 'End'), 'help');
  assert.equal(nextCommandTab('share', 'Enter'), null);
});

test('command-opened editors, RegionFeedback, mobile search Escape, and TourInvite preserve keyboard focus', () => {
  const palette = readFileSync(new URL('../src/components/CommandPalette.tsx', import.meta.url), 'utf8');
  assert.match(palette, /onOpenEditor\(tab,\s*undefined,\s*document\.activeElement === inputRef\.current\)/);

  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /input\[type="search"\]:not\(:disabled\), textarea:not\(:disabled\)/);
  assert.match(app, /editorTarget === 'speech'[\s\S]*new MutationObserver/);

  const editors = readFileSync(new URL('../src/components/StudioEditors.tsx', import.meta.url), 'utf8');
  assert.match(editors, /e\.key === 'Escape'[\s\S]*partQuery[\s\S]*filterLayerView\(layerView,\s*partFilter,\s*''\)/);

  const feedback = readFileSync(new URL('../src/components/RegionFeedback.tsx', import.meta.url), 'utf8');
  assert.match(feedback, /document\.addEventListener\('keydown',\s*onKey\)/);
  assert.match(feedback, /e\.defaultPrevented \|\| e\.isComposing \|\| e\.keyCode === 229/);
  assert.match(feedback, /if \(e\.key !== 'Escape'\) e\.stopPropagation\(\)/);

  const tour = readFileSync(new URL('../src/components/StudioTourInvite.tsx', import.meta.url), 'utf8');
  assert.match(tour, /\['Tab',\s*'Shift',\s*'Control',\s*'Alt',\s*'Meta'\]\.includes\(event\.key\)/);
});
