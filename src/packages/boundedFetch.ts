export const PACKAGE_FETCH_TIMEOUT_MS = 15_000;

export function createAttemptSignal(
  parents: readonly (AbortSignal | undefined)[],
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();
  for (const parent of parents) {
    if (parent?.aborted) controller.abort();
    else parent?.addEventListener('abort', onParentAbort, { once: true });
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      for (const parent of parents) parent?.removeEventListener('abort', onParentAbort);
    },
  };
}

export class ManifestSizeError extends Error {}

/** `onReceive` gets the size received so far, before the per-file limit is checked, and may throw. */
export async function readBoundedText(
  res: Response,
  url: string,
  maxBytes: number,
  signal: AbortSignal,
  onReceive?: (size: number) => void
): Promise<string> {
  const tooLarge = () => new ManifestSizeError(`${url} exceeds ${maxBytes / (1024 * 1024)} MiB`);
  const reader = res.body?.getReader();
  const cancel = () => void reader?.cancel().catch(() => undefined);
  // Aborting a fetch does not settle a pending read in every runtime, so the reader is cancelled too.
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    if (Number(res.headers.get('content-length')) > maxBytes) throw tooLarge();
    const decoder = new TextDecoder();
    let text = '';
    let size = 0;
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      onReceive?.(size);
      if (size > maxBytes) throw tooLarge();
      text += decoder.decode(value, { stream: true });
    }
    // A cancelled reader reports `done`, so the text may be incomplete here.
    signal.throwIfAborted();
    return text + decoder.decode();
  } finally {
    cancel();
  }
}
