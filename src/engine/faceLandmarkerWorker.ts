import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FaceWorkerReply, FaceWorkerRequest } from './faceLandmarker';

export class FaceLandmarkerWorker {
  private readonly worker = new Worker(new URL('./faceLandmarker.worker.ts', import.meta.url), { type: 'module' });
  private pending: {
    resolve: (value: FaceLandmarkerResult) => void;
    reject: (error: Error) => void;
  } | null = null;
  private rejectReady: ((reason: Error) => void) | null = null;
  private closed = false;
  public readonly ready: Promise<void>;

  constructor(assetBase: string) {
    this.ready = new Promise((resolve, reject) => {
      this.rejectReady = reject;
      this.worker.onmessage = ({ data }: MessageEvent<FaceWorkerReply>) => {
        if (data.type === 'ready') {
          this.rejectReady = null;
          resolve();
        } else if (data.type === 'result') {
          this.pending?.resolve(data.result);
          this.pending = null;
        } else {
          this.close(new Error(data.message));
        }
      };
      this.worker.onerror = (event) => {
        event.preventDefault();
        this.close(new Error(event.message || 'Face tracking worker failed'));
      };
      this.worker.onmessageerror = () => this.close(new Error('Face tracking result could not be read'));
      this.worker.postMessage({ type: 'init', assetBase } satisfies FaceWorkerRequest);
    });
  }

  public detect(video: HTMLVideoElement, timestamp: number): Promise<FaceLandmarkerResult> {
    return new Promise((resolve, reject) => {
      if (this.closed || this.pending) {
        reject(new Error('Face tracking worker cannot accept a frame'));
        return;
      }
      const frame = new VideoFrame(video, { timestamp: Math.round(timestamp * 1000) });
      this.pending = { resolve, reject };
      try {
        this.worker.postMessage({ type: 'frame', frame, timestamp } satisfies FaceWorkerRequest, [frame]);
      } catch (error) {
        this.pending = null;
        frame.close();
        reject(error);
      }
    });
  }

  public close(error = new Error('Face tracking worker closed')): void {
    if (this.closed) return;
    this.closed = true;
    this.worker.terminate();
    this.rejectReady?.(error);
    this.rejectReady = null;
    this.pending?.reject(error);
    this.pending = null;
  }
}
