import * as React from 'react';
import { Button } from 'antd';
import type { ButtonProps } from 'antd';
import { useThemeStore } from '@/store/theme';

/**
 * 点击散点效果（移植自 shadcn 的 particle-button 示例）。
 *
 * 和原示例的三处差别，都是为了让它在**这个**工程里成立：
 *  1) 不用 framer-motion：同样的 6 颗粒子用 Web Animations API 就能做，
 *     一次点击创建 6 个 DOM 节点、600ms 后自动回收；为它引一个 ~40KB 的动画库不值。
 *  2) 不引 shadcn 的 Button：本项目所有按钮都是 antd Button（type/danger/loading/
 *     icon/block 这些语义都在它身上）。再造一个 <Button> 会出现两套按钮系统，
 *     颜色、禁用态、加载态、权限渲染全都要各写一遍。
 *  3) 不做成「每个按钮都改成 ParticleButton」：那要改 100+ 处调用点，
 *     而且表格里的 link 按钮、分页按钮、small 按钮跟着抖会很吵。
 *     改成**全局监听**一次点击（installGlobalParticleFx），全站按钮自动生效，
 *     不想要的地方加 `data-no-fx` 即可，改一处生效全站。
 *
 * 三档动效（主题抽屉里可选，存 localStorage，跟主题一样属于个人偏好）：
 *   none 默认 / particles 粒子 / ripple 波纹。
 * 无障碍：尊重 `prefers-reduced-motion: reduce`，系统开了「减少动态效果」就都不播。
 * 颜色：每次爆炸随机取色相（饱和度/亮度固定在窄区间，避免出现看不见的颜色）。
 * 不提供开关——用户要求常开，少一个配置项就少一处「为什么这按钮不动」的排查。
 */

const DOTS = 6;
const DURATION = 700;
const STAGGER = 80;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function isDark(): boolean {
  return document.documentElement.classList.contains('dark');
}

/**
 * 每次爆炸随机取色。
 *
 * 随机的是**色相**，饱和度和亮度固定在一个窄区间：
 * 纯随机 HSL 会生出近黑、近白、荧光灰这类在背景上看不见的颜色，
 * 看起来像 bug 而不是效果。浅色主题压暗一点（L 52–60%），
 * 深色主题提亮一点（L 62–72%），保证两套主题都看得清。
 */
function randomDotColor(): string {
  const hue = Math.floor(Math.random() * 360);
  const sat = 72 + Math.floor(Math.random() * 20); // 72–92%
  const light = isDark()
    ? 62 + Math.floor(Math.random() * 10) // 62–72%
    : 52 + Math.floor(Math.random() * 8); // 52–60%
  return `hsl(${hue} ${sat}% ${light}%)`;
}

/**
 * 在按钮中心炸一圈粒子。
 *
 * 位置在一次事件里只算一次（原示例在 render 里读 getBoundingClientRect，
 * 滚动后位置会错，且每次重渲染都重算）。
 */
export function burstFrom(btn: HTMLElement) {
  if (prefersReducedMotion()) return;
  const rect = btn.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return; // 不可见（display:none）就别炸
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < DOTS; i += 1) {
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    dot.className = 'zb-burst-dot';
    dot.style.cssText = [
      'position:fixed',
      `left:${cx}px`,
      `top:${cy}px`,
      'width:5px',
      'height:5px',
      'border-radius:9999px',
      `background:${randomDotColor()}`,
      'pointer-events:none',
      'z-index:2147483000',
      'will-change:transform,opacity',
    ].join(';');
    document.body.appendChild(dot);

    // 左右交替 + 向上飞，跟原示例的轨迹一致
    const dx = (i % 2 ? 1 : -1) * (20 + Math.random() * 50);
    const dy = -(20 + Math.random() * 50);

    const anim = dot.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5}px)) scale(1)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0)`, opacity: 0 },
      ],
      { duration: DURATION, delay: i * STAGGER, easing: 'ease-out', fill: 'forwards' },
    );
    anim.onfinish = () => dot.remove();
  }
}

/**
 * 从鼠标落点扩散的水波纹（Material 风格）。
 *
 * 关键差别：波纹要**被按钮裁掉**才对味。第一版把圆画在 body 上（fixed 定位），
 * 结果小按钮上只看到一圈很淡的光晕，几乎看不出来——所以改成往按钮里插一个
 * 绝对定位的圆，临时给按钮加 overflow:hidden，动画结束再把样式还原。
 *
 * 层级（踩过坑）：一开始给圆写 z-index:-1，想让它压在文字下面——结果负 z-index 的
 * 子元素会跑到**父元素背景**后面，按钮上什么都看不见。正确做法是：
 * 圆用 z-index:0 正常叠在背景上，同时把按钮已有的子节点临时提到 z-index:1，
 * 动画结束后全部还原。这样圆在背景之上、文字之下。
 */
export function rippleFrom(btn: HTMLElement, ev?: MouseEvent) {
  if (prefersReducedMotion()) return;
  const rect = btn.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const x = ev ? ev.clientX : rect.left + rect.width / 2;
  const y = ev ? ev.clientY : rect.top + rect.height / 2;
  // 半径盖到最远的角：波纹最终要铺满整个按钮（Material 的行为）。
  // 单靠「填充圆」铺满时看着只是闪一下颜色，所以再加一圈更亮的**波前圆环**：
  // 圆环走在前面，铺满的瞬间同时消失，这样即使填满也看得出是「波纹扩散过来」。
  const r = Math.hypot(
    Math.max(x - rect.left, rect.right - x),
    Math.max(y - rect.top, rect.bottom - y),
  );

  const isPrimary = btn.classList.contains('ant-btn-primary') || btn.classList.contains('ant-btn-color-primary');
  // 主色按钮用白色波纹，浅色/描边按钮用主色波纹——两边都要比底色明显
  const rgb = isPrimary ? '255, 255, 255' : accentRgb();

  // 记录按钮原始样式，动画结束后还原（overflow/z-index 只是临时借用）
  const prev = {
    position: btn.style.position,
    overflow: btn.style.overflow,
    zIndex: btn.style.zIndex,
  };
  if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
  btn.style.overflow = 'hidden';
  btn.style.zIndex = '0';

  // 把已有子节点临时提到上层，保证文字/图标压在波纹之上
  const lifted: { el: HTMLElement; position: string; zIndex: string }[] = [];
  Array.from(btn.children).forEach((child) => {
    if (!(child instanceof HTMLElement)) return;
    lifted.push({ el: child, position: child.style.position, zIndex: child.style.zIndex });
    if (getComputedStyle(child).position === 'static') child.style.position = 'relative';
    child.style.zIndex = '1';
  });

  const makeLayer = (className: string, background: string, border: string) => {
    const el = document.createElement('span');
    el.setAttribute('aria-hidden', 'true');
    el.className = className;
    el.style.cssText = [
      'position:absolute',
      `left:${x - rect.left - r}px`,
      `top:${y - rect.top - r}px`,
      `width:${r * 2}px`,
      `height:${r * 2}px`,
      'border-radius:50%',
      'pointer-events:none',
      'z-index:0',
      background ? `background:${background}` : '',
      border ? `border:${border}` : '',
      'transform:scale(0)',
      'box-sizing:border-box',
    ].filter(Boolean).join(';');
    btn.appendChild(el);
    return el;
  };

  const fill = makeLayer('zb-ripple zb-ripple__fill', `rgba(${rgb},${isPrimary ? 0.34 : 0.26})`, '');
  const ring = makeLayer('zb-ripple zb-ripple__ring', '', `2px solid rgba(${rgb},${isPrimary ? 0.75 : 0.6})`);

  const easing = 'cubic-bezier(0.3, 0.55, 0.35, 1)';
  const fillAnim = fill.animate(
    [
      { transform: 'scale(0)', opacity: 1 },
      { transform: 'scale(1)', opacity: 0.85, offset: 0.8 },
      { transform: 'scale(1)', opacity: 0 },
    ],
    { duration: 600, easing, fill: 'forwards' },
  );
  const ringAnim = ring.animate(
    [
      { transform: 'scale(0)', opacity: 1 },
      { transform: 'scale(1)', opacity: 0.9 },
      { transform: 'scale(1)', opacity: 0 },
    ],
    { duration: 560, easing, fill: 'forwards' },
  );

  const waves = [fill, ring];
  // 还原按钮样式。抽成函数是因为要挂两个出口：
  // onfinish 正常结束，以及兜底定时器（后台标签页会冻结动画，onfinish 可能永远不触发，
  // 那样按钮会一直带着 overflow:hidden，把下拉箭头之类的子元素裁掉）
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    waves.forEach((el) => el.remove());
    lifted.forEach(({ el, position, zIndex }) => {
      el.style.position = position;
      el.style.zIndex = zIndex;
    });
    btn.style.position = prev.position;
    btn.style.overflow = prev.overflow;
    btn.style.zIndex = prev.zIndex;
  };

  fillAnim.onfinish = restore;
  window.setTimeout(restore, 1200);
  ringAnim.onfinish = () => {
    // 圆环先结束，只清它自己，填充继续收尾
    ring.remove();
  };
}

/** 取主题主色的 rgb 三元组，供 rgba() 拼透明度 */
function accentRgb(): string {
  const hex = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#0A0A0A';
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '20, 184, 166';
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** 按钮被点下去时轻微缩一下，和粒子一起构成「按到了」的反馈 */
export function pressFrom(btn: HTMLElement) {
  if (prefersReducedMotion()) return;
  btn.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(0.95)' }, { transform: 'scale(1)' }],
    { duration: 160, easing: 'ease-out' },
  );
}

/** 哪些按钮不参与：小号/文字/链接按钮、禁用、分页、显式排除 */
function shouldAnimate(btn: HTMLElement): boolean {
  if (btn.hasAttribute('data-no-fx')) return false;
  if (btn.hasAttribute('disabled') || btn.classList.contains('ant-btn-disabled')) return false;
  if (btn.classList.contains('ant-btn-link')) return false;
  if (btn.classList.contains('ant-btn-text')) return false;
  if (btn.classList.contains('ant-btn-sm')) return false;
  if (btn.closest('.ant-pagination')) return false;
  if (btn.closest('.ant-table-row')) return false; // 表格行内的操作按钮，抖起来太吵
  return true;
}

/**
 * 全站安装：一次监听，所有 antd 按钮生效。
 *
 * 返回卸载函数，便于热更新时清理（开发环境 HMR 会重复执行 effect）。
 */
export function installGlobalButtonFx(): () => void {
  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest?.('button.ant-btn') as HTMLElement | null;
    if (!btn || !shouldAnimate(btn)) return;

    // 主题抽屉里选的那一档：none 就什么都不做（连按压缩放都不做，保持「默认」干净）
    const fx = useThemeStore.getState().buttonFx;
    if (fx === 'none') return;

    pressFrom(btn);
    if (fx === 'ripple') rippleFrom(btn, e);
    else burstFrom(btn);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}

/** 兼容旧名字（App.tsx 之前导入的是这个） */
export const installGlobalParticleFx = installGlobalButtonFx;

interface ParticleButtonProps extends ButtonProps {
  /** 点击回调（和 antd 一致，通常不用传） */
  onClick?: ButtonProps['onClick'];
  /** 业务成功后想做的事（原示例语义），粒子效果本身在点击时就播 */
  onSuccess?: () => void;
  /** 粒子持续时间，保留原示例的参数名，实际控制的是连发间隔总数 */
  successDuration?: number;
}

/**
 * 单独可用的按钮：在 antd Button 上叠加粒子效果。
 *
 * 全站已经通过 installGlobalParticleFx 生效，这个组件用于「想显式控制」的场合
 * （例如弹窗里的主操作，希望在 onSuccess 之后才播）。
 */
export const ParticleButton = React.forwardRef<HTMLButtonElement, ParticleButtonProps>(
  ({ onSuccess, successDuration = 1000, onClick, children, ...rest }, ref) => {
    const innerRef = React.useRef<HTMLButtonElement | null>(null);
    React.useImperativeHandle(ref, () => innerRef.current as HTMLButtonElement);

    const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      onClick?.(e as never);
      const el = innerRef.current;
      if (el) {
        pressFrom(el);
        burstFrom(el);
      }
      if (onSuccess) {
        window.setTimeout(onSuccess, Math.min(successDuration, 2000));
      }
    };

    return (
      <Button ref={innerRef} onClick={handleClick} {...rest}>
        {children}
      </Button>
    );
  },
);
ParticleButton.displayName = 'ParticleButton';
