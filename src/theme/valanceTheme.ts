import type { Locale } from '../i18n/translations';

export type ValanceThemeMode = 'light' | 'dark';
export type ValanceSurfaceMode = 'monet' | 'simple' | 'oled';
export type ValanceAccentScheme = 'default' | 'swapped';
export type ValancePaletteId = 'valance' | 'crimson' | 'cobalt' | 'forest' | 'violet' | 'rose';

export interface ValanceState {
  theme: ValanceThemeMode;
  palette: ValancePaletteId;
  surface: ValanceSurfaceMode;
  accent: ValanceAccentScheme;
}

export interface ValancePalettePreset {
  id: ValancePaletteId;
  primaryHex: string;
  secondaryHex: string;
  names: Record<Locale, string>;
  light: Record<string, string>;
  dark: Record<string, string>;
}

const STORAGE_KEYS = {
  theme: 'langcore-valance-theme',
  palette: 'langcore-valance-palette',
  surface: 'langcore-valance-surface',
  accent: 'langcore-valance-accent',
} as const;

export const VALANCE_PALETTES: readonly ValancePalettePreset[] = [
  {
    id: 'valance',
    primaryHex: '#FA871E',
    secondaryHex: '#1EB5A8',
    names: {
      'zh-CN': '暖橙青碧',
      'zh-TW': '暖橙青碧',
      en: 'Warm Orange',
      ja: 'オレンジ・ティール',
      ko: '웜 오렌지',
    },
    light: {},
    dark: {},
  },
  {
    id: 'crimson',
    primaryHex: '#E35B69',
    secondaryHex: '#3F7FC2',
    names: {
      'zh-CN': '绯樱靛蓝',
      'zh-TW': '緋櫻靛藍',
      en: 'Crimson Indigo',
      ja: 'クリムゾン・インディゴ',
      ko: '크림슨 인디고',
    },
    light: {
      '--bg-base': '#FDFBFB',
      '--bg-editor': '#FDFBFB',
      '--bg-surface': '#F7F3F3',
      '--bg-activity': '#F0EAEA',
      '--bg-titlebar': '#F5F0F0',
      '--bg-elevated': '#FFFEFE',
      '--bg-chip': '#EFE8E8',
      '--bg-hover': '#E9E0E0',
      '--divider-hairline': '#EAE2E2',
      '--divider-strong': '#D9CECE',
      '--accent-primary': '#E35B69',
      '--accent-primary-hover': '#D14857',
      '--accent-primary-text': '#A82E3D',
      '--accent-primary-soft': '#FCE6E9',
      '--accent-primary-mid': '#F7CDD3',
      '--accent-primary-ink': '#FFFFFF',
      '--accent-secondary': '#3F7FC2',
      '--accent-secondary-hover': '#316EAE',
      '--accent-secondary-text': '#25568B',
      '--accent-secondary-soft': '#E2EEF9',
      '--accent-secondary-mid': '#C4DCF4',
      '--accent-secondary-ink': '#FFFFFF',
    },
    dark: {
      '--bg-base': '#2C2729',
      '--bg-editor': '#2C2729',
      '--bg-surface': '#242022',
      '--bg-activity': '#1D191B',
      '--bg-titlebar': '#211D1F',
      '--bg-elevated': '#352F32',
      '--bg-chip': '#373134',
      '--bg-hover': '#40393C',
      '--divider-hairline': '#3A3235',
      '--divider-strong': '#51474B',
      '--accent-primary': '#F27482',
      '--accent-primary-hover': '#F68B97',
      '--accent-primary-text': '#FF9BA6',
      '--accent-primary-soft': '#442529',
      '--accent-primary-mid': '#5E3036',
      '--accent-primary-ink': '#1F0C0F',
      '--accent-secondary': '#66A3E0',
      '--accent-secondary-hover': '#7EB4E8',
      '--accent-secondary-text': '#8EC0F0',
      '--accent-secondary-soft': '#1F3247',
      '--accent-secondary-mid': '#284260',
      '--accent-secondary-ink': '#0A1726',
    },
  },
  {
    id: 'cobalt',
    primaryHex: '#4282E8',
    secondaryHex: '#CE9356',
    names: {
      'zh-CN': '晴空茶金',
      'zh-TW': '晴空茶金',
      en: 'Sky Cobalt',
      ja: 'コバルト・ゴールド',
      ko: '스카이 코발트',
    },
    light: {
      '--bg-base': '#FAFCFE',
      '--bg-editor': '#FAFCFE',
      '--bg-surface': '#F2F6FA',
      '--bg-activity': '#EBF0F6',
      '--bg-titlebar': '#F0F4F9',
      '--bg-elevated': '#FEFFFF',
      '--bg-chip': '#E8EEF5',
      '--bg-hover': '#DFE7F0',
      '--divider-hairline': '#E1E8F0',
      '--divider-strong': '#CBD6E3',
      '--accent-primary': '#4282E8',
      '--accent-primary-hover': '#2F6FD6',
      '--accent-primary-text': '#2154A8',
      '--accent-primary-soft': '#E2EEFD',
      '--accent-primary-mid': '#C4DCFB',
      '--accent-primary-ink': '#FFFFFF',
      '--accent-secondary': '#CE9356',
      '--accent-secondary-hover': '#BA7F43',
      '--accent-secondary-text': '#8F5E29',
      '--accent-secondary-soft': '#F8EDE1',
      '--accent-secondary-mid': '#F0D9C0',
      '--accent-secondary-ink': '#FFFFFF',
    },
    dark: {
      '--bg-base': '#252B33',
      '--bg-editor': '#252B33',
      '--bg-surface': '#1E242B',
      '--bg-activity': '#181D24',
      '--bg-titlebar': '#1B2027',
      '--bg-elevated': '#2E3640',
      '--bg-chip': '#303843',
      '--bg-hover': '#38414E',
      '--divider-hairline': '#313944',
      '--divider-strong': '#465261',
      '--accent-primary': '#6CA3FA',
      '--accent-primary-hover': '#85B3FC',
      '--accent-primary-text': '#96BFFE',
      '--accent-primary-soft': '#1E314D',
      '--accent-primary-mid': '#284369',
      '--accent-primary-ink': '#0A1629',
      '--accent-secondary': '#E0A86C',
      '--accent-secondary-hover': '#EAB985',
      '--accent-secondary-text': '#F0C493',
      '--accent-secondary-soft': '#3F3021',
      '--accent-secondary-mid': '#55402B',
      '--accent-secondary-ink': '#1F150A',
    },
  },
  {
    id: 'forest',
    primaryHex: '#2F9C76',
    secondaryHex: '#CF8B53',
    names: {
      'zh-CN': '松林暖杏',
      'zh-TW': '松林暖杏',
      en: 'Forest Apricot',
      ja: 'フォレスト・アプリコット',
      ko: '포레스트 애프리콧',
    },
    light: {
      '--bg-base': '#FAFDFB',
      '--bg-editor': '#FAFDFB',
      '--bg-surface': '#F2F7F4',
      '--bg-activity': '#EBF2EE',
      '--bg-titlebar': '#EFF5F1',
      '--bg-elevated': '#FEFFFE',
      '--bg-chip': '#E7F0EB',
      '--bg-hover': '#DEEAE3',
      '--divider-hairline': '#E0EAE4',
      '--divider-strong': '#CAD9D0',
      '--accent-primary': '#2F9C76',
      '--accent-primary-hover': '#248563',
      '--accent-primary-text': '#1A684C',
      '--accent-primary-soft': '#DFF4EC',
      '--accent-primary-mid': '#BFE8D9',
      '--accent-primary-ink': '#FFFFFF',
      '--accent-secondary': '#CF8B53',
      '--accent-secondary-hover': '#B87741',
      '--accent-secondary-text': '#8F5829',
      '--accent-secondary-soft': '#F8ECE1',
      '--accent-secondary-mid': '#F0D7BF',
      '--accent-secondary-ink': '#FFFFFF',
    },
    dark: {
      '--bg-base': '#242E2B',
      '--bg-editor': '#242E2B',
      '--bg-surface': '#1D2623',
      '--bg-activity': '#171F1D',
      '--bg-titlebar': '#1A2220',
      '--bg-elevated': '#2D3935',
      '--bg-chip': '#303C38',
      '--bg-hover': '#374540',
      '--divider-hairline': '#303C38',
      '--divider-strong': '#455751',
      '--accent-primary': '#4CC499',
      '--accent-primary-hover': '#66D1AB',
      '--accent-primary-text': '#7ADBB8',
      '--accent-primary-soft': '#1B392E',
      '--accent-primary-mid': '#244E3F',
      '--accent-primary-ink': '#091F17',
      '--accent-secondary': '#E2A26B',
      '--accent-secondary-hover': '#ECB483',
      '--accent-secondary-text': '#F2C093',
      '--accent-secondary-soft': '#3F2F21',
      '--accent-secondary-mid': '#563E2A',
      '--accent-secondary-ink': '#1F140A',
    },
  },
  {
    id: 'violet',
    primaryHex: '#826AE8',
    secondaryHex: '#3B9AD9',
    names: {
      'zh-CN': '鸢尾海蓝',
      'zh-TW': '鳶尾海藍',
      en: 'Iris Azure',
      ja: 'アイリス・アジュール',
      ko: '아이리스 아주르',
    },
    light: {
      '--bg-base': '#FCFBFE',
      '--bg-editor': '#FCFBFE',
      '--bg-surface': '#F5F3FA',
      '--bg-activity': '#EEEBF6',
      '--bg-titlebar': '#F2EFF8',
      '--bg-elevated': '#FFFEFF',
      '--bg-chip': '#EBE7F4',
      '--bg-hover': '#E3DDF0',
      '--divider-hairline': '#E6E1F0',
      '--divider-strong': '#D3CBE3',
      '--accent-primary': '#826AE8',
      '--accent-primary-hover': '#6E55D9',
      '--accent-primary-text': '#5139B5',
      '--accent-primary-soft': '#ECE8FC',
      '--accent-primary-mid': '#D7CEF9',
      '--accent-primary-ink': '#FFFFFF',
      '--accent-secondary': '#3B9AD9',
      '--accent-secondary-hover': '#2B87C4',
      '--accent-secondary-text': '#1D689B',
      '--accent-secondary-soft': '#E1F1FB',
      '--accent-secondary-mid': '#C2E2F7',
      '--accent-secondary-ink': '#FFFFFF',
    },
    dark: {
      '--bg-base': '#292734',
      '--bg-editor': '#292734',
      '--bg-surface': '#22202B',
      '--bg-activity': '#1B1A24',
      '--bg-titlebar': '#1F1D28',
      '--bg-elevated': '#333040',
      '--bg-chip': '#353243',
      '--bg-hover': '#3E3B4E',
      '--divider-hairline': '#363344',
      '--divider-strong': '#4C4860',
      '--accent-primary': '#A28EF7',
      '--accent-primary-hover': '#B4A4FA',
      '--accent-primary-text': '#C1B3FC',
      '--accent-primary-soft': '#2D264A',
      '--accent-primary-mid': '#3D3466',
      '--accent-primary-ink': '#120C29',
      '--accent-secondary': '#60B5EE',
      '--accent-secondary-hover': '#79C3F2',
      '--accent-secondary-text': '#8CCCF5',
      '--accent-secondary-soft': '#1B3446',
      '--accent-secondary-mid': '#244760',
      '--accent-secondary-ink': '#091A26',
    },
  },
  {
    id: 'rose',
    primaryHex: '#E06388',
    secondaryHex: '#7B72CF',
    names: {
      'zh-CN': '山茶丁香',
      'zh-TW': '山茶丁香',
      en: 'Camellia Lilac',
      ja: 'カメリア・ライラック',
      ko: '카멜리아 라일락',
    },
    light: {
      '--bg-base': '#FDFBFC',
      '--bg-editor': '#FDFBFC',
      '--bg-surface': '#F7F2F4',
      '--bg-activity': '#F1EAED',
      '--bg-titlebar': '#F5EFF2',
      '--bg-elevated': '#FFFEFF',
      '--bg-chip': '#EFE6EA',
      '--bg-hover': '#E9DDE2',
      '--divider-hairline': '#EAE0E4',
      '--divider-strong': '#D9CAD1',
      '--accent-primary': '#E06388',
      '--accent-primary-hover': '#CE4F75',
      '--accent-primary-text': '#A33155',
      '--accent-primary-soft': '#FCE6ED',
      '--accent-primary-mid': '#F7CCD9',
      '--accent-primary-ink': '#FFFFFF',
      '--accent-secondary': '#7B72CF',
      '--accent-secondary-hover': '#675EBE',
      '--accent-secondary-text': '#4D449B',
      '--accent-secondary-soft': '#EBE9F9',
      '--accent-secondary-mid': '#D5D1F3',
      '--accent-secondary-ink': '#FFFFFF',
    },
    dark: {
      '--bg-base': '#2D272B',
      '--bg-editor': '#2D272B',
      '--bg-surface': '#252023',
      '--bg-activity': '#1E191C',
      '--bg-titlebar': '#221D20',
      '--bg-elevated': '#373035',
      '--bg-chip': '#393237',
      '--bg-hover': '#423A40',
      '--divider-hairline': '#3B3338',
      '--divider-strong': '#52474E',
      '--accent-primary': '#F07FA1',
      '--accent-primary-hover': '#F596B2',
      '--accent-primary-text': '#FCA6C0',
      '--accent-primary-soft': '#442430',
      '--accent-primary-mid': '#5E3042',
      '--accent-primary-ink': '#210A12',
      '--accent-secondary': '#9B93E6',
      '--accent-secondary-hover': '#ADA6ED',
      '--accent-secondary-text': '#BBB5F2',
      '--accent-secondary-soft': '#292746',
      '--accent-secondary-mid': '#383561',
      '--accent-secondary-ink': '#110F26',
    },
  },
];

const MANAGED_VARS = [
  '--bg-base',
  '--bg-editor',
  '--bg-surface',
  '--bg-activity',
  '--bg-titlebar',
  '--bg-elevated',
  '--bg-chip',
  '--bg-hover',
  '--divider-hairline',
  '--divider-strong',
  '--accent-primary',
  '--accent-primary-hover',
  '--accent-primary-text',
  '--accent-primary-soft',
  '--accent-primary-mid',
  '--accent-primary-ink',
  '--accent-secondary',
  '--accent-secondary-hover',
  '--accent-secondary-text',
  '--accent-secondary-soft',
  '--accent-secondary-mid',
  '--accent-secondary-ink',
] as const;

export const VALANCE_UI_COPY: Record<
  Locale,
  {
    sectionTitle: string;
    paletteLabel: string;
    surfaceLabel: string;
    swapAccent: string;
    surfaces: Record<ValanceSurfaceMode, string>;
  }
> = {
  'zh-CN': {
    sectionTitle: 'Valance 外观主题',
    paletteLabel: '配色方案',
    surfaceLabel: '背景表面',
    swapAccent: '主副色对调',
    surfaces: { monet: 'Monet 米白/岩灰', simple: 'Simple 极简', oled: 'OLED 纯黑' },
  },
  'zh-TW': {
    sectionTitle: 'Valance 外觀主題',
    paletteLabel: '配色方案',
    surfaceLabel: '背景表面',
    swapAccent: '主副色對調',
    surfaces: { monet: 'Monet 米白/岩灰', simple: 'Simple 極簡', oled: 'OLED 純黑' },
  },
  en: {
    sectionTitle: 'Valance Theme',
    paletteLabel: 'Palette',
    surfaceLabel: 'Surface',
    swapAccent: 'Swap Accents',
    surfaces: { monet: 'Monet', simple: 'Simple', oled: 'OLED' },
  },
  ja: {
    sectionTitle: 'Valance テーマ',
    paletteLabel: 'カラーパレット',
    surfaceLabel: 'サーフェス',
    swapAccent: 'アクセント入替',
    surfaces: { monet: 'Monet', simple: 'Simple', oled: 'OLED' },
  },
  ko: {
    sectionTitle: 'Valance 테마',
    paletteLabel: '색상 팔레트',
    surfaceLabel: '표면 모드',
    swapAccent: '강조색 반전',
    surfaces: { monet: 'Monet', simple: 'Simple', oled: 'OLED' },
  },
};

const VALID_PALETTES = new Set<string>(VALANCE_PALETTES.map((p) => p.id));

export function readInitialValanceState(): ValanceState {
  let theme: ValanceThemeMode = 'light';
  let palette: ValancePaletteId = 'valance';
  let surface: ValanceSurfaceMode = 'monet';
  let accent: ValanceAccentScheme = 'default';
  if (typeof window !== 'undefined') {
    try {
      const savedTheme = window.localStorage.getItem(STORAGE_KEYS.theme);
      if (savedTheme === 'light' || savedTheme === 'dark') {
        theme = savedTheme;
      } else if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        theme = 'dark';
      }
      const savedPalette = window.localStorage.getItem(STORAGE_KEYS.palette);
      if (savedPalette && VALID_PALETTES.has(savedPalette)) {
        palette = savedPalette as ValancePaletteId;
      }
      const savedSurface = window.localStorage.getItem(STORAGE_KEYS.surface);
      if (savedSurface === 'monet' || savedSurface === 'simple' || savedSurface === 'oled') {
        surface = savedSurface;
      }
      const savedAccent = window.localStorage.getItem(STORAGE_KEYS.accent);
      if (savedAccent === 'default' || savedAccent === 'swapped') {
        accent = savedAccent;
      }
    } catch {
      // ignore storage errors
    }
  }
  return { theme, palette, surface, accent };
}

export function persistValanceState(state: ValanceState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    window.localStorage.setItem(STORAGE_KEYS.palette, state.palette);
    window.localStorage.setItem(STORAGE_KEYS.surface, state.surface);
    window.localStorage.setItem(STORAGE_KEYS.accent, state.accent);
  } catch {
    // ignore storage errors
  }
}

function swapAccentMap(vars: Record<string, string>): Record<string, string> {
  const out = { ...vars };
  const suffixes = ['', '-hover', '-text', '-soft', '-mid', '-ink'];
  for (const s of suffixes) {
    const pKey = `--accent-primary${s}`;
    const sKey = `--accent-secondary${s}`;
    if (pKey in vars && sKey in vars) {
      out[pKey] = vars[sKey]!;
      out[sKey] = vars[pKey]!;
    }
  }
  return out;
}

export function applyValanceToDocument(doc: Document, state: ValanceState): string {
  const root = doc.documentElement;
  root.setAttribute('data-theme', state.theme);
  root.setAttribute('data-surface-mode', state.surface);
  root.setAttribute('data-accent', state.accent);
  root.style.colorScheme = state.theme;

  for (const key of MANAGED_VARS) {
    root.style.removeProperty(key);
  }

  const preset = VALANCE_PALETTES.find((p) => p.id === state.palette);
  if (preset && preset.id !== 'valance') {
    const rawVars = state.theme === 'dark' ? preset.dark : preset.light;
    const resolved = state.accent === 'swapped' ? swapAccentMap(rawVars) : rawVars;
    for (const [k, v] of Object.entries(resolved)) {
      root.style.setProperty(k, v);
    }
    if (state.surface === 'simple') {
      root.style.setProperty('--bg-base', state.theme === 'dark' ? '#141414' : '#FFFFFF');
      root.style.setProperty('--bg-editor', state.theme === 'dark' ? '#141414' : '#FFFFFF');
      root.style.setProperty('--bg-titlebar', state.theme === 'dark' ? '#101010' : '#F7F7F7');
    } else if (state.surface === 'oled') {
      root.style.setProperty('--bg-base', state.theme === 'dark' ? '#000000' : '#FFFFFF');
      root.style.setProperty('--bg-editor', state.theme === 'dark' ? '#000000' : '#FFFFFF');
      root.style.setProperty('--bg-titlebar', state.theme === 'dark' ? '#000000' : '#F7F7F7');
    }
  }

  const computedBg =
    typeof window !== 'undefined' && doc === document
      ? getComputedStyle(root).getPropertyValue('--bg-base').trim()
      : '';
  return computedBg || (state.theme === 'dark' ? '#273033' : '#FDFCF9');
}

export function runValanceRipple(updateDom: () => void, event?: { clientX?: number; clientY?: number }): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    updateDom();
    return;
  }
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const startVT = (document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  }).startViewTransition;

  if (prefersReduced || typeof startVT !== 'function') {
    updateDom();
    return;
  }

  const x = typeof event?.clientX === 'number' ? event.clientX : window.innerWidth / 2;
  const y = typeof event?.clientY === 'number' ? event.clientY : window.innerHeight / 2;
  const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const root = document.documentElement;
  root.style.setProperty('--ripple-x', `${x}px`);
  root.style.setProperty('--ripple-y', `${y}px`);
  root.style.setProperty('--ripple-radius', `${Math.ceil(maxR)}px`);
  root.dataset.vtKind = 'ripple';

  try {
    const vt = startVT.call(document, updateDom);
    vt.finished.finally(() => {
      if (root.dataset.vtKind === 'ripple') {
        delete root.dataset.vtKind;
      }
    });
  } catch {
    delete root.dataset.vtKind;
    updateDom();
  }
}
