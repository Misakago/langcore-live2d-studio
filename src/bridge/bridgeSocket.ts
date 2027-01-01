const MAX_CONSECUTIVE_RECONNECT_FAILURES = 6;
const INITIAL_RETRY_DELAY_MS = 600;

export interface BridgeSocketConfig<TMessage extends { type: string }> {
  wsPath: string;
  maxRetryDelayMs: number;
  retryBackoffFactor: number;
  notifyOnSyncConnectError?: boolean;
  onMessage: (msg: TMessage) => void;
  onConnectionChange?: (connected: boolean) => void;
}

/**
 * Shared reconnecting WebSocket lifecycle for local Studio bridges (OBS mirror and Desktop Pet).
 * Handles bounded exponential backoff, tab-visibility resume, stale-socket guards, and disposal.
 */
export abstract class ReconnectingBridgeSocket<TMessage extends { type: string }> {
  private readonly config: BridgeSocketConfig<TMessage>;
  private ws: WebSocket | null = null;
  private disposed = false;
  private reconnectTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  private retryDelayMs = INITIAL_RETRY_DELAY_MS;
  private consecutiveFailures = 0;
  private reconnectPaused = false;
  private visibilityListener: (() => void) | null = null;

  protected constructor(config: BridgeSocketConfig<TMessage>) {
    this.config = config;
  }

  protected start(): void {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      this.visibilityListener = () => {
        if (!document.hidden && this.reconnectPaused && !this.disposed && !this.ws) this.reconnect();
      };
      document.addEventListener('visibilitychange', this.visibilityListener);
    }
    this.connect();
  }

  protected get isDisposed(): boolean {
    return this.disposed;
  }

  protected abstract handleOpen(): void;
  protected abstract handleDispose(): void;

  protected notifyConnected(): void {
    this.config.onConnectionChange?.(true);
  }

  protected sendJson(payload: unknown, maxBufferedBytes?: number): boolean {
    if (this.disposed || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    if (maxBufferedBytes !== undefined && this.ws.bufferedAmount > maxBufferedBytes) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      globalThis.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private connect(): void {
    if (this.disposed) return;
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}${this.config.wsPath}`);
      this.ws = ws;
      ws.addEventListener('open', () => {
        if (this.disposed || this.ws !== ws) return;
        this.retryDelayMs = INITIAL_RETRY_DELAY_MS;
        this.consecutiveFailures = 0;
        this.reconnectPaused = false;
        this.handleOpen();
      });
      ws.addEventListener('message', (event) => {
        if (this.disposed || this.ws !== ws) return;
        try {
          const parsed = JSON.parse(String(event.data)) as TMessage;
          if (parsed && typeof parsed.type === 'string') this.config.onMessage(parsed);
        } catch {
          // Ignore malformed JSON frames
        }
      });
      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.disposed) return;
        this.config.onConnectionChange?.(false);
        this.scheduleReconnect();
      });
      ws.addEventListener('error', () => {
        try { ws.close(); } catch { /* ignore */ }
      });
    } catch {
      this.ws = null;
      if (this.config.notifyOnSyncConnectError) this.config.onConnectionChange?.(false);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    if (this.consecutiveFailures >= MAX_CONSECUTIVE_RECONNECT_FAILURES) {
      this.reconnectPaused = true;
      return;
    }
    this.consecutiveFailures += 1;
    const delay = this.retryDelayMs;
    this.retryDelayMs = Math.min(
      this.config.maxRetryDelayMs,
      Math.round(this.retryDelayMs * this.config.retryBackoffFactor)
    );
    this.reconnectTimer = globalThis.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  public isOpen(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  public reconnect(): void {
    if (this.disposed) return;
    this.reconnectPaused = false;
    this.consecutiveFailures = 0;
    this.retryDelayMs = INITIAL_RETRY_DELAY_MS;
    this.clearReconnectTimer();
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.connect();
  }

  public dispose(): void {
    this.disposed = true;
    this.reconnectPaused = false;
    this.handleDispose();
    if (this.visibilityListener && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.visibilityListener);
      this.visibilityListener = null;
    }
    this.clearReconnectTimer();
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
  }
}
