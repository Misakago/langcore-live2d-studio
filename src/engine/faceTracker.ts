import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FaceTrackingConfig, ParamId, ParamValues, TrackingTelemetry } from '../types/live2d';
import { OneEuroFilter } from './bezierWarp';
import { FaceLandmarkerWorker } from './faceLandmarkerWorker';
import { computeEyeAndGazeParams } from './petFaceCompensation';

interface CalibrationOffsets {
  yaw: number;
  pitch: number;
  roll: number;
  mouthOpen: number;
  gazeX?: number;
  gazeY?: number;
  blinkL?: number;
  blinkR?: number;
}

const FRAME_INTERVAL_MS = 1000 / 30;
const VIDEO_CALLBACK_GRACE_MS = 200;
const VIDEO_STALL_MS = 2500;
const INFERENCE_STALL_MS = 3000;
const FACE_LOSS_GRACE_MS = 120;

type TrackingSample = { params: Partial<ParamValues> | null; telemetry: TrackingTelemetry };
type CameraInterruption = 'camera' | 'inference';

function idleSample(active: boolean, fps = 0): TrackingSample {
  return {
    params: null,
    telemetry: {
      active,
      fps,
      faceDetected: false,
      confidence: 0,
      headYaw: 0,
      headPitch: 0,
      headRoll: 0,
      jawOpen: 0,
      eyeBlinkL: 0,
      eyeBlinkR: 0,
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function matrixToEulerDeg(m: Float32Array | number[]): { yaw: number; pitch: number; roll: number } {
  const r00 = m[0];
  const r10 = m[4];
  const r11 = m[5];
  const r12 = m[6];
  const r20 = m[8];
  const r21 = m[9];
  const r22 = m[10];

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-6;
  let pitch: number;
  let yaw: number;
  let roll: number;

  if (!singular) {
    pitch = Math.atan2(r21, r22);
    yaw = Math.atan2(-r20, sy);
    roll = Math.atan2(r10, r00);
  } else {
    pitch = Math.atan2(-r12, r11);
    yaw = Math.atan2(-r20, sy);
    roll = 0;
  }

  const rad2deg = 180 / Math.PI;
  return { yaw: yaw * rad2deg, pitch: pitch * rad2deg, roll: roll * rad2deg };
}

/**
 * Commercial VBridger-style ARKit 52 Blendshape Tracker powered by MediaPipe + One-Euro Filters.
 */
export class WebcamFaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private worker: FaceLandmarkerWorker | null = null;
  private workerUnavailable = false;
  private inFlight: { job: Promise<FaceLandmarkerResult>; time: number } | null = null;
  private latestResult: { result: FaceLandmarkerResult; time: number } | null = null;
  private preparing: Promise<void> | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private onInterrupted: ((reason: CameraInterruption) => void) | null = null;
  private running = false;
  private sessionSeq = 0;
  private frameCallback: number | null = null;
  private pendingFrame = false;
  private lastVideoCallbackAt = 0;
  private lastVideoTime = -1;
  private lastFrameAt = 0;
  private lastSubmissionMs = 0;
  private lastStepMs = 0;
  private attemptedReattach = false;
  private lastFaceAt = -Infinity;
  private lastSample = idleSample(false);
  private frameCounter = 0;
  private fpsTimestamp = performance.now();
  private currentFps = 0;

  private calibration: CalibrationOffsets = { yaw: 0, pitch: 0, roll: 0, mouthOpen: 0 };
  private lastRawPose: {
    yaw: number;
    pitch: number;
    roll: number;
    mouthOpen: number;
    gazeX: number;
    gazeY: number;
    blinkL: number;
    blinkR: number;
  } = { yaw: 0, pitch: 0, roll: 0, mouthOpen: 0, gazeX: 0, gazeY: 0, blinkL: 0, blinkR: 0 };
  private filters = new Map<ParamId, OneEuroFilter>();
  private smoothed: Partial<ParamValues> = {};
  private latestLandmarks: Array<{ x: number; y: number; z: number }> = [];

  public prepare(): Promise<void> {
    if (this.preparing) return this.preparing;
    if (this.landmarker || this.worker) return Promise.resolve();
    const pending = Promise.resolve().then(async () => {
      if (this.preparing !== pending) return;
      const assetBase = new URL('./mediapipe/', document.baseURI).href;
      if (
        !this.workerUnavailable &&
        typeof Worker === 'function' &&
        typeof OffscreenCanvas === 'function' &&
        typeof VideoFrame === 'function'
      ) {
        try {
          this.worker = new FaceLandmarkerWorker(assetBase);
          await this.worker.ready;
          return;
        } catch {
          if (this.preparing !== pending) return;
          this.worker?.close();
          this.worker = null;
          this.workerUnavailable = true;
        }
      }
      const { createFaceLandmarker } = await import('./faceLandmarker');
      if (this.preparing !== pending) return;
      const landmarker = await createFaceLandmarker(assetBase);
      if (this.preparing === pending) this.landmarker = landmarker;
      else landmarker.close();
    }).finally(() => {
      if (this.preparing === pending) this.preparing = null;
    });
    this.preparing = pending;
    return pending;
  }

  public async start(
    videoEl: HTMLVideoElement,
    unsupportedMessage = 'Camera access is unavailable.',
    onInterrupted?: (reason: CameraInterruption) => void
  ): Promise<void> {
    this.stop();
    const session = this.sessionSeq;
    this.video = videoEl;
    this.onInterrupted = onInterrupted ?? null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(unsupportedMessage);
      }

      const camera = navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
          frameRate: { ideal: 30 },
        },
        audio: false,
      });
      const attachCamera = camera.then(async (stream) => {
        if (session !== this.sessionSeq) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        this.stream = stream;
        this.track = stream.getVideoTracks()[0] ?? null;
        if (this.track?.readyState !== 'live') throw new Error(unsupportedMessage);
        this.track.addEventListener('ended', this.handleTrackEnded);
        await this.attachVideo(this.video ?? videoEl);
      });

      await Promise.all([attachCamera, this.prepare()]);
      if (session !== this.sessionSeq) return;

      this.running = true;
      this.lastFrameAt = performance.now();
      this.fpsTimestamp = this.lastFrameAt;
      this.frameCounter = 0;
      this.currentFps = 0;
      this.lastSample = idleSample(true);
    } catch (err) {
      if (session !== this.sessionSeq) return;
      this.stop();
      throw err;
    }
  }

  public async attachVideo(videoEl: HTMLVideoElement): Promise<void> {
    if (this.video !== videoEl) {
      this.detachVideo();
      this.video = videoEl;
    }

    const stream = this.stream;
    if (!stream || videoEl.srcObject === stream) return;
    this.lastVideoTime = videoEl.currentTime;
    this.lastVideoCallbackAt = this.lastFrameAt = performance.now();
    this.pendingFrame = !this.attemptedReattach;
    videoEl.srcObject = stream;
    videoEl.ownerDocument.addEventListener('visibilitychange', this.resumeVideo);
    this.queueVideoFrame(videoEl);
    try {
      await videoEl.play();
    } catch (err) {
      // Detaching a video during a stop or layout switch can interrupt play().
      if (this.video === videoEl && this.stream === stream) throw err;
    }
  }

  private queueVideoFrame(video: HTMLVideoElement): void {
    if (typeof video.requestVideoFrameCallback !== 'function') return;
    const session = this.sessionSeq;
    this.frameCallback = video.requestVideoFrameCallback(() => {
      if (session !== this.sessionSeq || video !== this.video) return;
      this.pendingFrame = true;
      this.lastVideoCallbackAt = performance.now();
      this.queueVideoFrame(video);
    });
  }

  private readonly resumeVideo = (): void => {
    const video = this.video;
    if (!video || video.ownerDocument.hidden) return;
    this.lastFrameAt = performance.now();
    if (this.inFlight) this.inFlight.time = this.lastFrameAt;
    if (!video.paused || !this.stream) return;
    const session = this.sessionSeq;
    void video.play().catch(() => {
      if (session === this.sessionSeq && video === this.video) this.interrupt('camera');
    });
  };

  private readonly handleTrackEnded = (): void => {
    this.interrupt('camera');
  };

  private interrupt(reason: CameraInterruption): void {
    const notify = this.onInterrupted;
    this.stop();
    if (reason === 'inference') {
      if (this.worker) this.workerUnavailable = true;
      this.worker?.close();
      this.worker = null;
      this.inFlight = null;
      this.landmarker?.close();
      this.landmarker = null;
    }
    notify?.(reason);
  }

  private detachVideo(): void {
    if (!this.video) return;
    if (this.frameCallback !== null) this.video.cancelVideoFrameCallback?.(this.frameCallback);
    this.frameCallback = null;
    this.video.ownerDocument.removeEventListener('visibilitychange', this.resumeVideo);
    this.video.srcObject = null;
    this.video = null;
  }

  public stop(): void {
    this.sessionSeq++;
    this.running = false;
    this.onInterrupted = null;
    this.lastSubmissionMs = 0;
    this.lastStepMs = 0;
    this.latestResult = null;
    this.attemptedReattach = false;
    this.lastFaceAt = -Infinity;
    this.lastSample = idleSample(false);
    this.latestLandmarks = [];
    this.filters.clear();
    this.smoothed = {};
    this.track?.removeEventListener('ended', this.handleTrackEnded);
    this.track = null;
    this.detachVideo();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  public dispose(): void {
    this.stop();
    this.preparing = null;
    this.worker?.close();
    this.worker = null;
    this.inFlight = null;
    this.landmarker?.close();
    this.landmarker = null;
  }

  public calibrateNeutral(): void {
    this.calibration = { ...this.lastRawPose };
  }

  public getLandmarks(): Array<{ x: number; y: number; z: number }> {
    return this.latestLandmarks;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public step(
    config: FaceTrackingConfig,
    options?: { petEyeCompensation?: boolean }
  ): TrackingSample {
    const video = this.video;
    if (!this.running || !video) return this.lastSample;
    const now = performance.now();
    const videoTime = video.currentTime;
    // Hidden video elements and older browsers may never deliver a frame callback.
    const useClock = this.frameCallback === null || now - this.lastVideoCallbackAt > VIDEO_CALLBACK_GRACE_MS;
    const hasFrame =
      video.readyState >= 2 &&
      !video.paused &&
      !this.track?.muted &&
      (this.pendingFrame || (useClock && videoTime !== this.lastVideoTime));

    if (this.track?.readyState !== 'live') {
      this.interrupt('camera');
      return this.lastSample;
    }
    if (this.inFlight && !video.ownerDocument.hidden && now - this.inFlight.time > INFERENCE_STALL_MS) {
      this.interrupt('inference');
      return this.lastSample;
    }

    if (!hasFrame && !video.ownerDocument.hidden && now - this.lastFrameAt > VIDEO_STALL_MS) {
      if (this.attemptedReattach) {
        this.interrupt('camera');
      } else {
        this.attemptedReattach = true;
        const session = this.sessionSeq;
        this.detachVideo();
        void this.attachVideo(video).catch(() => {
          if (session === this.sessionSeq && video === this.video) this.interrupt('camera');
        });
      }
      return this.lastSample;
    }

    const completed = this.latestResult;
    if (completed) {
      this.latestResult = null;
      this.applyResult(completed.result, completed.time, config, options);
    }
    if (!hasFrame) return this.lastSample;

    this.lastFrameAt = now;
    this.lastVideoTime = videoTime;
    this.pendingFrame = false;
    this.attemptedReattach = false;
    // Drop frames that arrive during inference. The next job uses the current frame.
    if (this.inFlight || (useClock && now - this.lastSubmissionMs < FRAME_INTERVAL_MS - 2)) {
      return this.lastSample;
    }
    this.lastSubmissionMs = now;
    if (this.worker) {
      this.submitFrame(video, now, this.worker);
    } else if (this.landmarker) {
      let result: FaceLandmarkerResult;
      try {
        result = this.landmarker.detectForVideo(video, now);
      } catch {
        this.interrupt('inference');
        return this.lastSample;
      }
      this.applyResult(result, now, config, options);
    }
    return this.lastSample;
  }

  private submitFrame(video: HTMLVideoElement, time: number, worker: FaceLandmarkerWorker): void {
    const session = this.sessionSeq;
    const job = worker.detect(video, time);
    this.inFlight = { job, time };
    void job.then((result) => {
      if (session === this.sessionSeq) this.latestResult = { result, time };
    }, () => {
      if (session === this.sessionSeq) this.interrupt('inference');
    }).finally(() => {
      if (this.inFlight?.job === job) this.inFlight = null;
    });
  }

  private applyResult(
    result: FaceLandmarkerResult,
    now: number,
    config: FaceTrackingConfig,
    options?: { petEyeCompensation?: boolean }
  ): void {
    const dt = Math.min(Math.max((now - this.lastStepMs) / 1000, 0.004), 0.1);
    this.lastStepMs = now;
    this.frameCounter++;
    if (now - this.fpsTimestamp >= 1000) {
      this.currentFps = Math.round((this.frameCounter * 1000) / (now - this.fpsTimestamp));
      this.frameCounter = 0;
      this.fpsTimestamp = now;
    }

    const hasFace = result.faceLandmarks?.length > 0;

    if (!hasFace) {
      if (now - this.lastFaceAt < FACE_LOSS_GRACE_MS) return;
      this.latestLandmarks = [];
      if (this.lastSample.telemetry.faceDetected || this.lastSample.telemetry.fps !== this.currentFps) {
        this.lastSample = idleSample(true, this.currentFps);
      }
      return;
    }

    this.lastFaceAt = now;
    this.latestLandmarks = result.faceLandmarks[0];

    const bs: Record<string, number> = {};
    if (result.faceBlendshapes && result.faceBlendshapes[0]) {
      for (const cat of result.faceBlendshapes[0].categories) {
        bs[cat.categoryName] = cat.score;
      }
    }

    let rawYaw = 0;
    let rawPitch = 0;
    let rawRoll = 0;
    if (result.facialTransformationMatrixes && result.facialTransformationMatrixes[0]) {
      const euler = matrixToEulerDeg(result.facialTransformationMatrixes[0].data);
      rawYaw = euler.yaw;
      rawPitch = euler.pitch;
      rawRoll = euler.roll;
    }

    const rawJaw = bs.jawOpen ?? 0;

    const mirrorSign = config.mirror ? -1 : 1;
    const headSens = config.headSensitivity;
    const eyeSens = config.eyeSensitivity;
    const mouthSens = config.mouthSensitivity;

    const yawDeg = clamp((rawYaw - this.calibration.yaw) * 1.18 * headSens * mirrorSign, -30, 30);
    const pitchDeg = clamp(-(rawPitch - this.calibration.pitch) * 1.28 * headSens, -30, 30);
    const rollDeg = clamp((rawRoll - this.calibration.roll) * 1.08 * headSens * mirrorSign, -30, 30);

    // Eyes & Gaze (optional pet-mode downward-gaze anti-squint & centering compensation)
    const blinkL = bs.eyeBlinkLeft ?? 0;
    const blinkR = bs.eyeBlinkRight ?? 0;
    const wideL = bs.eyeWideLeft ?? 0;
    const wideR = bs.eyeWideRight ?? 0;
    const squintL = bs.eyeSquintLeft ?? 0;
    const squintR = bs.eyeSquintRight ?? 0;
    const lookOutL = bs.eyeLookOutLeft ?? 0;
    const lookInL = bs.eyeLookInLeft ?? 0;
    const lookOutR = bs.eyeLookOutRight ?? 0;
    const lookInR = bs.eyeLookInRight ?? 0;
    const lookUp = ((bs.eyeLookUpLeft ?? 0) + (bs.eyeLookUpRight ?? 0)) * 0.5;
    const lookDownL = bs.eyeLookDownLeft ?? 0;
    const lookDownR = bs.eyeLookDownRight ?? 0;
    const lookDown = (lookDownL + lookDownR) * 0.5;

    const eyeGaze = computeEyeAndGazeParams({
      blinkL,
      blinkR,
      wideL,
      wideR,
      lookOutL,
      lookInL,
      lookOutR,
      lookInR,
      lookUp,
      lookDown,
      lookDownL,
      lookDownR,
      eyeSensitivity: eyeSens,
      mirror: config.mirror,
      petMode: Boolean(options?.petEyeCompensation),
      calibrationGazeX: this.calibration.gazeX,
      calibrationGazeY: this.calibration.gazeY,
      calibrationBlinkL: this.calibration.blinkL,
      calibrationBlinkR: this.calibration.blinkR,
    });

    this.lastRawPose = {
      yaw: rawYaw,
      pitch: rawPitch,
      roll: rawRoll,
      mouthOpen: rawJaw,
      gazeX: eyeGaze.rawGazeX,
      gazeY: eyeGaze.rawGazeY,
      blinkL,
      blinkR,
    };

    const mappedEyeLOpen = eyeGaze.eyeLOpen;
    const mappedEyeROpen = eyeGaze.eyeROpen;
    const gazeX = eyeGaze.gazeX;
    const gazeY = eyeGaze.gazeY;

    const smileScoreL = clamp((bs.mouthSmileLeft ?? 0) * 0.72 + squintL * 0.65, 0, 1);
    const smileScoreR = clamp((bs.mouthSmileRight ?? 0) * 0.72 + squintR * 0.65, 0, 1);

    // Eyebrows (Y + Angle + Form)
    const browUpInner = bs.browInnerUp ?? 0;
    const browUpL = bs.browOuterUpLeft ?? 0;
    const browUpR = bs.browOuterUpRight ?? 0;
    const browDownL = bs.browDownLeft ?? 0;
    const browDownR = bs.browDownRight ?? 0;
    const rawBrowLY = clamp((browUpL * 0.72 + browUpInner * 0.52 - browDownL * 1.15) * 1.28, -1, 1);
    const rawBrowRY = clamp((browUpR * 0.72 + browUpInner * 0.52 - browDownR * 1.15) * 1.28, -1, 1);
    const rawBrowLAngle = clamp((browUpInner - browDownL) * 0.95, -1, 1);
    const rawBrowRAngle = clamp((browUpInner - browDownR) * 0.95, -1, 1);
    const rawBrowLForm = clamp((browUpL + browUpInner * 0.5 - browDownL) * 0.85, -1, 1);
    const rawBrowRForm = clamp((browUpR + browUpInner * 0.5 - browDownR) * 0.85, -1, 1);

    // VBridger Extended Mouth & Cheek ARKit Channels
    const mouthOpenY = clamp((rawJaw - this.calibration.mouthOpen * 0.5) * 1.78 * mouthSens, 0, 1);
    const smileAvg = ((bs.mouthSmileLeft ?? 0) + (bs.mouthSmileRight ?? 0)) * 0.5;
    const frownAvg = ((bs.mouthFrownLeft ?? 0) + (bs.mouthFrownRight ?? 0)) * 0.5;
    const pucker = clamp((bs.mouthPucker ?? 0) * 1.45 * mouthSens, 0, 1);
    const funnel = clamp((bs.mouthFunnel ?? 0) * 1.55 * mouthSens, 0, 1);
    const mouthSide = ((bs.mouthRight ?? 0) - (bs.mouthLeft ?? 0)) * 1.5 * mirrorSign;
    const mouthForm = clamp(smileAvg * 1.4 - frownAvg * 1.15 - pucker * 0.55, -1, 1);
    const cheekPuff = clamp((bs.cheekPuff ?? 0) * 1.5, 0, 1);
    const cheek = clamp(0.2 + smileAvg * 0.72 + cheekPuff * 0.35 + (bs.cheekSquintLeft ?? 0) * 0.25, 0, 1);

    const target: Partial<ParamValues> = {
      ParamAngleX: yawDeg,
      ParamAngleY: pitchDeg,
      ParamAngleZ: rollDeg,
      ParamBodyAngleX: clamp(yawDeg * 0.36, -15, 15),
      ParamBodyAngleY: clamp(pitchDeg * 0.22, -10, 10),
      ParamBodyAngleZ: clamp(rollDeg * 0.4, -12, 12),
      ParamEyeLOpen: mappedEyeLOpen,
      ParamEyeROpen: mappedEyeROpen,
      ParamEyeLSmile: config.mirror ? smileScoreR : smileScoreL,
      ParamEyeRSmile: config.mirror ? smileScoreL : smileScoreR,
      ParamEyeBallX: gazeX,
      ParamEyeBallY: gazeY,
      ParamBrowLY: config.mirror ? rawBrowRY : rawBrowLY,
      ParamBrowRY: config.mirror ? rawBrowLY : rawBrowRY,
      ParamBrowLAngle: config.mirror ? rawBrowRAngle : rawBrowLAngle,
      ParamBrowRAngle: config.mirror ? rawBrowLAngle : rawBrowRAngle,
      ParamBrowLForm: config.mirror ? rawBrowRForm : rawBrowLForm,
      ParamBrowRForm: config.mirror ? rawBrowLForm : rawBrowRForm,
      ParamMouthOpenY: mouthOpenY,
      ParamMouthForm: mouthForm,
      ParamMouthFunnel: funnel,
      ParamMouthPucker: pucker,
      ParamMouthX: clamp(mouthSide, -1, 1),
      ParamCheekPuff: cheekPuff,
      ParamCheek: cheek,
    };

    // Per-channel One-Euro Adaptive Low-Pass Filtering
    // Higher config.smoothing -> lower minCutoff (silky steady), lower smoothing -> higher minCutoff (snappy)
    const baseMinCutoff = 0.65 + (1 - config.smoothing) * 3.8;
    const baseBeta = 0.02 + (1 - config.smoothing) * 0.14;

    for (const key of Object.keys(target) as ParamId[]) {
      const val = target[key]!;
      let f = this.filters.get(key);
      const isSnappy = key.includes('Eye') || key.includes('Mouth');
      const minC = isSnappy ? baseMinCutoff * 1.65 : baseMinCutoff;
      const beta = isSnappy ? baseBeta * 1.8 : baseBeta;
      if (!f) {
        f = new OneEuroFilter(minC, beta);
        this.filters.set(key, f);
      } else {
        f.setParams(minC, beta);
      }
      this.smoothed[key] = f.filter(val, dt);
    }

    this.lastSample = {
      params: this.smoothed,
      telemetry: {
        active: true,
        fps: this.currentFps,
        faceDetected: true,
        confidence: 0.97,
        headYaw: yawDeg,
        headPitch: pitchDeg,
        headRoll: rollDeg,
        jawOpen: mouthOpenY,
        eyeBlinkL: blinkL,
        eyeBlinkR: blinkR,
      },
    };
  }
}

export class AudioLipSyncAnalyzer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;
  private smoothVol = 0;
  private sessionSeq = 0;

  public async start(): Promise<void> {
    this.stop();
    const seq = ++this.sessionSeq;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    if (seq !== this.sessionSeq) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    src.connect(this.analyser);
    this.data = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
  }

  public isRunning(): boolean {
    return this.stream !== null && this.analyser !== null;
  }

  public stop(): void {
    this.sessionSeq++;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.analyser = null;
    this.data = null;
    this.smoothVol = 0;
  }

  public getMouthOpen(): number {
    if (!this.analyser || !this.data) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let sum = 0;
    for (let i = 0; i < this.data.length; i++) {
      const n = (this.data[i] - 128) / 128;
      sum += n * n;
    }
    const rms = Math.sqrt(sum / this.data.length);
    const raw = clamp((rms - 0.018) * 6.5, 0, 1);
    this.smoothVol += (raw - this.smoothVol) * 0.38;
    return this.smoothVol;
  }
}
