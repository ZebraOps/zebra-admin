import { useState } from 'react';

export interface LensPoint {
  label: string;
  total: number;
  failed?: number;
}

export interface LensBarsProps {
  data: LensPoint[];
  /** 高度按这个上限归一；不传就用最大值 */
  max?: number;
  /** 单位后缀，出现在游标里的数字后面 */
  unit?: string;
}

/**
 * 柱图 + 游标透镜。
 *
 * 交互点：鼠标扫过时只有当前列铺一层 7% 强调色薄底并露出数值，
 * 柱子本身不变形 —— 参考稿里最值得抄的就是这一点：读数靠「揭示」，
 * 不靠放大，所以扫过去时整块图不会来回跳。
 */
export default function LensBars({ data, max, unit = '' }: LensBarsProps) {
  const [hot, setHot] = useState<number | null>(null);
  const top = Math.max(1, max ?? Math.max(...data.map((d) => d.total), 1));
  // 柱区高度 = 容器 - 顶端数值 - 底部日期（见 CSS 的 18px 预留）
  const usable = 132 - 18 - 10;

  return (
    <div className="zb-lens" onMouseLeave={() => setHot(null)}>
      {data.map((d, i) => {
        const failed = Math.max(0, Math.min(d.failed ?? 0, d.total));
        const okH = ((d.total - failed) / top) * usable;
        const badH = (failed / top) * usable;
        return (
          <div
            key={d.label + i}
            className={`zb-lens__col${hot === i ? ' is-hot' : ''}`}
            onMouseEnter={() => setHot(i)}
            onFocus={() => setHot(i)}
            onBlur={() => setHot(null)}
            tabIndex={0}
            aria-label={`${d.label}：${d.total}${unit}${failed ? `，其中失败 ${failed}` : ''}`}
          >
            <span className="zb-lens__val">
              {d.total}
              {unit}
            </span>
            {failed > 0 ? <div className="zb-lens__bar is-failed" style={{ height: Math.max(2, badH) }} /> : null}
            <div className="zb-lens__bar" style={{ height: Math.max(2, okH) }} />
            <span className="zb-lens__day">{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}
