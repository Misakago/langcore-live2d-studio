import { buildStarHistoryUpstreamUrl, STAR_HISTORY_CACHE_SEC, touchPresence } from './presenceCore';

interface PresenceStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

interface PresenceState {
  storage: PresenceStorage;
}

interface PresenceNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

interface PresenceEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  PRESENCE: PresenceNamespace;
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

const MAX_BODY_BYTES = 1024;

export class PresenceRoom {
  constructor(private readonly state: PresenceState) {}

  async fetch(request: Request): Promise<Response> {
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return Response.json({ error: 'Payload too large' }, { status: 413, headers: JSON_HEADERS });
    }
    const stored = (await this.state.storage.get<Record<string, number>>('sessions')) ?? {};
    const sessions = new Map(Object.entries(stored));
    let id = '';
    if (request.method === 'POST') {
      const raw = await request.text().catch(() => '');
      if (raw.length <= MAX_BODY_BYTES) {
        try {
          const body = JSON.parse(raw) as { id?: unknown } | null;
          if (body && typeof body.id === 'string') id = body.id;
        } catch {
          // Ignore malformed JSON body
        }
      }
    }
    const count = touchPresence(sessions, id, Date.now());
    await this.state.storage.put('sessions', Object.fromEntries(sessions));
    return Response.json({ count }, { headers: JSON_HEADERS });
  }
}

async function handleStarHistory(request: Request, url: URL): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { 'cache-control': 'no-store' } });
  }
  const upstreamUrl = buildStarHistoryUpstreamUrl(url.searchParams.get('theme'), Date.now());
  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { accept: 'image/svg+xml,*/*' },
    });
    const contentType = upstream.headers.get('content-type') || '';
    if (!upstream.ok || !contentType.includes('svg')) {
      return new Response('Star history upstream unavailable', {
        status: 502,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    const headers = new Headers({
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': `public, max-age=${STAR_HISTORY_CACHE_SEC}, s-maxage=${STAR_HISTORY_CACHE_SEC}`,
      'x-content-type-options': 'nosniff',
    });
    return new Response(request.method === 'HEAD' ? null : upstream.body, {
      status: 200,
      headers,
    });
  } catch {
    return new Response('Star history fetch failed', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
}

export default {
  async fetch(request: Request, env: PresenceEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/presence') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return new Response(null, { status: 405, headers: JSON_HEADERS });
      }
      const room = env.PRESENCE.get(env.PRESENCE.idFromName('studio'));
      return room.fetch(request);
    }
    if (url.pathname === '/api/star-history') {
      return handleStarHistory(request, url);
    }
    return env.ASSETS.fetch(request);
  },
};
