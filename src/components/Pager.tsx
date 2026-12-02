import { Tooltip } from 'antd';
import { fmtCount } from '@/utils';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';

/**
 * 全局分页器。
 *
 * 设计约束（DESIGN.md v2.1）：
 * - 字号只用三个具名档：13（页码）/ 12（说明）/ 11（单位）
 * - 控件高 28px，圆角 6，与按钮/输入框同一套节奏
 * - 当前页实心主色，其余为文字按钮，hover 只给浅底不给边框
 *
 * 与 antd Pagination 的差别：
 * - 左侧固定显示「共 N 条」与当前区间，翻页时不用回头数
 * - 页码折叠规则稳定（首尾常驻 + 当前页左右各 1），不会因总数变化跳动
 * - 每页条数变化时回到第 1 页（避免落在越界页）
 */
export type PagerProps = {
  total: number;
  page: number;
  pageSize: number;
  onChange: (page: number, pageSize: number) => void;
  pageSizeOptions?: number[];
  /** 紧凑模式：列表嵌在小卡片里时用，只留页码和总数 */
  compact?: boolean;
  disabled?: boolean;
};

function pageList(page: number, pages: number): (number | 'gap-l' | 'gap-r')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const out: (number | 'gap-l' | 'gap-r')[] = [1];
  const left = Math.max(2, page - 1);
  const right = Math.min(pages - 1, page + 1);
  if (left > 2) out.push('gap-l');
  for (let i = left; i <= right; i += 1) out.push(i);
  if (right < pages - 1) out.push('gap-r');
  out.push(pages);
  return out;
}

export default function Pager({
  total,
  page,
  pageSize,
  onChange,
  pageSizeOptions = [10, 20, 50, 100],
  compact = false,
  disabled = false,
}: PagerProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const cur = Math.min(Math.max(1, page), pages);
  const from = total === 0 ? 0 : (cur - 1) * pageSize + 1;
  const to = Math.min(cur * pageSize, total);
  const go = (p: number) => {
    if (disabled) return;
    const next = Math.min(Math.max(1, p), pages);
    if (next !== cur) onChange(next, pageSize);
  };

  return (
    <div className={`zb-pager${compact ? ' zb-pager--compact' : ''}`}>
      <span className="zb-pager__info">
        共 <b>{fmtCount(total)}</b> 条
        {total > 0 && <span className="zb-pager__range">第 {fmtCount(from)}–{fmtCount(to)} 条</span>}
      </span>

      <div className="zb-pager__right">
        <button
          type="button"
          className="zb-pager__btn"
          disabled={disabled || cur <= 1}
          onClick={() => go(cur - 1)}
          title="上一页"
        >
          <LeftOutlined />
        </button>

        {pageList(cur, pages).map((it) =>
          typeof it === 'number' ? (
            <button
              key={it}
              type="button"
              className={`zb-pager__btn${it === cur ? ' is-active' : ''}`}
              disabled={disabled}
              onClick={() => go(it)}
            >
              {it}
            </button>
          ) : (
            <Tooltip key={it} title={it === 'gap-l' ? `跳到第 ${Math.max(1, cur - 5)} 页` : `跳到第 ${Math.min(pages, cur + 5)} 页`}>
              <button
                type="button"
                className="zb-pager__btn zb-pager__gap"
                disabled={disabled}
                onClick={() => go(it === 'gap-l' ? cur - 5 : cur + 5)}
              >
                ···
              </button>
            </Tooltip>
          ),
        )}

        <button
          type="button"
          className="zb-pager__btn"
          disabled={disabled || cur >= pages}
          onClick={() => go(cur + 1)}
          title="下一页"
        >
          <RightOutlined />
        </button>

        {!compact && (
          <label className="zb-pager__size">
            <select
              value={pageSize}
              disabled={disabled}
              onChange={(e) => onChange(1, Number(e.target.value))}
            >
              {pageSizeOptions.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            条/页
          </label>
        )}

      </div>
    </div>
  );
}
