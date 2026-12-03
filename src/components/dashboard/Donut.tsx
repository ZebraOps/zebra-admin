import type { ReactNode } from 'react';
import CountUp from './CountUp';

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  /** 不传就用语义色：P0 红 / P1 橙 / 其余中性 */
  color?: string;
}

export interface DonutProps {
  data: DonutSlice[];
  /** 环内主数字（不传就显示合计） */
  centerValue?: ReactNode;
  centerLabel?: string;
  size?: number;
  thickness?: number;
  /** 图例放右侧（默认）还是环下方 */
  legend?: 'right' | 'bottom';
}

const FALLBACK = ['var(--zb-danger)', 'var(--zb-warning)', 'var(--zb-accent)', 'var(--zb-info)', 'var(--zb-text-3)'];

/**
 * 环形占比图。
 *
 * 为什么手写 SVG 不用 recharts：这块只需要「几段圆弧 + 中间一个数」，
 * recharts 的 Pie 会带来一个 <svg> 容器 + 自己的 tooltip/动画时序，
 * 在卡片里量宽高容易抖；直接画 dasharray 可控，也省一次依赖调用。
 */
export default function Donut({
  data,
  centerValue,
  centerLabel,
  size = 132,
  thickness = 14,
  legend = 'right',
}: DonutProps) {
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="zb-donut" style={legend === 'bottom' ? { justifyContent: 'center' } : undefined}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg className="zb-donut__svg" width={size} height={size} role="img" aria-label="占比">
          <circle
            cx={size / 2} cy={size / 2} r={r}
            fill="none" stroke="var(--zb-surface2)" strokeWidth={thickness}
          />
          {total > 0 && data.map((d, i) => {
            const frac = (d.value || 0) / total;
            const len = frac * c;
            const dash = `${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`;
            const el = (
              <circle
                key={d.key}
                className="zb-donut__seg"
                cx={size / 2} cy={size / 2} r={r}
                fill="none"
                stroke={d.color ?? FALLBACK[i % FALLBACK.length]}
                strokeWidth={thickness}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div
          style={{
            position: 'absolute', inset: 0, display: 'grid', placeContent: 'center',
            textAlign: 'center', gap: 2,
          }}
        >
          <div className="zb-gauge__value" style={{ fontSize: Math.round(size * 0.21) }}>
            {typeof centerValue === 'number'
              ? <CountUp value={centerValue} />
              : (centerValue ?? <CountUp value={total} />)}
          </div>
          {centerLabel ? <div className="zb-gauge__unit">{centerLabel}</div> : null}
        </div>
      </div>

      <div className="zb-legend" style={legend === 'bottom' ? { flexDirection: 'row', flexWrap: 'wrap', gap: 12 } : undefined}>
        {data.map((d, i) => {
          const pct = total ? Math.round(((d.value || 0) / total) * 100) : 0;
          return (
            <div className="zb-legend__row" key={d.key}>
              <span className="zb-legend__dot" style={{ background: d.color ?? FALLBACK[i % FALLBACK.length] }} />
              <span className="zb-legend__name">{d.label}</span>
              <span className="zb-legend__num">{d.value}</span>
              <span className="zb-legend__pct">{pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
