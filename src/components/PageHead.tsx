/**
 * 页面头：Eyebrow（英文模块标识，可选）/ Title / Description 三层。
 * 规范：Design System v3 §6。新页面统一用它，不要在页面里手写 h1 + 说明文字。
 * 子页面若需在右上角放置本页主操作/筛选器，可使用 <PageHeadExtra> 传送至此。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
}

export const PAGE_HEAD_EXTRA_ID = 'zo-page-head-extra';

export default function PageHead({ eyebrow, title, description, extra }: Props) {
  return (
    <div className="zo-page-head" style={{ flexWrap: 'wrap' }}>
      <div style={{ minWidth: 0, flex: '1 1 280px' }}>
        {eyebrow ? <div className="zo-page-head__eyebrow">{eyebrow}</div> : null}
        <h1 className="zo-page-head__title">{title}</h1>
        {description ? <div className="zo-page-head__desc">{description}</div> : null}
      </div>
      <div
        id={PAGE_HEAD_EXTRA_ID}
        style={{
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        {extra}
      </div>
    </div>
  );
}

/** 将子页面的右上角操作区挂载到全局 PageHead 右侧，避免在页面内重复渲染第二套标题头 */
export function PageHeadExtra({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(document.getElementById(PAGE_HEAD_EXTRA_ID));
  }, []);

  if (!host) return <div className="mb-3 flex justify-end">{children}</div>;
  return createPortal(children, host);
}
