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
/** 界面动效偏好：auto 跟随系统（Windows「最佳性能」会让浏览器报 reduce），on/off 强制 */
export type MotionPref = 'auto' | 'on' | 'off';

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
  const surface = surfaceFor(dark);
  if (contrastRatio(accent, surface) >= MIN_UI_CONTRAST) return { accent, adjusted: false };

  // 对比不足时保留用户的色相，只沿明度往安全方向推，而不是直接退回墨/白。
  // 退回墨/白的结果是「点了没反应」——用户以为坏了，其实是静默降级。
  const dir = dark ? '#FFFFFF' : '#000000';
  for (let p = 6; p <= 70; p += 4) {
    const candidate = mixHex(accent, dir, p / 100);
    if (contrastRatio(candidate, surface) >= MIN_UI_CONTRAST) return { accent: candidate, adjusted: true };
  }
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

/** 两个 #RRGGBB 按通道线性插值（ratio 0→a，1→b） */
function mixHex(a: string, b: string, ratio: number): string {
  const parse = (hex: string) => {
    const h = hex.replace('#', '').trim();
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  };
  const [ar, ag, ab] = parse(a);
  const [br, bg, bb] = parse(b);
  const ch = (x: number, y: number) => Math.round(x + (y - x) * ratio);
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(ch(ar, br))}${toHex(ch(ag, bg))}${toHex(ch(ab, bb))}`;
}

/**
 * 把跳色往黑/白方向推，直到和底色达到 min 对比度（只调明暗，保留色相）。
 * 浅底往黑压、深底往白提 —— 否则浅色跳色放在白卡片/白主按钮上会「消失」。
 */
export function ensureContrast(hex: string, bg: string, min = MIN_UI_CONTRAST): string {
  let c = hex;
  const towardBlack = (luminance(bg) ?? 1) > 0.5;
  const target = towardBlack ? '#000000' : '#FFFFFF';
  for (let i = 0; i < 20 && contrastRatio(c, bg) < min; i += 1) {
    c = mixHex(c, target, 0.14);
  }
  return c;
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
  /** 按钮图标跳色；null = 关闭（图标跟随按钮文字色，维持黑白基调） */
  iconAccent: string | null;
  darkMode: boolean;
  buttonFx: ButtonFx;
  /** 界面动效：auto = 跟随系统 prefers-reduced-motion；on/off = 强制 */
  uiMotion: MotionPref;

  setButtonFx: (fx: ButtonFx) => void;
  setUiMotion: (mode: MotionPref) => void;
  setPrimaryColor: (hex: string) => void;
  resetPrimaryColor: () => void;
  setIconAccent: (hex: string) => void;
  resetIconAccent: () => void;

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
const savedUiMotion = localStg.get<MotionPref>('uiMotion') ?? 'auto';
const savedColor = localStg.get<string>('primaryColor');
const savedIconAccent = localStg.get<string>('iconAccent');
const initialScheme: ThemeScheme = savedScheme;
const initialDark = savedDark !== null ? savedDark : computeDarkMode(initialScheme);
const initialCustom = typeof savedColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(savedColor) ? savedColor : null;
const initialIconAccent =
  typeof savedIconAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(savedIconAccent) ? savedIconAccent : null;
const initialUi = uiAccentFor(initialCustom, initialDark);

/**
 * 把主题落到 DOM：class + 强调色变量 + 按钮图标跳色。
 * CSS 里所有强调都从 --color-primary 派生，--zb-on-accent 负责「压在强调色上的文字」。
 * --zb-icon-jump 给普通按钮图标，--zb-icon-jump-primary 给主按钮图标（底色不同，对比度分别校正）。
 */
export function syncAccentToDom(dark: boolean, custom: string | null, iconAccent: string | null = null): void {
  const accent = uiAccentFor(custom, dark).accent;
  const root = document.documentElement;
  root.style.setProperty('--color-primary', accent);
  root.style.setProperty('--zb-on-accent', onAccentFor(accent));
  if (iconAccent) {
    root.style.setProperty('--zb-icon-jump', ensureContrast(iconAccent, surfaceFor(dark)));
    root.style.setProperty('--zb-icon-jump-primary', ensureContrast(iconAccent, accent));
  } else {
    root.style.removeProperty('--zb-icon-jump');
    root.style.removeProperty('--zb-icon-jump-primary');
  }
}

if (initialDark) {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}
syncAccentToDom(initialDark, initialCustom, initialIconAccent);

export const useThemeStore = create<ThemeState>((set, get) => ({
  themeScheme: initialScheme,
  customColor: initialCustom,
  primaryColor: initialUi.accent,
  accentAdjusted: initialUi.adjusted,
  onAccent: onAccentFor(initialUi.accent),
  iconAccent: initialIconAccent,
  darkMode: initialDark,
  buttonFx: savedButtonFx,
  uiMotion: savedUiMotion,

  setButtonFx: (fx) => {
    localStg.set('buttonFx', fx);
    set({ buttonFx: fx });
  },

  setUiMotion: (mode) => {
    localStg.set('uiMotion', mode);
    set({ uiMotion: mode });
  },

  setPrimaryColor: (hex) => {
    localStg.set('primaryColor', hex);
    syncAccentToDom(get().darkMode, hex, get().iconAccent);
    const ui = uiAccentFor(hex, get().darkMode);
    set({ customColor: hex, primaryColor: ui.accent, accentAdjusted: ui.adjusted, onAccent: onAccentFor(ui.accent) });
  },

  resetPrimaryColor: () => {
    localStg.remove('primaryColor');
    const accent = accentFor(get().darkMode);
    syncAccentToDom(get().darkMode, null, get().iconAccent);
    set({ customColor: null, primaryColor: accent, accentAdjusted: false, onAccent: onAccentFor(accent) });
  },

  setIconAccent: (hex) => {
    localStg.set('iconAccent', hex);
    syncAccentToDom(get().darkMode, get().customColor, hex);
    set({ iconAccent: hex });
  },

  resetIconAccent: () => {
    localStg.remove('iconAccent');
    syncAccentToDom(get().darkMode, get().customColor, null);
    set({ iconAccent: null });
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
    syncAccentToDom(dark, custom, get().iconAccent);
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
