import { useEffect, useRef, useState } from 'react';

/**
 * 数字滚动（count-up）。
 *
 * 为什么不用库：只有「一个数字从 0 长到目标值」这一件事，动效库（motion/framer）
 * 是几十 KB 的依赖，换不来更准的曲线。这里用 rAF + 同一条缓动：
 * 快进慢收（ease-out），不冲过头 —— 与参考稿的 motion 词汇一致。
 *
 * 规则：
 *  - 目标值不是数字（'—'、'12,345'、字符串）就原样返回，不做格式化
 *  - 首帧直接画目标值，避免「刷新页面数字从 0 开始跳」的廉价感；
 *    只有目标值变了才滚动（首屏数据到达那一刻正好是一次滚动）
 *  - 系统开了「减少动态效果」时直接给目标值（这是唯一不跟系统的地方：
 *    骨架循环微光；数字滚动跟系统走，因为它不影响理解）
 */
const DURATION = 720;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

export function useCountUp(value: number | string, duration = DURATION): number | string {
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  const [shown, setShown] = useState<number | string>(isNumber ? 0 : value);
  const fromRef = useRef(0);
  const rafRef = useRef(0);
  const mounted = useRef(false);

  useEffect(() => {
    if (!isNumber) {
      setShown(value);
      return;
    }
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!mounted.current || reduce) {
      mounted.current = true;
      fromRef.current = value as number;
      setShown(value);
      return;
    }

    const from = fromRef.current;
    const to = value as number;
    if (from === to) return;

    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const next = from + (to - from) * easeOut(t);
      setShown(t < 1 ? next : to);
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, duration, isNumber]);

  return shown;
}
