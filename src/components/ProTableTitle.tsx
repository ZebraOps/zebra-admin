import type { ReactNode } from 'react';

/**
 * ProTable 的标题：英文小标 + 中文标题。
 *
 * 智能运维那几页把英文注释（APPROVAL QUEUE / Memory …）放在页面标题上方，
 * 其它页面用的是 ProTable 的 headerTitle（标题在卡片头里），
 * 用这个组件把同一条规则搬过来，避免两套标题长得不一样。
 *
 * 注意：`en` 必须真的渲染出来。之前「精简卡片标题」那轮把它静默丢了，
 * 结果除智能运维外所有页面的英文小标全没了，和设计规范对不上。
 */
export default function ProTableTitle({ en, children }: { en?: string; children: ReactNode }) {
  return (
    <div className="zb-card-title">
      {en ? <div className="zb-page__eyebrow">{en}</div> : null}
      <span className="zb-card-title__text">{children}</span>
    </div>
  );
}
