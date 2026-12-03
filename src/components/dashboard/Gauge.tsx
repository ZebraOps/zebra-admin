import { useCountUp } from './useCountUp';
import CountUp from './CountUp';

export interface GaugeProps {
  /** 0..1 */
  value: number;
  /** 环中间显示的文字，不传就是百分比 */
  text?: string;
  caption?: string;
  width?: number;
  thickness?: number;
  /** 低于这个值换成告警色 */
  dangerBelow?: number;
  warnBelow?: number;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/**
 * 半环仪表（就绪率 / 健康度这类「有上限的百分比」用）。
 *
 * 为什么不做整圆：整圆给人的暗示是「占比」，半环读起来是「刻度」——
 * 就绪率是「离满格还有多远」，半环更对。
 */
export default function Gauge({
  value,
  text,
  caption,
  width = 168,
  thickness = 12,
  dangerBelow = 0.8,
  warnBelow = 0.95,
}: GaugeProps) {
  const v = clamp01(value);
  const animated = useCountUp(v);
  const frac = typeof animated === 'number' ? clamp01(animated) : v;

  const r = (width - thickness) / 2;
  const cx = width / 2;
  const cy = r + thickness / 2;
  const height = cy + thickness / 2 + 4;
  const len = Math.PI * r;
  const color = v < dangerBelow ? 'var(--zb-danger)' : v < warnBelow ? 'var(--zb-warning)' : 'var(--zb-success)';

  return (
    <div className="zb-gauge">
      <svg width={width} height={height} role="img" aria-label={caption ?? '仪表'}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="var(--zb-surface2)"
          strokeWidth={thickness}
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={`${len * frac} ${len}`}
          style={{ transition: 'stroke-dasharray var(--zb-t, 180ms)' }}
        />
      </svg>
      <div className="zb-gauge__value">
        {text ?? <CountUp value={Math.round(v * 100)} suffix="%" />}
      </div>
      {caption ? <div className="zb-gauge__unit">{caption}</div> : null}
    </div>
  );
}
