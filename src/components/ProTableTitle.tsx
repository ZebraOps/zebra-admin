import type { ReactNode } from 'react';

/**
 * ProTable 的标题：英文小标 + 中文标题。
 *
 * 智能运维那几页把英文注释（APPROVAL QUEUE / Memory …）放在页面标题上方，
 * 其它页面用的是 ProTable 的 headerTitle（标题在卡片头里），
 * 用这个组件把同一条规则搬过来，避免两套标题长得不一样。
 */
export default function ProTableTitle({ en, children }: { en: string; children: ReactNode }) {
  return (
    <div className="zb-card-title">
      <span className="zb-page__eyebrow">{en}</span>
      <span className="zb-card-title__text">{children}</span>
    </div>
  );
}
