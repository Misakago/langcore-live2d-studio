import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FolderGit2,
  Loader2,
  Ribbon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { StudioSlider } from '../components/StudioSlider';
import {
  ACCESSORY_ANCHORS,
  ACCESSORY_LIMITS,
  PLACEMENT_RANGE,
  type AccessoryAnchor,
} from './accessoryProtocol';
import { ACCESSORY_COPY } from './accessoryI18n';
import {
  ACCESSORY_REPO_STORAGE_KEY,
  TEMPLATE_REPO_SPEC,
  TEMPLATE_REPO_URL,
  fetchGitHubAccessoryRepo,
  probeImageDimensions,
  resolveRepoAccessoryName,
  type LoadedAccessoryRepo,
  type RepoAccessoryItem,
} from './githubAccessoryRepo';
import {
  DEFAULT_PLACEMENT,
  MAX_WORN_ACCESSORIES,
  wearAccessory,
  type WornAccessory,
} from './userAccessories';

type PanelTab = 'repo' | 'wearing' | 'local';

interface AccessoryLibraryPanelProps {
  open: boolean;
  onClose: () => void;
  isMobile: boolean;
  worn: readonly WornAccessory[];
  onChangeWorn: (updater: (prev: WornAccessory[]) => WornAccessory[]) => void;
  activeRepoSpec: string;
  onChangeActiveRepoSpec: (spec: string) => void;
  onToast: (message: string) => void;
}

function makeLocalKey(): string {
  const buf = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const AccessoryLibraryPanel: React.FC<AccessoryLibraryPanelProps> = React.memo(
  ({
    open,
    onClose,
    isMobile,
    worn,
    onChangeWorn,
    activeRepoSpec,
    onChangeActiveRepoSpec,
    onToast,
  }) => {
    const { locale } = useI18n();
    const copy = ACCESSORY_COPY[locale];

    const [tab, setTab] = useState<PanelTab>('repo');
    const [repoInput, setRepoInput] = useState<string>(() => activeRepoSpec || '');
    const [loadedRepo, setLoadedRepo] = useState<LoadedAccessoryRepo | null>(null);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [wearingItemKey, setWearingItemKey] = useState<string | null>(null);
    const [localAnchor, setLocalAnchor] = useState<AccessoryAnchor>('head');
    const localInputRef = useRef<HTMLInputElement>(null);
    const abortRef = useRef<AbortController | null>(null);
    const lastFetchedSpecRef = useRef<string>('');

    const loadRepo = useCallback(
      async (rawSpec: string, silent = false) => {
        const spec = rawSpec.trim();
        if (!spec) return;
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        setLoading(true);
        setErrorMsg(null);
        try {
          const result = await fetchGitHubAccessoryRepo(spec, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setLoadedRepo(result);
          setRepoInput(result.repo.spec);
          lastFetchedSpecRef.current = result.repo.spec;
          onChangeActiveRepoSpec(result.repo.spec);
          try {
            window.localStorage.setItem(ACCESSORY_REPO_STORAGE_KEY, result.repo.spec);
          } catch {
            // ignore storage errors
          }
          if (!silent) {
            onToast(copy.repoLoaded.replace('{count}', String(result.items.length)));
          }
        } catch (err) {
          if (ctrl.signal.aborted) return;
          const msg = err instanceof Error ? err.message : String(err);
          setErrorMsg(msg);
          if (!silent) {
            onToast(copy.repoLoadFailed.replace('{msg}', msg));
          }
        } finally {
          if (!ctrl.signal.aborted) setLoading(false);
        }
      },
      [copy.repoLoadFailed, copy.repoLoaded, onChangeActiveRepoSpec, onToast]
    );

    useEffect(() => {
      if (activeRepoSpec && activeRepoSpec !== repoInput) {
        setRepoInput(activeRepoSpec);
      }
      if (open && activeRepoSpec && lastFetchedSpecRef.current !== activeRepoSpec && !loading) {
        void loadRepo(activeRepoSpec, true);
      }
    }, [activeRepoSpec, loadRepo, loading, open, repoInput]);

    useEffect(() => {
      return () => abortRef.current?.abort();
    }, []);

    const handleToggleRepoItem = useCallback(
      async (item: RepoAccessoryItem) => {
        const isWorn = worn.some((w) => w.key === item.key);
        if (isWorn) {
          onChangeWorn((prev) => prev.filter((w) => w.key !== item.key));
          return;
        }
        if (worn.length >= MAX_WORN_ACCESSORIES) {
          onToast(copy.limitReached.replace('{max}', String(MAX_WORN_ACCESSORIES)));
          return;
        }
        setWearingItemKey(item.key);
        try {
          const { width, height } = await probeImageDimensions(item.src);
          const next: WornAccessory = {
            key: item.key,
            libraryId: null,
            name: resolveRepoAccessoryName(item, locale),
            anchor: item.anchor,
            placement: item.placement,
            src: item.src,
            width: Math.min(width, ACCESSORY_LIMITS.maxDimension),
            height: Math.min(height, ACCESSORY_LIMITS.maxDimension),
          };
          onChangeWorn((prev) => wearAccessory(prev, next) ?? prev);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          onToast(copy.repoLoadFailed.replace('{msg}', msg));
        } finally {
          setWearingItemKey((cur) => (cur === item.key ? null : cur));
        }
      },
      [copy.limitReached, copy.repoLoadFailed, locale, onChangeWorn, onToast, worn]
    );

    const handlePickLocalPng = useCallback(
      async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (!file.type.includes('png') && !/\.png$/i.test(file.name)) {
          onToast(copy.localInvalid);
          return;
        }
        if (worn.length >= MAX_WORN_ACCESSORIES) {
          onToast(copy.limitReached.replace('{max}', String(MAX_WORN_ACCESSORIES)));
          return;
        }
        const blobUrl = URL.createObjectURL(file);
        try {
          const { width, height } = await probeImageDimensions(blobUrl);
          const cleanName = file.name.replace(/\.png$/i, '').slice(0, 32) || 'Local PNG';
          const next: WornAccessory = {
            key: makeLocalKey(),
            libraryId: null,
            name: cleanName,
            anchor: localAnchor,
            placement: DEFAULT_PLACEMENT[localAnchor],
            src: blobUrl,
            width: Math.min(width, ACCESSORY_LIMITS.maxDimension),
            height: Math.min(height, ACCESSORY_LIMITS.maxDimension),
          };
          onChangeWorn((prev) => wearAccessory(prev, next) ?? prev);
          onToast(copy.localAdded.replace('{name}', cleanName));
          setTab('wearing');
        } catch {
          URL.revokeObjectURL(blobUrl);
          onToast(copy.localInvalid);
        }
      },
      [copy.limitReached, copy.localAdded, copy.localInvalid, localAnchor, onChangeWorn, onToast, worn.length]
    );

    const updateWornItem = useCallback(
      (key: string, patch: Partial<WornAccessory>) => {
        onChangeWorn((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
      },
      [onChangeWorn]
    );

    if (!open) return null;

    return (
      <section
        aria-label={copy.title}
        className={`pointer-events-auto fixed z-50 hig-material-elevated rounded-[20px] p-3.5 flex flex-col gap-3 ${
          isMobile
            ? 'left-2.5 right-2.5 bottom-[calc(max(10px,env(safe-area-inset-bottom))+68px)] max-h-[min(74dvh,560px)]'
            : 'top-[68px] right-4 w-[368px] max-h-[calc(100vh-96px)]'
        }`}
        style={{
          background: 'var(--md-sys-color-surface-container-lowest)',
          border: '1px solid var(--md-sys-color-outline-variant)',
          boxShadow: 'var(--hig-shadow-lg)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Ribbon className="w-4 h-4 shrink-0" style={{ color: 'var(--md-sys-color-primary)' }} />
            <h2 className="text-[13.5px] font-semibold truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              {copy.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.close}
            className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div
          className="grid grid-cols-3 gap-1 p-1 rounded-full shrink-0"
          style={{ background: 'var(--md-sys-color-surface-container)' }}
        >
          {(
            [
              ['repo', copy.tabRepo],
              ['wearing', `${copy.tabWearing} (${worn.length})`],
              ['local', copy.tabLocal],
            ] as const
          ).map(([id, label]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className="md3-interactive h-7 px-2 rounded-full text-[11.5px] font-medium cursor-pointer truncate transition-colors"
                style={
                  active
                    ? {
                        background: 'var(--md-sys-color-primary)',
                        color: 'var(--md-sys-color-on-primary)',
                      }
                    : {
                        color: 'var(--md-sys-color-on-surface-variant)',
                      }
                }
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Disclaimer */}
        <div
          className="flex items-start gap-2 rounded-[12px] px-2.5 py-2 text-[11px] leading-snug shrink-0"
          style={{
            background: 'var(--md-sys-color-surface-container-high)',
            color: 'var(--md-sys-color-on-surface-variant)',
          }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" style={{ color: 'var(--md-sys-color-primary)' }} />
          <div className="min-w-0">
            <span className="font-semibold" style={{ color: 'var(--md-sys-color-on-surface)' }}>
              {copy.disclaimerTitle}:{' '}
            </span>
            {copy.disclaimerBody}
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto min-h-0 flex-1 flex flex-col gap-2.5 pr-0.5">
          {tab === 'repo' && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadRepo(repoInput);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder={copy.repoPlaceholder}
                  className="flex-1 min-w-0 h-8.5 px-3 rounded-full text-[12px] outline-none"
                  style={{
                    background: 'var(--md-sys-color-surface-container)',
                    color: 'var(--md-sys-color-on-surface)',
                    border: '1px solid var(--md-sys-color-outline-variant)',
                  }}
                />
                <button
                  type="submit"
                  disabled={loading || !repoInput.trim()}
                  className="md3-interactive h-8.5 px-3.5 rounded-full text-[12px] font-medium cursor-pointer shrink-0 disabled:opacity-50"
                  style={{
                    background: 'var(--md-sys-color-primary)',
                    color: 'var(--md-sys-color-on-primary)',
                  }}
                >
                  {loading ? copy.repoLoading : copy.repoLoad}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => void loadRepo(TEMPLATE_REPO_SPEC)}
                  className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline cursor-pointer"
                  style={{ color: 'var(--md-sys-color-primary)' }}
                >
                  <FolderGit2 className="w-3.5 h-3.5" />
                  <span>{copy.repoLoadExample}</span>
                </button>
                <a
                  href={TEMPLATE_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  <span>{copy.repoUseTemplate}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {errorMsg && (
                <div
                  className="rounded-[12px] px-2.5 py-2 text-[11.5px]"
                  style={{
                    background: 'color-mix(in srgb, #dc2626 12%, transparent)',
                    color: '#dc2626',
                  }}
                >
                  {copy.repoLoadFailed.replace('{msg}', errorMsg)}
                </div>
              )}

              {!loadedRepo && !loading && !errorMsg && (
                <p className="text-[11.5px] leading-relaxed py-3 text-center" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {copy.repoEmpty}
                </p>
              )}

              {loadedRepo && (
                <>
                  <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    <a
                      href={loadedRepo.repo.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium truncate hover:underline"
                      style={{ color: 'var(--md-sys-color-on-surface)' }}
                    >
                      {loadedRepo.repo.spec}
                    </a>
                    {loadedRepo.license && <span className="shrink-0 opacity-80">{loadedRepo.license}</span>}
                  </div>

                  {loadedRepo.items.length === 0 ? (
                    <p className="text-[11.5px] py-3 text-center" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                      {copy.repoNoItems}
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {loadedRepo.items.map((item) => {
                        const isWorn = worn.some((w) => w.key === item.key);
                        const busy = wearingItemKey === item.key;
                        const label = resolveRepoAccessoryName(item, locale);
                        return (
                          <div
                            key={item.key}
                            className="rounded-[14px] p-2 flex flex-col gap-1.5"
                            style={{
                              background: 'var(--md-sys-color-surface-container)',
                              border: isWorn
                                ? '1px solid var(--md-sys-color-primary)'
                                : '1px solid var(--md-sys-color-outline-variant)',
                            }}
                          >
                            <div
                              className="w-full aspect-square rounded-[10px] flex items-center justify-center overflow-hidden p-2"
                              style={{ background: 'var(--md-sys-color-surface-container-lowest)' }}
                            >
                              <img
                                src={item.src}
                                alt={label}
                                className="max-w-full max-h-full object-contain"
                                draggable={false}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[11.5px] font-medium truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                                {label}
                              </div>
                              <div className="text-[10px] opacity-75" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                {copy.anchors[item.anchor]}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleRepoItem(item)}
                              className="md3-interactive h-7 rounded-full text-[11px] font-medium cursor-pointer flex items-center justify-center gap-1"
                              style={
                                isWorn
                                  ? {
                                      background: 'var(--md-sys-color-surface-container-high)',
                                      color: 'var(--md-sys-color-on-surface)',
                                    }
                                  : {
                                      background: 'var(--md-sys-color-primary)',
                                      color: 'var(--md-sys-color-on-primary)',
                                    }
                              }
                            >
                              {busy && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>{isWorn ? copy.takeOff : copy.wear}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-[10.5px] opacity-75" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {copy.shareHint.replace('{repo}', loadedRepo.repo.spec)}
                  </p>
                </>
              )}
            </>
          )}

          {tab === 'wearing' && (
            <>
              {worn.length === 0 ? (
                <p className="text-[11.5px] leading-relaxed py-4 text-center" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {copy.wearingEmpty}
                </p>
              ) : (
                worn.map((item) => (
                  <div
                    key={item.key}
                    className="rounded-[14px] p-2.5 flex flex-col gap-2"
                    style={{
                      background: 'var(--md-sys-color-surface-container)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={item.src}
                          alt={item.name}
                          className="w-8 h-8 rounded-[8px] object-contain p-0.5 shrink-0"
                          style={{ background: 'var(--md-sys-color-surface-container-lowest)' }}
                        />
                        <span className="text-[12px] font-medium truncate" style={{ color: 'var(--md-sys-color-on-surface)' }}>
                          {item.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onChangeWorn((prev) => prev.filter((w) => w.key !== item.key))}
                        aria-label={copy.remove}
                        className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer shrink-0 hover:bg-black/5 dark:hover:bg-white/10"
                        style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] mr-1" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {copy.anchorLabel}
                      </span>
                      {ACCESSORY_ANCHORS.map((anchor) => {
                        const active = item.anchor === anchor;
                        return (
                          <button
                            key={anchor}
                            type="button"
                            onClick={() => updateWornItem(item.key, { anchor })}
                            className="md3-interactive h-6 px-2.5 rounded-full text-[11px] font-medium cursor-pointer"
                            style={
                              active
                                ? {
                                    background: 'var(--md-sys-color-primary)',
                                    color: 'var(--md-sys-color-on-primary)',
                                  }
                                : {
                                    background: 'var(--md-sys-color-surface-container-high)',
                                    color: 'var(--md-sys-color-on-surface-variant)',
                                  }
                            }
                          >
                            {copy.anchors[anchor]}
                          </button>
                        );
                      })}
                    </div>

                    <StudioSlider
                      label={copy.posX}
                      value={item.placement.x}
                      min={-PLACEMENT_RANGE.offset}
                      max={PLACEMENT_RANGE.offset}
                      step={0.05}
                      defaultValue={0}
                      onChange={(x) => updateWornItem(item.key, { placement: { ...item.placement, x } })}
                    />
                    <StudioSlider
                      label={copy.posY}
                      value={item.placement.y}
                      min={-PLACEMENT_RANGE.offset}
                      max={PLACEMENT_RANGE.offset}
                      step={0.05}
                      defaultValue={0}
                      onChange={(y) => updateWornItem(item.key, { placement: { ...item.placement, y } })}
                    />
                    <StudioSlider
                      label={copy.size}
                      value={item.placement.size}
                      min={PLACEMENT_RANGE.minSize}
                      max={PLACEMENT_RANGE.maxSize}
                      step={0.05}
                      defaultValue={DEFAULT_PLACEMENT[item.anchor].size}
                      onChange={(size) => updateWornItem(item.key, { placement: { ...item.placement, size } })}
                    />
                  </div>
                ))
              )}
            </>
          )}

          {tab === 'local' && (
            <div className="flex flex-col gap-3 py-1">
              <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                {copy.localHint}
              </p>
              <div className="flex items-center gap-1.5">
                <span className="text-[11.5px]" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {copy.anchorLabel}
                </span>
                {ACCESSORY_ANCHORS.map((anchor) => {
                  const active = localAnchor === anchor;
                  return (
                    <button
                      key={anchor}
                      type="button"
                      onClick={() => setLocalAnchor(anchor)}
                      className="md3-interactive h-7 px-3 rounded-full text-[11.5px] font-medium cursor-pointer"
                      style={
                        active
                          ? {
                              background: 'var(--md-sys-color-primary)',
                              color: 'var(--md-sys-color-on-primary)',
                            }
                          : {
                              background: 'var(--md-sys-color-surface-container)',
                              color: 'var(--md-sys-color-on-surface-variant)',
                            }
                      }
                    >
                      {copy.anchors[anchor]}
                    </button>
                  );
                })}
              </div>
              <input
                ref={localInputRef}
                type="file"
                accept="image/png"
                className="hidden"
                onChange={(e) => void handlePickLocalPng(e)}
              />
              <button
                type="button"
                onClick={() => localInputRef.current?.click()}
                className="md3-interactive h-9 px-4 rounded-full text-[12px] font-medium cursor-pointer inline-flex items-center justify-center gap-2"
                style={{
                  background: 'var(--md-sys-color-primary)',
                  color: 'var(--md-sys-color-on-primary)',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{copy.localPick}</span>
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }
);
