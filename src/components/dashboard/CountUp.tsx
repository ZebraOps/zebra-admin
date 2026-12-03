import { useCountUp } from './useCountUp';

export interface CountUpProps {
  value: number | string;
  /** 滚动过程中的格式化；默认四舍五入 + 千分位 */
  format?: (n: number) => string;
  duration?: number;
  /** 后缀（%、次、分钟），不参与滚动 */
  suffix?: string;
}

const defaultFormat = (n: number) => Math.round(n).toLocaleString('en-US');

/**
 * 行内数字滚动。给「不属于 StatTile、但也是读数」的位置用：
 * 状态带的四个计数、环图中心的合计、半环仪表里的百分比。
 */
export default function CountUp({ value, format = defaultFormat, duration, suffix }: CountUpProps) {
  const shown = useCountUp(value, duration);
  if (typeof shown !== 'number') return <>{shown}{suffix}</>;
  // 先取整再交给 format：滚动中间值是小数，直接 toLocaleString 会显示成 13.921
  return <>{format(Math.round(shown))}{suffix}</>;
}
