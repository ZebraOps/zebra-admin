import type { ReactNode } from 'react';
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { useCountUp } from './useCountUp';

export type StatTone = 'accent' | 'danger' | 'warn' | 'ok' | 'info';

export interface StatDelta {
  /** 变化量：比例给 0.064（+6.4%），绝对值给 { abs: 12 } */
  value: number;
  kind?: 'ratio' | 'abs';
  /** 这个指标「涨」是好事还是坏事：失败数上涨是坏事，成功率上涨是好事 */
  good?: 'up' | 'down';
}

export interface StatTileProps {
  label: string;
  /** 数值。字符串（'—'）直接显示，不滚动、不加千分位 */
  value: number | string;
  hint?: ReactNode;
  delta?: StatDelta | null;
  tone?: StatTone;
  icon?: ReactNode;
  onClick?: () => void;
  /** 数据还在路上：显示占位而不是 0，避免「先看见 0 再变」的假数据感 */
  loading?: boolean;
}

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

function DeltaChip({ delta }: { delta: StatDelta }) {
  const { value, kind = 'ratio', good = 'up' } = delta;
  if (!Number.isFinite(value) || value === 0) return null;
  const rising = value > 0;
  const isGood = rising === (good === 'up');
  const text = kind === 'ratio'
    ? `${rising ? '+' : ''}${(value * 100).toFixed(1)}%`
    : `${rising ? '+' : ''}${fmt(Math.abs(value))}`;
  return (
    <span className={`zb-tile__chip ${isGood ? 'is-good' : 'is-bad'}`}>
      {rising ? <ArrowUpOutlined style={{ fontSize: 10 }} /> : <ArrowDownOutlined style={{ fontSize: 10 }} />}
      {text}
    </span>
  );
}

/**
 * 仪表盘的数字块。
 *
 * 规格固定下来，是为了让「所有仪表盘的数字看起来是同一套」：
 *   label 13/常规文字灰 · value 28/600/等宽数字 · hint 12/弱化 · 变化量做成小胶囊
 * 数字用 tabular-nums：不同位数的数字不会左右跳，多块并排时视觉是齐的。
 */
export default function StatTile({ label, value, hint, delta, tone = 'accent', icon, onClick, loading }: StatTileProps) {
  const animated = useCountUp(loading ? 0 : value);
  const display = loading ? '—' : typeof animated === 'number' ? fmt(animated) : animated;

  return (
    <div
      className={`zb-tile is-${tone}${onClick ? ' is-clickable' : ''}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
    >
      <div className="zb-tile__top">
        <span className="zb-tile__label">{label}</span>
        {icon ? <span className="zb-tile__icon">{icon}</span> : null}
      </div>
      <div className={`zb-tile__value${typeof value === 'string' ? ' is-text' : ''}`}>{display}</div>
      <div className="zb-tile__foot">
        {delta ? <DeltaChip delta={delta} /> : null}
        {hint ? <span className="zb-tile__hint">{hint}</span> : null}
      </div>
    </div>
  );
}
