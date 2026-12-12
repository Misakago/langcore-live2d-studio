import assert from 'node:assert/strict';
import test from 'node:test';
import { initialLayerGroups, updateLayerGroups } from '../src/components/layerGroups.ts';

const toggleFace = { type: 'toggle', group: 'face' };
const search = (query) => ({ type: 'search', query });
const filter = (filter) => ({ type: 'filter', filter });

test('a search result can collapse and reopen without changing the original groups', () => {
  const found = updateLayerGroups(initialLayerGroups, search('iris'));
  assert.deepEqual(found.matches, {});
  const folded = updateLayerGroups(found, toggleFace);
  assert.equal(folded.matches.face, true);
  assert.equal(updateLayerGroups(folded, toggleFace).matches.face, false);
  assert.deepEqual(updateLayerGroups(folded, search('')), initialLayerGroups);
});

test('clearing both filters restores a previously expanded group', () => {
  const original = updateLayerGroups(initialLayerGroups, toggleFace);
  const filtered = updateLayerGroups(original, filter('face'));
  const folded = updateLayerGroups(filtered, toggleFace);
  assert.equal(folded.matches.face, true);
  const found = updateLayerGroups(folded, search('iris'));
  assert.deepEqual(found.matches, {});
  const cleared = updateLayerGroups(found, search(''));
  assert.deepEqual(cleared.matches, {});
  assert.deepEqual(updateLayerGroups(cleared, filter('all')), original);
});

test('whitespace leaves the unfiltered expand and collapse controls available', () => {
  const state = updateLayerGroups(initialLayerGroups, search('  '));
  assert.equal(state.matches, null);
  const open = updateLayerGroups(state, { type: 'setAll', collapsed: false });
  assert.deepEqual(open.collapsed, {});
  assert.deepEqual(updateLayerGroups(open, { type: 'setAll', collapsed: true }), state);
});
