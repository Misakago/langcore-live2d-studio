import React from 'react';
import { Shirt } from 'lucide-react';
import { VOWEL_PRESETS, type VowelPreset } from '../types/live2d';
import type {
  CharacterExpressionSpec,
  CharacterPropSpec,
  CharacterTransformSpec,
} from '../characters/types';
import { resolvePropLabel, resolveTransformLabel } from '../characters/registry';
import { listExpressionPresets, formatExpressionLabel } from '../characters/expressions';
import { countWornOutfitAccessories } from '../characters/outfitAccessories';
import { useI18n } from '../i18n/translations';
import { useStudioExtras } from './studioI18nExtras';

export interface ExpressionControlsProps {
  activeExpressionId: string;
  onSelectExpression: (id: string) => void;
  extraExpressions?: readonly CharacterExpressionSpec[];
  transformSpec?: CharacterTransformSpec;
  onTransform?: () => void;
  activeVowelId: VowelPreset['id'] | null;
  onSelectVowel: (vowel: VowelPreset) => void;
  characterProps: readonly CharacterPropSpec[];
  partStates: Record<string, { visible: boolean; opacity: number }>;
  onToggleProp: (propId: string) => void;
  onToggleAllProps: (visible: boolean) => void;
  outfitAccessoryIds: readonly string[];
  onToggleOutfitAccessories: () => void;
}

function optionStyle(active: boolean, accent: 'primary' | 'secondary' | 'tertiary') {
  return {
    background: active ? `var(--md-sys-color-${accent}-container)` : 'var(--md-sys-color-surface-container)',
    color: active ? `var(--md-sys-color-on-${accent}-container)` : 'var(--md-sys-color-on-surface)',
    border: active ? `1px solid var(--md-sys-color-${accent})` : '1px solid var(--md-sys-color-outline-variant)',
  };
}

export const ExpressionControls = React.memo(function ExpressionControls({
  activeExpressionId,
  onSelectExpression,
  extraExpressions,
  transformSpec,
  onTransform,
  activeVowelId,
  onSelectVowel,
  characterProps,
  partStates,
  onToggleProp,
  onToggleAllProps,
  outfitAccessoryIds,
  onToggleOutfitAccessories,
  mobile = false,
}: ExpressionControlsProps & { mobile?: boolean }) {
  const { locale, t } = useI18n();
  const extras = useStudioExtras(locale);
  const presets = listExpressionPresets({ expressions: extraExpressions });
  const wornCount = countWornOutfitAccessories(outfitAccessoryIds, partStates);
  const anyWorn = wornCount > 0;
  const activeCount = characterProps.filter((p) => partStates[p.id]?.visible).length;
  const allOn = activeCount === characterProps.length;
  const separator = mobile ? undefined : { borderColor: 'var(--hig-separator)' };
  const sectionClass = mobile ? 'flex flex-col gap-1.5' : 'pt-2 border-t flex flex-col gap-1.5';

  return (
    <>
      {transformSpec && onTransform && (
        <button
          type="button"
          data-testid={mobile ? 'mobile-character-transform-btn' : 'character-transform-btn'}
          onClick={onTransform}
          className={mobile
            ? 'md3-interactive h-10 px-3 rounded-[12px] text-[12.5px] font-semibold cursor-pointer flex items-center justify-center gap-1.5 truncate'
            : 'md3-interactive h-8 px-3 rounded-[12px] text-[12px] font-semibold cursor-pointer flex items-center justify-center gap-1.5 truncate'
          }
          style={{
            background: 'var(--md-sys-color-primary-container)',
            color: 'var(--md-sys-color-on-primary-container)',
            border: '1px solid var(--md-sys-color-primary)',
          }}
        >
          <span>{transformSpec.icon}</span>
          <span className="truncate">{resolveTransformLabel(transformSpec, locale)}</span>
        </button>
      )}

      {/* Longer names can wrap on narrow mobile sheets. */}
      <div className={mobile
        ? 'grid grid-cols-2 @[17rem]:grid-cols-3 @[29rem]:grid-cols-4 landscape:@[23rem]:grid-cols-4 gap-1.5'
        : 'grid grid-cols-2 gap-1.5'
      }>
        {presets.map((preset) => {
          const active = activeExpressionId === preset.id;
          const label = formatExpressionLabel(preset, locale, t.exprNames);
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              data-expr-id={preset.id}
              aria-label={mobile ? label : undefined}
              data-tooltip={mobile ? label : undefined}
              onClick={() => onSelectExpression(preset.id)}
              className={mobile
                ? 'md3-interactive min-h-10 px-1.5 py-1 rounded-[12px] text-[12px] font-medium cursor-pointer flex items-center justify-center min-w-0'
                : 'md3-interactive h-8 px-2.5 rounded-[11px] text-[12px] font-medium cursor-pointer flex items-center justify-center truncate'
              }
              style={optionStyle(active, 'primary')}
            >
              {mobile ? (
                <span className="min-w-0 text-center text-balance wrap-anywhere leading-tight">{label}</span>
              ) : label}
            </button>
          );
        })}
      </div>

      <div className={sectionClass} style={separator}>
        <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
          {mobile ? t.vowelsAiueo : t.vowels}
        </span>
        <div className={mobile ? 'grid grid-cols-6 gap-1.5' : 'grid grid-cols-6 gap-1'}>
          {VOWEL_PRESETS.map((v) => {
            const active = activeVowelId === v.id;
            return (
              <button
                key={v.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectVowel(v)}
                className={mobile
                  ? 'md3-interactive h-10 rounded-[11px] text-[11.5px] font-semibold flex items-center justify-center cursor-pointer truncate px-0.5'
                  : 'md3-interactive h-8 rounded-[10px] text-[11px] font-semibold flex items-center justify-center cursor-pointer truncate px-0.5'
                }
                style={optionStyle(active, 'secondary')}
              >
                {v.id === 'REST' ? t.vowelRest : v.label}
              </button>
            );
          })}
        </div>
      </div>

      {outfitAccessoryIds.length > 0 && (
        <div
          className={mobile ? 'flex items-center justify-between gap-2' : 'pt-2 border-t flex items-center justify-between gap-1.5'}
          style={separator}
        >
          <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] truncate">
            {extras.outfitAccessoriesTitle} ({wornCount}/{outfitAccessoryIds.length})
          </span>
          <button
            type="button"
            data-testid="outfit-accessories-toggle"
            aria-pressed={!anyWorn}
            onClick={onToggleOutfitAccessories}
            data-tooltip={mobile ? undefined : `${anyWorn ? extras.outfitAccessoriesOff : extras.outfitAccessoriesOn} (A)`}
            className={mobile
              ? 'md3-interactive h-9 px-3.5 rounded-full text-[11.5px] font-semibold cursor-pointer flex items-center gap-1.5 shrink-0'
              : 'md3-interactive h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer flex items-center gap-1 shrink-0'
            }
            style={{
              background: anyWorn
                ? 'var(--md-sys-color-primary-container)'
                : 'var(--md-sys-color-secondary-container)',
              color: anyWorn
                ? 'var(--md-sys-color-on-primary-container)'
                : 'var(--md-sys-color-on-secondary-container)',
            }}
          >
            <Shirt className={mobile ? 'w-3.5 h-3.5' : 'w-3 h-3'} />
            <span>{anyWorn ? extras.outfitAccessoriesOff : extras.outfitAccessoriesOn}</span>
          </button>
        </div>
      )}

      {characterProps.length > 0 && (
        <div className={sectionClass} style={separator}>
          <div className={mobile ? 'flex items-center justify-between gap-2' : 'flex items-center justify-between gap-1'}>
            <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
              {extras.propsTitle}
              {activeCount > 0 ? ` (${activeCount}/${characterProps.length})` : ''}
            </span>
            <button
              type="button"
              onClick={() => onToggleAllProps(!allOn)}
              className={mobile
                ? 'md3-interactive px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer'
                : 'md3-interactive px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer'
              }
              style={{
                background: allOn
                  ? 'var(--md-sys-color-secondary-container)'
                  : 'var(--md-sys-color-primary-container)',
                color: allOn
                  ? 'var(--md-sys-color-on-secondary-container)'
                  : 'var(--md-sys-color-on-primary-container)',
              }}
            >
              {allOn ? extras.propsAllOff : extras.propsAllOn}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {characterProps.map((prop) => {
              const active = !!partStates[prop.id]?.visible;
              const label = resolvePropLabel(prop, locale);
              return (
                <button
                  key={prop.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleProp(prop.id)}
                  data-tooltip={mobile ? undefined : label}
                  className={mobile
                    ? 'md3-interactive h-9 px-2.5 rounded-[11px] text-[11.5px] font-medium cursor-pointer flex items-center gap-1.5 truncate'
                    : 'md3-interactive h-7.5 px-2 rounded-[10px] text-[11px] font-medium cursor-pointer flex items-center gap-1.5 truncate'
                  }
                  style={optionStyle(active, 'tertiary')}
                >
                  <span className={mobile ? 'text-[13px] leading-none shrink-0' : 'text-[12.5px] leading-none shrink-0'} aria-hidden="true">
                    {prop.icon}
                  </span>
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
});
