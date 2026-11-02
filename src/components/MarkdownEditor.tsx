import { useCallback, useMemo, useRef, useState } from 'react';
import { Button, Segmented, Space, Tooltip, Upload, message } from 'antd';
import {
  BoldOutlined, CodeOutlined, OrderedListOutlined, TableOutlined, UnorderedListOutlined,
  UploadOutlined, EyeOutlined, EditOutlined, FontSizeOutlined
} from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * 轻量 Markdown 编辑器：左边编辑、右边实时预览，工具栏插入常用语法，支持上传 .md 文件。
 * 不引第三方编辑器库——预览用的是项目里已有的 react-markdown，渲染风格和「小马」回答一致。
 */

type Props = {
  value?: string;
  onChange?: (v: string) => void;
  rows?: number;
  placeholder?: string;
};

const SNIPPETS: { key: string; icon: React.ReactNode; title: string; before: string; after?: string; line?: boolean }[] = [
  { key: 'h2', icon: <FontSizeOutlined />, title: '标题', before: '## ', line: true },
  { key: 'bold', icon: <BoldOutlined />, title: '加粗', before: '**', after: '**' },
  { key: 'ul', icon: <UnorderedListOutlined />, title: '无序列表', before: '- ', line: true },
  { key: 'ol', icon: <OrderedListOutlined />, title: '有序列表', before: '1. ', line: true },
  { key: 'code', icon: <CodeOutlined />, title: '代码块', before: '```\n', after: '\n```' },
  { key: 'table', icon: <TableOutlined />, title: '表格', before: '| 列1 | 列2 |\n| --- | --- |\n| 值1 | 值2 |', line: true }
];

export default function MarkdownEditor({ value = '', onChange, rows = 10, placeholder }: Props) {
  const [mode, setMode] = useState<'edit' | 'both' | 'preview'>('both');
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const text = value || '';

  const insert = useCallback((snippet: typeof SNIPPETS[number]) => {
    const el = areaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const selected = text.slice(start, end);
    const body = snippet.line && selected ? selected.split('\n').map((l) => snippet.before + l).join('\n')
      : snippet.line ? snippet.before
        : snippet.before + (selected || '') + (snippet.after || '');
    const next = text.slice(0, start) + body + text.slice(end);
    onChange?.(next);
    requestAnimationFrame(() => {
      if (!el) return;
      const caret = start + body.length;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }, [onChange, text]);

  const readFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (text.trim() && !window.confirm('编辑器里已有内容，上传会覆盖。继续？')) return;
      onChange?.(content);
      message.success(`已载入 ${file.name}（${content.length} 字符）`);
    };
    reader.readAsText(file);
    return false;                 // 阻止 antd Upload 自己发请求
  }, [onChange, text]);

  const preview = useMemo(() => (
    <div className="zb-markdown max-h-[320px] overflow-auto rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-800">
      {text.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            table: (props) => (
              <div className="my-2 overflow-x-auto">
                <table className="w-full border-collapse text-[13px]" {...props} />
              </div>
            ),
            th: (props) => <th className="border border-slate-300 bg-slate-100 px-2 py-1 text-left" {...props} />,
            td: (props) => <td className="border border-slate-300 px-2 py-1 align-top" {...props} />,
            code: (props) => <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px]" {...props} />,
            h1: (props) => <h1 className="mb-2 mt-3 text-base font-semibold" {...props} />,
            h2: (props) => <h2 className="mb-1 mt-3 text-sm font-semibold" {...props} />,
            h3: (props) => <h3 className="mb-1 mt-2 text-[13px] font-semibold" {...props} />,
            ul: (props) => <ul className="my-1 list-disc pl-5" {...props} />,
            ol: (props) => <ol className="my-1 list-decimal pl-5" {...props} />,
            p: (props) => <p className="my-1 leading-relaxed" {...props} />
          }}
        >
          {text}
        </ReactMarkdown>
      ) : <span className="text-slate-400">（预览为空）</span>}
    </div>
  ), [text]);

  return (
    <div className="rounded-md border border-slate-200">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 px-2 py-1">
        {SNIPPETS.map((s) => (
          <Tooltip key={s.key} title={s.title}>
            <Button size="small" type="text" icon={s.icon} onClick={() => insert(s)} />
          </Tooltip>
        ))}
        <div className="mx-1 h-4 w-px bg-slate-300" />
        <Upload accept=".md,.markdown,.txt" showUploadList={false} beforeUpload={readFile}>
          <Button size="small" type="text" icon={<UploadOutlined />}>上传 .md</Button>
        </Upload>
        <div className="ml-auto">
          <Segmented
            size="small"
            value={mode}
            onChange={(v) => setMode(v as typeof mode)}
            options={[
              { value: 'edit', label: <span><EditOutlined /> 编辑</span> },
              { value: 'both', label: '分栏' },
              { value: 'preview', label: <span><EyeOutlined /> 预览</span> }
            ]}
          />
        </div>
      </div>

      <div className={`grid gap-0 ${mode === 'both' ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {mode !== 'preview' && (
          <textarea
            ref={areaRef}
            value={text}
            rows={rows}
            placeholder={placeholder}
            onChange={(e) => onChange?.(e.target.value)}
            className="w-full resize-y border-0 p-3 font-mono text-[13px] leading-relaxed outline-none"
            style={{ minHeight: 160 }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const file = e.dataTransfer.files?.[0];
              if (file) { e.preventDefault(); readFile(file); }
            }}
          />
        )}
        {mode !== 'edit' && (
          <div className={`p-2 ${mode === 'both' ? 'border-l border-slate-200' : ''}`}>{preview}</div>
        )}
      </div>
      <div className="border-t border-slate-100 px-3 py-1 text-[11px] text-slate-400">
        支持 Markdown（表格、代码块、列表）；可拖入 .md 文件或点「上传 .md」。
      </div>
    </div>
  );
}
