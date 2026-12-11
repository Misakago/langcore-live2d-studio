import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { createFaceLandmarker, type FaceWorkerReply, type FaceWorkerRequest } from './faceLandmarker';

let landmarker: FaceLandmarker | null = null;

self.onmessage = async ({ data }: MessageEvent<FaceWorkerRequest>) => {
  let reply: FaceWorkerReply;
  try {
    if (data.type === 'init') {
      landmarker = await createFaceLandmarker(data.assetBase, true);
      reply = { type: 'ready' };
    } else {
      try {
        if (!landmarker) throw new Error('Face landmarker is not ready');
        reply = { type: 'result', result: landmarker.detectForVideo(data.frame, data.timestamp) };
      } finally {
        data.frame.close();
      }
    }
  } catch (error) {
    reply = { type: 'error', message: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};
