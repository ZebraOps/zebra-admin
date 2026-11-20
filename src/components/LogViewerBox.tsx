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
/* 正文：暗底浅字、等宽 */
.zb-log-viewer .pf-v6-c-log-viewer,
.zb-log-viewer .pf-v6-c-log-viewer__text,
.zb-log-viewer .pf-v6-c-log-viewer__row {
  color: #d7d7d7 !important;
  font-family: var(--zb-font-mono), Menlo, Consolas, monospace !important;
  font-size: 12.5px !important;
  line-height: 1.62 !important;
}
.zb-log-viewer [class*="log-viewer__index"] { color: #5c6370 !important; }

/* 搜索命中高亮：不引 base.css 时 PF 的 pf-m-match 没有背景色，等于没高亮 */
.zb-log-viewer .pf-v6-c-log-viewer__string.pf-m-match,
.zb-log-viewer mark {
  background-color: rgba(250, 219, 20, 0.35) !important;
  color: #fff !important;
  border-radius: 2px;
}
.zb-log-viewer .pf-v6-c-log-viewer__string.pf-m-current {
  background-color: var(--zb-accent, #0f0f10) !important;
  color: #04211f !important;
  font-weight: 600 !important;
  outline: 1px solid #7ef0e2;
  border-radius: 2px;
}

/* 顶部搜索条：默认样式依赖 base.css，不覆盖就是 18px 高的裸输入框 */
.zb-log-viewer .pf-v6-c-log-viewer__header {
  background: #141414 !important;
  border-bottom: 1px solid #262626 !important;
  padding: 6px 8px !important;
  display: flex !important;
  align-items: center !important;
  gap: 8px !important;
  min-height: 40px;
}
.zb-log-viewer .pf-v6-c-text-input-group { min-width: 360px !important; width: 360px !important; flex: 0 0 360px; }
.zb-log-viewer .pf-v6-c-text-input-group__main { width: 100% !important; }
.zb-log-viewer .pf-v6-c-text-input-group__main {
  display: flex !important;
  align-items: center !important;
  gap: 6px !important;
  height: 28px;
  padding: 0 8px !important;
  background: #1c1c1c !important;
  border: 1px solid #333 !important;
  border-radius: 4px !important;
}
.zb-log-viewer .pf-v6-c-text-input-group__main:focus-within {
  border-color: var(--zb-accent, #0f0f10) !important;
}
.zb-log-viewer .pf-v6-c-text-input-group__icon {
  color: #8a8a8a !important;
  align-self: center !important;
  height: 16px !important;
  line-height: 16px !important;
  /* PF 默认绝对定位 left:0，输入框 padding-left 也是 0 → 放大镜压住占位文字。
     干脆保持绝对定位，但垂直居中、右侧留出文字缩进，两边都不打架。 */
  position: absolute !important;
  left: 9px !important;
  top: 50% !important;
  transform: translateY(-50%) !important;
  display: flex !important;
  align-items: center !important;
  margin: 0 !important;
}
.zb-log-viewer .pf-v6-c-text-input-group__text {
  flex: 1;
  display: flex !important;
  align-items: center !important;
  min-width: 0;
}
.zb-log-viewer .pf-v6-c-text-input-group__icon svg { display: block !important; }
.zb-log-viewer .pf-v6-c-text-input-group__text-input {
  background: transparent !important;
  border: 0 !important;
  outline: none !important;
  box-shadow: none !important;
  color: #e6e6e6 !important;
  font-size: 12px !important;
  height: 26px !important;
  width: 100%;
  padding-left: 26px !important;
}
.zb-log-viewer .pf-v6-c-text-input-group__text-input::placeholder { color: #6b7280 !important; }

/* 长行要能横向滚动，默认滚动条几乎看不见 */
.zb-log-viewer .pf-v6-c-log-viewer__main,
.zb-log-viewer .pf-v6-c-log-viewer__scroll-container {
  scrollbar-width: thin;
  scrollbar-color: #3a3a3a #0d0d0d;
}
.zb-log-viewer .pf-v6-c-log-viewer__scroll-container::-webkit-scrollbar { height: 10px; width: 10px; }
.zb-log-viewer .pf-v6-c-log-viewer__scroll-container::-webkit-scrollbar-thumb {
  background: #3a3a3a; border-radius: 5px;
}
.zb-log-viewer .pf-v6-c-log-viewer__scroll-container::-webkit-scrollbar-track { background: #0d0d0d; }

/* 搜索按钮（上下跳转/清除） */
.zb-log-viewer .pf-v6-c-log-viewer__header button {
  background: #1c1c1c !important;
  border: 1px solid #333 !important;
  color: #d7d7d7 !important;
  border-radius: 4px !important;
  height: 28px !important;
  min-width: 28px;
  font-size: 12px !important;
  /* PF 默认 align-items:baseline，图标会贴着底边，看着不居中 */
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  padding: 0 !important;
  line-height: 1 !important;
}
.zb-log-viewer .pf-v6-c-log-viewer__header button svg {
  display: block !important;
  margin: 0 auto !important;
}
.zb-log-viewer .pf-v6-c-log-viewer__header button:hover {
  border-color: var(--zb-accent, #0f0f10) !important;
  color: var(--zb-accent, #0f0f10) !important;
}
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
