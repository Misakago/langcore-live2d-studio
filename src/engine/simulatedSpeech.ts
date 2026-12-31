import type { ParamValues } from '../types/live2d.ts';

/**
 * Procedural conversational mouth animation for the "Simulate Speaking" toggle.
 * Produces natural multi-syllable cadences with short breathing pauses and vowel shape variation.
 */
export function applySimulatedSpeechParams(working: ParamValues, nowMs: number): void {
  const t = nowMs / 1000;
  // Smooth phrase envelope: ~2.1s speaking phrases separated by ~0.55s natural breath pauses
  const phraseCycle = t % 2.65;
  let phraseGate = 1;
  if (phraseCycle < 0.14) {
    phraseGate = phraseCycle / 0.14;
  } else if (phraseCycle > 2.15) {
    phraseGate = Math.max(0, 1 - (phraseCycle - 2.15) / 0.16);
  }

  // Multi-harmonic syllable wave (~4.2 Hz primary + 2.7 Hz stress modulation)
  const s1 = Math.sin(t * 26.4) * 0.5 + 0.5;
  const s2 = Math.sin(t * 16.9 + 1.1) * 0.5 + 0.5;
  const accent = 0.58 + 0.42 * (Math.sin(t * 7.3 + 0.4) * 0.5 + 0.5);
  const open = Math.min(0.88, Math.pow(s1 * 0.65 + s2 * 0.35, 1.15) * accent * 0.85 * phraseGate);

  // Smooth vowel shift between wide "A/E/I" and rounded "O/U"
  const vowelWave = Math.sin(t * 5.1 + Math.sin(t * 1.9) * 0.8);
  const funnel = Math.max(0, -vowelWave) * 0.52 * phraseGate * Math.min(1, open * 2.2);
  const pucker = Math.max(0, -vowelWave - 0.3) * 0.42 * phraseGate;
  const form = working.ParamMouthForm * (1 - phraseGate * 0.55) + (0.28 + vowelWave * 0.36) * (phraseGate * 0.55);

  working.ParamMouthOpenY = Math.max(working.ParamMouthOpenY, open);
  working.ParamMouthFunnel = Math.max(working.ParamMouthFunnel, funnel);
  working.ParamMouthPucker = Math.max(working.ParamMouthPucker, pucker);
  working.ParamMouthForm = form;
}
