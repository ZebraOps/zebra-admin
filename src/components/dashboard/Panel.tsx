import type { ReactNode } from 'react';

export interface PanelProps {
  /** 中文标题：一眼知道这块在说什么 */
  title: string;
  /** 英文小标：设计系统的副标，mono 大写，给版式一个横向节奏 */
  en?: string;
  /** 右上角：时间段、图例、跳转按钮 */
  extra?: ReactNode;
  /** 贴边内容（表格/图）用 false，让内容自己撑满内距 */
  padded?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * 仪表盘里的统一容器。
 *
 * 为什么要收成一个组件：首页原来的卡片是「内联 style 拼出来的」——
 * padding 有的是 20/24、有的 14/16，阴影有的有有的没有，摆在一起就看得出
 * 不是一套东西。参考稿（Corbel）的做法是材质只有一种：面板 = 表面色 + 1px 边
 * + 一层很轻的投影，圆角统一，标题和英文标签固定位置。
 */
export default function Panel({ title, en, extra, padded = true, className = '', children }: PanelProps) {
  return (
    <section className={`zb-panel ${className}`.trim()}>
      <header className="zb-panel__head">
        <div className="zb-panel__titles">
          <h3 className="zb-panel__title">{title}</h3>
          {en ? <div className="zb-panel__en">{en}</div> : null}
        </div>
        {extra ? <div className="zb-panel__extra">{extra}</div> : null}
      </header>
      <div className={padded ? 'zb-panel__body' : 'zb-panel__body is-flush'}>{children}</div>
    </section>
  );
}
