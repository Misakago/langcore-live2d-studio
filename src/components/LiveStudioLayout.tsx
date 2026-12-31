import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Camera,
  Check,
  Crosshair,
  Eye,
  Grid3x3,
  Keyboard,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Moon,
  MousePointer2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  ShieldOff,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  Video,
  VideoOff,
  Wrench,
} from 'lucide-react';
import {
  VOWEL_PRESETS,
  type CharacterId,
  type FaceTrackingConfig,
  type ParamGroupId,
  type ParamId,
  type PhysicsConfig,
  type RenderOptions,
  type RigCapabilities,
  type RigManifest,
  type TrackingMode,
  type TrackingTelemetry,
  type VowelPreset,
} from '../types/live2d';
import type { CharacterExpressionSpec, CharacterPropSpec } from '../characters/types';
import { formatExpressionLabel } from '../characters/expressions';
import type { LiveParamStore } from '../engine/liveParamStore';
import {
  LIVE_STUDIO_EXPRESSIONS,
  type LiveStudioExpressionId,
} from '../engine/liveStudioExpressions';
import {
  SCENIC_BACKDROPS,
  getScenicBackdropUrl,
  type ScenicBackdropId,
} from '../stage/scenicBackdrops';
import { LOCALES, useI18n } from '../i18n/translations';
import { LIVE_STUDIO_I18N } from '../i18n/liveStudioI18n';
import { CharacterSwitcher } from './CharacterSwitcher';
import {
  Head9AxisToggle,
  LayerEditor,
  LiveHeadDirectionPad,
  LiveParamSliderRow,
  PhysicsEditor,
} from './StudioEditors';
import { filterParamDefinitionsForCapabilities } from './studioPanelModel';
import type { HeadAngles } from './headDirections';

export type LiveStudioTab = 'expressions' | 'performance' | 'adjust';
type AdjustSubTab = 'params' | 'physics' | 'layers' | 'more';

export interface LiveStudioLayoutProps {
  children: React.ReactNode;
  activeCharacterId: CharacterId;
  activeCharacterAvatar?: string;
  onSelectCharacter: (id: CharacterId) => void;
  characterLoading: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenShortcuts: () => void;
  onResetAll: () => void;
  paused: boolean;
  onTogglePause: () => void;
  onSnapshot: () => void;
  activeScenicBackdrop: ScenicBackdropId | 'custom';
  onSelectScenicBackdrop: (id: ScenicBackdropId) => void;
  onUploadBackground: () => void;
  zoom: number;
  onChangeZoom: (nextZoom: number) => void;
  onResetView: () => void;
  activeExpressionId: string;
  onSelectExpression: (id: string) => void;
  extraExpressions?: readonly CharacterExpressionSpec[];
  expressionThumbnails: Readonly<Record<string, string>>;
  activeVowelId: VowelPreset['id'] | null;
  onSelectVowel: (vowel: VowelPreset) => void;
  characterProps?: readonly CharacterPropSpec[];
  partStates: Record<string, { visible: boolean; opacity: number }>;
  onToggleProp: (partId: string) => void;
  trackingMode: TrackingMode;
  onChangeTrackingMode: (mode: TrackingMode) => void;
  gyroAvailable: boolean;
  physicsConfig: PhysicsConfig;
  onChangePhysics: (patch: Partial<PhysicsConfig>) => void;
  onResetPhysics: () => void;
  simulatedSpeech: boolean;
  onToggleSimulatedSpeech: () => void;
  audioActive: boolean;
  audioStarting: boolean;
  onToggleAudioLipSync: () => void;
  webcamActive: boolean;
  cameraStarting: boolean;
  onToggleCamera: () => void;
  onCalibrate: () => void;
  trackingConfig: FaceTrackingConfig;
  onChangeTrackingConfig: (patch: Partial<FaceTrackingConfig>) => void;
  telemetry: TrackingTelemetry;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  capabilities: RigCapabilities;
  renderOptions: RenderOptions;
  onToggleWireframe: () => void;
  onToggleHead9Axis: () => void;
  paramStore: LiveParamStore;
  onChangeParam: (id: ParamId, value: number) => void;
  onChangeHead: (angles: HeadAngles) => void;
  onResetParamGroup: (group: ParamGroupId) => void;
  manifest: RigManifest | null;
  onChangePartState: (id: string, patch: { visible?: boolean; opacity?: number }) => void;
  onTogglePartGroup: (groupLabel: string, partIds: string[], visible: boolean) => void;
  onResetParts: () => void;
  onExportRigJson: () => void;
  onExportCubism: () => void;
  cubismExportBusy: boolean;
  onOpenMoreTools: () => void;
}

const PARAM_GROUP_ORDER: ParamGroupId[] = ['head', 'eyes', 'brows', 'mouth', 'body', 'physics'];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={onChange}
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3462d6] ${
      checked ? 'bg-[#3462d6]' : 'bg-slate-300 dark:bg-slate-600'
    }`}
  >
    <span
      className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
        checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
      }`}
    />
  </button>
);

export const LiveStudioLayout: React.FC<LiveStudioLayoutProps> = ({
  children,
  activeCharacterId,
  activeCharacterAvatar,
  onSelectCharacter,
  characterLoading,
  isDark,
  onToggleTheme,
  onOpenShortcuts,
  onResetAll,
  paused,
  onTogglePause,
  onSnapshot,
  activeScenicBackdrop,
  onSelectScenicBackdrop,
  onUploadBackground,
  zoom,
  onChangeZoom,
  onResetView,
  activeExpressionId,
  onSelectExpression,
  extraExpressions,
  expressionThumbnails,
  activeVowelId,
  onSelectVowel,
  characterProps,
  partStates,
  onToggleProp,
  trackingMode,
  onChangeTrackingMode,
  gyroAvailable,
  physicsConfig,
  onChangePhysics,
  onResetPhysics,
  simulatedSpeech,
  onToggleSimulatedSpeech,
  audioActive,
  audioStarting,
  onToggleAudioLipSync,
  webcamActive,
  cameraStarting,
  onToggleCamera,
  onCalibrate,
  trackingConfig,
  onChangeTrackingConfig,
  telemetry,
  videoRef,
  overlayCanvasRef,
  capabilities,
  renderOptions,
  onToggleWireframe,
  onToggleHead9Axis,
  paramStore,
  onChangeParam,
  onChangeHead,
  onResetParamGroup,
  manifest,
  onChangePartState,
  onTogglePartGroup,
  onResetParts,
  onExportRigJson,
  onExportCubism,
  cubismExportBusy,
  onOpenMoreTools,
}) => {
  const { locale, setLocale, t } = useI18n();
  const ls = LIVE_STUDIO_I18N[locale];

  const [tab, setTab] = useState<LiveStudioTab>('expressions');
  const [adjustSubTab, setAdjustSubTab] = useState<AdjustSubTab>('params');
  const [paramGroup, setParamGroup] = useState<ParamGroupId>('head');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageCardRef = useRef<HTMLDivElement>(null);

  // Precompute scenic thumbnail URLs lazily in browser
  const scenicThumbs = useMemo(() => {
    const map: Partial<Record<ScenicBackdropId, string | null>> = {};
    for (const item of SCENIC_BACKDROPS) {
      map[item.id] = getScenicBackdropUrl(item.id);
    }
    return map;
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = stageCardRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  }, []);

  const followCursorOn = trackingMode === 'cursor';
  const handleToggleFollowCursor = useCallback(() => {
    onChangeTrackingMode(followCursorOn ? 'manual' : 'cursor');
  }, [followCursorOn, onChangeTrackingMode]);

  const handleToggleAutoBlink = useCallback(() => {
    onChangePhysics({ autoBlink: !physicsConfig.autoBlink });
  }, [onChangePhysics, physicsConfig.autoBlink]);

  const visibleParamDefs = useMemo(
    () => filterParamDefinitionsForCapabilities(paramGroup, capabilities),
    [capabilities, paramGroup]
  );

  const coreIds = useMemo(() => new Set<string>(LIVE_STUDIO_EXPRESSIONS.map((e) => e.id)), []);
  const packOnlyExpressions = useMemo(
    () => (extraExpressions ?? []).filter((e) => !coreIds.has(e.id)),
    [coreIds, extraExpressions]
  );

  const cycleLocale = useCallback(() => {
    const idx = LOCALES.findIndex((item) => item.id === locale);
    const next = LOCALES[(idx + 1) % LOCALES.length];
    setLocale(next.id);
  }, [locale, setLocale]);

  const showWebcamPiP = webcamActive || telemetry.active;

  return (
    <div
      className="min-h-dvh lg:fixed lg:inset-0 flex flex-col lg:overflow-hidden select-none"
      style={{
        background: isDark ? '#0c111d' : '#eef2f7',
        color: isDark ? '#e6edf7' : '#182234',
      }}
    >
      {/* Top Header Bar */}
      <header
        className="h-14 shrink-0 px-4 lg:px-5 flex items-center justify-between gap-3 border-b z-20"
        style={{
          background: isDark ? '#121928' : '#ffffff',
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#e2e8f0',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="text-[19px] font-bold tracking-tight"
              style={{
                color: isDark ? '#7da3ff' : '#2a437c',
                fontFamily: 'Georgia, "Times New Roman", serif',
                fontStyle: 'italic',
              }}
            >
              LangCore
            </span>
            <span
              className="h-4 w-px"
              style={{ background: isDark ? 'rgba(255,255,255,0.16)' : '#cbd5e1' }}
            />
            <span
              className="text-[14px] font-medium tracking-tight hidden sm:inline"
              style={{ color: isDark ? '#9fb0cc' : '#475569' }}
            >
              {ls.brandSuffix}
            </span>
          </div>

          <div className="min-w-0">
            <CharacterSwitcher
              compact
              activeCharacterId={activeCharacterId}
              onSelectCharacter={onSelectCharacter}
              loading={characterLoading}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={cycleLocale}
            className="h-8 px-2.5 rounded-lg text-[12px] font-medium cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10 hidden sm:inline-flex items-center"
            style={{ color: isDark ? '#a8b8d0' : '#475569' }}
            title="Language"
          >
            {LOCALES.find((l) => l.id === locale)?.shortCode ?? locale}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: isDark ? '#a8b8d0' : '#475569' }}
            aria-label={t.toggleTheme}
            data-tooltip={t.toggleTheme}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            className="h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: isDark ? '#cbd5e1' : '#475569' }}
          >
            <Keyboard className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{ls.shortcuts}</span>
          </button>

          <button
            type="button"
            onClick={onResetAll}
            className="h-8 px-2.5 rounded-lg text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            style={{ color: isDark ? '#cbd5e1' : '#475569' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{ls.resetAll}</span>
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            className="h-8.5 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-sm active:scale-[0.98]"
            style={{
              background: paused ? '#f59e0b' : '#3462d6',
              color: '#ffffff',
            }}
          >
            {paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}
            <span>{paused ? ls.resume : ls.pause}</span>
          </button>
        </div>
      </header>

      {/* Main Two-Column Card Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 lg:gap-4 p-2.5 lg:p-4 overflow-hidden">
        {/* Left Main Stage Card */}
        <section
          ref={stageCardRef}
          className="relative flex-1 min-h-[46dvh] lg:min-h-0 min-w-0 rounded-[22px] overflow-hidden flex flex-col border"
          style={{
            background: isDark ? '#141c2d' : '#ffffff',
            borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#dfe6f0',
            boxShadow: isDark
              ? '0 10px 30px rgba(0,0,0,0.35)'
              : '0 8px 28px rgba(15, 23, 42, 0.06)',
          }}
        >
          {/* WebGL2 Stage Viewport */}
          <div className="relative flex-1 min-h-0 w-full overflow-hidden">
            {children}

            {/* Top-left LIVE / PAUSED pill */}
            <div className="pointer-events-none absolute top-3.5 left-3.5 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md text-white text-[11px] font-semibold tracking-wider">
              <span
                className={`w-2 h-2 rounded-full ${
                  paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'
                }`}
              />
              <span>{paused ? ls.pausedBadge : ls.liveBadge}</span>
            </div>

            {/* Top-right Snapshot & Fullscreen icon buttons */}
            <div className="absolute top-3.5 right-3.5 z-20 flex items-center gap-2">
              <button
                type="button"
                onClick={onSnapshot}
                aria-label={ls.snapshot}
                data-tooltip={ls.snapshot}
                className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                aria-label={isFullscreen ? ls.exitFullscreen : ls.fullscreen}
                data-tooltip={isFullscreen ? ls.exitFullscreen : ls.fullscreen}
                className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Persistent Mounted Webcam + Privacy Point-Cloud PiP (1x1 hidden when idle) */}
            <div
              className={
                showWebcamPiP
                  ? 'absolute top-15 right-3.5 z-20 w-[156px] rounded-2xl overflow-hidden border border-white/15 bg-[#0c1424]/90 shadow-lg backdrop-blur-md'
                  : 'fixed w-px h-px opacity-0 pointer-events-none overflow-hidden'
              }
            >
              <div className="relative w-full aspect-[4/3] bg-[#0b1322]">
                <video
                  ref={videoRef}
                  playsInline
                  autoPlay
                  muted
                  className="absolute inset-0 w-full h-full object-cover -scale-x-100"
                  style={{ opacity: trackingConfig.privacyMode ? 0 : 1 }}
                />
                <canvas
                  ref={overlayCanvasRef}
                  width={240}
                  height={180}
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
              </div>
              {showWebcamPiP && (
                <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-[10.5px] text-slate-200">
                  <span className="font-mono-num">
                    {telemetry.faceDetected ? `${Math.round(telemetry.fps)} FPS` : 'No Face'}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTrackingConfig({ privacyMode: !trackingConfig.privacyMode })
                      }
                      className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
                      title={ls.privacyMode}
                    >
                      {trackingConfig.privacyMode ? (
                        <Shield className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <ShieldOff className="w-3.5 h-3.5 text-amber-300" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onCalibrate}
                      className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
                      title={ls.calibrate}
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Stage Bottom Bar: Scenic Backdrop Thumbnails + Zoom Slider */}
          <div
            className="h-14 shrink-0 px-3.5 sm:px-4 border-t flex items-center justify-between gap-3"
            style={{
              background: isDark ? '#141c2d' : '#ffffff',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#edf2f7',
            }}
          >
            {/* Backdrop Swatch Row */}
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {SCENIC_BACKDROPS.map((bg) => {
                const active = activeScenicBackdrop === bg.id;
                const thumbUrl = scenicThumbs[bg.id];
                const isTransparent = bg.id === 'transparent';
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => onSelectScenicBackdrop(bg.id)}
                    aria-label={ls.backdrops[bg.id]}
                    aria-pressed={active}
                    data-tooltip={ls.backdrops[bg.id]}
                    className={`w-10 h-7.5 sm:w-11 sm:h-8 rounded-lg shrink-0 overflow-hidden cursor-pointer transition-all border ${
                      isTransparent ? 'checker-backdrop' : ''
                    } ${
                      active
                        ? 'ring-2 ring-[#3462d6] ring-offset-1 border-[#3462d6]'
                        : 'border-slate-300/80 dark:border-slate-600/80 hover:scale-[1.04]'
                    }`}
                    style={
                      isTransparent
                        ? undefined
                        : thumbUrl
                          ? {
                              backgroundImage: `url("${thumbUrl}")`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : { background: bg.thumbFallbackCss }
                    }
                  />
                );
              })}

              <button
                type="button"
                onClick={onUploadBackground}
                aria-label={ls.uploadBackground}
                data-tooltip={ls.uploadBackground}
                className={`w-8 h-7.5 sm:h-8 rounded-lg shrink-0 flex items-center justify-center cursor-pointer transition-colors border ${
                  activeScenicBackdrop === 'custom'
                    ? 'ring-2 ring-[#3462d6] ring-offset-1 border-[#3462d6] text-[#3462d6]'
                    : 'border-dashed border-slate-300 dark:border-slate-600 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Zoom Slider (- ──●── +) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onChangeZoom(Math.max(0.45, Number((zoom - 0.12).toFixed(2))))}
                aria-label={ls.zoomOut}
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/10 cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                aria-label="Zoom"
                min={0.45}
                max={2.6}
                step={0.02}
                value={zoom}
                onChange={(e) => onChangeZoom(parseFloat(e.target.value))}
                onDoubleClick={onResetView}
                className="w-20 sm:w-28 h-1.5 rounded-full accent-[#3462d6] cursor-pointer"
              />

              <button
                type="button"
                onClick={() => onChangeZoom(Math.min(2.6, Number((zoom + 0.12).toFixed(2))))}
                aria-label={ls.zoomIn}
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-500 hover:bg-black/5 dark:text-slate-400 dark:hover:bg-white/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Right Control Card */}
        <aside
          className="w-full lg:w-[348px] xl:w-[374px] max-h-[45dvh] lg:max-h-none shrink-0 rounded-[22px] overflow-hidden flex flex-col border"
          style={{
            background: isDark ? '#141c2d' : '#ffffff',
            borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#dfe6f0',
            boxShadow: isDark
              ? '0 10px 30px rgba(0,0,0,0.35)'
              : '0 8px 28px rgba(15, 23, 42, 0.06)',
          }}
        >
          {/* 3-Tab Header: 表情 / 演出 / 調整 */}
          <div
            role="tablist"
            className="grid grid-cols-3 h-12 shrink-0 border-b px-2"
            style={{ borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#edf2f7' }}
          >
            {(
              [
                ['expressions', ls.tabExpression, Smile],
                ['performance', ls.tabPerformance, Sparkles],
                ['adjust', ls.tabAdjust, SlidersHorizontal],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(id)}
                  className="relative flex items-center justify-center gap-1.5 text-[13.5px] font-medium cursor-pointer transition-colors"
                  style={{
                    color: active
                      ? isDark
                        ? '#7da3ff'
                        : '#25489c'
                      : isDark
                        ? '#8f9fb8'
                        : '#64748b',
                  }}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                  {active && (
                    <span
                      className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-full"
                      style={{ background: isDark ? '#6f9bff' : '#3462d6' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Scrollable Tab Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-4">
            {tab === 'expressions' && (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  {LIVE_STUDIO_EXPRESSIONS.map((preset) => {
                    const exprId = preset.id as LiveStudioExpressionId;
                    const active = activeExpressionId === preset.id;
                    const thumb = expressionThumbnails[preset.id] || activeCharacterAvatar;
                    const label = ls.expressions[exprId] ?? preset.nameZh;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectExpression(preset.id)}
                        className="relative rounded-[15px] pt-3 pb-2.5 px-2 flex flex-col items-center gap-2 cursor-pointer transition-all border"
                        style={{
                          background: active
                            ? isDark
                              ? 'rgba(52, 98, 214, 0.22)'
                              : '#eef4ff'
                            : isDark
                              ? 'rgba(255,255,255,0.035)'
                              : '#f6f8fc',
                          borderColor: active
                            ? '#3462d6'
                            : isDark
                              ? 'rgba(255,255,255,0.06)'
                              : '#ebf0f7',
                          borderWidth: active ? 1.5 : 1,
                        }}
                      >
                        {active && (
                          <span className="absolute top-1.5 right-1.5 w-4.5 h-4.5 rounded-full bg-[#3462d6] text-white flex items-center justify-center shadow-xs">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}

                        <div
                          className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center shrink-0 ring-1 ring-black/5"
                          style={{
                            background: isDark ? '#1e293b' : '#e8eef7',
                          }}
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              draggable={false}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Smile className="w-6 h-6 text-slate-400" />
                          )}
                        </div>

                        <span
                          className="text-[12px] font-medium leading-tight truncate max-w-full"
                          style={{
                            color: active
                              ? isDark
                                ? '#a9c4ff'
                                : '#1e3a8a'
                              : isDark
                                ? '#cbd5e1'
                                : '#334155',
                          }}
                        >
                          {label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {packOnlyExpressions.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {ls.extraExpressionsTitle}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {packOnlyExpressions.map((expr) => {
                        const active = activeExpressionId === expr.id;
                        return (
                          <button
                            key={expr.id}
                            type="button"
                            onClick={() => onSelectExpression(expr.id)}
                            className="px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer border transition-colors"
                            style={{
                              background: active
                                ? '#3462d6'
                                : isDark
                                  ? 'rgba(255,255,255,0.05)'
                                  : '#f4f7fb',
                              color: active ? '#fff' : isDark ? '#cbd5e1' : '#334155',
                              borderColor: active
                                ? '#3462d6'
                                : isDark
                                  ? 'rgba(255,255,255,0.08)'
                                  : '#e2e8f0',
                            }}
                          >
                            {formatExpressionLabel(expr, locale)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'performance' && (
              <div className="space-y-4">
                {/* Motion Mode selector */}
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                    {ls.modeTitle}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {(
                      [
                        ['cursor', ls.modeCursor],
                        ['demo', ls.modeDemo],
                        ['manual', ls.modeManual],
                        ...(gyroAvailable ? ([['gyro', ls.modeGyro]] as const) : []),
                      ] as Array<[TrackingMode, string]>
                    ).map(([modeId, label]) => {
                      const active = trackingMode === modeId;
                      return (
                        <button
                          key={modeId}
                          type="button"
                          onClick={() => onChangeTrackingMode(modeId)}
                          className="w-full px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-left flex items-center justify-between cursor-pointer border transition-colors"
                          style={{
                            background: active
                              ? isDark
                                ? 'rgba(52,98,214,0.22)'
                                : '#eef4ff'
                              : isDark
                                ? 'rgba(255,255,255,0.04)'
                                : '#f6f8fc',
                            borderColor: active
                              ? '#3462d6'
                              : isDark
                                ? 'rgba(255,255,255,0.08)'
                                : '#e6ecf5',
                            color: active
                              ? isDark
                                ? '#9ec0ff'
                                : '#1e3a8a'
                              : isDark
                                ? '#cbd5e1'
                                : '#334155',
                          }}
                        >
                          <span>{label}</span>
                          {active && <Check className="w-4 h-4 text-[#3462d6]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Head Direction Pad */}
                <div
                  className="rounded-2xl p-3 border flex flex-col items-center gap-2"
                  style={{
                    background: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafd',
                    borderColor: isDark ? 'rgba(255,255,255,0.07)' : '#e6ecf5',
                  }}
                >
                  <div className="w-full text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                    {ls.headPadTitle}
                  </div>
                  <LiveHeadDirectionPad
                    paramStore={paramStore}
                    active={tab === 'performance'}
                    onChange={(angles) => {
                      if (trackingMode !== 'manual') {
                        onChangeTrackingMode('manual');
                      }
                      onChangeHead(angles);
                    }}
                  />
                </div>

                {/* AIUEO Vowels */}
                <div className="space-y-2">
                  <div className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                    {ls.vowelsTitle}
                  </div>
                  <div className="grid grid-cols-6 gap-1.5">
                    {VOWEL_PRESETS.map((v) => {
                      const active = activeVowelId === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onSelectVowel(v)}
                          className="h-9 rounded-xl text-[13px] font-semibold cursor-pointer border transition-colors"
                          style={{
                            background: active
                              ? '#3462d6'
                              : isDark
                                ? 'rgba(255,255,255,0.04)'
                                : '#f4f7fb',
                            color: active ? '#fff' : isDark ? '#cbd5e1' : '#334155',
                            borderColor: active
                              ? '#3462d6'
                              : isDark
                                ? 'rgba(255,255,255,0.08)'
                                : '#e2e8f0',
                          }}
                        >
                          {v.id === 'REST'
                            ? locale === 'zh-TW'
                              ? '閉'
                              : locale === 'zh-CN'
                                ? '闭'
                                : locale === 'ja'
                                  ? '閉'
                                  : locale === 'ko'
                                    ? '닫힘'
                                    : 'Rest'
                            : v.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Character Props if available */}
                {characterProps && characterProps.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11.5px] font-semibold text-slate-500 dark:text-slate-400">
                      {ls.propsTitle}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {characterProps.map((prop) => {
                        const visible = partStates[prop.id]?.visible ?? true;
                        const label =
                          prop.label[locale] ?? prop.label.en ?? prop.id;
                        return (
                          <button
                            key={prop.id}
                            type="button"
                            onClick={() => onToggleProp(prop.id)}
                            className="px-3 py-1.5 rounded-full text-[12px] font-medium cursor-pointer border"
                            style={{
                              background: visible ? '#eef4ff' : 'transparent',
                              borderColor: visible ? '#3462d6' : '#cbd5e1',
                              color: visible ? '#1e3a8a' : '#64748b',
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'adjust' && (
              <div className="space-y-3">
                {/* Compact Sub-Tab Pills */}
                <div
                  className="grid grid-cols-4 gap-1 p-1 rounded-xl"
                  style={{
                    background: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
                  }}
                >
                  {(
                    [
                      ['params', ls.subParams],
                      ['physics', ls.subPhysics],
                      ['layers', ls.subLayers],
                      ['more', ls.subTools],
                    ] as const
                  ).map(([subId, label]) => {
                    const active = adjustSubTab === subId;
                    return (
                      <button
                        key={subId}
                        type="button"
                        onClick={() => setAdjustSubTab(subId)}
                        className="h-7.5 rounded-lg text-[12px] font-medium cursor-pointer transition-all"
                        style={{
                          background: active
                            ? isDark
                              ? '#22314f'
                              : '#ffffff'
                            : 'transparent',
                          color: active
                            ? isDark
                              ? '#9ec0ff'
                              : '#1e3a8a'
                            : isDark
                              ? '#94a3b8'
                              : '#64748b',
                          boxShadow: active ? '0 1px 3px rgba(15,23,42,0.08)' : undefined,
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {adjustSubTab === 'params' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-1">
                      {PARAM_GROUP_ORDER.map((gid) => {
                        const active = paramGroup === gid;
                        return (
                          <button
                            key={gid}
                            type="button"
                            onClick={() => setParamGroup(gid)}
                            className="px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors"
                            style={{
                              background: active
                                ? '#3462d6'
                                : isDark
                                  ? 'rgba(255,255,255,0.06)'
                                  : '#f1f5f9',
                              color: active ? '#fff' : isDark ? '#cbd5e1' : '#475569',
                            }}
                          >
                            {t.paramGroups[gid]}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => onResetParamGroup(paramGroup)}
                        className="ml-auto px-2 py-1 rounded-full text-[11px] font-medium text-slate-500 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      >
                        {ls.resetAll}
                      </button>
                    </div>

                    {paramGroup === 'head' && (
                      <Head9AxisToggle
                        enabled={renderOptions.head9AxisEnabled ?? true}
                        supported={capabilities.head9Axis}
                        onToggle={onToggleHead9Axis}
                      />
                    )}

                    <div className="space-y-2.5">
                      {visibleParamDefs.map((def) => (
                        <LiveParamSliderRow
                          key={def.id}
                          def={def}
                          label={t.paramLabels[def.id] ?? def.labelZh}
                          paramStore={paramStore}
                          active={tab === 'adjust' && adjustSubTab === 'params'}
                          onChangeParam={onChangeParam}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {adjustSubTab === 'physics' && (
                  <PhysicsEditor
                    capabilities={capabilities}
                    physicsConfig={physicsConfig}
                    onChangePhysics={onChangePhysics}
                    onResetPhysics={onResetPhysics}
                  />
                )}

                {adjustSubTab === 'layers' && (
                  <LayerEditor
                    manifest={manifest}
                    partStates={partStates}
                    onChangePartState={onChangePartState}
                    onTogglePartGroup={onTogglePartGroup}
                    onResetParts={onResetParts}
                    onExportRigJson={onExportRigJson}
                    onExportCubism={onExportCubism}
                    cubismExportBusy={cubismExportBusy}
                  />
                )}

                {adjustSubTab === 'more' && (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={onToggleWireframe}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-[13px] font-medium flex items-center justify-between cursor-pointer"
                      style={{
                        background: renderOptions.showMeshWireframe
                          ? isDark
                            ? 'rgba(52,98,214,0.22)'
                            : '#eef4ff'
                          : 'transparent',
                        borderColor: renderOptions.showMeshWireframe
                          ? '#3462d6'
                          : isDark
                            ? 'rgba(255,255,255,0.1)'
                            : '#e2e8f0',
                      }}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Grid3x3 className="w-4 h-4" />
                        {ls.wireframe}
                      </span>
                      <span className="text-[11px] font-semibold">
                        {renderOptions.showMeshWireframe ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onExportRigJson}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-[13px] font-medium text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                      style={{ borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0' }}
                    >
                      {ls.exportRig}
                    </button>

                    <button
                      type="button"
                      disabled={cubismExportBusy}
                      onClick={onExportCubism}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-[13px] font-medium text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-50"
                      style={{ borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0' }}
                    >
                      {ls.exportCubism}
                    </button>

                    <button
                      type="button"
                      onClick={onOpenMoreTools}
                      className="w-full px-3.5 py-2.5 rounded-xl border text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                      style={{ borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#e2e8f0' }}
                    >
                      <Wrench className="w-4 h-4" />
                      <span>{ls.openMoreTools}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Bottom Quick Controls: Follow Cursor, Auto Blink, Simulate Talk / Mic / Face Track */}
          <div
            className="shrink-0 px-4 py-3 border-t space-y-2.5"
            style={{
              background: isDark ? '#141c2d' : '#ffffff',
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#edf2f7',
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <MousePointer2 className="w-4 h-4 text-slate-400" />
                <span>{ls.followCursor}</span>
              </div>
              <ToggleSwitch
                checked={followCursorOn}
                onChange={handleToggleFollowCursor}
                ariaLabel={ls.followCursor}
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <Eye className="w-4 h-4 text-slate-400" />
                <span>{ls.autoBlink}</span>
              </div>
              <ToggleSwitch
                checked={physicsConfig.autoBlink}
                onChange={handleToggleAutoBlink}
                ariaLabel={ls.autoBlink}
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onToggleSimulatedSpeech}
                aria-pressed={simulatedSpeech}
                className="flex-1 h-9.5 px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all border"
                style={{
                  background: simulatedSpeech
                    ? '#3462d6'
                    : isDark
                      ? 'rgba(52,98,214,0.16)'
                      : '#edf3ff',
                  color: simulatedSpeech
                    ? '#ffffff'
                    : isDark
                      ? '#9ec0ff'
                      : '#25489c',
                  borderColor: simulatedSpeech
                    ? '#3462d6'
                    : isDark
                      ? 'rgba(125,163,255,0.22)'
                      : '#dce7ff',
                }}
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span className="truncate">{ls.simulateSpeech}</span>
              </button>

              <button
                type="button"
                disabled={audioStarting}
                onClick={onToggleAudioLipSync}
                aria-label={ls.micLipSync}
                aria-pressed={audioActive}
                data-tooltip={ls.micLipSync}
                className="w-10 h-9.5 shrink-0 rounded-xl flex items-center justify-center cursor-pointer transition-all border disabled:opacity-50"
                style={{
                  background: audioActive
                    ? '#10b981'
                    : isDark
                      ? 'rgba(255,255,255,0.05)'
                      : '#f4f7fb',
                  color: audioActive
                    ? '#ffffff'
                    : isDark
                      ? '#cbd5e1'
                      : '#334155',
                  borderColor: audioActive
                    ? '#10b981'
                    : isDark
                      ? 'rgba(255,255,255,0.09)'
                      : '#e2e8f0',
                }}
              >
                {audioActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <button
                type="button"
                disabled={cameraStarting}
                onClick={onToggleCamera}
                aria-pressed={webcamActive}
                className="flex-1 h-9.5 px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all border disabled:opacity-50"
                style={{
                  background: webcamActive
                    ? '#3462d6'
                    : isDark
                      ? 'rgba(255,255,255,0.05)'
                      : '#f4f7fb',
                  color: webcamActive
                    ? '#ffffff'
                    : isDark
                      ? '#cbd5e1'
                      : '#334155',
                  borderColor: webcamActive
                    ? '#3462d6'
                    : isDark
                      ? 'rgba(255,255,255,0.09)'
                      : '#e2e8f0',
                }}
              >
                {webcamActive ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                <span className="truncate">{webcamActive ? ls.stopCamera : ls.cameraTracking}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
