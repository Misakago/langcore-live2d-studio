import React from 'react';
import { Crosshair, FlipHorizontal2, Mic, MicOff, Shield } from 'lucide-react';
import type { FaceTrackingConfig, TrackingTelemetry } from '../types/live2d';
import type { MicDevice } from '../engine/micDevice';
import { useI18n } from '../i18n/translations';
import { HoldPoseToggle } from './HoldPoseToggle';
import { StudioSlider } from './StudioSlider';

export interface TrackingPanelProps {
  trackingConfig: FaceTrackingConfig;
  onChangeTrackingConfig: (patch: Partial<FaceTrackingConfig>) => void;
  holdLastPose: boolean;
  onToggleHoldLastPose: () => void;
  telemetry: TrackingTelemetry;
  webcamActive?: boolean;
  cameraStarting: boolean;
  onToggleCamera: () => void;
  onCalibrate: () => void;
  onToggleAudioLipSync: () => void;
  audioActive: boolean;
  audioStarting: boolean;
  micDevices: readonly MicDevice[];
  micDeviceId: string;
  onSelectMicDevice: (id: string) => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
}

function actionStyle(accent?: 'primary' | 'secondary' | 'tertiary') {
  return {
    background: accent ? `var(--md-sys-color-${accent}-container)` : 'var(--md-sys-color-surface-container)',
    color: accent ? `var(--md-sys-color-on-${accent}-container)` : 'var(--md-sys-color-on-surface)',
    border: '1px solid var(--md-sys-color-outline-variant)',
  };
}

export function TrackingActions({ tracking, active, mobile = false }: {
  tracking: TrackingPanelProps;
  active: boolean;
  mobile?: boolean;
}) {
  const { t } = useI18n();
  const {
    trackingConfig, onChangeTrackingConfig, onCalibrate, audioActive, audioStarting,
    onToggleAudioLipSync, holdLastPose, onToggleHoldLastPose,
  } = tracking;
  const actionClass = mobile
    ? 'md3-interactive h-11 rounded-[12px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium cursor-pointer'
    : 'md3-interactive flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-[11px] text-[10px] font-medium cursor-pointer';

  return (
    <>
      <div className={mobile ? 'grid grid-cols-4 gap-1.5' : 'grid grid-cols-4 gap-1'}>
        <button
          type="button"
          aria-pressed={trackingConfig.privacyMode}
          onClick={() =>
            onChangeTrackingConfig({ privacyMode: !trackingConfig.privacyMode })
          }
          className={actionClass}
          style={actionStyle(trackingConfig.privacyMode ? 'primary' : undefined)}
          data-tooltip={t.privacyLandmarksOnly}
        >
          <Shield className="w-3.5 h-3.5" />
          <span className="truncate max-w-full px-0.5">{t.privacy}</span>
        </button>

        <button
          type="button"
          onClick={onCalibrate}
          disabled={!active}
          className={`${actionClass} disabled:opacity-40`}
          style={actionStyle()}
        >
          <Crosshair className="w-3.5 h-3.5" />
          <span className="truncate max-w-full px-0.5">{t.calibrate}</span>
        </button>

        <button
          type="button"
          aria-pressed={trackingConfig.mirror}
          onClick={() => onChangeTrackingConfig({ mirror: !trackingConfig.mirror })}
          className={actionClass}
          style={actionStyle(trackingConfig.mirror ? 'secondary' : undefined)}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
          <span className="truncate max-w-full px-0.5">{t.mirror}</span>
        </button>

        <button
          type="button"
          aria-pressed={audioActive}
          aria-busy={audioStarting}
          onClick={onToggleAudioLipSync}
          className={actionClass}
          style={actionStyle(audioActive ? 'tertiary' : undefined)}
        >
          {audioActive ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
          <span className="truncate max-w-full px-0.5">{audioStarting ? t.cancelMic : t.audioLipSync}</span>
        </button>
      </div>
      <HoldPoseToggle enabled={holdLastPose} onToggle={onToggleHoldLastPose} />
    </>
  );
}

const HEAD_ANGLES = [
  ['YAW', 'headYaw'],
  ['PITCH', 'headPitch'],
  ['ROLL', 'headRoll'],
] as const;

export function TrackingAngles({ telemetry, mobile = false }: {
  telemetry: TrackingTelemetry;
  mobile?: boolean;
}) {
  return (
    <div
      className={mobile
        ? 'grid grid-cols-3 gap-1 p-1.5 rounded-[12px] text-center'
        : 'grid grid-cols-3 gap-1 p-1.5 rounded-[11px] text-center'
      }
      style={{ background: 'var(--md-sys-color-surface-container)' }}
    >
      {HEAD_ANGLES.map(([axis, key]) => (
        <div key={axis}>
          <div className="text-[9px] text-[var(--md-sys-color-on-surface-variant)]">{axis}</div>
          <div className="font-mono-num text-[11px] font-semibold">{telemetry[key].toFixed(1)}°</div>
        </div>
      ))}
    </div>
  );
}

export function TrackingSliders({ tracking }: { tracking: TrackingPanelProps }) {
  const { t } = useI18n();
  const { audioActive, trackingConfig, onChangeTrackingConfig } = tracking;
  return (
    <>
      {audioActive && (
        <StudioSlider
          label={t.micLipSpeed}
          value={trackingConfig.micLipSpeed}
          min={0.3}
          max={1.5}
          step={0.05}
          unit="×"
          onChange={(v) => onChangeTrackingConfig({ micLipSpeed: v })}
        />
      )}
      <StudioSlider
        label={t.smoothing}
        value={trackingConfig.smoothing}
        min={0.05}
        max={0.85}
        step={0.02}
        onChange={(v) => onChangeTrackingConfig({ smoothing: v })}
      />
      <StudioSlider
        label={t.headGain}
        value={trackingConfig.headSensitivity}
        min={0.5}
        max={2.0}
        step={0.05}
        onChange={(v) => onChangeTrackingConfig({ headSensitivity: v })}
      />
      <StudioSlider
        label={t.exprGain}
        value={trackingConfig.mouthSensitivity}
        min={0.5}
        max={2.0}
        step={0.05}
        onChange={(v) => onChangeTrackingConfig({ mouthSensitivity: v, eyeSensitivity: v })}
      />
    </>
  );
}
