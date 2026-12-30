import { useCallback, useEffect, useRef, useState } from 'react';
import { Circle, Download, Play, Repeat, Square, Trash2, Upload, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import type { ParamValues } from '../types/live2d';
import {
  MAX_MOTION_CLIP_BYTES,
  MAX_RECORDED_MOTION_DURATION_SEC,
  MAX_SESSION_MOTION_CLIPS,
  MOTION_CLIP_SAMPLE_HZ,
  appendMotionSample,
  buildMotionClipData,
  createMotionRecording,
  motionClipPlaybackKey,
  parseMotionClip,
  serializeMotionClip,
  type LocalMotionClip,
  type MotionRecording,
} from '../engine/motionClipIo';
import { MOTION_CLIP_COPY } from './motionClipCopy';

interface Props {
  isMobile: boolean;
  clips: readonly LocalMotionClip[];
  activeMotionKey: string | null;
  getParams: () => ParamValues;
  onAddClip: (clip: LocalMotionClip) => void;
  onRemoveClip: (id: string) => void;
  onToggleLoop: (id: string) => void;
  onPlayClip: (clip: LocalMotionClip) => void;
  onStopMotion: () => void;
  onRecordingChange?: (recording: boolean) => void;
  onClose: () => void;
}

function createClipId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function exportFileName(label: string): string {
  const clean = label.replace(/[\\/:*?"<>|]+/g, '').trim();
  return `${clean || 'motion'}-motion.json`;
}

export function MotionClipsDialog(p: Props) {
  const { locale, t } = useI18n();
  const copy = MOTION_CLIP_COPY[locale];
  const fileRef = useRef<HTMLInputElement>(null);

  const [label, setLabel] = useState('');
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  const recRef = useRef<MotionRecording | null>(null);
  const startMsRef = useRef(0);
  const labelRef = useRef(label);
  labelRef.current = label;
  const getParamsRef = useRef(p.getParams);
  getParamsRef.current = p.getParams;
  const onAddRef = useRef(p.onAddClip);
  onAddRef.current = p.onAddClip;
  const onStopRef = useRef(p.onStopMotion);
  onStopRef.current = p.onStopMotion;
  const clipsLenRef = useRef(p.clips.length);
  clipsLenRef.current = p.clips.length;

  const finishRecording = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    setRecording(false);
    const endSec = Math.min(
      MAX_RECORDED_MOTION_DURATION_SEC,
      Math.max(0, (performance.now() - startMsRef.current) / 1000)
    );
    const data = buildMotionClipData(rec, getParamsRef.current(), endSec);
    if (!data) return;
    if (clipsLenRef.current >= MAX_SESSION_MOTION_CLIPS) {
      setStatus(copy.limitReached);
      return;
    }
    const clipLabel = labelRef.current.trim() || `${copy.defaultLabel} ${clipsLenRef.current + 1}`;
    onAddRef.current({ ...data, id: createClipId(), label: clipLabel, loop: false });
    setLabel('');
    setStatus(null);
  }, [copy.defaultLabel, copy.limitReached]);
  const finishRef = useRef(finishRecording);
  finishRef.current = finishRecording;

  useEffect(() => {
    p.onRecordingChange?.(recording);
  }, [p.onRecordingChange, recording]);

  useEffect(() => () => {
    p.onRecordingChange?.(false);
  }, [p.onRecordingChange]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      const rec = recRef.current;
      if (!rec) return;
      const sec = (performance.now() - startMsRef.current) / 1000;
      appendMotionSample(rec, sec, getParamsRef.current());
      setElapsed(Math.min(sec, MAX_RECORDED_MOTION_DURATION_SEC));
      if (sec >= MAX_RECORDED_MOTION_DURATION_SEC) finishRef.current();
    }, 1000 / MOTION_CLIP_SAMPLE_HZ);
    return () => {
      window.clearInterval(timer);
      recRef.current = null;
    };
  }, [recording]);

  const startRecording = () => {
    if (p.clips.length >= MAX_SESSION_MOTION_CLIPS) {
      setStatus(copy.limitReached);
      return;
    }
    onStopRef.current();
    recRef.current = createMotionRecording();
    startMsRef.current = performance.now();
    appendMotionSample(recRef.current, 0, getParamsRef.current());
    setElapsed(0);
    setStatus(null);
    setRecording(true);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    if (p.clips.length >= MAX_SESSION_MOTION_CLIPS) {
      setStatus(copy.limitReached);
      return;
    }
    try {
      if (file.size > MAX_MOTION_CLIP_BYTES) throw new Error('Oversized');
      const parsed = parseMotionClip(await file.text());
      if (clipsLenRef.current >= MAX_SESSION_MOTION_CLIPS) {
        setStatus(copy.limitReached);
        return;
      }
      onAddRef.current({ ...parsed, id: createClipId(), loop: false });
      setStatus(copy.importDone);
    } catch {
      setStatus(copy.importFailed);
    }
  };

  const handleExport = (clip: LocalMotionClip) => {
    const blob = new Blob([serializeMotionClip(clip)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(clip.label);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  if (p.isMobile && recording) {
    return (
      <section
        aria-label={copy.title}
        data-motion-clips-panel=""
        onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}
        className="fixed z-30 left-3 right-3 top-[68px] rounded-full px-4 py-2.5 hig-material-elevated flex items-center justify-between gap-3"
      >
        <span className="text-xs font-medium text-[var(--md-sys-color-primary)]" role="status">
          ● {copy.recording} · {elapsed.toFixed(1)}s
        </span>
        <button type="button" className="md3-interactive min-h-9 shrink-0 rounded-full px-4 text-xs font-semibold flex items-center gap-2 cursor-pointer"
          onClick={finishRecording}>
          <Square size={12} />{copy.stopRecord}
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label={copy.title}
      data-motion-clips-panel=""
      onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}
      className={`fixed z-30 rounded-[20px] hig-material-elevated flex flex-col overflow-hidden ${
        p.isMobile
          ? 'left-3 right-3 bottom-[calc(max(10px,env(safe-area-inset-bottom))+66px)] max-h-[56dvh]'
          : 'top-[76px] right-[332px] w-[360px] max-h-[calc(100vh-180px)]'
      }`}
    >
      <div className="flex items-center justify-between pl-5 pr-2 py-2 shrink-0">
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <button type="button" className="md3-interactive size-11 grid place-items-center rounded-full"
          aria-label={t.closePanel} onClick={p.onClose}><X size={19} /></button>
      </div>

      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-5">
        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">{copy.hint}</p>

        <div className="mt-3 flex items-center gap-2">
          <input
            type="text"
            value={label}
            maxLength={48}
            disabled={recording}
            placeholder={copy.labelPlaceholder}
            aria-label={copy.labelPlaceholder}
            onChange={(e) => setLabel(e.target.value)}
            className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm bg-[var(--md-sys-color-surface-container)]"
          />
          {recording ? (
            <button type="button" className="md3-interactive min-h-10 shrink-0 rounded-full px-4 text-xs font-semibold flex items-center gap-2 cursor-pointer"
              onClick={finishRecording}>
              <Square size={12} />{copy.stopRecord}
            </button>
          ) : (
            <button type="button" className="md3-interactive min-h-10 shrink-0 rounded-full px-4 text-xs font-semibold flex items-center gap-2 cursor-pointer"
              onClick={startRecording}>
              <Circle size={11} fill="currentColor" className="text-[var(--md-sys-color-error)]" />{copy.record}
            </button>
          )}
        </div>
        {recording && (
          <p className="mt-2 text-xs font-medium text-[var(--md-sys-color-primary)]" role="status">
            ● {copy.recording} · {elapsed.toFixed(1)}s
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2">
          <h3 className="m-0">{copy.title} ({p.clips.length})</h3>
          <button type="button" className="md3-interactive min-h-9 rounded-full px-3 text-xs flex items-center gap-1.5 cursor-pointer"
            disabled={recording} onClick={() => fileRef.current?.click()}>
            <Upload size={14} />{copy.importClip}
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden"
            onChange={(e) => { void handleImportFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {status && <p role="status" className="mt-1 text-xs text-[var(--md-sys-color-primary)]">{status}</p>}

        {p.clips.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--md-sys-color-on-surface-variant)]">{copy.empty}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2 list-none p-0">
            {p.clips.map((clip) => {
              const key = motionClipPlaybackKey(clip.id);
              const active = p.activeMotionKey === key;
              return (
                <li key={clip.id} className="rounded-2xl p-3" style={{ background: 'var(--md-sys-color-surface-container)' }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{clip.label}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-mono-num text-[var(--md-sys-color-on-surface-variant)]">{clip.durationSec.toFixed(1)}s</span>
                      <button type="button" className="md3-interactive size-8 grid place-items-center rounded-full cursor-pointer"
                        aria-label={`${copy.deleteClip}: ${clip.label}`} title={copy.deleteClip}
                        onClick={() => p.onRemoveClip(clip.id)}><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button type="button" aria-pressed={active}
                      className="md3-interactive min-h-9 rounded-full px-3 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      style={active ? { background: 'var(--md-sys-color-primary)', color: 'var(--md-sys-color-on-primary)' } : undefined}
                      onClick={() => (active ? p.onStopMotion() : p.onPlayClip(clip))}>
                      {active ? <Square size={12} /> : <Play size={12} />}{active ? copy.stop : copy.play}
                    </button>
                    <button type="button" aria-pressed={clip.loop} aria-label={copy.loop} title={copy.loop}
                      className="md3-interactive min-h-9 rounded-full px-3 text-xs flex items-center gap-1.5 cursor-pointer"
                      style={clip.loop ? { background: 'var(--md-sys-color-primary-container)' } : undefined}
                      onClick={() => p.onToggleLoop(clip.id)}>
                      <Repeat size={13} />{copy.loop}
                    </button>
                    <button type="button"
                      className="md3-interactive ms-auto min-h-9 rounded-full px-3 text-xs flex items-center gap-1.5 cursor-pointer"
                      onClick={() => handleExport(clip)}>
                      <Download size={13} />{copy.exportClip}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
