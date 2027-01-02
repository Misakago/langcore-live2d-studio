import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  attachPendingEditorFocus,
  COMMAND_TABS,
  EDITOR_EDITABLE_SELECTOR,
  findCommands,
  nextCommandTab,
  shouldCancelPendingEditorKey,
} from '../src/components/commandMenu.ts';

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
  assert.match(app, /attachPendingEditorFocus/);
  assert.match(app, /shouldCancelPendingEditorKey/);
  assert.match(app, /if \(editorTargetRef\.current\) return;/);

  const menu = readFileSync(new URL('../src/components/commandMenu.ts', import.meta.url), 'utf8');
  assert.match(menu, /input\[type="search"\]:not\(:disabled\), textarea:not\(:disabled\)/);
  assert.match(menu, /target === 'speech'[\s\S]*new MutationObserverCtor/);

  const editors = readFileSync(new URL('../src/components/StudioEditors.tsx', import.meta.url), 'utf8');
  assert.match(editors, /e\.key === 'Escape'[\s\S]*partQuery[\s\S]*filterLayerView\(layerView,\s*partFilter,\s*''\)/);

  const feedback = readFileSync(new URL('../src/components/RegionFeedback.tsx', import.meta.url), 'utf8');
  assert.match(feedback, /document\.addEventListener\('keydown',\s*onKey\)/);
  assert.match(feedback, /e\.defaultPrevented \|\| e\.isComposing \|\| e\.keyCode === 229/);
  assert.match(feedback, /if \(e\.key !== 'Escape'\) e\.stopPropagation\(\)/);

  const tour = readFileSync(new URL('../src/components/StudioTourInvite.tsx', import.meta.url), 'utf8');
  assert.match(tour, /\['Tab',\s*'Shift',\s*'Control',\s*'Alt',\s*'Meta'\]\.includes\(event\.key\)/);
});

function createPendingEditorHarness() {
  const doc = { activeElement: null };
  const observers = [];

  const makeEl = (name, { matchesEditable = false } = {}) => {
    const el = {
      name,
      scrollTop: 40,
      isConnected: true,
      children: [],
      focusCalls: [],
      focus(opts) {
        this.focusCalls.push(opts);
        doc.activeElement = this;
      },
      contains(node) {
        if (!node) return false;
        if (node === this) return true;
        return this.children.some((child) => child === node || child.contains?.(node));
      },
      matches(selector) {
        return matchesEditable && selector === EDITOR_EDITABLE_SELECTOR;
      },
      querySelector(selector) {
        if (selector === EDITOR_EDITABLE_SELECTOR) {
          return this.children.find((child) => child.matches(selector)) ?? null;
        }
        return null;
      },
    };
    return el;
  };

  class FakeMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      this.observed = [];
      observers.push(this);
    }
    observe(target, opts) {
      this.observed.push({ target, opts });
    }
    disconnect() {
      this.disconnected = true;
    }
    notify() {
      if (!this.disconnected) this.cb([], this);
    }
  }

  return { doc, observers, makeEl, FakeMutationObserver };
}

test('deferred Speech chunk guards stage shortcuts like r and focuses textarea once mounted', () => {
  const { doc, observers, makeEl, FakeMutationObserver } = createPendingEditorHarness();
  const opener = makeEl('command-opener');
  const editor = makeEl('speech-editor');
  opener.focus();

  let pendingTarget = 'speech';
  let resetCalls = 0;
  let handle = attachPendingEditorFocus({
    editor,
    target: pendingTarget,
    doc,
    onSettled: () => {
      pendingTarget = null;
      handle = null;
    },
    MutationObserverCtor: FakeMutationObserver,
  });

  // While the lazy Speech chunk is loading, focus anchors on the editor container.
  assert.ok(handle);
  assert.equal(doc.activeElement, editor);
  assert.equal(editor.scrollTop, 0);
  assert.equal(observers.length, 1);
  assert.equal(observers[0].disconnected, false);

  // Simulate capture-phase keydown + bubble-phase global shortcut handler for immediate `r`.
  const dispatchKey = (event) => {
    if (pendingTarget && shouldCancelPendingEditorKey(event)) {
      const current = handle;
      handle = null;
      if (event.key === 'Escape' && current) current.cancelAndRestore();
      else {
        current?.cleanup();
        pendingTarget = null;
      }
    }
    if (event.key === 'Escape') return;
    if (pendingTarget) return;
    if (event.key.toLowerCase() === 'r') resetCalls += 1;
  };

  dispatchKey({ key: 'r' });
  dispatchKey({ key: 'R' });
  assert.equal(resetCalls, 0, 'immediate r must not fall through to global Reset while Speech chunk is pending');
  assert.equal(pendingTarget, 'speech', 'ordinary typing keys must not cancel pending Speech focus');
  assert.equal(observers[0].disconnected, false);

  // Deferred Speech chunk resolves and mounts the textarea.
  const textarea = makeEl('speech-textarea', { matchesEditable: true });
  editor.children.push(textarea);
  observers[0].notify();

  assert.equal(doc.activeElement, textarea);
  assert.equal(pendingTarget, null);
  assert.equal(observers[0].disconnected, true);

  // Once settled and focus leaves the textarea, global shortcuts work normally again.
  opener.focus();
  dispatchKey({ key: 'r' });
  assert.equal(resetCalls, 1);
});

test('deferred Speech chunk cancelled by Escape restores opener focus and ignores later mount', () => {
  const { doc, observers, makeEl, FakeMutationObserver } = createPendingEditorHarness();
  const opener = makeEl('command-opener');
  const editor = makeEl('speech-editor');
  opener.focus();

  let pendingTarget = 'speech';
  let handle = attachPendingEditorFocus({
    editor,
    target: pendingTarget,
    doc,
    onSettled: () => {
      pendingTarget = null;
      handle = null;
    },
    MutationObserverCtor: FakeMutationObserver,
  });
  assert.equal(doc.activeElement, editor);

  assert.equal(shouldCancelPendingEditorKey({ key: 'Escape' }), true);
  handle.cancelAndRestore();

  assert.equal(pendingTarget, null);
  assert.equal(observers[0].disconnected, true);
  assert.equal(doc.activeElement, opener, 'Escape should restore focus to the pre-jump opener');

  // Late mount of the deferred Speech textarea must not steal focus back.
  const textarea = makeEl('speech-textarea', { matchesEditable: true });
  editor.children.push(textarea);
  observers[0].cb([], observers[0]);
  assert.equal(doc.activeElement, opener);
  assert.equal(textarea.focusCalls.length, 0);
});

test('deferred Speech chunk cancelled by pointerdown keeps clicked target focus and ignores later mount', () => {
  const { doc, observers, makeEl, FakeMutationObserver } = createPendingEditorHarness();
  const opener = makeEl('command-opener');
  const otherButton = makeEl('stage-button');
  const editor = makeEl('speech-editor');
  opener.focus();

  let pendingTarget = 'speech';
  let handle = attachPendingEditorFocus({
    editor,
    target: pendingTarget,
    doc,
    onSettled: () => {
      pendingTarget = null;
      handle = null;
    },
    MutationObserverCtor: FakeMutationObserver,
  });
  assert.equal(doc.activeElement, editor);

  // User clicks another control before the lazy Speech chunk resolves.
  otherButton.focus();
  handle.cleanup();
  handle = null;
  pendingTarget = null;

  assert.equal(observers[0].disconnected, true);
  assert.equal(doc.activeElement, otherButton, 'pointer cancellation must not yank focus back to opener');

  // Late mount of the deferred Speech textarea must not steal focus from the clicked control.
  const textarea = makeEl('speech-textarea', { matchesEditable: true });
  editor.children.push(textarea);
  observers[0].cb([], observers[0]);
  assert.equal(doc.activeElement, otherButton);
  assert.equal(textarea.focusCalls.length, 0);
});

test('shouldCancelPendingEditorKey cancels only Escape, Tab, and Cmd/Ctrl+K while ignoring IME and typing keys', () => {
  assert.equal(shouldCancelPendingEditorKey({ key: 'Escape' }), true);
  assert.equal(shouldCancelPendingEditorKey({ key: 'Tab' }), true);
  assert.equal(shouldCancelPendingEditorKey({ key: 'k', ctrlKey: true }), true);
  assert.equal(shouldCancelPendingEditorKey({ key: 'K', metaKey: true }), true);
  assert.equal(shouldCancelPendingEditorKey({ key: 'r' }), false);
  assert.equal(shouldCancelPendingEditorKey({ key: 'm' }), false);
  assert.equal(shouldCancelPendingEditorKey({ key: ' ' }), false);
  assert.equal(shouldCancelPendingEditorKey({ key: 'Escape', isComposing: true }), false);
  assert.equal(shouldCancelPendingEditorKey({ key: 'Escape', keyCode: 229 }), false);
});
