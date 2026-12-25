import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { metaFor } from '@/router/pageMeta';

/**
 * ProTable 的卡片标题：
 * - 当 BaseLayout 已经在上方渲染了同名的 <PageHead> 主标题时，不再重复叠一层相同的大号中英文标题，
 *   避免全站管理页出现「双页头」浪费首屏纵向空间；
 * - 当作为详情页内的子表标题（例如项目详情里的「关联应用」）与页面主标题不同时，正常展示完整子表标题。
 */
export default function ProTableTitle({ en, children }: { en?: string; children: ReactNode }) {
  const { pathname } = useLocation();
  const meta = metaFor(pathname);
  const text = typeof children === 'string' ? children.trim() : '';
  const isDuplicateOfPageHead = Boolean(
    meta && (
      (text && text === meta.title) ||
      (en && en.trim().toUpperCase() === meta.eyebrow.trim().toUpperCase())
    )
  );

  if (isDuplicateOfPageHead) {
    return (
      <span
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--zo-text-2)',
          letterSpacing: '0.01em',
        }}
      >
        数据列表
      </span>
    );
  }

  return (
    <div className="zb-card-title">
      {en ? <div className="zb-page__eyebrow">{en}</div> : null}
      <span className="zb-card-title__text">{children}</span>
    </div>
  );
}
