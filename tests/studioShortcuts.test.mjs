import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldToggleDemo } from '../src/utils/studioShortcuts.ts';

test('Space stays with the focused button instead of switching modes', () => {
  for (const selector of ['button', '[role="button"]']) {
    const target = { closest: (query) => query.split(', ').includes(selector) ? target : null };
    assert.equal(shouldToggleDemo({ key: ' ', target }), false);
  }
});

test('only unhandled Space toggles demo mode on the stage', () => {
  const target = { closest: () => null };
  assert.equal(shouldToggleDemo({ key: ' ', target }), true);
  assert.equal(shouldToggleDemo({ key: ' ', target, defaultPrevented: true }), false);
  assert.equal(shouldToggleDemo({ key: 'Enter', target }), false);
});
