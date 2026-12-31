import type { CharacterId } from './types';

/** A request is tentative until the renderer has installed all of its textures. */
export function resolveCharacterSelection(
  target: CharacterId,
  shown: CharacterId | null,
  failed: boolean
) {
  const swapping = shown !== null && target !== shown;
  return {
    activeId: shown ?? target,
    isInitialLoading: shown === null && !failed,
    isSwitchingCharacter: swapping && !failed,
    canReturn: swapping && failed,
  };
}

/**
 * Returns the loaded manifest only when it matches the currently requested
 * character without an active load failure. Keeps exports, snapshots, and look
 * file I/O from targeting a previous character during switches or failures.
 */
export function resolveLoadedSelectedRig<T extends { packId: CharacterId }>(
  manifest: T | null,
  target: CharacterId,
  shown: CharacterId | null,
  failed: boolean
): T | null {
  if (failed || !manifest || shown !== target || manifest.packId !== target) {
    return null;
  }
  return manifest;
}
