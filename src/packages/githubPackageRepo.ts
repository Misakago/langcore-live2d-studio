import { parseCreator } from '../characters/creator.ts';
import {
  isRecord,
  parseRenderConfig,
  sanitizeExpressionList,
  sanitizeExtraOutfitAccessoryIds,
  sanitizePropSpec,
  sanitizeTransformSpec,
} from '../characters/packSpecParsers.ts';
import type {
  CharacterId,
  CharacterPack,
  CharacterPackCopy,
  CharacterPropSpec,
  PackLocale,
} from '../characters/types.ts';
import {
  buildRepoBaseUrls,
  parseAccessoriesManifest,
  parseGitHubRepoSpec,
  type ParsedGitHubRepo,
  type RepoAccessoryItem,
} from '../accessories/githubAccessoryRepo.ts';
import {
  PACKAGE_LIMITS,
  PLUGIN_PERMISSION_SET,
  isAllowedGitHubCdnUrl,
  isPinnedGitRef,
  isSafeRepoRelativePath,
  joinSafeRepoPath,
  type LoadedGitHubPackage,
  type LoadedPackagePlugin,
  type LoadedSandboxPlugin,
  type PluginPermission,
} from './packageProtocol.ts';
import { cleanText, parseDeclarativePluginManifest, parseLocalizedField } from '../plugins/declarativePlugins.ts';
import { LIMITS as SAR_CARD_LIMITS, itemFromFile, type SarItem } from '../sarCard/sarPresets.ts';

const FULL_COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;
const GIT_NULL_SHA = '0000000000000000000000000000000000000000';
const REF_RESOLVER_TIMEOUT_MS = 3_000;

export interface FetchGitHubPackageOptions {
  /** Override base URL for `/api/github-ref` (defaults to same-origin in browsers; disabled in Node). */
  refResolverBaseUrl?: string;
  /** Disable `/api/github-ref` resolution explicitly (forces floating-ref direct CDN loading). */
  disableRefResolver?: boolean;
}

/**
 * Resolves a floating GitHub branch/ref to an immutable 40-char commit SHA via the Worker's
 * `/api/github-ref` helper so manifests and bulk PNGs can load coherently from jsDelivr `@<sha>`
 * without hitting `raw.githubusercontent.com` anonymous rate limits. Returns `null` cleanly on
 * static builds or transient errors so callers fall back to direct same-origin loading.
 */
export async function resolveFloatingRefCommitSha(
  repo: ParsedGitHubRepo,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
  options?: FetchGitHubPackageOptions
): Promise<string | null> {
  if (isPinnedGitRef(repo.ref) || options?.disableRefResolver) return null;
  let endpointPrefix: string | null = null;
  if (typeof options?.refResolverBaseUrl === 'string' && options.refResolverBaseUrl.trim()) {
    endpointPrefix = `${options.refResolverBaseUrl.replace(/\/+$/, '')}/api/github-ref`;
  } else if (
    typeof globalThis.location?.origin === 'string' &&
    /^https?:\/\//i.test(globalThis.location.origin)
  ) {
    endpointPrefix = '/api/github-ref';
  }
  if (!endpointPrefix) return null;

  const params = new URLSearchParams({
    owner: repo.owner,
    repo: repo.repo,
    ref: repo.ref,
  });
  const url = `${endpointPrefix}?${params.toString()}`;

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) return null;
    signal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timeoutId = setTimeout(() => controller.abort(), REF_RESOLVER_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { signal: controller.signal });
    if (!res.ok) {
      void res.body?.cancel?.().catch?.(() => {});
      return null;
    }
    const contentType = (res.headers?.get?.('content-type') ?? '').toLowerCase();
    if (contentType && !contentType.includes('application/json')) {
      void res.body?.cancel?.().catch?.(() => {});
      return null;
    }
    const data = (await res.json()) as unknown;
    if (
      isRecord(data) &&
      typeof data.sha === 'string' &&
      FULL_COMMIT_SHA_RE.test(data.sha) &&
      data.sha !== GIT_NULL_SHA
    ) {
      return data.sha.toLowerCase();
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Smart CDN ordering:
 * - Pinned tags / commit SHAs (including floating branches resolved via `/api/github-ref`):
 *   jsDelivr multi-CDN first (immutable global cache + CORS + no raw 429), raw fallback.
 * - Unresolved floating branches (e.g. main on static builds without `/api/github-ref`):
 *   raw.githubusercontent.com first for BOTH manifests and assets so manifests and PNG textures
 *   stay on the same origin and ~5-min TTL; jsDelivr remains fallback.
 */
export function buildSmartRepoBaseUrls(
  repo: ParsedGitHubRepo,
  _kind: 'manifest' | 'asset' = 'manifest'
): [string, string] {
  const [rawBase, jsdelivrBase] = buildRepoBaseUrls(repo);
  if (isPinnedGitRef(repo.ref)) {
    return [jsdelivrBase, rawBase];
  }
  return [rawBase, jsdelivrBase];
}

function selectOriginPair(
  bases: readonly [string, string],
  winnerIndex: number
): { primary: string; fallback: string } {
  const idx = winnerIndex === 1 ? 1 : 0;
  return {
    primary: bases[idx],
    fallback: bases[1 - idx],
  };
}

/** Parses a comma-separated list of GitHub repo specs (e.g. from `?pkg=a/b,c/d@v1`). */
export function parsePackageSpecList(raw: string | null | undefined): ParsedGitHubRepo[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: ParsedGitHubRepo[] = [];
  for (const part of raw.split(',')) {
    if (out.length >= PACKAGE_LIMITS.maxRepos) break;
    const parsed = parseGitHubRepoSpec(part.trim());
    if (!parsed || seen.has(parsed.spec)) continue;
    seen.add(parsed.spec);
    out.push(parsed);
  }
  return out;
}

function parseRemoteCopy(raw: unknown, fallbackName: string): CharacterPackCopy {
  const rec = isRecord(raw) ? raw : {};
  const name = cleanText(rec.name, 36) || fallbackName;
  return {
    name,
    studioTitle: cleanText(rec.studioTitle, 48) || `${name} Studio`,
    tagline: cleanText(rec.tagline, 80) || 'Community GitHub Rig',
    featureHint: cleanText(rec.featureHint, 80) || '',
    keywords: cleanText(rec.keywords, 120) || name,
  };
}

/**
 * Parses a remote `pack.json` from a GitHub repository into a full `CharacterPack`
 * whose `rigUrl`, `assetBase`, and `avatar.candidates` point strictly to validated GitHub CDN URLs.
 */
export function parseRemoteCharacterPack(
  raw: unknown,
  opts: {
    repo: ParsedGitHubRepo;
    /** Effective git ref used for CDN fetches (e.g. a resolved commit SHA for a floating branch). */
    fetchRef?: string;
    packPath: string;
    manifestBaseUrl: string;
    assetBaseUrl: string;
    fallbackAssetBaseUrl?: string;
    order?: number;
    /** Optional raw character IDs belonging to the same repository for resolving sibling transform targets. */
    siblingCharacterIds?: ReadonlySet<string> | readonly string[];
  }
): CharacterPack {
  if (!isRecord(raw)) {
    throw new Error(`Invalid character pack.json (${opts.packPath})`);
  }
  if (raw.schema !== undefined && raw.schema !== 1) {
    throw new Error(`Unsupported character pack schema in ${opts.packPath}`);
  }
  const rawCharId = cleanText(raw.id, 48);
  if (!rawCharId || !/^[A-Za-z0-9._-]+$/.test(rawCharId)) {
    throw new Error(`Invalid character id in ${opts.packPath}`);
  }

  const packDir = opts.packPath.includes('/')
    ? opts.packPath.slice(0, opts.packPath.lastIndexOf('/'))
    : '';
  const relAssetDirRaw = typeof raw.assetBase === 'string' ? raw.assetBase.trim() : '.';
  const resolvedAssetDir =
    relAssetDirRaw === '.' || relAssetDirRaw === './' || relAssetDirRaw === ''
      ? packDir
      : joinSafeRepoPath(packDir, relAssetDirRaw) ?? packDir;

  const rigFile = typeof raw.rig === 'string' && raw.rig.trim() ? raw.rig.trim() : 'rig.json';
  const rigRelPath = joinSafeRepoPath(resolvedAssetDir, rigFile);
  if (!rigRelPath || !rigRelPath.toLowerCase().endsWith('.json')) {
    throw new Error(`Invalid rig path in ${opts.packPath}`);
  }

  const manifestRoot = opts.manifestBaseUrl.replace(/\/+$/, '');
  const assetRoot = opts.assetBaseUrl.replace(/\/+$/, '');
  const fallbackAssetRoot = opts.fallbackAssetBaseUrl?.replace(/\/+$/, '');

  const rigUrl = `${manifestRoot}/${rigRelPath}`;
  if (!isAllowedGitHubCdnUrl(rigUrl, ['.json'])) {
    throw new Error(`Disallowed rigUrl in ${opts.packPath}`);
  }
  const fullAssetBaseUrl = resolvedAssetDir ? `${assetRoot}/${resolvedAssetDir}` : assetRoot;
  if (!isAllowedGitHubCdnUrl(fullAssetBaseUrl)) {
    throw new Error(`Disallowed assetBaseUrl in ${opts.packPath}`);
  }

  const candidateFallbackAssetBaseUrl = fallbackAssetRoot
    ? resolvedAssetDir
      ? `${fallbackAssetRoot}/${resolvedAssetDir}`
      : fallbackAssetRoot
    : undefined;
  const fullFallbackAssetBaseUrl =
    candidateFallbackAssetBaseUrl && isAllowedGitHubCdnUrl(candidateFallbackAssetBaseUrl)
      ? candidateFallbackAssetBaseUrl
      : undefined;
  const candidateFallbackRigUrl =
    fullFallbackAssetBaseUrl && fallbackAssetRoot ? `${fallbackAssetRoot}/${rigRelPath}` : undefined;
  const fallbackRigUrl =
    candidateFallbackRigUrl && isAllowedGitHubCdnUrl(candidateFallbackRigUrl, ['.json'])
      ? candidateFallbackRigUrl
      : undefined;

  const rawAvatar = isRecord(raw.avatar) ? raw.avatar : {};
  const rawCandidates = Array.isArray(rawAvatar.candidates) ? rawAvatar.candidates : [];
  const candidates: string[] = [];
  const fallbackAvatarCandidates: string[] = [];
  for (const c of rawCandidates) {
    if (typeof c !== 'string') continue;
    const joined = joinSafeRepoPath(resolvedAssetDir, c);
    if (!joined) continue;
    const url = `${assetRoot}/${joined}`;
    if (isAllowedGitHubCdnUrl(url, ['.png', '.webp', '.jpg', '.jpeg']) && !candidates.includes(url)) {
      candidates.push(url);
    }
    if (fullFallbackAssetBaseUrl && fallbackAssetRoot && fallbackAssetRoot !== assetRoot) {
      const fbUrl = `${fallbackAssetRoot}/${joined}`;
      if (isAllowedGitHubCdnUrl(fbUrl, ['.png', '.webp', '.jpg', '.jpeg'])) {
        fallbackAvatarCandidates.push(fbUrl);
      }
    }
  }
  for (const fbUrl of fallbackAvatarCandidates) {
    if (!candidates.includes(fbUrl)) {
      candidates.push(fbUrl);
    }
  }
  const badgeStyle = rawAvatar.badgeStyle === 'icon' ? 'icon' : 'portrait';
  const render = parseRenderConfig(raw.render, opts.packPath);

  const rawI18n = isRecord(raw.i18n) ? raw.i18n : {};
  const enCopy = parseRemoteCopy(rawI18n.en ?? rawI18n['zh-CN'], rawCharId);
  const zhCopy = parseRemoteCopy(rawI18n['zh-CN'] ?? rawI18n.en, enCopy.name);
  const i18n: CharacterPack['i18n'] = {
    'zh-CN': zhCopy,
    en: enCopy,
  };
  for (const loc of ['zh-TW', 'ja', 'ko'] as const) {
    if (isRecord(rawI18n[loc])) {
      (i18n as Record<PackLocale, CharacterPackCopy>)[loc] = parseRemoteCopy(rawI18n[loc], enCopy.name);
    }
  }

  const props: CharacterPropSpec[] = [];
  if (Array.isArray(raw.props)) {
    const seenPropIds = new Set<string>();
    for (const p of raw.props) {
      if (props.length >= 32) break;
      const spec = sanitizePropSpec(p);
      if (!spec || seenPropIds.has(spec.id)) continue;
      seenPropIds.add(spec.id);
      props.push(spec);
    }
  }

  const extraOutfitAccessoryIds = sanitizeExtraOutfitAccessoryIds(raw.extraOutfitAccessoryIds);

  const siblingSet = opts.siblingCharacterIds
    ? opts.siblingCharacterIds instanceof Set
      ? opts.siblingCharacterIds
      : new Set(opts.siblingCharacterIds)
    : null;
  const transform =
    raw.transform !== undefined
      ? sanitizeTransformSpec(raw.transform, (target) => {
          if (siblingSet && siblingSet.has(target) && !target.startsWith('gh:')) {
            return `gh:${opts.repo.spec}:${target}`;
          }
          return target;
        }) ?? undefined
      : undefined;

  const expressions = sanitizeExpressionList(
    raw.expressions,
    PACKAGE_LIMITS.maxDeclarativeExpressions
  );

  const accent =
    typeof raw.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.accent.trim())
      ? raw.accent.trim()
      : '#2E7EF7';
  const license = cleanText(raw.license, 48) || 'See Repository License';
  const namespacedId = `gh:${opts.repo.spec}:${rawCharId}` as CharacterId;

  return {
    schema: 1,
    creator: parseCreator(raw.creator),
    id: namespacedId,
    order: opts.order ?? 100,
    accent,
    assetBase: fullAssetBaseUrl,
    rigUrl,
    avatar: { candidates, badgeStyle },
    render,
    props,
    ...(extraOutfitAccessoryIds ? { extraOutfitAccessoryIds } : {}),
    ...(transform ? { transform } : {}),
    ...(expressions ? { expressions } : {}),
    license,
    i18n,
    remoteSource: {
      repoSpec: opts.repo.spec,
      repoUrl: opts.repo.repoUrl,
      author: opts.repo.owner,
      assetBaseUrl: fullAssetBaseUrl,
      fallbackAssetBaseUrl: fullFallbackAssetBaseUrl,
      fallbackRigUrl,
      isFloatingRef: !isPinnedGitRef(opts.fetchRef ?? opts.repo.ref),
      floatingSourceRef: !isPinnedGitRef(opts.repo.ref) ? opts.repo.ref : undefined,
      repoBaseUrl: assetRoot,
      fallbackRepoBaseUrl: fullFallbackAssetBaseUrl ? fallbackAssetRoot : undefined,
    },
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  throw err;
}

const PACKAGE_FETCH_TIMEOUT_MS = 15_000;

function createAttemptSignal(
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

class ManifestSizeError extends Error {}

interface ManifestByteBudget {
  /** Aborted once `received` passes the package limit, which stops every running download of the package. */
  readonly exceeded: AbortController;
  received: number;
}

function packageSizeError(): ManifestSizeError {
  return new ManifestSizeError(
    `The JSON files of this package exceed ${PACKAGE_LIMITS.maxTotalManifestBytes / (1024 * 1024)} MiB in total`
  );
}

/**
 * The only place that adds to the package total, so every increase is checked. A file counts once, by its largest
 * download: when another host sends it again, only bytes beyond `file.counted` are added. Nothing is ever taken
 * off the total, so files that fail on every host still count.
 */
function countReceivedBytes(budget: ManifestByteBudget, file: { counted: number }, size: number): void {
  if (size <= file.counted) return;
  budget.received += size - file.counted;
  file.counted = size;
  if (budget.received > PACKAGE_LIMITS.maxTotalManifestBytes) {
    budget.exceeded.abort();
    throw packageSizeError();
  }
}

async function readBoundedText(
  res: Response,
  url: string,
  maxBytes: number,
  budget: ManifestByteBudget,
  file: { counted: number },
  signal: AbortSignal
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
      countReceivedBytes(budget, file, size);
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

/**
 * Returns valid JSON text, or null when no URL has it. Throws ManifestSizeError when the file is too large:
 * the other host serves the same file, so it is not downloaded again.
 */
async function fetchJsonWithFallback(
  urls: readonly string[],
  fetchImpl: typeof fetch,
  maxBytes: number,
  budget: ManifestByteBudget,
  signal?: AbortSignal,
  cacheMode?: RequestCache
): Promise<{ text: string; baseIndex: number } | null> {
  const file = { counted: 0 };
  for (let i = 0; i < urls.length; i++) {
    if (signal?.aborted) return null;
    if (budget.exceeded.signal.aborted) throw packageSizeError();
    const attempt = createAttemptSignal([signal, budget.exceeded.signal], PACKAGE_FETCH_TIMEOUT_MS);
    try {
      const init: RequestInit = { signal: attempt.signal };
      if (cacheMode) init.cache = cacheMode;
      const res = await fetchImpl(urls[i], init);
      if (!res.ok) {
        void res.body?.cancel?.().catch(() => undefined);
        continue;
      }
      const text = await readBoundedText(res, urls[i], maxBytes, budget, file, attempt.signal);
      // Invalid JSON is retried on the next CDN
      JSON.parse(text);
      return { text, baseIndex: i };
    } catch (err) {
      if (signal?.aborted) return null;
      if (budget.exceeded.signal.aborted) throw packageSizeError();
      if (err instanceof ManifestSizeError) throw err;
      // Try next CDN
    } finally {
      attempt.cleanup();
    }
  }
  return null;
}

async function fetchTextWithFallback(
  urls: readonly string[],
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
  cacheMode?: RequestCache
): Promise<string | null> {
  for (const url of urls) {
    if (signal?.aborted) return null;
    const attempt = createAttemptSignal([signal], PACKAGE_FETCH_TIMEOUT_MS);
    try {
      const init: RequestInit = { signal: attempt.signal };
      if (cacheMode) init.cache = cacheMode;
      const res = await fetchImpl(url, init);
      if (!res.ok) {
        void res.body?.cancel?.().catch(() => undefined);
        continue;
      }
      const text = await res.text();
      if (text.length <= PACKAGE_LIMITS.maxSandboxCodeBytes) return text;
    } catch {
      if (signal?.aborted) return null;
      // Try next CDN
    } finally {
      attempt.cleanup();
    }
  }
  return null;
}

function extractSameRepoCommitSha(
  entryUrl: string | undefined,
  repo: ParsedGitHubRepo,
  entryPath: string
): string | null {
  if (!entryUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(entryUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const suffix = `/${entryPath}`;
  if (!parsed.pathname.endsWith(suffix)) return null;
  const basePath = parsed.pathname.slice(0, -suffix.length);
  const ownerLower = repo.owner.toLowerCase();
  const repoLower = repo.repo.toLowerCase();
  if (parsed.hostname === 'cdn.jsdelivr.net') {
    const prefix = `/gh/${ownerLower}/${repoLower}@`;
    if (!basePath.toLowerCase().startsWith(prefix)) return null;
    const sha = basePath.slice(prefix.length);
    return FULL_COMMIT_SHA_RE.test(sha) && sha !== GIT_NULL_SHA ? sha.toLowerCase() : null;
  }
  if (parsed.hostname === 'raw.githubusercontent.com') {
    const prefix = `/${ownerLower}/${repoLower}/`;
    if (!basePath.toLowerCase().startsWith(prefix)) return null;
    const sha = basePath.slice(prefix.length);
    return FULL_COMMIT_SHA_RE.test(sha) && sha !== GIT_NULL_SHA ? sha.toLowerCase() : null;
  }
  return null;
}

/** Fetches the source code for a sandbox plugin safely (enforcing size cap and host allowlist). */
export async function fetchSandboxPluginSource(
  plugin: LoadedSandboxPlugin,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal
): Promise<string> {
  throwIfAborted(signal);
  const repo = parseGitHubRepoSpec(plugin.repoSpec);
  if (!repo) throw new Error('Invalid plugin repo spec');
  const pinnedSha = extractSameRepoCommitSha(plugin.entryUrl, repo, plugin.entryPath);
  const fetchRepo = pinnedSha ? { ...repo, ref: pinnedSha } : repo;
  const [primary, fallback] = buildSmartRepoBaseUrls(fetchRepo, 'manifest');
  const candidates = [`${primary}/${plugin.entryPath}`, `${fallback}/${plugin.entryPath}`];
  if (plugin.entryUrl && candidates.includes(plugin.entryUrl)) {
    // Prefer the origin that already succeeded for langcore.json without expanding the allowlist
    candidates.sort((a, b) => (a === plugin.entryUrl ? -1 : b === plugin.entryUrl ? 1 : 0));
  }
  const urls = candidates.filter((u) =>
    isAllowedGitHubCdnUrl(u, ['.html', '.htm', '.js', '.mjs'])
  );
  const cacheMode: RequestCache | undefined = isPinnedGitRef(fetchRepo.ref) ? undefined : 'no-cache';
  const source = await fetchTextWithFallback(urls, fetchImpl, signal, cacheMode);
  throwIfAborted(signal);
  if (source === null) {
    throw new Error(`Failed to fetch sandbox plugin source (${plugin.entryPath})`);
  }
  return source;
}

const MAX_CONCURRENT_MANIFEST_FETCHES = 6;

function parsePluginId(entry: Record<string, unknown>): string | null {
  const id = cleanText(entry.id, 48);
  return /^[A-Za-z0-9._-]+$/.test(id) ? id : null;
}

/** JSON files that a langcore.json list refers to, either as plain paths or in the given field of its entries. */
function entryPaths(list: unknown, field: 'pack' | 'entry' | 'file', limit?: number): string[] {
  return (Array.isArray(list) ? list.slice(0, limit) : [])
    .map((e: unknown) => (isRecord(e) ? e[field] : e))
    .filter((path) => isSafeRepoRelativePath(path, ['.json']))
    .map((path) => path.trim().replace(/^\.\//, ''));
}

/** Files that langcore.json lists for its characters, declarative plugins and SAR cards, within the package limits. */
function listManifestPaths(langcore: Record<string, unknown>): string[] {
  const pluginIds = new Set<string>();
  const plugins = (Array.isArray(langcore.plugins) ? langcore.plugins : [])
    .slice(0, PACKAGE_LIMITS.maxPluginsPerRepo)
    .filter((e: unknown) => {
      const id = isRecord(e) ? parsePluginId(e) : null;
      // A repeated id is only needed when the earlier entry fails, so parsing fetches it on demand.
      if (!isRecord(e) || !id || pluginIds.has(id)) return false;
      pluginIds.add(id);
      return e.kind !== 'sandbox';
    });
  return [
    ...new Set([
      ...entryPaths(langcore.characters, 'pack', PACKAGE_LIMITS.maxCharactersPerRepo),
      ...entryPaths(plugins, 'entry'),
      ...entryPaths(langcore.sarCards, 'file', PACKAGE_LIMITS.maxSarCardsPerRepo),
    ]),
  ];
}

/**
 * Fetches and parses a GitHub repository as a unified LangCore package.
 * Discovery order:
 * 1. `langcore.json` (unified manifest: characters + accessories + plugins)
 * 2. `accessories.json` (backward-compatible accessories-only repo)
 * 3. `pack.json` (standalone remote character pack repo)
 */
export async function fetchGitHubPackage(
  rawSpec: string,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
  options?: FetchGitHubPackageOptions
): Promise<LoadedGitHubPackage> {
  throwIfAborted(signal);
  const repo = parseGitHubRepoSpec(rawSpec);
  if (!repo) {
    throw new Error('Invalid GitHub repository format. Use owner/repo or https://github.com/owner/repo');
  }

  const resolvedSha = await resolveFloatingRefCommitSha(repo, fetchImpl, signal, options);
  throwIfAborted(signal);
  const fetchRepo: ParsedGitHubRepo = resolvedSha ? { ...repo, ref: resolvedSha } : repo;
  const repoBases = buildSmartRepoBaseUrls(fetchRepo, 'manifest');
  const manifestCacheMode: RequestCache | undefined = isPinnedGitRef(fetchRepo.ref) ? undefined : 'no-cache';

  const budget: ManifestByteBudget = { exceeded: new AbortController(), received: 0 };

  // 1. Try langcore.json
  const langcoreRes = await fetchJsonWithFallback(
    repoBases.map((b) => `${b}/langcore.json`),
    fetchImpl,
    PACKAGE_LIMITS.maxManifestBytes,
    budget,
    signal,
    manifestCacheMode
  );
  throwIfAborted(signal);

  const obj: unknown = langcoreRes && JSON.parse(langcoreRes.text);
  if (langcoreRes && isRecord(obj)) {
    if (obj.schema !== 1) {
      throw new Error('Unsupported langcore.json schema (expected schema: 1)');
    }
    const langcoreOrigin = selectOriginPair(repoBases, langcoreRes.baseIndex);
    const preferredBases: [string, string] = [langcoreOrigin.primary, langcoreOrigin.fallback];

    const parsedName = parseLocalizedField(obj.name, 48) ?? { fallback: repo.repo, localized: {} };
    const description = cleanText(obj.description, 180);
    const author = cleanText(obj.author, 48) || repo.owner;
    const license = cleanText(obj.license, 48) || '';

    const packAndPluginPaths = [...new Set(entryPaths(obj.characters, 'pack')), ...entryPaths(obj.plugins, 'entry')];
    const cardPaths = new Set(entryPaths(obj.sarCards, 'file'));
    // Files that get the SAR card limit. Characters and plugins past their list limit do not lower it.
    const largeFiles = new Set(cardPaths);
    for (const path of [
      ...entryPaths(obj.characters, 'pack', PACKAGE_LIMITS.maxCharactersPerRepo),
      ...entryPaths(obj.plugins, 'entry', PACKAGE_LIMITS.maxPluginsPerRepo),
    ]) {
      largeFiles.delete(path);
    }
    // Entries that still refer to each file, so that a file listed twice is not downloaded twice.
    const pendingUses = new Map<string, number>();
    for (const path of [...packAndPluginPaths, ...cardPaths]) {
      pendingUses.set(path, (pendingUses.get(path) ?? 0) + 1);
    }
    // Holds the text, because parsed JSON can take many times the memory of the bytes that the limits count.
    const manifests = new Map<string, Awaited<ReturnType<typeof fetchJsonWithFallback>>>();
    const loadManifest = async (path: string) => {
      let res = manifests.get(path);
      if (res === undefined) {
        try {
          res = await fetchJsonWithFallback(
            preferredBases.map((b) => `${b}/${path}`),
            fetchImpl,
            largeFiles.has(path) ? SAR_CARD_LIMITS.file : PACKAGE_LIMITS.maxManifestBytes,
            budget,
            signal,
            manifestCacheMode
          );
        } catch {
          if (budget.exceeded.signal.aborted) throw packageSizeError();
          // Skip a single oversized file like any other broken entry
          res = null;
        }
        manifests.set(path, res);
      }
      return res;
    };
    /** Parses a manifest and drops its text from memory after the last use. */
    const takeManifest = async (path: string): Promise<{ json: unknown; baseIndex: number } | null> => {
      const res = await loadManifest(path);
      const uses = pendingUses.get(path)! - 1;
      pendingUses.set(path, uses);
      if (uses === 0) manifests.delete(path);
      return res && { json: JSON.parse(res.text) as unknown, baseIndex: res.baseIndex };
    };
    // Download the listed files side by side. The loops below still read them in list order, and fetch
    // later entries themselves when a failed one leaves a slot free.
    const queue = listManifestPaths(obj);
    const runLane = async (): Promise<void> => {
      for (let path = queue.shift(); path; path = queue.shift()) await loadManifest(path);
    };
    await Promise.all(Array.from({ length: MAX_CONCURRENT_MANIFEST_FETCHES }, runLane));
    throwIfAborted(signal);

    // Parse characters[]
    const characters: CharacterPack[] = [];
    const seenCharIds = new Set<string>();
    const seenPackPaths = new Set<string>();
    if (Array.isArray(obj.characters)) {
      let order = 100;
      for (const entry of obj.characters) {
        throwIfAborted(signal);
        if (characters.length >= PACKAGE_LIMITS.maxCharactersPerRepo) break;
        const rawPackPath = isRecord(entry) ? entry.pack : entry;
        if (!isSafeRepoRelativePath(rawPackPath, ['.json'])) continue;
        const packPath = rawPackPath.trim().replace(/^\.\//, '');
        if (seenPackPaths.has(packPath)) continue;
        seenPackPaths.add(packPath);
        const packRes = await takeManifest(packPath);
        throwIfAborted(signal);
        if (!packRes) continue;
        const packOrigin = selectOriginPair(preferredBases, packRes.baseIndex);
        try {
          const charPack = parseRemoteCharacterPack(packRes.json, {
            repo,
            fetchRef: fetchRepo.ref,
            packPath,
            manifestBaseUrl: packOrigin.primary,
            assetBaseUrl: packOrigin.primary,
            fallbackAssetBaseUrl: packOrigin.fallback,
            order: order++,
          });
          if (seenCharIds.has(charPack.id)) continue;
          seenCharIds.add(charPack.id);
          characters.push(charPack);
        } catch {
          // Skip malformed character entry rather than failing the whole repo
        }
      }
    }

    // Resolve sibling transform targets (`"ame"` -> `"gh:<repo.spec>:ame"`) across repo characters.
    if (characters.length > 1) {
      const repoIdPrefix = `gh:${repo.spec}:`;
      const siblingRawIds = new Set<string>();
      for (const ch of characters) {
        if (ch.id.startsWith(repoIdPrefix)) {
          siblingRawIds.add(ch.id.slice(repoIdPrefix.length));
        }
      }
      for (let i = 0; i < characters.length; i++) {
        const ch = characters[i];
        const rawTarget = ch.transform?.target;
        if (rawTarget && !rawTarget.startsWith('gh:') && siblingRawIds.has(rawTarget)) {
          characters[i] = {
            ...ch,
            transform: {
              ...ch.transform!,
              target: `${repoIdPrefix}${rawTarget}`,
            },
          };
        }
      }
    }

    // Parse accessories[] (inline array or delegate to parseAccessoriesManifest)
    let accessories: RepoAccessoryItem[] = [];
    if (Array.isArray(obj.accessories) && obj.accessories.length > 0) {
      const parsedAcc = parseAccessoriesManifest(
        { schema: 1, name: parsedName.fallback, author, license, items: obj.accessories },
        repo,
        langcoreOrigin.primary
      );
      accessories = parsedAcc.items;
    }

    // Parse plugins[]
    const plugins: LoadedPackagePlugin[] = [];
    if (Array.isArray(obj.plugins)) {
      const seenPluginIds = new Set<string>();
      const invalidPluginPaths = new Set<string>();
      for (const entry of obj.plugins) {
        if (plugins.length >= PACKAGE_LIMITS.maxPluginsPerRepo) break;
        if (!isRecord(entry)) continue;
        const pluginId = parsePluginId(entry);
        if (!pluginId || seenPluginIds.has(pluginId)) continue;
        const kind = entry.kind === 'sandbox' ? 'sandbox' : 'declarative';
        const fallbackName = parseLocalizedField(entry.name, 40) ?? { fallback: pluginId, localized: {} };
        const fallbackDesc = cleanText(entry.description, 160);

        if (kind === 'declarative') {
          throwIfAborted(signal);
          if (!isSafeRepoRelativePath(entry.entry, ['.json'])) continue;
          const entryPath = entry.entry.trim().replace(/^\.\//, '');
          if (invalidPluginPaths.has(entryPath)) continue;
          const pluginRes = await takeManifest(entryPath);
          throwIfAborted(signal);
          if (!pluginRes) continue;
          const pluginOrigin = selectOriginPair(preferredBases, pluginRes.baseIndex);
          const pluginDir = entryPath.includes('/') ? entryPath.slice(0, entryPath.lastIndexOf('/')) : '';
          try {
            const loaded = parseDeclarativePluginManifest(pluginRes.json, {
              repo,
              pluginId,
              pluginDir,
              entryPath,
              assetBaseUrl: pluginOrigin.primary,
              fallbackName,
              fallbackDescription: fallbackDesc,
            });
            seenPluginIds.add(pluginId);
            plugins.push(loaded);
          } catch {
            // Skip invalid plugin JSON, and do not parse it again for other entries
            invalidPluginPaths.add(entryPath);
          }
        } else {
          if (!isSafeRepoRelativePath(entry.entry, ['.html', '.htm', '.js', '.mjs'])) continue;
          const entryPath = entry.entry.trim().replace(/^\.\//, '');
          const entryUrl = `${langcoreOrigin.primary}/${entryPath}`;
          if (!isAllowedGitHubCdnUrl(entryUrl, ['.html', '.htm', '.js', '.mjs'])) continue;

          const perms: PluginPermission[] = [];
          if (Array.isArray(entry.permissions)) {
            for (const p of entry.permissions) {
              if (typeof p === 'string' && PLUGIN_PERMISSION_SET.has(p) && !perms.includes(p as PluginPermission)) {
                perms.push(p as PluginPermission);
              }
            }
          }
          const rawUi = isRecord(entry.ui) ? entry.ui : {};
          const uiMode =
            rawUi.mode === 'widget' && perms.includes('ui:widget') ? 'widget' : 'headless';
          const widgetWidth =
            typeof rawUi.width === 'number' && Number.isFinite(rawUi.width)
              ? Math.max(180, Math.min(PACKAGE_LIMITS.maxWidgetWidth, Math.round(rawUi.width)))
              : 280;
          const widgetHeight =
            typeof rawUi.height === 'number' && Number.isFinite(rawUi.height)
              ? Math.max(100, Math.min(PACKAGE_LIMITS.maxWidgetHeight, Math.round(rawUi.height)))
              : 180;

          seenPluginIds.add(pluginId);
          plugins.push({
            kind: 'sandbox',
            id: pluginId,
            key: `${repo.spec}:plugin:${pluginId}`,
            name: fallbackName.fallback,
            names: fallbackName.localized,
            description: fallbackDesc,
            repoSpec: repo.spec,
            repoUrl: repo.repoUrl,
            entryPath,
            entryUrl,
            sourceUrl: `${repo.repoUrl}/blob/${fetchRepo.ref}/${entryPath}`,
            uiMode,
            widgetWidth,
            widgetHeight,
            permissions: perms,
          });
        }
      }
    }

    // Parse sarCards[]: paths to .sarcard.json files (the app's own export format). Pictures inside may be
    // data: URLs or paths relative to the card file; paths become checked GitHub CDN URLs.
    const sarCards: SarItem[] = [];
    if (Array.isArray(obj.sarCards)) {
      const seenFiles = new Set<string>();
      for (const entry of obj.sarCards) {
        throwIfAborted(signal);
        if (sarCards.length >= PACKAGE_LIMITS.maxSarCardsPerRepo) break;
        const rawPath = isRecord(entry) ? entry.file : entry;
        if (!isSafeRepoRelativePath(rawPath, ['.json'])) continue;
        const file = rawPath.trim().replace(/^\.\//, '');
        if (seenFiles.has(file)) continue;
        seenFiles.add(file);
        const cardRes = await takeManifest(file);
        throwIfAborted(signal);
        if (!cardRes) continue;
        const cardOrigin = selectOriginPair(preferredBases, cardRes.baseIndex);
        const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
        try {
          const item = itemFromFile(cardRes.json, (rel) => {
            const joined = joinSafeRepoPath(dir, rel);
            return joined ? `${cardOrigin.primary}/${joined}` : undefined;
          });
          sarCards.push({
            ...item,
            id: `${repo.spec}:sar:${file}`,
            createdAt: 0,
            author: item.author ?? author,
            source: { repoSpec: repo.spec, repoUrl: repo.repoUrl, file },
          });
        } catch {
          // Skip a malformed or unsafe card rather than failing the whole repo
        }
      }
    }

    return {
      repo,
      manifestKind: 'unified',
      name: parsedName.fallback,
      names: parsedName.localized,
      description,
      author,
      license,
      characters,
      accessories,
      plugins,
      sarCards,
    };
  }

  // 2. Fallback: accessories.json (backward compatible)
  const accRes = await fetchJsonWithFallback(
    repoBases.map((b) => `${b}/accessories.json`),
    fetchImpl,
    PACKAGE_LIMITS.maxManifestBytes,
    budget,
    signal,
    manifestCacheMode
  );
  throwIfAborted(signal);
  if (accRes) {
    const accOrigin = selectOriginPair(repoBases, accRes.baseIndex);
    const loaded = parseAccessoriesManifest(JSON.parse(accRes.text), repo, accOrigin.primary);
    return {
      repo,
      manifestKind: 'accessories',
      name: loaded.name,
      names: {},
      description: loaded.description,
      author: loaded.author,
      license: loaded.license,
      characters: [],
      accessories: loaded.items,
      plugins: [],
      sarCards: [],
    };
  }

  // 3. Fallback: standalone pack.json (character-only repo)
  const packRes = await fetchJsonWithFallback(
    repoBases.map((b) => `${b}/pack.json`),
    fetchImpl,
    PACKAGE_LIMITS.maxManifestBytes,
    budget,
    signal,
    manifestCacheMode
  );
  throwIfAborted(signal);
  if (packRes) {
    const packOrigin = selectOriginPair(repoBases, packRes.baseIndex);
    const charPack = parseRemoteCharacterPack(JSON.parse(packRes.text), {
      repo,
      fetchRef: fetchRepo.ref,
      packPath: 'pack.json',
      manifestBaseUrl: packOrigin.primary,
      assetBaseUrl: packOrigin.primary,
      fallbackAssetBaseUrl: packOrigin.fallback,
    });
    return {
      repo,
      manifestKind: 'character',
      name: charPack.i18n.en.name,
      names: { 'zh-CN': charPack.i18n['zh-CN'].name, en: charPack.i18n.en.name },
      description: charPack.i18n.en.tagline,
      author: repo.owner,
      license: charPack.license,
      characters: [charPack],
      accessories: [],
      plugins: [],
      sarCards: [],
    };
  }

  throw new Error(
    `Could not find langcore.json, accessories.json, or pack.json in ${repo.spec}. Ensure the repository is public.`
  );
}
