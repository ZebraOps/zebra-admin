import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * 只读 Markdown 渲染（编辑器里的预览区也用它）。
 *
 * 为什么单独抽出来：知识库的版本历史、文档详情、小马里都在渲染 Markdown，
 * 如果各写一套 <ReactMarkdown components={...}>，样式会各歪各的——
 * 「表格在检索页好看、在版本历史里挤成一团」这类问题就是这么来的。
 *
 * 样式统一在 index.css 的 `.zb-mdv` 里（颜色走 --zb-* 变量，深色主题自动跟随）。
 */
export type MarkdownViewProps = {
  value?: string;
  /** 容器最大高度，超出滚动；不传则自适应内容 */
  maxHeight?: number | string;
  /** 为空时显示的话，传 null 则不显示占位 */
  emptyText?: string | null;
  className?: string;
};

export default function MarkdownView({
  value = '',
  maxHeight,
  emptyText = '（暂无内容）',
  className,
}: MarkdownViewProps) {
  const text = value || '';

  const content = useMemo(() => {
    if (!text.trim()) {
      return emptyText ? <span className="zb-mdv__empty">{emptyText}</span> : null;
    }
    return (
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: (props) => (
            <div className="zb-mdv__table">
              <table {...props} />
            </div>
          ),
          // 外链一律新窗口打开：平台内部页面跳走会丢掉未保存的表单
          a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" />,
        }}
      >
        {text}
      </ReactMarkdown>
    );
  }, [text, emptyText]);

  return (
    <div
      className={`zb-mdv${className ? ` ${className}` : ''}`}
      style={maxHeight ? { maxHeight, overflow: 'auto' } : undefined}
    >
      {content}
    </div>
  );
}
