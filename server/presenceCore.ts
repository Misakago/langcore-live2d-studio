export const PRESENCE_TTL_MS = 45_000;
export const MAX_PRESENCE_SESSIONS = 2_000;
export const STAR_HISTORY_CACHE_SEC = 1_800; // 30 minutes
const STAR_HISTORY_REPO = 'misakago/langcore-live2d-studio';
const SESSION_ID = /^[a-zA-Z0-9-]{8,64}$/;

export function buildStarHistoryUpstreamUrl(themeParam: string | null, nowMs: number): string {
  const theme = themeParam === 'dark' ? 'dark' : 'light';
  const bucket = Math.floor(nowMs / (STAR_HISTORY_CACHE_SEC * 1000));
  const params = new URLSearchParams({
    repos: STAR_HISTORY_REPO,
    type: 'date',
    v: String(bucket),
  });
  if (theme === 'dark') params.set('theme', 'dark');
  return `https://api.star-history.com/chart?${params.toString()}`;
}

export function touchPresence(sessions: Map<string, number>, id: string, now: number): number {
  for (const [key, seen] of sessions) {
    if (now - seen > PRESENCE_TTL_MS) sessions.delete(key);
  }
  if (SESSION_ID.test(id)) {
    if (sessions.has(id)) {
      sessions.delete(id);
    } else if (sessions.size >= MAX_PRESENCE_SESSIONS) {
      const oldestKey = sessions.keys().next().value;
      if (oldestKey !== undefined) sessions.delete(oldestKey);
    }
    sessions.set(id, now);
  }
  return sessions.size;
}
