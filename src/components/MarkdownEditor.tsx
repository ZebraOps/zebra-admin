import { useCallback, useMemo, useRef, useState } from 'react';
import { Button, Segmented, Tooltip, Upload, message } from 'antd';
import {
  BoldOutlined, CodeOutlined, OrderedListOutlined, TableOutlined, UnorderedListOutlined,
  UploadOutlined, EyeOutlined, EditOutlined, FontSizeOutlined, ItalicOutlined,
  LinkOutlined, MinusOutlined, BlockOutlined, FullscreenOutlined, FullscreenExitOutlined,
} from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * 轻量 Markdown 编辑器：左边编辑、右边实时预览，工具栏插入常用语法，支持上传 .md 文件。
 * 不引第三方编辑器库——预览用项目里已有的 react-markdown，渲染风格和「小马」回答一致。
 *
 * 三个刻意的设计：
 * 1) 工具栏只放「运维文档真正会用到的」：标题 / 列表 / 代码块 / 表格。
 *    不放字号、颜色、对齐这类富文本按钮——正文最终要进切块和检索，花哨格式只会变成噪音。
 * 2) 快捷键与 GitHub 一致（Ctrl/Cmd+B/I/K、Ctrl+1~3），写 SOP 时手不用离开键盘。
 * 3) 预览区高度按 rows 对齐编辑区，否则分栏里一边高一边矮、滚动条各滚各的。
 */

type Props = {
  value?: string;
  onChange?: (v: string) => void;
  rows?: number;
  placeholder?: string;
};

type Snippet = {
  key: string;
  icon: React.ReactNode;
  title: string;
  before: string;
  after?: string;
  /** 按行前缀插入（标题/列表/引用），而不是包裹选区 */
  line?: boolean;
};

const SNIPPETS: Snippet[] = [
  { key: 'h2', icon: <FontSizeOutlined />, title: '标题（Ctrl+1~3）', before: '## ', line: true },
  { key: 'bold', icon: <BoldOutlined />, title: '加粗（Ctrl+B）', before: '**', after: '**' },
  { key: 'italic', icon: <ItalicOutlined />, title: '斜体（Ctrl+I）', before: '*', after: '*' },
  { key: 'code', icon: <BlockOutlined />, title: '行内代码（Ctrl+`）', before: '`', after: '`' },
  { key: 'codeblock', icon: <CodeOutlined />, title: '代码块', before: '```bash\n', after: '\n```' },
  { key: 'ul', icon: <UnorderedListOutlined />, title: '无序列表', before: '- ', line: true },
  { key: 'ol', icon: <OrderedListOutlined />, title: '有序列表', before: '1. ', line: true },
  { key: 'quote', icon: <MinusOutlined />, title: '引用', before: '> ', line: true },
  { key: 'link', icon: <LinkOutlined />, title: '链接（Ctrl+K）', before: '[', after: '](https://)' },
  { key: 'table', icon: <TableOutlined />, title: '表格', before: '| 步骤 | 命令 |\n| --- | --- |\n| 1 | kubectl get pods |', line: true },
];

export default function MarkdownEditor({ value = '', onChange, rows = 14, placeholder }: Props) {
  const [mode, setMode] = useState<'edit' | 'both' | 'preview'>('both');
  const [fullscreen, setFullscreen] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const text = value || '';

  /** 在光标处插入片段；有选区时按语义包裹，行类片段给每一行加前缀 */
  const apply = useCallback((before: string, after = '', line = false) => {
    const el = areaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const selected = text.slice(start, end);

    let body: string;
    if (line) {
      body = selected ? selected.split('\n').map((l) => before + l).join('\n') : before;
    } else {
      body = before + (selected || '') + after;
    }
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
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      message.warning('只支持 .md / .markdown / .txt —— PDF、Word 请先转成 Markdown，否则切块会碎');
      return false;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (text.trim() && !window.confirm('编辑器里已有内容，上传会覆盖。继续？')) return;
      onChange?.(content);
      message.success(`已载入 ${file.name}（${content.length} 字符）`);
    };
    reader.onerror = () => message.error('读取文件失败');
    reader.readAsText(file);
    return false; // 阻止 antd Upload 自己发请求
  }, [onChange, text]);

  /** 与 GitHub 一致的快捷键 */
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'b') { e.preventDefault(); apply('**', '**'); }
    else if (k === 'i') { e.preventDefault(); apply('*', '*'); }
    else if (k === 'k') { e.preventDefault(); apply('[', '](https://)'); }
    else if (k === '`') { e.preventDefault(); apply('`', '`'); }
    else if (k === '1' || k === '2' || k === '3') { e.preventDefault(); apply(`${'#'.repeat(Number(k))} `, '', true); }
  };

  const preview = useMemo(() => (
    <div className="zb-md__preview" style={fullscreen ? undefined : { height: rows * 21 + 24 }}>
      {text.trim() ? (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            table: (props) => (
              <div className="zb-md__table">
                <table {...props} />
              </div>
            ),
            a: (props) => <a {...props} target="_blank" rel="noreferrer noopener" />,
          }}
        >
          {text}
        </ReactMarkdown>
      ) : <span className="zb-md__empty">（预览为空，左侧写点什么）</span>}
    </div>
  ), [text, rows, fullscreen]);

  return (
    <div className={`zb-md${fullscreen ? ' zb-md--fs' : ''}`}>
      <div className="zb-md__bar">
        {SNIPPETS.map((s) => (
          <Tooltip key={s.key} title={s.title}>
            <Button
              size="small"
              type="text"
              icon={s.icon}
              aria-label={s.title}
              onClick={() => apply(s.before, s.after, s.line)}
            />
          </Tooltip>
        ))}
        <div className="zb-md__sep" />
        <Upload accept=".md,.markdown,.txt" showUploadList={false} beforeUpload={readFile}>
          <Button size="small" type="text" icon={<UploadOutlined />}>上传 .md</Button>
        </Upload>
        <div className="zb-md__right">
          <Segmented
            size="small"
            value={mode}
            onChange={(v) => setMode(v as typeof mode)}
            options={[
              { value: 'edit', label: <span><EditOutlined /> 编辑</span> },
              { value: 'both', label: '分栏' },
              { value: 'preview', label: <span><EyeOutlined /> 预览</span> },
            ]}
          />
          <Tooltip title={fullscreen ? '退出全屏' : '全屏编辑'}>
            <Button
              size="small"
              type="text"
              aria-label="全屏编辑"
              icon={fullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
              onClick={() => setFullscreen((v) => !v)}
            />
          </Tooltip>
        </div>
      </div>

      <div className={`zb-md__body${mode === 'both' ? ' is-both' : ''}`}>
        {mode !== 'preview' && (
          <textarea
            ref={areaRef}
            value={text}
            rows={rows}
            placeholder={placeholder}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={onKeyDown}
            className="zb-md__area"
            spellCheck={false}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const file = e.dataTransfer.files?.[0];
              if (file) { e.preventDefault(); readFile(file); }
            }}
          />
        )}
        {mode !== 'edit' && preview}
      </div>

      <div className="zb-md__foot">
        <span>{text.length} 字符 · {text.split('\n').length} 行</span>
        <span>支持 Markdown · Ctrl+B 加粗 · Ctrl+K 链接 · 可拖入 .md 文件</span>
      </div>
    </div>
  );
}
