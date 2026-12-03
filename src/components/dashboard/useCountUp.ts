import { useEffect, useRef, useState } from 'react';

/**
 * 数字滚动（count-up）：先快后慢，稳稳停住，不冲过头。
 *
 * 曲线用 easeOutQuint（1-(1-t)^5）：约 40% 的时间走完 92% 的距离，
 * 剩下的时间只挪几个单位，观感是「一下起来、慢慢刹车停住」。
 * 不用 back/elastic 那类带回弹的曲线 —— 仪表盘上的数字是读数，
 * 越过目标再弹回来会让人以为数在变。
 *
 * 三条约定：
 *  - 首帧也从 0 滚到目标值；目标值变化时从当前显示值接着滚（不重新从 0 起跳）
 *  - 目标不是数字（'—'、带单位的字符串）就原样返回，不滚动、不加千分位
 *  - 不跟随 prefers-reduced-motion：本机 Windows 报的就是 reduce，
 *    跟随等于全站没有动效（项目定调如此，只有骨架微光是例外）
 */
const DURATION = 900;

const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

export function useCountUp(value: number | string, duration = DURATION): number | string {
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  const [shown, setShown] = useState<number>(0);
  // 当前显示到哪：目标变化时从这里接着走，避免每次跳回 0
  const current = useRef(0);
  const raf = useRef(0);

  useEffect(() => {
    if (!isNumber) return;
    const to = value as number;
    const from = current.current;
    if (from === to) return;

    const start = performance.now();
    const step = (now: number) => {
      // rAF 的时间戳是「本帧开始时刻」，可能早于 effect 里取的 start（同一帧里先开帧、后跑 effect），
      // 于是 now - start 为负 → t 为负 → easeOutQuint(负值) 为负 → 数字先掉到负数（实测 -9）。
      // 必须把 t 夹到 [0,1]。
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const next = from + (to - from) * easeOutQuint(t);
      current.current = next;
      setShown(next);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration, isNumber]);

  return isNumber ? shown : value;
}
