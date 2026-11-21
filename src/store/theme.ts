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
 * 默认强调色（用户没自选时）跟随明暗模式：
 *   浅色底 → 墨（近黑）主按钮 = 黑底白字
 *   深色底 → 纸（近白）主按钮 = 白底黑字
 * 「黑白分明」是**默认**基调，不是强制：用户仍可在主题设置里挑自己的颜色。
 */
export const ACCENT_LIGHT = '#111111'; // 墨（v3 --zo-text-1 / --zo-inverse）
export const ACCENT_DARK = '#F5F5F5'; // 纸（v3 深色反差按钮）

export function accentFor(dark: boolean): string {
  return dark ? ACCENT_DARK : ACCENT_LIGHT;
}

/** 相对亮度（0..1） */
function luminance(hex: string): number | null {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** 两色对比度（WCAG，1..21） */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return 21;
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** 当前模式的页面底色 */
export function surfaceFor(dark: boolean): string {
  // v3：浅色页面底 #F5F5F5、卡片 #FFFFFF；深色底 #090909、卡片 #111111
  return dark ? '#090909' : '#F5F5F5';
}

export const MIN_UI_CONTRAST = 3;

/**
 * 交互用的强调色。
 * 用户自定义色如果和当前底色太接近（比如深色模式下选了墨黑），
 * 菜单选中态和主按钮就会融进背景 —— 这时退回当前模式的墨/纸，保证可用。
 * 返回 null 表示「被调整过」。
 */
export function uiAccentFor(custom: string | null, dark: boolean): { accent: string; adjusted: boolean } {
  const accent = custom ?? accentFor(dark);
  if (contrastRatio(accent, surfaceFor(dark)) >= MIN_UI_CONTRAST) return { accent, adjusted: false };
  return { accent: accentFor(dark), adjusted: true };
}

/** 底色 → 前景色：亮底给墨字，暗底给白字（主按钮文字、选中态图标都靠它） */
export function onAccentFor(hex: string): string {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return '#FFFFFF';
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.45 ? '#0A0A0A' : '#FFFFFF';
}

interface ThemeState {
  themeScheme: ThemeScheme;
  /** 用户自选强调色；null = 跟随明暗模式的默认墨/纸 */
  customColor: string | null;
  /** 当前生效的强调色（customColor ?? 墨/纸；对比过低时已退回墨/纸） */
  primaryColor: string;
  /** 用户选的色在当前明暗下对比过低、已退回默认 */
  accentAdjusted: boolean;
  /** 强调色上的文字色 */
  onAccent: string;
  darkMode: boolean;
  buttonFx: ButtonFx;

  setButtonFx: (fx: ButtonFx) => void;
  setPrimaryColor: (hex: string) => void;
  resetPrimaryColor: () => void;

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
const savedColor = localStg.get<string>('primaryColor');
const initialScheme: ThemeScheme = savedScheme;
const initialDark = savedDark !== null ? savedDark : computeDarkMode(initialScheme);
const initialCustom = typeof savedColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(savedColor) ? savedColor : null;
const initialUi = uiAccentFor(initialCustom, initialDark);

/**
 * 把主题落到 DOM：class + 强调色变量。
 * CSS 里所有强调都从 --color-primary 派生，--zb-on-accent 负责「压在强调色上的文字」。
 */
export function syncAccentToDom(dark: boolean, custom: string | null): void {
  const accent = uiAccentFor(custom, dark).accent;
  const root = document.documentElement;
  root.style.setProperty('--color-primary', accent);
  root.style.setProperty('--zb-on-accent', onAccentFor(accent));
}

if (initialDark) {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}
syncAccentToDom(initialDark, initialCustom);

export const useThemeStore = create<ThemeState>((set, get) => ({
  themeScheme: initialScheme,
  customColor: initialCustom,
  primaryColor: initialUi.accent,
  accentAdjusted: initialUi.adjusted,
  onAccent: onAccentFor(initialUi.accent),
  darkMode: initialDark,
  buttonFx: savedButtonFx,

  setButtonFx: (fx) => {
    localStg.set('buttonFx', fx);
    set({ buttonFx: fx });
  },

  setPrimaryColor: (hex) => {
    localStg.set('primaryColor', hex);
    syncAccentToDom(get().darkMode, hex);
    const ui = uiAccentFor(hex, get().darkMode);
    set({ customColor: hex, primaryColor: ui.accent, accentAdjusted: ui.adjusted, onAccent: onAccentFor(ui.accent) });
  },

  resetPrimaryColor: () => {
    localStg.remove('primaryColor');
    const accent = accentFor(get().darkMode);
    syncAccentToDom(get().darkMode, null);
    set({ customColor: null, primaryColor: accent, accentAdjusted: false, onAccent: onAccentFor(accent) });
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
    const custom = get().customColor;
    const ui = uiAccentFor(custom, dark);
    syncAccentToDom(dark, custom);
    localStg.set('darkMode', dark);
    set({ darkMode: dark, primaryColor: ui.accent, accentAdjusted: ui.adjusted, onAccent: onAccentFor(ui.accent) });
  }
}));

// Listen to system theme changes for auto mode
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  const { themeScheme, applyDarkMode } = useThemeStore.getState();
  if (themeScheme === 'auto') {
    applyDarkMode(getPrefersDark());
  }
});
