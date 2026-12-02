import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';

/**
 * CommandButton —— 一颗安静的按钮，自带快捷键
 *
 * 移植自 DesignBookmark 的 "Command button"（MIT）。原实现依赖 `motion`（framer-motion），
 * 这里没有引入那个库（为一个按钮加 ~40KB 不划算），改用**显式宽度 + CSS 过渡**：
 *   · 宽度从实测的收起宽度 → 目标宽度，用 cubic-bezier 模拟弹簧（bounce 参数控制过冲）
 *   · 内容切换用两层叠在同一容器里做透明度 + 4px 模糊过渡，不重新挂载输入框
 * 行为保持一致：点它、或在页面任意处按下快捷键，胶囊展开成搜索框；按键时对应的键帽点亮；
 * Esc / 点外部 / 空值失焦都会收回。
 *
 * 用法：
 *   <CommandButton shortcut="mod+k" onSearch={(q) => setQ(q)}>搜索</CommandButton>
 */

type Modifier = 'mod' | 'ctrl' | 'alt' | 'shift';
const MODIFIERS: Modifier[] = ['mod', 'ctrl', 'alt', 'shift'];
const MAC: Record<Modifier, string> = { mod: '⌘', ctrl: '⌃', alt: '⌥', shift: '⇧' };
const PC: Record<Modifier, string> = { mod: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' };

function parse(shortcut: string) {
  const parts = shortcut.toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
  const modifiers = parts.filter((p): p is Modifier => MODIFIERS.includes(p as Modifier));
  const key = parts.find((p) => !MODIFIERS.includes(p as Modifier)) ?? 'k';
  return { modifiers, key };
}

// 按物理键位也认：macOS 的 Option 会改变 event.key（Option+K 打出的是 "˚"）
const isKey = (e: KeyboardEvent, key: string) =>
  e.key.toLowerCase() === key || e.code === `Key${key.toUpperCase()}` || e.code === `Digit${key}`;

function isMac() {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad|ipod/i.test(nav.userAgentData?.platform ?? navigator.platform);
}

function isDown(m: Modifier, e: KeyboardEvent, mac: boolean) {
  if (m === 'mod') return mac ? e.metaKey : e.ctrlKey;
  if (m === 'ctrl') return e.ctrlKey;
  if (m === 'alt') return e.altKey;
  return e.shiftKey;
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

interface Props {
  children?: ReactNode;
  /** 用 `+` 连接：`mod`（mac ⌘ / 其它 Ctrl）、`ctrl`、`alt`、`shift`，最后一个键 */
  shortcut?: string;
  placeholder?: string;
  /** 输入框里按回车时回调 */
  onSearch?: (query: string) => void;
  /** 展开后的宽度（px） */
  width?: number;
  /** 弹性程度 0–100：0 不过冲，100 明显回弹 */
  bounce?: number;
  /** 空值时自动收起（毫秒），用于演示 */
  autoClose?: number;
  className?: string;
  style?: CSSProperties;
}

export default function CommandButton({
  children = '搜索',
  shortcut = 'mod+k',
  placeholder = '搜索…',
  onSearch,
  width = 260,
  bounce = 30,
  autoClose,
  className = '',
  style,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [mac, setMac] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [held, setHeld] = useState<{ mods: Modifier[]; key: boolean }>({ mods: [], key: false });
  const [closedWidth, setClosedWidth] = useState<number | undefined>(undefined);

  const { modifiers, key } = parse(shortcut);
  // 事件监听里要读最新值，但不想每次 open 变化都重挂监听
  const live = useRef({ modifiers, key, open });
  live.current = { modifiers, key, open };

  // 只有"真人"的操作才抢焦点；脚本触发（比如自动演示）不抢
  const takeFocus = useRef(false);

  useEffect(() => setMac(isMac()), []);

  // 量一次收起态的宽度：宽度不能从 auto 过渡，必须两端都是具体像素
  useEffect(() => {
    if (open) return;
    const w = button.current?.offsetWidth;
    if (w) setClosedWidth(w);
  }, [open, children, mac]);

  const openWith = useCallback((trusted: boolean) => {
    takeFocus.current = trusted;
    setOpen(true);
    // 展开后把焦点交给输入框（只有真人操作才抢焦点）。字段常挂载，所以无需等动画结束。
    if (trusted) {
      requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    }
  }, []);

  const close = useCallback((byUser = false) => {
    if (!live.current.open) return;
    setOpen(false);
    setQuery('');
    if (byUser) input.current?.blur();
  }, []);

  // 全局快捷键 + 键帽点亮
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const { modifiers, key, open } = live.current;
      if (open) return;
      // 在输入框里打字时不抢；除非快捷键带非 shift 修饰键（那是明确意图）
      if (!modifiers.some((m) => m !== 'shift') && typing(e.target)) return;

      const mods = modifiers.filter((m) => isDown(m, e, mac));
      const keyDown = isKey(e, key);
      setHeld((cur) => (cur.key === keyDown && cur.mods.join() === mods.join() ? cur : { mods, key: keyDown }));

      if (!e.repeat && modifiers.every((m) => isDown(m, e, mac)) && keyDown) {
        e.preventDefault();
        openWith(e.isTrusted);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const { modifiers, key } = live.current;
      const mods = modifiers.filter((m) => isDown(m, e, mac));
      setHeld((cur) => (cur.key === false && cur.mods.join() === mods.join() ? cur : { mods, key: false }));
    };
    const release = () => setHeld({ mods: [], key: false });

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', release);
    };
  }, [mac, openWith]);

  // 点外面收起
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(e.isTrusted);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, close]);

  // 空值自动收起（演示用）
  useEffect(() => {
    if (!open || !autoClose || query) return;
    const t = setTimeout(() => close(false), autoClose);
    return () => clearTimeout(t);
  }, [open, autoClose, query, close]);

  const labels = mac ? MAC : PC;
  const easing = bounce > 0 ? 'cubic-bezier(.34,1.56,.64,1)' : 'cubic-bezier(.22,1,.36,1)';

  return (
    <div
      ref={root}
      className={`zb-cmd${open ? ' is-open' : ''} ${className}`}
      style={{
        ...style,
        width: open ? width : closedWidth,
        transitionTimingFunction: easing,
        ['--zb-cmd-ms' as string]: bounce > 60 ? '360ms' : '280ms',
      }}
      aria-keyshortcuts={`${modifiers.map((m) => (m === 'mod' ? (mac ? 'Meta' : 'Control') : m)).join('+')}+${key.toUpperCase()}`}
    >
      {/* 收起态：一个安静的药丸，右侧挂着自己的快捷键 */}
      <button
        ref={button}
        type="button"
        className="zb-cmd__btn"
        aria-expanded={open}
        aria-label={`${typeof children === 'string' ? children : '搜索'}，快捷键 ${modifiers.map((m) => labels[m]).join('')}${key.toUpperCase()}`}
        tabIndex={open ? -1 : 0}
        onClick={(e) => openWith(e.isTrusted)}
      >
        <span className="zb-cmd__label">{children}</span>
        <span className="zb-cmd__keys" aria-hidden="true">
          {modifiers.map((m) => (
            <kbd key={m} className="zb-cmd__key" data-on={held.mods.includes(m) || undefined}>
              {labels[m]}
            </kbd>
          ))}
          <kbd className="zb-cmd__key" data-on={held.key || undefined}>
            {key.length === 1 ? key.toUpperCase() : key}
          </kbd>
        </span>
      </button>

      {/* 展开态：输入框 + Esc 键帽 */}
      <div className="zb-cmd__field" aria-hidden={!open}>
        <svg className="zb-cmd__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={input}
          className="zb-cmd__input"
          value={query}
          tabIndex={open ? 0 : -1}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation(); // 不要把 Esc 冒泡给弹窗（会连带关掉 Modal）
              close(true);
            }
            if (e.key === 'Enter' && query.trim()) onSearch?.(query.trim());
          }}
          onBlur={() => !query && close(false)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoFocus={false}
        />
        <kbd className="zb-cmd__key zb-cmd__key--esc">Esc</kbd>
      </div>
    </div>
  );
}
