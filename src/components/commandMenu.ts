export const COMMAND_GROUPS = ['expressions', 'modes', 'stage', 'edit', 'share', 'help'] as const;
export const COMMAND_TABS = ['all', ...COMMAND_GROUPS] as const;
export type CommandTab = typeof COMMAND_TABS[number];

export interface SearchableCommand {
  group: typeof COMMAND_GROUPS[number];
  title: string;
  subtitle?: string;
  keywords: string;
}

function scoreCommand(item: SearchableCommand, q: string): number {
  const haystack = `${item.title} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase();
  const titleLower = item.title.toLowerCase();

  if (titleLower === q) return 1000;
  if (titleLower.startsWith(q)) return 600;
  if (haystack.includes(q)) return 400;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((tk) => haystack.includes(tk))) {
    return 320;
  }

  // Fuzzy subsequence check on title/keywords for fast typing
  let qi = 0;
  for (let i = 0; i < haystack.length && qi < q.length; i++) {
    if (haystack[i] === q[qi]) qi++;
  }
  if (qi === q.length) return 120;

  return 0;
}

// Keep the long parameter list out of the default view. It is available in Edit
// and in global searches, with exact matches ranked ahead of fuzzy matches.
export function findCommands<T extends SearchableCommand>(
  commands: readonly T[],
  parameters: readonly T[],
  tab: CommandTab,
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  const available = tab === 'edit' || (tab === 'all' && q) ? [...commands, ...parameters] : commands;
  const scoped = tab === 'all' ? available : available.filter((item) => item.group === tab);
  if (!q) {
    return tab === 'all'
      ? COMMAND_GROUPS.flatMap((group) => scoped.filter((item) => item.group === group))
      : [...scoped];
  }
  return scoped
    .map((item) => ({ item, score: scoreCommand(item, q) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

export function nextCommandTab(current: CommandTab, key: string): CommandTab | null {
  const n = COMMAND_TABS.length;
  const index = COMMAND_TABS.indexOf(current);
  if (key === 'Home') return COMMAND_TABS[0];
  if (key === 'End') return COMMAND_TABS[n - 1];
  if (key === 'ArrowRight') return COMMAND_TABS[(index + 1) % n];
  if (key === 'ArrowLeft') return COMMAND_TABS[(index - 1 + n) % n];
  return null;
}

export const EDITOR_EDITABLE_SELECTOR = 'input[type="search"]:not(:disabled), textarea:not(:disabled)';

export interface PendingEditorKeyLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
}

/**
 * Only explicit dismiss/navigation keys cancel a pending editor focus jump
 * (e.g. while a lazy Speech chunk is loading). Ordinary typing keys such as `r`
 * stay guarded from global stage shortcuts until the editor mounts or is dismissed.
 */
export function shouldCancelPendingEditorKey(event: PendingEditorKeyLike): boolean {
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.key === 'Escape' || event.key === 'Tab') return true;
  return Boolean((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k');
}

export interface PendingEditorFocusHost {
  editor: HTMLElement;
  target: string | { id: string };
  doc?: Pick<Document, 'activeElement'>;
  onSettled: () => void;
  scheduleFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  MutationObserverCtor?: typeof MutationObserver;
}

export interface PendingEditorFocusHandle {
  /** Cancels pending async focus without moving focus (e.g. pointer cancellation or unmount). */
  cleanup: () => void;
  /** Cancels pending async focus and restores focus to the pre-jump opener if still on the placeholder container. */
  cancelAndRestore: () => void;
}

function isFocusableElement(value: unknown): value is HTMLElement {
  return Boolean(value && typeof (value as HTMLElement).focus === 'function');
}

export function attachPendingEditorFocus({
  editor,
  target,
  doc = document,
  onSettled,
  scheduleFrame = (cb) => requestAnimationFrame(cb),
  cancelFrame = (id) => cancelAnimationFrame(id),
  MutationObserverCtor = MutationObserver,
}: PendingEditorFocusHost): PendingEditorFocusHandle | null {
  if (typeof target === 'string') {
    const focusEditable = () => {
      const active = doc.activeElement;
      if (
        isFocusableElement(active) &&
        typeof active.matches === 'function' &&
        editor.contains(active) &&
        active.matches(EDITOR_EDITABLE_SELECTOR)
      ) {
        return true;
      }
      const field = editor.querySelector<HTMLElement>(EDITOR_EDITABLE_SELECTOR);
      if (!field) return false;
      editor.scrollTop = 0;
      field.focus({ preventScroll: true });
      return true;
    };
    if (focusEditable()) {
      onSettled();
      return null;
    }
    if (target === 'speech') {
      const active = doc.activeElement;
      const opener = isFocusableElement(active) && !editor.contains(active) ? active : null;
      editor.scrollTop = 0;
      editor.focus({ preventScroll: true });

      let settled = false;
      const cleanup = () => {
        if (settled) return;
        settled = true;
        observer.disconnect();
      };
      const observer = new MutationObserverCtor(() => {
        if (settled) return;
        if (focusEditable()) {
          cleanup();
          onSettled();
        }
      });
      observer.observe(editor, { childList: true, subtree: true });
      return {
        cleanup,
        cancelAndRestore() {
          if (settled) return;
          cleanup();
          const current = doc.activeElement;
          if (
            opener &&
            opener.isConnected !== false &&
            (current === editor || (current !== null && editor.contains(current as Node)))
          ) {
            opener.focus({ preventScroll: true });
          }
          onSettled();
        },
      };
    }
    editor.scrollTop = 0;
    editor.focus({ preventScroll: true });
    onSettled();
    return null;
  }

  let settled = false;
  const frame = scheduleFrame(() => {
    if (settled) return;
    settled = true;
    const row = editor.querySelector<HTMLElement>(`[data-parameter="${target.id}"]`);
    // Only scroll the editor. Scrolling the full ancestor chain moves the iOS stage as well.
    if (row) {
      const item = row.getBoundingClientRect();
      const panel = editor.getBoundingClientRect();
      editor.scrollTop += item.top - panel.top + (item.height - panel.height) / 2;
    }
    (row?.querySelector<HTMLInputElement>('input:enabled') ?? row)?.focus({ preventScroll: true });
    onSettled();
  });

  const cleanup = () => {
    if (settled) return;
    settled = true;
    cancelFrame(frame);
  };
  return {
    cleanup,
    cancelAndRestore() {
      if (settled) return;
      cleanup();
      onSettled();
    },
  };
}
