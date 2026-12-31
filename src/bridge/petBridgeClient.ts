/// <reference types="vite/client" />
import { DEFAULT_CHARACTER_ID } from '../characters/registry';
import type {
  PetBridgeMessage,
  PetCommandAction,
  PetRuntimeStatus,
  PetSyncState,
} from '../types/petBridge';
import { ReconnectingBridgeSocket } from './bridgeSocket.ts';

export const UNAVAILABLE_PET_STATUS: PetRuntimeStatus = {
  available: false,
  open: false,
  visible: false,
  clickThroughLocked: false,
  captureProtected: false,
  captureProtectionSupported: false,
  characterId: DEFAULT_CHARACTER_ID,
  webcamActive: false,
  audioActive: false,
  electronAvailable: false,
};

async function parseJsonIfPresent(res: Response): Promise<Record<string, unknown> | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.toLowerCase().includes('application/json')) {
    return null;
  }
  try {
    const data = await res.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function fetchPetStatus(): Promise<PetRuntimeStatus> {
  // Bridge plugin only exists in Vite dev server; skip network probe in production/static builds
  if (!import.meta.env.DEV) {
    return UNAVAILABLE_PET_STATUS;
  }
  try {
    const res = await fetch('/api/pet/status', { cache: 'no-store' });
    if (!res.ok) return UNAVAILABLE_PET_STATUS;
    const data = await parseJsonIfPresent(res);
    if (!data || data.available !== true) return UNAVAILABLE_PET_STATUS;
    return {
      available: true,
      open: Boolean(data.open),
      visible: Boolean(data.visible),
      clickThroughLocked: Boolean(data.clickThroughLocked),
      captureProtected: Boolean(data.captureProtected),
      captureProtectionSupported: data.captureProtectionSupported !== false,
      characterId: typeof data.characterId === 'string' ? data.characterId : DEFAULT_CHARACTER_ID,
      webcamActive: Boolean(data.webcamActive),
      audioActive: Boolean(data.audioActive),
      electronAvailable: data.electronAvailable !== false,
    };
  } catch {
    return UNAVAILABLE_PET_STATUS;
  }
}

type PetActionResult = { ok: boolean; status?: PetRuntimeStatus; error?: string };

async function postPetBridge(
  path: string,
  body?: unknown,
  detailedErrors = false
): Promise<PetActionResult> {
  if (!import.meta.env?.DEV) return { ok: false, error: 'DEV_ONLY' };
  try {
    const res = await fetch(
      path,
      body === undefined
        ? { method: 'POST' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    );
    const data = await parseJsonIfPresent(res);
    if (!data && detailedErrors) return { ok: false, error: `HTTP_${res.status}` };
    return {
      ok: Boolean(data?.ok) && res.ok,
      status: data?.status as PetRuntimeStatus | undefined,
      ...(detailedErrors ? { error: typeof data?.error === 'string' ? data.error : undefined } : {}),
    };
  } catch (err) {
    return detailedErrors
      ? { ok: false, error: err instanceof Error ? err.message : String(err) }
      : { ok: false };
  }
}

export const requestOpenPet = (state: PetSyncState): Promise<PetActionResult> =>
  postPetBridge('/api/pet/open', { state }, true);

export const requestClosePet = (): Promise<PetActionResult> =>
  postPetBridge('/api/pet/close');

export const requestPetCommand = (action: PetCommandAction): Promise<PetActionResult> =>
  postPetBridge('/api/pet/command', { action });

export class PetBridgeSocket extends ReconnectingBridgeSocket<PetBridgeMessage> {
  private pendingQueue: PetBridgeMessage[] = [];

  constructor(
    role: 'studio' | 'pet',
    onMessage: (msg: PetBridgeMessage) => void,
    onConnectionChange?: (connected: boolean) => void
  ) {
    super({
      wsPath: `/pet-ws?role=${role}`,
      maxRetryDelayMs: 4000,
      retryBackoffFactor: 1.5,
      notifyOnSyncConnectError: true,
      onMessage,
      onConnectionChange,
    });
    this.start();
  }

  protected handleOpen(): void {
    this.notifyConnected();
    for (const msg of this.pendingQueue.splice(0)) {
      this.send(msg);
    }
  }

  protected handleDispose(): void {
    this.pendingQueue = [];
  }

  /** Drops queued state snapshots so a fresh one is not overwritten; queued commands are kept. */
  public clearPendingState(): void {
    this.pendingQueue = this.pendingQueue.filter((msg) => msg.type !== 'state:sync');
  }

  /** Leaving webcam mode also revokes requests made before the socket reopened. */
  public cancelPendingWebcamStart(): void {
    this.pendingQueue = this.pendingQueue.filter((msg) =>
      msg.type !== 'tracking:command' || (msg.action !== 'start-webcam' && msg.action !== 'calibrate')
    );
  }

  public clearPendingSession(): void {
    this.pendingQueue.length = 0;
  }

  public send(msg: PetBridgeMessage): void {
    if (this.isDisposed) return;
    if (this.isOpen()) {
      this.sendJson(msg);
      return;
    }
    // Keep only non-high-frequency messages queued before connection opens
    if (msg.type === 'frame:params' || msg.type === 'pet:telemetry') return;
    // Only the newest snapshot matters; older ones must not push commands out of the queue.
    if (msg.type === 'state:sync') this.clearPendingState();
    if (this.pendingQueue.length >= 16) {
      // Studio sends a fresh snapshot on open. Prefer it to evicting a discrete command.
      if (msg.type === 'state:sync') return;
      const snapshot = this.pendingQueue.findIndex((item) => item.type === 'state:sync');
      this.pendingQueue.splice(snapshot < 0 ? 0 : snapshot, 1);
    }
    this.pendingQueue.push(msg);
  }
}
