import * as React from 'react';
import { Button } from 'antd';
import type { ButtonProps } from 'antd';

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
 * 无障碍：尊重 `prefers-reduced-motion: reduce`，系统开了「减少动态效果」就不放粒子。
 */

const DOTS = 6;
const DURATION = 600;
const STAGGER = 90;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** 效果总开关：localStorage 里写 off 就全站关掉（不改代码也能关） */
export function particleFxEnabled(): boolean {
  if (prefersReducedMotion()) return false;
  try {
    return localStorage.getItem('zb_button_fx') !== 'off';
  } catch {
    return true;
  }
}

export function setParticleFxEnabled(on: boolean) {
  try {
    localStorage.setItem('zb_button_fx', on ? 'on' : 'off');
  } catch {
    /* 隐私模式下写不了 localStorage，忽略即可 */
  }
}

function dotColor(btn: HTMLElement): string {
  // 主色按钮上用白点（在青绿底上看得见），其它按钮用正文色（浅色主题黑、深色主题白）
  const isPrimary = btn.classList.contains('ant-btn-primary') || btn.classList.contains('ant-btn-color-primary');
  if (isPrimary) return 'rgba(255,255,255,0.92)';
  const v = getComputedStyle(document.documentElement).getPropertyValue('--zb-text-1').trim();
  return v || '#0a0a0a';
}

/**
 * 在按钮中心炸一圈粒子。
 *
 * 位置在一次事件里只算一次（原示例在 render 里读 getBoundingClientRect，
 * 滚动后位置会错，且每次重渲染都重算）。
 */
export function burstFrom(btn: HTMLElement) {
  if (!particleFxEnabled()) return;
  const rect = btn.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return; // 不可见（display:none）就别炸
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const color = dotColor(btn);

  for (let i = 0; i < DOTS; i += 1) {
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden', 'true');
    dot.className = 'zb-burst-dot';
    dot.style.cssText = [
      'position:fixed',
      `left:${cx}px`,
      `top:${cy}px`,
      'width:4px',
      'height:4px',
      'border-radius:9999px',
      `background:${color}`,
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

/** 按钮被点下去时轻微缩一下，和粒子一起构成「按到了」的反馈 */
export function pressFrom(btn: HTMLElement) {
  if (!particleFxEnabled()) return;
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
export function installGlobalParticleFx(): () => void {
  const onClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest?.('button.ant-btn') as HTMLElement | null;
    if (!btn || !shouldAnimate(btn)) return;
    pressFrom(btn);
    burstFrom(btn);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}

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
