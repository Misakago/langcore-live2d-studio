import React from 'react';
import { RotateCcw, Sparkles, Wind } from 'lucide-react';
import type { ParamValues, RigCapabilities } from '../types/live2d';
import { useI18n, type Locale } from '../i18n/translations';

export type EarTwitchSide = 'L' | 'R' | 'both';

export interface EarTailCopy {
  panelBoth: string;
  earsSection: string;
  tailSection: string;
  twitchL: string;
  twitchR: string;
  twitchBoth: string;
  earDroop: string;
  earAsym: string;
  earPerk: string;
  earReset: string;
  tailWagOnce: string;
  tailAutoWag: string;
  tailSideLabel: string;
  tailLeft: string;
  tailRight: string;
  tailHigh: string;
  tailLow: string;
  tailTuck: string;
  tailOut: string;
  tailReset: string;
  cmdTwitchL: string;
  cmdTwitchR: string;
  cmdTwitchBoth: string;
  cmdEarDroop: string;
  cmdEarAsym: string;
  cmdEarPerk: string;
  cmdEarReset: string;
  cmdTailWagOnce: string;
  cmdTailAutoWag: string;
  cmdTailLeft: string;
  cmdTailRight: string;
  cmdTailHigh: string;
  cmdTailLow: string;
  cmdTailReset: string;
}

export const EAR_TAIL_COPY: Record<Locale, EarTailCopy> = {
  'zh-CN': {
    panelBoth: '耳朵与尾巴',
    earsSection: '耳朵独立控制',
    tailSection: '尾巴独立控制',
    twitchL: '左耳晃',
    twitchR: '右耳晃',
    twitchBoth: '双耳晃',
    earDroop: '耷拉双耳',
    earAsym: '单耳耷拉',
    earPerk: '警觉竖耳',
    earReset: '回正',
    tailWagOnce: '摇一下',
    tailAutoWag: '持续摇尾',
    tailSideLabel: '尾巴方向',
    tailLeft: '左侧',
    tailRight: '右侧',
    tailHigh: '翘起',
    tailLow: '垂下',
    tailTuck: '收拢',
    tailOut: '展开',
    tailReset: '回正',
    cmdTwitchL: '左耳晃一下',
    cmdTwitchR: '右耳晃一下',
    cmdTwitchBoth: '双耳晃一下',
    cmdEarDroop: '耳朵耷拉下来',
    cmdEarAsym: '单耳耷拉（卖萌）',
    cmdEarPerk: '警觉竖起耳朵',
    cmdEarReset: '耳朵姿态回正',
    cmdTailWagOnce: '尾巴摇一下',
    cmdTailAutoWag: '切换尾巴持续摇摆',
    cmdTailLeft: '尾巴切到左侧',
    cmdTailRight: '尾巴切到右侧',
    cmdTailHigh: '尾巴开心翘起',
    cmdTailLow: '尾巴低垂放松',
    cmdTailReset: '尾巴姿态回正',
  },
  'zh-TW': {
    panelBoth: '耳朵與尾巴',
    earsSection: '耳朵獨立控制',
    tailSection: '尾巴獨立控制',
    twitchL: '左耳晃',
    twitchR: '右耳晃',
    twitchBoth: '雙耳晃',
    earDroop: '耷拉雙耳',
    earAsym: '單耳耷拉',
    earPerk: '警覺豎耳',
    earReset: '回正',
    tailWagOnce: '搖一下',
    tailAutoWag: '持續搖尾',
    tailSideLabel: '尾巴方向',
    tailLeft: '左側',
    tailRight: '右側',
    tailHigh: '翹起',
    tailLow: '垂下',
    tailTuck: '收攏',
    tailOut: '展開',
    tailReset: '回正',
    cmdTwitchL: '左耳晃一下',
    cmdTwitchR: '右耳晃一下',
    cmdTwitchBoth: '雙耳晃一下',
    cmdEarDroop: '耳朵耷拉下來',
    cmdEarAsym: '單耳耷拉',
    cmdEarPerk: '警覺豎起耳朵',
    cmdEarReset: '耳朵姿態回正',
    cmdTailWagOnce: '尾巴搖一下',
    cmdTailAutoWag: '切換尾巴持續搖擺',
    cmdTailLeft: '尾巴切到左側',
    cmdTailRight: '尾巴切到右側',
    cmdTailHigh: '尾巴開心翹起',
    cmdTailLow: '尾巴低垂放鬆',
    cmdTailReset: '尾巴姿態回正',
  },
  en: {
    panelBoth: 'Ears & Tail',
    earsSection: 'Ear Controls',
    tailSection: 'Tail Controls',
    twitchL: 'Twitch L',
    twitchR: 'Twitch R',
    twitchBoth: 'Both',
    earDroop: 'Droop',
    earAsym: 'Tilt One',
    earPerk: 'Perk Up',
    earReset: 'Reset',
    tailWagOnce: 'Wag Once',
    tailAutoWag: 'Auto-Wag',
    tailSideLabel: 'Tail Side',
    tailLeft: 'Left',
    tailRight: 'Right',
    tailHigh: 'Raise',
    tailLow: 'Lower',
    tailTuck: 'Tuck',
    tailOut: 'Sweep Out',
    tailReset: 'Reset',
    cmdTwitchL: 'Twitch Left Ear',
    cmdTwitchR: 'Twitch Right Ear',
    cmdTwitchBoth: 'Twitch Both Ears',
    cmdEarDroop: 'Droop Both Ears',
    cmdEarAsym: 'Droop One Ear (Cute Tilt)',
    cmdEarPerk: 'Perk Up Ears',
    cmdEarReset: 'Reset Ear Pose',
    cmdTailWagOnce: 'Wag Tail Once',
    cmdTailAutoWag: 'Toggle Continuous Tail Wag',
    cmdTailLeft: 'Move Tail to Left Side',
    cmdTailRight: 'Move Tail to Right Side',
    cmdTailHigh: 'Raise Tail High',
    cmdTailLow: 'Lower Tail',
    cmdTailReset: 'Reset Tail Pose',
  },
  ja: {
    panelBoth: '耳・尻尾',
    earsSection: '耳の個別操作',
    tailSection: '尻尾の個別操作',
    twitchL: '左耳ピクッ',
    twitchR: '右耳ピクッ',
    twitchBoth: '両耳ピクッ',
    earDroop: 'たれ耳',
    earAsym: '片耳たれ',
    earPerk: 'ピンと立つ',
    earReset: '戻す',
    tailWagOnce: 'ひと振り',
    tailAutoWag: 'オート振り',
    tailSideLabel: '尻尾の向き',
    tailLeft: '左側',
    tailRight: '右側',
    tailHigh: '上げる',
    tailLow: '下げる',
    tailTuck: '寄せる',
    tailOut: '広げる',
    tailReset: '戻す',
    cmdTwitchL: '左耳をピクッと動かす',
    cmdTwitchR: '右耳をピクッと動かす',
    cmdTwitchBoth: '両耳をピクッと動かす',
    cmdEarDroop: '両耳を垂らす',
    cmdEarAsym: '片耳だけ垂らす',
    cmdEarPerk: '耳をピンと立てる',
    cmdEarReset: '耳のポーズをリセット',
    cmdTailWagOnce: '尻尾をひと振り',
    cmdTailAutoWag: '尻尾オート振りを切替',
    cmdTailLeft: '尻尾を左側へ切替',
    cmdTailRight: '尻尾を右側へ切替',
    cmdTailHigh: '尻尾を上げる',
    cmdTailLow: '尻尾を下げる',
    cmdTailReset: '尻尾のポーズをリセット',
  },
  ko: {
    panelBoth: '귀 & 꼬리',
    earsSection: '귀 개별 제어',
    tailSection: '꼬리 개별 제어',
    twitchL: '왼귀 씰룩',
    twitchR: '오른귀 씰룩',
    twitchBoth: '양귀 씰룩',
    earDroop: '귀 축 처짐',
    earAsym: '한쪽만 처짐',
    earPerk: '귀 쫑긋',
    earReset: '초기화',
    tailWagOnce: '한 번 흔들기',
    tailAutoWag: '계속 흔들기',
    tailSideLabel: '꼬리 방향',
    tailLeft: '왼쪽',
    tailRight: '오른쪽',
    tailHigh: '올리기',
    tailLow: '내리기',
    tailTuck: '안으로',
    tailOut: '바깥으로',
    tailReset: '초기화',
    cmdTwitchL: '왼쪽 귀 씰룩이기',
    cmdTwitchR: '오른쪽 귀 씰룩이기',
    cmdTwitchBoth: '양쪽 귀 씰룩이기',
    cmdEarDroop: '양쪽 귀 축 내리기',
    cmdEarAsym: '한쪽 귀만 내리기',
    cmdEarPerk: '귀 쫑긋 세우기',
    cmdEarReset: '귀 자세 초기화',
    cmdTailWagOnce: '꼬리 한 번 흔들기',
    cmdTailAutoWag: '꼬리 자동 흔들기 전환',
    cmdTailLeft: '꼬리 왼쪽으로 전환',
    cmdTailRight: '꼬리 오른쪽으로 전환',
    cmdTailHigh: '꼬리 높이 올리기',
    cmdTailLow: '꼬리 내리기',
    cmdTailReset: '꼬리 자세 초기화',
  },
};

export interface EarTailControlsProps {
  capabilities: RigCapabilities;
  params: ParamValues;
  onTriggerEarTwitch: (side: EarTwitchSide) => void;
  onTriggerTailWag: () => void;
  onApplyPreset: (patch: Partial<ParamValues>, label: string) => void;
}

const ChipButton: React.FC<{
  label: string;
  active?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}> = ({ label, active = false, icon, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active || undefined}
    className="md3-interactive inline-flex items-center justify-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors"
    style={{
      background: active
        ? 'var(--md-sys-color-primary-container)'
        : 'var(--md-sys-color-surface-container-high)',
      color: active
        ? 'var(--md-sys-color-on-primary-container)'
        : 'var(--md-sys-color-on-surface)',
      border: active
        ? '1px solid var(--md-sys-color-primary)'
        : '1px solid var(--md-sys-color-outline-variant)',
    }}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export const EarTailControls: React.FC<EarTailControlsProps> = React.memo(
  ({ capabilities, params, onTriggerEarTwitch, onTriggerTailWag, onApplyPreset }) => {
    const { locale } = useI18n();
    const copy = EAR_TAIL_COPY[locale];
    const hasEars = capabilities.catEars || capabilities.headFins;
    const hasTail = capabilities.tail;

    if (!hasEars && !hasTail) return null;

    const earDroopActive = params.ParamEarL <= -0.6 && params.ParamEarR <= -0.6;
    const earAsymActive = Math.abs(params.ParamEarL - params.ParamEarR) >= 0.45;
    const earPerkActive = params.ParamEarL >= 0.6 && params.ParamEarR >= 0.6;
    const earModified = Math.abs(params.ParamEarL) > 0.02 || Math.abs(params.ParamEarR) > 0.02;

    const tailNativeSide = capabilities.tailNativeSide ?? 1;
    const effectiveTailSide: -1 | 1 =
      params.ParamTailSide < -0.5 ? -1 : params.ParamTailSide > 0.5 ? 1 : tailNativeSide;
    const tailLeftActive = effectiveTailSide === -1;
    const tailRightActive = effectiveTailSide === 1;
    const tailAutoWagOn = params.ParamTailWag > 0.05;
    const tailHighActive = params.ParamTailHeight >= 0.55;
    const tailLowActive = params.ParamTailHeight <= -0.55;
    const tailTuckActive = params.ParamTailPos <= -0.55;
    const tailOutActive = params.ParamTailPos >= 0.55;
    const tailModified =
      Math.abs(params.ParamTailSide) > 0.02 ||
      Math.abs(params.ParamTailPos) > 0.02 ||
      Math.abs(params.ParamTailHeight) > 0.02 ||
      params.ParamTailWag > 0.02;

    return (
      <div
        className="my-1.5 p-2.5 rounded-none border border-[var(--divider-hairline)] flex flex-col gap-2"
        style={{
          background: 'var(--md-sys-color-surface-container)',
          border: '1px solid var(--md-sys-color-outline-variant)',
        }}
      >
        {hasEars && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                {copy.earsSection}
              </span>
              {earModified && (
                <button
                  type="button"
                  onClick={() => onApplyPreset({ ParamEarL: 0, ParamEarR: 0 }, copy.cmdEarReset)}
                  className="md3-interactive inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium cursor-pointer text-[var(--md-sys-color-on-surface-variant)]"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>{copy.earReset}</span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <ChipButton
                label={copy.twitchL}
                icon={<Sparkles className="w-3 h-3" />}
                onClick={() => onTriggerEarTwitch('L')}
              />
              <ChipButton
                label={copy.twitchR}
                icon={<Sparkles className="w-3 h-3" />}
                onClick={() => onTriggerEarTwitch('R')}
              />
              <ChipButton
                label={copy.twitchBoth}
                onClick={() => onTriggerEarTwitch('both')}
              />
              <ChipButton
                label={copy.earDroop}
                active={earDroopActive}
                onClick={() =>
                  onApplyPreset(
                    earDroopActive ? { ParamEarL: 0, ParamEarR: 0 } : { ParamEarL: -0.88, ParamEarR: -0.88 },
                    earDroopActive ? copy.cmdEarReset : copy.cmdEarDroop
                  )
                }
              />
              <ChipButton
                label={copy.earAsym}
                active={earAsymActive}
                onClick={() =>
                  onApplyPreset(
                    earAsymActive ? { ParamEarL: 0, ParamEarR: 0 } : { ParamEarL: -0.78, ParamEarR: 0.2 },
                    earAsymActive ? copy.cmdEarReset : copy.cmdEarAsym
                  )
                }
              />
              <ChipButton
                label={copy.earPerk}
                active={earPerkActive}
                onClick={() =>
                  onApplyPreset(
                    earPerkActive ? { ParamEarL: 0, ParamEarR: 0 } : { ParamEarL: 0.85, ParamEarR: 0.85 },
                    earPerkActive ? copy.cmdEarReset : copy.cmdEarPerk
                  )
                }
              />
            </div>
          </div>
        )}

        {hasTail && (
          <div
            className="flex flex-col gap-1.5"
            style={
              hasEars
                ? { paddingTop: '8px', borderTop: '1px solid var(--md-sys-color-outline-variant)' }
                : undefined
            }
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--md-sys-color-on-surface-variant)]">
                {copy.tailSection}
              </span>
              {tailModified && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyPreset(
                      { ParamTailSide: 0, ParamTailPos: 0, ParamTailHeight: 0, ParamTailWag: 0 },
                      copy.cmdTailReset
                    )
                  }
                  className="md3-interactive inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium cursor-pointer text-[var(--md-sys-color-on-surface-variant)]"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>{copy.tailReset}</span>
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                {copy.tailSideLabel}
              </span>
              <div
                role="group"
                aria-label={copy.tailSideLabel}
                className="inline-flex p-0.5 rounded-full"
                style={{
                  background: 'var(--md-sys-color-surface-container-high)',
                  border: '1px solid var(--md-sys-color-outline-variant)',
                }}
              >
                <button
                  type="button"
                  aria-pressed={tailLeftActive}
                  onClick={() =>
                    onApplyPreset(
                      { ParamTailSide: tailNativeSide === -1 ? 0 : -1 },
                      copy.cmdTailLeft
                    )
                  }
                  className="md3-interactive h-6 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors"
                  style={{
                    background: tailLeftActive
                      ? 'var(--md-sys-color-primary-container)'
                      : 'transparent',
                    color: tailLeftActive
                      ? 'var(--md-sys-color-on-primary-container)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {copy.tailLeft}
                </button>
                <button
                  type="button"
                  aria-pressed={tailRightActive}
                  onClick={() =>
                    onApplyPreset(
                      { ParamTailSide: tailNativeSide === 1 ? 0 : 1 },
                      copy.cmdTailRight
                    )
                  }
                  className="md3-interactive h-6 px-2.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors"
                  style={{
                    background: tailRightActive
                      ? 'var(--md-sys-color-primary-container)'
                      : 'transparent',
                    color: tailRightActive
                      ? 'var(--md-sys-color-on-primary-container)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {copy.tailRight}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <ChipButton
                label={copy.tailWagOnce}
                icon={<Wind className="w-3 h-3" />}
                onClick={onTriggerTailWag}
              />
              <ChipButton
                label={copy.tailAutoWag}
                active={tailAutoWagOn}
                onClick={() =>
                  onApplyPreset(
                    { ParamTailWag: tailAutoWagOn ? 0 : 0.65 },
                    copy.cmdTailAutoWag
                  )
                }
              />
              <ChipButton
                label={copy.tailHigh}
                active={tailHighActive}
                onClick={() =>
                  onApplyPreset(
                    { ParamTailHeight: tailHighActive ? 0 : 0.85 },
                    tailHighActive ? copy.cmdTailReset : copy.cmdTailHigh
                  )
                }
              />
              <ChipButton
                label={copy.tailLow}
                active={tailLowActive}
                onClick={() =>
                  onApplyPreset(
                    { ParamTailHeight: tailLowActive ? 0 : -0.8 },
                    tailLowActive ? copy.cmdTailReset : copy.cmdTailLow
                  )
                }
              />
              <ChipButton
                label={copy.tailTuck}
                active={tailTuckActive}
                onClick={() =>
                  onApplyPreset(
                    { ParamTailPos: tailTuckActive ? 0 : -0.8 },
                    copy.tailTuck
                  )
                }
              />
              <ChipButton
                label={copy.tailOut}
                active={tailOutActive}
                onClick={() =>
                  onApplyPreset(
                    { ParamTailPos: tailOutActive ? 0 : 0.85 },
                    copy.tailOut
                  )
                }
              />
            </div>
          </div>
        )}
      </div>
    );
  }
);
