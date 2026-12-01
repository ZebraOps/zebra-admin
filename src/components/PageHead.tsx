/**
 * 页面头：Eyebrow（英文模块标识，可选）/ Title / Description 三层。
 * 规范：Design System v3 §6。新页面统一用它，不要在页面里手写 h1 + 说明文字。
 */
import type { ReactNode } from 'react';

interface Props {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
}

export default function PageHead({ eyebrow, title, description, extra }: Props) {
  return (
    <div className="zo-page-head">
      <div>
        {eyebrow ? <div className="zo-page-head__eyebrow">{eyebrow}</div> : null}
        {/* 用 h1 而不是 div：读屏的「跳到标题」、页面大纲、浏览器 outline 都靠它。
            44 个页面共用这个组件，改一处全站生效。 */}
        <h1 className="zo-page-head__title">{title}</h1>
        {description ? <div className="zo-page-head__desc">{description}</div> : null}
      </div>
      {extra ? <div style={{ flexShrink: 0 }}>{extra}</div> : null}
    </div>
  );
}
