import { create } from 'zustand';
import { localStg } from '@/utils/storage';

type ThemeScheme = 'light' | 'dark' | 'auto';

/**
 * 按钮点击动效。三选一，存在本地（跟主题一样属于个人偏好，不进平台配置）：
 *  - none      默认：只有 antd 自带的状态变化
 *  - particles 粒子：按钮中心炸一圈小点（默认）
 *  - ripple    波纹：从鼠标落点扩散一圈水波纹
 */
export type ButtonFx = 'none' | 'particles' | 'ripple';

/**
 * 强调色只有两个值，跟随明暗模式：
 *   浅色底 → 墨（近黑）主按钮 = 黑底白字
 *   深色底 → 纸（近白）主按钮 = 白底黑字
 * 「黑白分明」的落地方式：强调不靠换色，靠反白。
 */
export const ACCENT_LIGHT = '#0F0F10';
export const ACCENT_DARK = '#F2F2EF';

export function accentFor(dark: boolean): string {
  return dark ? ACCENT_DARK : ACCENT_LIGHT;
}

interface ThemeState {
  themeScheme: ThemeScheme;
  /** 由明暗模式推导，不再是用户可选的颜色 */
  primaryColor: string;
  darkMode: boolean;
  buttonFx: ButtonFx;

  setButtonFx: (fx: ButtonFx) => void;

  setThemeScheme: (scheme: ThemeScheme) => void;
  toggleThemeScheme: () => void;
  applyDarkMode: (dark: boolean) => void;
}

function getPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function computeDarkMode(scheme: ThemeScheme): boolean {
  if (scheme === 'auto') return getPrefersDark();
  return scheme === 'dark';
}

const savedDark = localStg.get<boolean>('darkMode');
const savedScheme = localStg.get<ThemeScheme>('themeScheme') ?? 'light';
const savedButtonFx = localStg.get<ButtonFx>('buttonFx') ?? 'particles';
const initialScheme: ThemeScheme = savedScheme;
const initialDark = savedDark !== null ? savedDark : computeDarkMode(initialScheme);

/** 把明暗模式落到 DOM：class + 强调色变量（CSS 里所有强调都从 --color-primary 派生）。 */
export function syncAccentToDom(dark: boolean): void {
  const accent = accentFor(dark);
  document.documentElement.style.setProperty('--color-primary', accent);
  // 旧版本存在本地的彩色主色（青绿等），换基调后必须清掉，否则下次它又会被读回来
  localStg.remove('primaryColor');
}

if (initialDark) {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}
syncAccentToDom(initialDark);

export const useThemeStore = create<ThemeState>((set, get) => ({
  themeScheme: initialScheme,
  primaryColor: accentFor(initialDark),
  darkMode: initialDark,
  buttonFx: savedButtonFx,

  setButtonFx: (fx) => {
    localStg.set('buttonFx', fx);
    set({ buttonFx: fx });
  },

  setThemeScheme: (scheme) => {
    const dark = computeDarkMode(scheme);
    get().applyDarkMode(dark);
    localStg.set('themeScheme', scheme);
    set({ themeScheme: scheme });
  },

  toggleThemeScheme: () => {
    const schemes: ThemeScheme[] = ['light', 'dark', 'auto'];
    const current = get().themeScheme;
    const idx = schemes.indexOf(current);
    const next = schemes[(idx + 1) % schemes.length];
    get().setThemeScheme(next);
  },

  applyDarkMode: (dark) => {
    if (dark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    syncAccentToDom(dark);
    localStg.set('darkMode', dark);
    set({ darkMode: dark, primaryColor: accentFor(dark) });
  }
}));

// Listen to system theme changes for auto mode
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  const { themeScheme, applyDarkMode } = useThemeStore.getState();
  if (themeScheme === 'auto') {
    applyDarkMode(getPrefersDark());
  }
});
