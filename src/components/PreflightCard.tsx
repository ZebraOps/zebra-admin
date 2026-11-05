import type { ReactNode } from 'react';
import { CheckCircleFilled, ExclamationCircleFilled, InfoCircleFilled } from '@ant-design/icons';

/**
 * 提交前检查卡（finesse · workflow-ui §5）。
 *
 * 为什么要有它：表单到提交才报错的体验是最劝退的——填了 8 个字段，点保存，
 * 弹一句"英文名称不能为空"，然后用户自己回去找。这张卡在提交前把每一项的
 * **真实取值**列出来：
 *   1. 用户能一眼核对（"单人佣金 ¥100" 比 "已填写" 有用得多）
 *   2. 缺项直接标出来，而且能点回对应位置
 *   3. 拦住提交的是「阻断项」，只是提醒的是「建议项」，两者样式分开
 */
export type PreflightRow = {
  label: string;
  /** 取值是否通过；未填/非法都算不通过 */
  ok: boolean;
  /** 通过时展示真实值，例如 "¥100 / 50 个"；不通过时展示原因 */
  value?: ReactNode;
  /** true=阻断提交；false=仅提醒，不挡提交 */
  blocking?: boolean;
};

export default function PreflightCard({ rows, title = '提交检查' }: { rows: PreflightRow[]; title?: string }) {
  const blockers = rows.filter((r) => !r.ok && r.blocking !== false).length;
  const advisories = rows.filter((r) => !r.ok && r.blocking === false).length;

  return (
    <div className="zb-check">
      <div className="zb-check__head">
        <span className="zb-check__title">{title}</span>
        {blockers > 0 ? (
          <span className="zb-check__count is-bad">{blockers} 项待补</span>
        ) : advisories > 0 ? (
          <span className="zb-check__count is-warn">{advisories} 项建议</span>
        ) : (
          <span className="zb-check__count is-ok">可以提交</span>
        )}
      </div>
      <ul className="zb-check__list">
        {rows.map((r) => {
          const state = r.ok ? 'ok' : r.blocking === false ? 'warn' : 'bad';
          const Icon = state === 'ok' ? CheckCircleFilled : state === 'warn' ? InfoCircleFilled : ExclamationCircleFilled;
          return (
            <li key={r.label} className={`zb-check__row is-${state}`}>
              <Icon className="zb-check__icon" />
              <span className="zb-check__label">{r.label}</span>
              <span className="zb-check__value">{r.value ?? (r.ok ? '已填写' : '未填写')}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
