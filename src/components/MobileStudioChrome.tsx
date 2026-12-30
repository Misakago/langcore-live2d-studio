import React, { Suspense, lazy, useLayoutEffect, useRef, useState } from 'react';
import {
  Compass,
  Ellipsis,
  Eye,
  Gem,
  WandSparkles,
  Hand,
  Layers,
  Maximize2,
  RotateCcw,
  Undo2,
  Redo2,
  Sliders,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  Wind,
  X,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { SAR_CARD_COPY } from '../sarCard/sarCardI18n';
import {
  type CharacterId,
  type ParamGroupId,
  type ParamId,
  type PhysicsConfig,
  type RigCapabilities,
  type RigManifest,
  type TrackingMode,
} from '../types/live2d';
import { ExpressionControls, type ExpressionControlsProps } from './ExpressionControls';
import { TrackingActions, TrackingAngles, TrackingSliders, type TrackingPanelProps } from './TrackingControls';
import { CharacterSwitcher } from './CharacterSwitcher';
import { useStudioExtras } from './studioI18nExtras';
import { filterParamDefinitionsForCapabilities } from './studioPanelModel';
import { WebcamFpsCapControl } from './WebcamFpsCapControl';
import { MicDeviceSelect } from './MicDeviceSelect';
import type { LiveParamStore } from '../engine/liveParamStore';
import { TRACKING_SLIDER_DEFAULTS } from '../engine/trackingConfigStorage';
import type { HeadAngles } from './headDirections';
import { SPEECH_LABELS } from './speechLabels';
const LazySpeechPanel = lazy(() =>
  import('./SpeechPanel').then((m) => ({ default: m.SpeechPanel }))
);
import { useI18n } from '../i18n/translations';
import {
  Head9AxisToggle,
  LayerEditor,
  LiveHeadDirectionPad,
  LiveParamSliderRow,
  PhysicsEditor,
} from './StudioEditors';
import { LanguageSwitcher } from './LanguageSwitcher';
import { StudioBrand } from './BrandLinkWithGuide';
import { WorkshopShelf } from './WorkshopShelf';

export type MobileSheetId =
  | 'expr'
  | 'tracking'
  | 'speech'
  | 'params'
  | 'parts'
  | 'physics'
  | null;

interface MobileStudioChromeProps extends ExpressionControlsProps, TrackingPanelProps {
  activeCharacterId: CharacterId;
  onSelectCharacter: (id: CharacterId) => void;
  characterLoading?: boolean;
  capabilities: RigCapabilities;
  head9AxisEnabled: boolean;
  onToggleHead9Axis: () => void;
  revealGroup?: ParamGroupId;
  auxiliaryOpen: boolean;
  activeSheet: MobileSheetId;
  onChangeSheet: (sheet: MobileSheetId) => void;
  trackingMode: TrackingMode;
  onChangeMode: (mode: TrackingMode) => void;
  cursorEyesOnly?: boolean;
  onToggleCursorEyesOnly?: () => void;
  gyroActive?: boolean;
  onResetView: () => void;
  quickActions: React.ReactNode;
  onOpenTools: () => void;
  holoCardOpen?: boolean;
  onToggleHoloCard?: () => void;
  sarCardOpen?: boolean;
  onToggleSarCard?: () => void;
  // Inspector (params / parts / physics)
  paramStore: LiveParamStore;
  paramsActive?: boolean;
  onChangeHead?: (angles: HeadAngles) => void;
  onChangeParam: (id: ParamId, value: number) => void;
  onResetParams: () => void;
  onResetParts: () => void;
  onTogglePartGroup: (label: string, partIds: string[], visible: boolean) => void;
  onResetPhysics: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  manifest: RigManifest | null;
  onChangePartState: (id: string, patch: { visible?: boolean; opacity?: number }) => void;
  physicsConfig: PhysicsConfig;
  onChangePhysics: (patch: Partial<PhysicsConfig>) => void;
  onExportRigJson: () => void;
  onExportCubism: () => void;
  cubismExportBusy: boolean;
}

const MODE_ITEMS: Array<{ id: TrackingMode; label: string; icon: React.ReactNode }> = [
  { id: 'cursor', label: '跟随', icon: <Hand className="w-3.5 h-3.5" /> },
  { id: 'gyro', label: '重力', icon: <Compass className="w-3.5 h-3.5" /> },
  { id: 'demo', label: '演示', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'webcam', label: '面捕', icon: <Video className="w-3.5 h-3.5" /> },
  { id: 'manual', label: '手动', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
];


const PARAM_GROUPS: Array<{ id: ParamGroupId; title: string }> = [
  { id: 'head', title: '头部' },
  { id: 'eyes', title: '眼部' },
  { id: 'mouth', title: '口部' },
  { id: 'brows', title: '眉毛' },
  { id: 'body', title: '身体' },
  { id: 'physics', title: '物理' },
];

const DOCK_TABS: Array<{ id: Exclude<MobileSheetId, null>; icon: React.ReactNode }> = [
  { id: 'expr', icon: <Smile className="w-[18px] h-[18px]" /> },
  { id: 'tracking', icon: <Video className="w-[18px] h-[18px]" /> },
  { id: 'speech', icon: <Volume2 className="w-[18px] h-[18px]" /> },
  { id: 'params', icon: <Sliders className="w-[18px] h-[18px]" /> },
  { id: 'parts', icon: <Layers className="w-[18px] h-[18px]" /> },
  { id: 'physics', icon: <Wind className="w-[18px] h-[18px]" /> },
];

export const MobileStudioChrome: React.FC<MobileStudioChromeProps> = React.memo(({
  activeCharacterId,
  onSelectCharacter,
  characterLoading = false,
  capabilities,
  head9AxisEnabled,
  onToggleHead9Axis,
  revealGroup,
  auxiliaryOpen,
  activeSheet,
  onChangeSheet,
  trackingMode,
  onChangeMode,
  cursorEyesOnly = false,
  onToggleCursorEyesOnly,
  gyroActive = false,
  onResetView,
  quickActions,
  onOpenTools,
  holoCardOpen = false,
  onToggleHoloCard,
  sarCardOpen = false,
  onToggleSarCard,
  paramStore,
  paramsActive = true,
  onChangeHead,
  onChangeParam,
  onResetParams,
  onResetParts,
  onTogglePartGroup,
  onResetPhysics,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  manifest,
  onChangePartState,
  physicsConfig,
  onChangePhysics,
  onExportRigJson,
  onExportCubism,
  cubismExportBusy,
  ...controls
}) => {
  const { locale, t, getModeLabel } = useI18n();
  const {
    trackingConfig, onChangeTrackingConfig, telemetry, webcamActive, cameraStarting,
    onToggleCamera, micDevices, micDeviceId, onSelectMicDevice, videoRef, overlayCanvasRef,
    ...expressions
  } = controls;
  const speechDict = SPEECH_LABELS[locale];
  const extras = useStudioExtras(locale);
  const [paramGroup, setParamGroup] = useState<ParamGroupId>('head');
  useLayoutEffect(() => {
    if (revealGroup) setParamGroup(revealGroup);
  }, [revealGroup]);
  const sheetDragStartY = useRef<number | null>(null);

  const activeParams = filterParamDefinitionsForCapabilities(paramGroup, capabilities);

  const cameraActive = webcamActive ?? telemetry.active;
  const showPiP = cameraActive;
  const pipExpanded = activeSheet === 'tracking';

  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    sheetDragStartY.current = e.touches[0].clientY;
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (sheetDragStartY.current === null) return;
    const dy = e.changedTouches[0].clientY - sheetDragStartY.current;
    sheetDragStartY.current = null;
    if (dy > 42) {
      onChangeSheet(null);
    }
  };

  return (
    <>
      {/* 1. Compact Apple HIG Mobile Top Bar */}
      <header
        data-tour="header"
        data-editing={!!activeSheet || auxiliaryOpen || undefined}
        data-camera={showPiP || undefined}
        className="studio-mobile-header pointer-events-auto fixed left-2.5 right-2.5 z-30 h-12 px-2.5 rounded-[16px] hig-material flex items-center justify-between gap-1.5 overflow-visible"
        style={{ top: 'max(8px, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <StudioBrand compact />
          <CharacterSwitcher
            activeCharacterId={activeCharacterId}
            onSelectCharacter={onSelectCharacter}
            compact
            loading={characterLoading}
          />
        </div>

        {quickActions}
        <div className="flex items-center gap-1 shrink-0">
        {onToggleHoloCard && (
          <button
            type="button"
            onClick={onToggleHoloCard}
            aria-pressed={holoCardOpen}
            aria-label={t.holoCardModeTooltip}
            data-tooltip={t.holoCardModeTooltip}
            className="md3-interactive w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
            style={{
              background: holoCardOpen
                ? 'var(--md-sys-color-primary)'
                : 'var(--md-sys-color-surface-container)',
              color: holoCardOpen
                ? 'var(--md-sys-color-on-primary)'
                : 'var(--md-sys-color-on-surface)',
            }}
          >
            <Gem className="w-5 h-5" />
          </button>
        )}
        {onToggleSarCard && (
          <button
            type="button"
            onClick={onToggleSarCard}
            aria-pressed={sarCardOpen}
            aria-label={SAR_CARD_COPY[locale].tooltip}
            data-tooltip={SAR_CARD_COPY[locale].tooltip}
            className="md3-interactive w-11 h-11 rounded-full flex items-center justify-center cursor-pointer"
            style={{
              background: sarCardOpen ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container)',
              color: sarCardOpen ? 'var(--md-sys-color-on-primary)' : 'var(--md-sys-color-on-surface)',
            }}
          >
            <WandSparkles className="w-5 h-5" />
          </button>
        )}
          <LanguageSwitcher />
          <button type="button" aria-label={t.moreTools} aria-haspopup="dialog" onClick={onOpenTools}
            className="studio-more md3-interactive"><Ellipsis size={20} /></button>
        </div>
      </header>

      {/* 2. Persistent Webcam / Privacy Landmarks Floating PiP (NEVER unmounts <video>!) */}
      <div
        onClick={() => {
          if (activeSheet !== 'tracking') onChangeSheet('tracking');
        }}
        role={showPiP && !pipExpanded ? 'button' : undefined}
        aria-label={showPiP ? t.liveTracking : undefined}
        aria-hidden={!showPiP}
        tabIndex={showPiP && !pipExpanded ? 0 : undefined}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onChangeSheet('tracking');
          }
        }}
        data-editing={!!activeSheet || auxiliaryOpen || undefined}
        className="mobile-camera pointer-events-auto fixed right-2.5 z-25 rounded-[14px] overflow-hidden transition-all duration-200"
        style={{
          top: 'calc(max(8px, env(safe-area-inset-top)) + 56px)',
          width: showPiP ? (pipExpanded ? '116px' : '96px') : '1px',
          height: showPiP ? (pipExpanded ? '72px' : '60px') : '1px',
          opacity: showPiP ? 1 : 0,
          pointerEvents: showPiP ? 'auto' : 'none',
          background:
            cameraActive && trackingConfig.privacyMode
              ? 'radial-gradient(circle at 50% 45%, #162238 0%, #0a101c 100%)'
              : 'var(--md-sys-color-surface-container-highest)',
          border: showPiP ? '1px solid var(--hig-glass-border)' : 'none',
          boxShadow: showPiP ? 'var(--hig-shadow-md)' : 'none',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className="w-full h-full object-cover"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity: cameraActive && !trackingConfig.privacyMode ? 1 : 0,
          }}
        />
        <canvas
          ref={overlayCanvasRef}
          width={240}
          height={150}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity:
              cameraActive && (trackingConfig.showLandmarks || trackingConfig.privacyMode)
                ? 1
                : 0,
          }}
        />
        {cameraActive && (
          <div
            className="absolute top-1 left-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono-num font-semibold flex items-center gap-1"
            style={{
              background: 'rgba(10, 16, 28, 0.72)',
              color: telemetry.faceDetected ? '#6EF24C' : '#FFB4AB',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full"
              style={{ background: telemetry.faceDetected ? '#6EF24C' : '#FFB4AB' }}
            />
            {trackingConfig.privacyMode ? t.privacy : telemetry.faceDetected ? `${telemetry.fps || 30}` : t.waitingFace}
          </div>
        )}
        {!cameraActive && showPiP && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
            <VideoOff className="w-3.5 h-3.5 text-[var(--md-sys-color-on-surface-variant)] opacity-70" />
            <span className="text-[9.5px] text-[var(--md-sys-color-on-surface-variant)]">
              {t.cameraOffShort}
            </span>
          </div>
        )}
      </div>

      {!activeSheet && !auxiliaryOpen && !holoCardOpen && (
        <WorkshopShelf placement="mobile" />
      )}

      {/* 3. Quick Floating Mode Switcher Pill (visible when no bottom sheet is open) */}
      {!activeSheet && !auxiliaryOpen && (
        <div
          data-tour="hud"
          className="mobile-modes pointer-events-auto fixed left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5"
          style={{ bottom: 'calc(max(10px, env(safe-area-inset-bottom)) + 68px)' }}
        >
          <div
            className="flex items-center p-1 rounded-full hig-material gap-0.5"
            role="group"
            aria-label={t.trackingMode}
          >
            {MODE_ITEMS.map((item) => {
              const active = trackingMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  aria-label={getModeLabel(item.id, true)}
                  onClick={() => onChangeMode(item.id)}
                  className="md3-interactive relative flex items-center gap-1 px-2.5 h-8 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    background: active ? 'var(--md-sys-color-primary)' : 'transparent',
                    color: active
                      ? 'var(--md-sys-color-on-primary)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {item.icon}
                  <span className="truncate">{getModeLabel(item.id, true)}</span>
                  {item.id === 'gyro' && gyroActive && (
                    <span
                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                      style={{ background: active ? '#6EF24C' : '#238626' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {trackingMode === 'cursor' && onToggleCursorEyesOnly && (
            <button
              type="button"
              aria-pressed={cursorEyesOnly}
              onClick={onToggleCursorEyesOnly}
              title={extras.cursorEyesOnlyTitle}
              aria-label={extras.cursorEyesOnly}
              className="md3-interactive h-10 px-2.5 rounded-full hig-material flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
              style={{
                background: cursorEyesOnly ? 'var(--md-sys-color-tertiary-container)' : undefined,
                color: cursorEyesOnly
                  ? 'var(--md-sys-color-on-tertiary-container)'
                  : 'var(--md-sys-color-on-surface)',
              }}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{extras.cursorEyesOnly}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetView}
            aria-label={t.recenter}
            className="md3-interactive w-10 h-10 rounded-full hig-material flex items-center justify-center cursor-pointer shrink-0"
            style={{ color: 'var(--md-sys-color-on-surface)' }}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4. Non-Blocking Translucent Bottom Sheet (Character stays visible above!) */}
      {activeSheet && (
        <section
          aria-label={t.controlPanel}
          data-sheet={activeSheet}
          className="studio-sheet pointer-events-auto fixed left-2.5 right-2.5 z-25 rounded-[22px] hig-material-elevated hig-material-panel mobile-sheet-enter flex flex-col overflow-hidden"
          style={{
            bottom: 'calc(max(10px, env(safe-area-inset-bottom)) + 66px)',
            maxHeight: '42dvh',
          }}
        >
          {/* Apple HIG Grab Handle + Sheet Header (swipe down to dismiss) */}
          <div
            className="studio-sheet-header pt-2 pb-1.5 px-3.5 border-b flex flex-col gap-1.5 shrink-0 touch-none"
            style={{ borderColor: 'var(--hig-separator)' }}
            onTouchStart={handleHeaderTouchStart}
            onTouchEnd={handleHeaderTouchEnd}
          >
            <div className="w-9 h-1 rounded-full mx-auto bg-[var(--md-sys-color-outline)] opacity-35" />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h2 className="text-[13px] font-semibold leading-tight">
                  {activeSheet === 'expr' && t.expressionsTitle}
                  {activeSheet === 'tracking' && t.liveTracking}
                  {activeSheet === 'speech' && speechDict.title}
                  {activeSheet === 'params' && t.tabParams}
                  {activeSheet === 'parts' && t.tabParts}
                  {activeSheet === 'physics' && t.physicsEngine}
                </h2>
                {activeSheet === 'tracking' && cameraActive && (
                  <span
                    className="font-mono-num text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{
                      background: telemetry.faceDetected
                        ? 'var(--md-sys-color-tertiary-container)'
                        : 'var(--md-sys-color-error-container)',
                      color: telemetry.faceDetected
                        ? 'var(--md-sys-color-on-tertiary-container)'
                        : 'var(--md-sys-color-on-error-container)',
                    }}
                  >
                    {telemetry.faceDetected ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        {telemetry.fps > 0 ? `${telemetry.fps} FPS` : t.captured}
                      </>
                    ) : (
                      t.waitingFace
                    )}
                  </span>
                )}
              </div>

              <div className="flex items-center shrink-0 gap-0.5 studio-sheet-actions">
                {activeSheet !== 'tracking' && activeSheet !== 'speech' && (
                  <>
                    <button type="button" aria-label={t.undo} disabled={!canUndo} onClick={onUndo}>
                      <Undo2 size={16} />
                    </button>
                    <button type="button" aria-label={t.redo} disabled={!canRedo} onClick={onRedo}>
                      <Redo2 size={16} />
                    </button>
                  </>
                )}
                {activeSheet === 'params' && (
                  <button
                    type="button"
                    onClick={onResetParams}
                    aria-label={t.reset}
                    className="md3-interactive flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-medium cursor-pointer"
                    style={{
                      background: 'var(--md-sys-color-surface-container-high)',
                      color: 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span className="studio-reset-label max-[380px]:hidden">{t.reset}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeSheet(null)}
                  aria-label={t.closePanel}
                  className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
                  style={{
                    background: 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Sheet Scrollable Content */}
          <div key={activeSheet} className="flex-1 overflow-y-auto studio-scroll p-3 overscroll-contain">
            {/* TAB: Expressions & AIUEO */}
            {activeSheet === 'expr' && (
              <div className="@container flex flex-col gap-3">
                <ExpressionControls {...expressions} mobile />
              </div>
            )}

            {/* TAB: Real-Time Face Tracking */}
            {activeSheet === 'tracking' && (
              <div className="flex flex-col gap-2.5">
                {telemetry.error && (
                  <div
                    className="flex items-start gap-1.5 p-2 rounded-[11px] text-[11px]"
                    style={{
                      background: 'var(--md-sys-color-error-container)',
                      color: 'var(--md-sys-color-on-error-container)',
                    }}
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span role="alert">{telemetry.error}</span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    aria-busy={cameraStarting}
                    className="md3-interactive flex-1 h-10 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      background: cameraActive
                        ? 'var(--md-sys-color-error-container)'
                        : 'var(--md-sys-color-primary)',
                      color: cameraActive
                        ? 'var(--md-sys-color-on-error-container)'
                        : 'var(--md-sys-color-on-primary)',
                      opacity: cameraStarting ? 0.7 : 1,
                    }}
                  >
                    {cameraActive ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                    <span>
                      {cameraStarting ? t.cancelTracking : cameraActive ? t.stopTracking : t.startFrontTracking}
                    </span>
                  </button>
                </div>

                <WebcamFpsCapControl
                  size="regular"
                  value={trackingConfig.webcamFpsLimit}
                  onChange={(webcamFpsLimit) => onChangeTrackingConfig({ webcamFpsLimit })}
                  cameraFps={cameraActive ? telemetry.cameraFps : undefined}
                />

                <TrackingActions tracking={controls} active={cameraActive} mobile />

                <MicDeviceSelect devices={micDevices} value={micDeviceId} onChange={onSelectMicDevice} />
                {cameraActive && <TrackingAngles telemetry={telemetry} mobile />}

                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                      {t.sensitivity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeTrackingConfig(TRACKING_SLIDER_DEFAULTS)}
                      aria-label={`${t.reset} ${t.sensitivity}`}
                      className="md3-interactive flex items-center gap-1 px-2.5 h-7 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{
                        background: 'var(--md-sys-color-surface-container-high)',
                        color: 'var(--md-sys-color-on-surface)',
                      }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t.reset}</span>
                    </button>
                  </div>
                  <TrackingSliders tracking={controls} />
                </div>
              </div>
            )}

            {/* TAB: Speech (TTS 朗读 + 口型同步) */}
            {activeSheet === 'speech' && (
              <Suspense fallback={null}>
                <LazySpeechPanel />
              </Suspense>
            )}

            {/* TAB: Parameters (Categorized horizontal pills for fast thumb navigation) */}
            {activeSheet === 'params' && (
              <div className="mobile-parameters flex flex-col gap-2">
                <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar">
                  {PARAM_GROUPS.map((g) => {
                    const active = paramGroup === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setParamGroup(g.id)}
                        className="md3-interactive px-3 h-7.5 rounded-full text-[11.5px] font-medium shrink-0 cursor-pointer"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-surface-variant)',
                          border: active
                            ? '1px solid var(--md-sys-color-primary)'
                            : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        {t.paramGroups[g.id]}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-0.5">
                  {paramGroup === 'head' && onChangeHead && (
                    <LiveHeadDirectionPad
                      paramStore={paramStore}
                      active={paramsActive}
                      onChange={onChangeHead}
                    />
                  )}
                  {paramGroup === 'head' && (
                    <Head9AxisToggle
                      enabled={head9AxisEnabled}
                      supported={capabilities.head9Axis}
                      onToggle={onToggleHead9Axis}
                    />
                  )}
                  {activeParams.map((def) => (
                    <LiveParamSliderRow
                      key={def.id}
                      def={def}
                      label={t.paramLabels[def.id] ?? def.labelZh}
                      paramStore={paramStore}
                      active={paramsActive}
                      onChangeParam={onChangeParam}
                    />
                  ))}
                </div>
              </div>
            )}

            {activeSheet === 'parts' && (
              <LayerEditor
                manifest={manifest}
                partStates={expressions.partStates}
                onChangePartState={onChangePartState}
                onTogglePartGroup={onTogglePartGroup}
                onResetParts={onResetParts}
                onExportRigJson={onExportRigJson}
                onExportCubism={onExportCubism}
                cubismExportBusy={cubismExportBusy}
              />
            )}

            {activeSheet === 'physics' && (
              <PhysicsEditor
                capabilities={capabilities}
                physicsConfig={physicsConfig}
                onChangePhysics={onChangePhysics}
                onResetPhysics={onResetPhysics}
              />
            )}
          </div>
        </section>
      )}

      {/* 5. MD3 Floating Bottom Navigation Dock */}
      <nav
        data-tour="tabs"
        aria-label={t.mobileToolbar}
        className="pointer-events-auto fixed left-2.5 right-2.5 z-30 h-[56px] px-1.5 rounded-[20px] hig-material grid grid-cols-6 items-center"
        style={{ bottom: 'max(10px, env(safe-area-inset-bottom))' }}
      >
        {DOCK_TABS.map((tabItem) => {
          const active = activeSheet === tabItem.id;
          const dockLabel =
            tabItem.id === 'expr'
              ? t.expressions
              : tabItem.id === 'tracking'
                ? t.tracking
                : tabItem.id === 'speech'
                  ? speechDict.tab
                  : tabItem.id === 'params'
                    ? t.tabParams
                    : tabItem.id === 'parts'
                      ? t.tabParts
                      : t.tabPhysics;
          const shortLabel =
            tabItem.id === 'expr' ? t.dockExpressions
              : tabItem.id === 'tracking' ? t.dockTracking
              : tabItem.id === 'params' && locale === 'ja' ? '調整'
              : dockLabel;
          return (
            <button
              key={tabItem.id}
              type="button"
              aria-expanded={active}
              aria-label={shortLabel === dockLabel ? dockLabel : `${shortLabel} · ${dockLabel}`}
              onClick={() => onChangeSheet(active ? null : tabItem.id)}
              className="md3-interactive h-full min-w-0 flex flex-col items-center justify-center gap-0.5 cursor-pointer relative"
              style={{
                color: active
                  ? 'var(--md-sys-color-primary)'
                  : 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              <span
                className="w-12 max-w-full h-7 rounded-full flex items-center justify-center transition-colors relative"
                style={{
                  background: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'inherit',
                }}
              >
                {tabItem.icon}
                {tabItem.id === 'tracking' && cameraActive && (
                  <span
                    className="absolute top-1 right-2.5 w-2 h-2 rounded-full"
                    style={{ background: telemetry.faceDetected ? '#49C936' : '#BA1A1A' }}
                  />
                )}
              </span>
              <span className="text-[10.5px] font-medium leading-none truncate max-w-full px-0.5">
                {shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

    </>
  );
});
