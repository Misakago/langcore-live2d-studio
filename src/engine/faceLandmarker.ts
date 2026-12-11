import { FaceLandmarker, FilesetResolver, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';

export type FaceWorkerRequest =
  | { type: 'init'; assetBase: string }
  | { type: 'frame'; frame: VideoFrame; timestamp: number };

export type FaceWorkerReply =
  | { type: 'ready' }
  | { type: 'result'; result: FaceLandmarkerResult }
  | { type: 'error'; message: string };

export async function createFaceLandmarker(assetBase: string, useModule = false): Promise<FaceLandmarker> {
  const model = fetch(`${assetBase}face_landmarker.task`).then(async (response) => {
    if (!response.ok) throw new Error(`Face model HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  });
  // MediaPipe can initialize WASM while the reader waits for the model download.
  void model.catch(() => {});
  const fileset = await FilesetResolver.forVisionTasks(`${assetBase}wasm`, useModule);
  const create = (delegate: 'GPU' | 'CPU') => {
    const modelAssetBuffer = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(await model);
        controller.close();
      },
    }).getReader();
    return FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer, delegate },
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      runningMode: 'VIDEO',
      numFaces: 1,
    });
  };
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}
