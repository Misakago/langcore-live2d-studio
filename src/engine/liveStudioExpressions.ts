import { createDefaultParams, type ExpressionPreset, type ParamValues } from '../types/live2d.ts';

export type LiveStudioExpressionId =
  | 'default'
  | 'happy'
  | 'wink_l'
  | 'wink_r'
  | 'surprised'
  | 'confused'
  | 'sad'
  | 'shy'
  | 'sleepy';

const BASE_FACIAL: Partial<ParamValues> = {
  ParamEyeLOpen: 1,
  ParamEyeROpen: 1,
  ParamEyeLSmile: 0,
  ParamEyeRSmile: 0,
  ParamEyeStarry: 0,
  ParamBrowLY: 0,
  ParamBrowRY: 0,
  ParamBrowLAngle: 0,
  ParamBrowRAngle: 0,
  ParamBrowLForm: 0,
  ParamBrowRForm: 0,
  ParamMouthOpenY: 0,
  ParamMouthForm: 0.25,
  ParamMouthFunnel: 0,
  ParamMouthPucker: 0,
  ParamMouthX: 0,
  ParamMouthTongueOut: 0,
  ParamMouthPress: 0,
  ParamMouthShrug: 0,
  ParamMouthUpperUp: 0,
  ParamMouthLowerDown: 0,
  ParamNoseSneer: 0,
  ParamCheekPuff: 0,
  ParamCheek: 0.22,
  ParamAngleZ: 0,
};

function makePreset(
  id: LiveStudioExpressionId,
  name: string,
  nameZh: string,
  overrides: Partial<ParamValues>
): ExpressionPreset {
  return {
    id,
    name,
    nameZh,
    accent: '#3462d6',
    description: name,
    params: { ...BASE_FACIAL, ...overrides },
  };
}

/**
 * 9-card visual expression grid matching the Live Studio 3x3 layout:
 * Neutral, Smile, Left Wink (viewer left), Right Wink (viewer right),
 * Surprised, Confused, Sad, Shy, Sleepy.
 */
export const LIVE_STUDIO_EXPRESSIONS: readonly ExpressionPreset[] = [
  makePreset('default', 'Neutral', '自然', {}),
  makePreset('happy', 'Smile', '微笑', {
    ParamEyeLOpen: 0,
    ParamEyeROpen: 0,
    ParamEyeLSmile: 0.92,
    ParamEyeRSmile: 0.92,
    ParamBrowLY: 0.32,
    ParamBrowRY: 0.32,
    ParamBrowLAngle: 0.18,
    ParamBrowRAngle: 0.18,
    ParamBrowLForm: 0.28,
    ParamBrowRForm: 0.28,
    ParamMouthOpenY: 0.42,
    ParamMouthForm: 0.95,
    ParamCheek: 0.72,
  }),
  makePreset('wink_l', 'Left Wink', '左眨眼', {
    // Viewer's left eye = character's right eye (ParamEyeR)
    ParamEyeROpen: 0,
    ParamEyeLOpen: 1.02,
    ParamEyeRSmile: 1,
    ParamEyeLSmile: 0.35,
    ParamEyeStarry: 0.2,
    ParamBrowRY: 0.22,
    ParamBrowLY: 0.42,
    ParamBrowRAngle: 0.3,
    ParamBrowLAngle: 0.14,
    ParamMouthOpenY: 0.35,
    ParamMouthForm: 0.88,
    ParamMouthX: -0.32,
    ParamCheek: 0.65,
    ParamAngleZ: -4.5,
  }),
  makePreset('wink_r', 'Right Wink', '右眨眼', {
    // Viewer's right eye = character's left eye (ParamEyeL)
    ParamEyeLOpen: 0,
    ParamEyeROpen: 1.02,
    ParamEyeLSmile: 1,
    ParamEyeRSmile: 0.35,
    ParamEyeStarry: 0.2,
    ParamBrowLY: 0.22,
    ParamBrowRY: 0.42,
    ParamBrowLAngle: 0.3,
    ParamBrowRAngle: 0.14,
    ParamMouthOpenY: 0.35,
    ParamMouthForm: 0.88,
    ParamMouthX: 0.32,
    ParamCheek: 0.65,
    ParamAngleZ: 4.5,
  }),
  makePreset('surprised', 'Surprised', '驚訝', {
    ParamEyeLOpen: 1.2,
    ParamEyeROpen: 1.2,
    ParamEyeStarry: 0.75,
    ParamBrowLY: 0.88,
    ParamBrowRY: 0.88,
    ParamBrowLAngle: 0.32,
    ParamBrowRAngle: 0.32,
    ParamBrowLForm: 0.6,
    ParamBrowRForm: 0.6,
    ParamMouthOpenY: 0.68,
    ParamMouthForm: -0.22,
    ParamMouthFunnel: 0.85,
    ParamMouthPucker: 0.48,
    ParamCheek: 0.45,
  }),
  makePreset('confused', 'Confused', '困惑', {
    ParamEyeLOpen: 0.88,
    ParamEyeROpen: 0.78,
    ParamBrowLY: 0.38,
    ParamBrowRY: -0.26,
    ParamBrowLAngle: 0.38,
    ParamBrowRAngle: -0.38,
    ParamBrowLForm: 0.22,
    ParamBrowRForm: -0.32,
    ParamMouthOpenY: 0.12,
    ParamMouthForm: -0.45,
    ParamMouthPucker: 0.28,
    ParamMouthX: -0.32,
    ParamAngleZ: 6.5,
    ParamCheek: 0.22,
  }),
  makePreset('sad', 'Sad', '難過', {
    ParamEyeLOpen: 0.76,
    ParamEyeROpen: 0.76,
    ParamBrowLY: 0.18,
    ParamBrowRY: 0.18,
    ParamBrowLAngle: 0.68,
    ParamBrowRAngle: 0.68,
    ParamBrowLForm: -0.42,
    ParamBrowRForm: -0.42,
    ParamMouthOpenY: 0.06,
    ParamMouthForm: -0.68,
    ParamMouthShrug: 0.25,
    ParamCheek: 0.28,
    ParamAngleZ: -3.5,
  }),
  makePreset('shy', 'Shy', '害羞', {
    ParamEyeLOpen: 0.88,
    ParamEyeROpen: 0.88,
    ParamEyeLSmile: 0.42,
    ParamEyeRSmile: 0.42,
    ParamBrowLY: 0.16,
    ParamBrowRY: 0.16,
    ParamBrowLAngle: 0.52,
    ParamBrowRAngle: 0.52,
    ParamBrowLForm: 0.35,
    ParamBrowRForm: 0.35,
    ParamMouthOpenY: 0.14,
    ParamMouthForm: -0.15,
    ParamMouthFunnel: 0.32,
    ParamMouthPucker: 0.72,
    ParamCheekPuff: 0.48,
    ParamCheek: 1,
  }),
  makePreset('sleepy', 'Sleepy', '想睡', {
    ParamEyeLOpen: 0,
    ParamEyeROpen: 0,
    ParamEyeLSmile: 0.08,
    ParamEyeRSmile: 0.08,
    ParamBrowLY: -0.28,
    ParamBrowRY: -0.28,
    ParamBrowLAngle: 0.42,
    ParamBrowRAngle: 0.42,
    ParamBrowLForm: -0.15,
    ParamBrowRForm: -0.15,
    ParamMouthOpenY: 0.2,
    ParamMouthForm: -0.18,
    ParamMouthFunnel: 0.48,
    ParamMouthPucker: 0.3,
    ParamCheek: 0.48,
  }),
];

export function findLiveStudioExpression(id: string): ExpressionPreset | undefined {
  return LIVE_STUDIO_EXPRESSIONS.find((preset) => preset.id === id);
}

export function buildExpressionPreviewParams(preset: ExpressionPreset): ParamValues {
  const base = createDefaultParams();
  Object.assign(base, preset.params);
  return base;
}
