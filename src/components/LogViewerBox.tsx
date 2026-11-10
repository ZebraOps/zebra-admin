import { useEffect, useMemo, useRef } from 'react';
import { LogViewer, LogViewerSearch } from '@patternfly/react-log-viewer';
import '@patternfly/react-log-viewer/dist/css/log-viewer.css';

interface Props {
  /** 原始日志文本（可含 ANSI 颜色码） */
  text: string;
  height?: number | string;
  loading?: boolean;
  /** 跟随模式下自动滚到底部 */
  autoScroll?: boolean;
}

/**
 * 日志查看器（PatternFly LogViewer）
 *
 * 相比之前的 <pre>：带行号、支持关键字搜索（Ctrl+F 那种高亮跳转）、
 * 能正确解析 ANSI 颜色、长日志虚拟滚动不卡。
 *
 * 注意：只引 log-viewer.css，不引 patternfly 的 base.css ——
 * 后者是整套设计系统，会把 antd 的按钮/表单全改掉。
 */
/**
 * PatternFly 的 log viewer 按「浅色」默认值取 token，不引 base.css 就只有黑字，
 * 在 #0d0d0d 底上等于看不见。这里用一小段 CSS 覆盖正文/行号，别去引整套设计系统。
 */
const OVERRIDE_CSS = `
.zb-log-viewer .pf-v6-c-log-viewer,
.zb-log-viewer .pf-v6-c-log-viewer__text,
.zb-log-viewer .pf-v6-c-log-viewer__row,
.zb-log-viewer [class*="log-viewer"] pre {
  color: #d7d7d7 !important;
  background: #0d0d0d !important;
  font-family: var(--zb-font-mono), Menlo, Consolas, monospace !important;
  font-size: 12px !important;
  line-height: 1.55 !important;
}
.zb-log-viewer [class*="log-viewer__index"] { color: #5c6370 !important; }
.zb-log-viewer [class*="log-viewer__header"] { background: #141414 !important; color: #d7d7d7 !important; }
.zb-log-viewer input { background: #141414 !important; color: #d7d7d7 !important; border-color: #333 !important; }
`;

export default function LogViewerBox({ text, height = 460, loading, autoScroll }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const data = useMemo(() => (loading ? '加载中…' : text || '（空）'), [text, loading]);

  // PatternFly 的 LogViewer 没有暴露 scrollToBottom，这里找它内部的滚动容器直接设 scrollTop。
  useEffect(() => {
    if (!autoScroll) return;
    const root = boxRef.current;
    if (!root) return;
    const scroller = Array.from(root.querySelectorAll('div')).find(
      (d) => d.scrollHeight > d.clientHeight + 4
    );
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [data, autoScroll]);

  return (
    <div
      ref={boxRef}
      className="zb-log-viewer"
      style={{
        height,
        border: '1px solid var(--zb-border)',
        borderRadius: 4,
        overflow: 'hidden',
        background: '#0d0d0d',
        // PF 6 的 log viewer 依赖这套 token，不引 base.css 时给个暗色兜底
        ['--pf-t--global--background--color--primary--default' as string]: '#0d0d0d',
        ['--pf-t--global--text--color--regular' as string]: '#d7d7d7',
        ['--pf-t--global--border--color--default' as string]: 'var(--zb-border)',
        ['--pf-t--global--font--family--mono' as string]: 'var(--zb-font-mono), Menlo, Consolas, monospace',
      }}
    >
      <style>{OVERRIDE_CSS}</style>
      <LogViewer
        data={data}
        height="100%"
        theme="dark"
        hasLineNumbers
        isTextWrapped={false}
        toolbar={<LogViewerSearch placeholder="搜索日志（回车跳转）" minSearchChars={1} />}
      />
    </div>
  );
}
