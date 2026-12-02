import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * CommandButton —— 全站统一的「搜索入口」组件
 *
 * 移植自 DesignBookmark 的 "Command button"（MIT）。原实现依赖 `motion`（framer-motion），
 * 这里没有引入那个库（为一个按钮加 ~40KB 不划算），改用**显式宽度 + CSS 过渡**等价实现：
 *   · 宽度从实测的收起宽度 → 目标宽度，用 cubic-bezier 模拟弹簧（bounce 控制过冲）
 *   · 内容切换用两层叠在同一容器里做透明度 + 4px 模糊过渡，输入框不重新挂载
 *
 * ── 三种用法（按"这个搜索有多重要"选）───────────────────────────
 *   mode="inline"（默认）          面板/工具栏里的次级搜索：一颗安静的药丸，
 *                                  点击或按快捷键展开；收起时不占地方。
 *   mode="inline" + defaultOpen    面板里的**主**筛选（列表上方那种）：展开常驻，
 *                                  只借用统一的圆角/焦点/键帽语言，不逼用户先点一下。
 *   mode="trigger"                 只是入口：点击/快捷键回调 onActivate()（如打开全局搜索弹窗），
 *                                  自己不展开 —— 药丸负责把快捷键"说"出来。
 *
 * 什么时候**不要**用：表单字段（Form.Item 内）、需要与其它表单项严格对齐的场景 ——
 * 那些继续用 antd 的 Input / Input.Search，别为了统一把表单控件做成胶囊。
 *
 * ── 用法 ─────────────────────────────────────────────────────
 *   <CommandButton onSearch={(q) => setQ(q)}>搜索</CommandButton>
 *   <CommandButton shortcut="mod+k" mode="trigger" onActivate={openPalette}>搜索</CommandButton>
 *   <CommandButton defaultOpen width={240} live onChange={setKeyword} placeholder="按名称过滤" />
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

export interface CommandButtonProps {
  /** 收起态显示的文字 */
  children?: ReactNode;
  /** `+` 连接：`mod`（mac ⌘ / 其它 Ctrl）、`ctrl`、`alt`、`shift`，最后一个键。传 null 不绑快捷键 */
  shortcut?: string | null;
  placeholder?: string;
  /** 受控值（不传则内部自管） */
  value?: string;
  /** 回车提交 */
  onSearch?: (query: string) => void;
  /** 输入变化回调（live 时防抖 200ms） */
  onChange?: (query: string) => void;
  /** 输入即过滤，适合列表实时筛选 */
  live?: boolean;
  /** 展开后的宽度（px 或 CSS 长度，如 '100%'） */
  width?: number | string;
  size?: 'sm' | 'md';
  variant?: 'pill' | 'ghost';
  /** 一进来就是展开态：面板里的主筛选用 */
  defaultOpen?: boolean;
  /** inline=自己展开；trigger=只做入口，回调 onActivate */
  mode?: 'inline' | 'trigger';
  onActivate?: () => void;
  /** 弹性程度 0–100：0 不过冲，100 明显回弹 */
  bounce?: number;
  /** 空值时自动收起（毫秒），演示用 */
  autoClose?: number;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

export default function CommandButton({
  children = '搜索',
  shortcut = 'mod+k',
  placeholder = '搜索…',
  value,
  onSearch,
  onChange,
  live = false,
  width = 260,
  size = 'md',
  variant = 'pill',
  defaultOpen = false,
  mode = 'inline',
  onActivate,
  bounce = 30,
  autoClose,
  className = '',
  style,
  ariaLabel,
}: CommandButtonProps) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [mac, setMac] = useState(false);
  const [open, setOpen] = useState(defaultOpen);
  const [inner, setInner] = useState('');
  const controlled = value !== undefined;
  const query = controlled ? value : inner;
  // 只负责存值（受控时不存）。上报由调用点决定：live 走防抖，非 live 立即回调。
  // 两处都上报会重复触发 onChange（列表会多拉一次接口）。
  const setQuery = useCallback(
    (v: string) => {
      if (!controlled) setInner(v);
    },
    [controlled],
  );
  const [held, setHeld] = useState<{ mods: Modifier[]; key: boolean }>({ mods: [], key: false });
  const [closedWidth, setClosedWidth] = useState<number | undefined>(undefined);

  const { modifiers, key } = useMemo(
    () => (shortcut ? parse(shortcut) : { modifiers: [] as Modifier[], key: '' }),
    [shortcut],
  );
  // 事件监听里要读最新值，但不想每次 open 变化都重挂监听
  const liveRef = useRef({ modifiers, key, open, mode, onActivate });
  liveRef.current = { modifiers, key, open, mode, onActivate };

  // 只有"真人"的操作才抢焦点；脚本触发（自动演示）不抢
  const takeFocus = useRef(false);

  useEffect(() => setMac(isMac()), []);

  // 量一次收起态的宽度：宽度不能从 auto 过渡，必须两端都是具体像素
  useEffect(() => {
    if (open || defaultOpen) return;
    const w = button.current?.offsetWidth;
    if (w) setClosedWidth(w);
  }, [open, children, mac, defaultOpen]);

  const openWith = useCallback((trusted: boolean) => {
    if (liveRef.current.mode === 'trigger') {
      liveRef.current.onActivate?.();
      return;
    }
    takeFocus.current = trusted;
    setOpen(true);
    if (trusted) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
  }, []);

  const close = useCallback(
    (byUser = false) => {
      if (defaultOpen) return; // 常驻展开态不允许收起
      if (!liveRef.current.open) return;
      setOpen(false);
      setQuery('');
      if (byUser) input.current?.blur();
    },
    [defaultOpen],
  );

  // 全局快捷键 + 键帽点亮（常驻展开态不绑全局键，避免抢焦点）
  useEffect(() => {
    if (!shortcut || defaultOpen) return;
    const onDown = (e: KeyboardEvent) => {
      const { modifiers, key, open, mode } = liveRef.current;
      if (open && mode === 'inline') return;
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
      const { modifiers, key } = liveRef.current;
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
  }, [mac, openWith, shortcut, defaultOpen]);

  // 点外面收起
  useEffect(() => {
    if (!open || defaultOpen) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close(e.isTrusted);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, close, defaultOpen]);

  // 空值自动收起（演示用）
  useEffect(() => {
    if (!open || !autoClose || query || defaultOpen) return;
    const t = setTimeout(() => close(false), autoClose);
    return () => clearTimeout(t);
  }, [open, autoClose, query, close, defaultOpen]);

  // live 模式：输入即回调，200ms 防抖（列表筛选不必逐键触发）
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => onChange?.(query), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, live]);

  const labels = mac ? MAC : PC;
  const easing = bounce > 0 ? 'cubic-bezier(.34,1.56,.64,1)' : 'cubic-bezier(.22,1,.36,1)';
  const isOpen = open || defaultOpen;

  return (
    <div
      ref={root}
      className={`zb-cmd zb-cmd--${size} zb-cmd--${variant}${isOpen ? ' is-open' : ''}${
        defaultOpen ? ' is-static' : ''
      } ${className}`}
      style={{
        ...style,
        width: isOpen ? width : closedWidth,
        transitionTimingFunction: easing,
        ['--zb-cmd-ms' as string]: bounce > 60 ? '360ms' : '280ms',
      }}
      aria-keyshortcuts={
        shortcut
          ? `${modifiers.map((m) => (m === 'mod' ? (mac ? 'Meta' : 'Control') : m)).join('+')}+${key.toUpperCase()}`
          : undefined
      }
    >
      {/* 收起态：安静的药丸，右侧挂自己的快捷键（trigger 模式也用它） */}
      <button
        ref={button}
        type="button"
        className="zb-cmd__btn"
        aria-expanded={isOpen}
        aria-label={
          ariaLabel ||
          `${typeof children === 'string' ? children : '搜索'}${
            shortcut ? `，快捷键 ${modifiers.map((m) => labels[m]).join('')}${key.toUpperCase()}` : ''
          }`
        }
        tabIndex={isOpen ? -1 : 0}
        onClick={(e) => openWith(e.isTrusted)}
      >
        <span className="zb-cmd__label">{children}</span>
        {shortcut ? (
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
        ) : null}
      </button>

      {/* 展开态：输入框 + Esc 键帽。trigger 模式不需要它 */}
      {mode === 'inline' ? (
        <div className="zb-cmd__field">
          <svg
            className="zb-cmd__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={input}
            className="zb-cmd__input"
            value={query}
            tabIndex={isOpen ? 0 : -1}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!live) onChange?.(e.target.value);
            }}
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
          />
          {query ? (
            <button
              type="button"
              className="zb-cmd__clear"
              aria-label="清空"
              onClick={() => {
                setQuery('');
                onChange?.(''); // 清空要立刻复位，不跟着 live 的防抖等 200ms
                input.current?.focus({ preventScroll: true });
              }}
            >
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ) : null}
          {defaultOpen ? null : <kbd className="zb-cmd__key">Esc</kbd>}
        </div>
      ) : null}
    </div>
  );
}
