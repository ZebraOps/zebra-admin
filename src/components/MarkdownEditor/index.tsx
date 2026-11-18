import { useCallback, useRef, useState } from 'react';
import { Button, Segmented, Tooltip, Upload, message } from 'antd';
import {
  BoldOutlined, CodeOutlined, OrderedListOutlined, TableOutlined, UnorderedListOutlined,
  UploadOutlined, EyeOutlined, EditOutlined, FontSizeOutlined, ItalicOutlined,
  LinkOutlined, MinusOutlined, BlockOutlined, FullscreenOutlined, FullscreenExitOutlined,
} from '@ant-design/icons';
import MarkdownView from './view';

/**
 * 通用 Markdown 编辑器（公共组件）。
 *
 * 一次接入、处处复用。目前用它的地方：知识库 → 文档管理（新建/编辑正文）。
 * 后续常见用法见同目录 README.md，一句话示例：
 *   <MarkdownEditor value={v} onChange={setV} rows={14} />
 *   <MarkdownEditor value={v} onChange={setV} toolbar="basic" showUpload={false} />
 *   <MarkdownEditor value={v} readOnly />        // 只读 = 纯预览
 *   <MarkdownView value={v} />                   // 只渲染，不编辑（详情/版本历史）
 *
 * 设计取舍：
 * 1) 不引第三方编辑器库：预览用项目里已有的 react-markdown，样式和「小马」一致；
 *    引 Monaco/TipTap 会让首屏多 300KB+，而这里要的就是「写 Markdown 顺手、能看效果」。
 * 2) 工具栏只放运维文档真用得上的：标题 / 列表 / 代码块 / 表格。不放字号颜色对齐——
 *    正文最终要进切块和检索，花哨格式只是噪音。
 * 3) 快捷键与 GitHub 一致（Ctrl/Cmd+B/I/K、Ctrl+1~3），写 SOP 时手不用离开键盘。
 * 4) 高度只有一处来源：rows 决定编辑区，预览区按同一高度对齐（分栏时两边滚动条同步高度）。
 */

export type MarkdownEditorMode = 'edit' | 'both' | 'preview';

export type MarkdownEditorProps = {
  /** 受控值（可放 Form.Item 里直接当 value/onChange 用） */
  value?: string;
  onChange?: (v: string) => void;
  /** 编辑区行数，同时决定预览区高度 */
  rows?: number;
  placeholder?: string;
  /** 只读：直接渲染预览，不显示编辑区与工具栏 */
  readOnly?: boolean;
  /** 初始视图，默认分栏 */
  defaultMode?: MarkdownEditorMode;
  /** 是否显示「上传 .md」按钮，默认 true */
  showUpload?: boolean;
  /** 上传接受的后缀，默认 .md/.markdown/.txt */
  uploadAccept?: string;
  /** 字数上限：超了只提示、不阻断（正文可能很长，硬截断更糟） */
  maxChars?: number;
  /** 工具栏密度：full=10 个按钮，basic=4 个按钮，none=不显示工具栏 */
  toolbar?: 'full' | 'basic' | 'none';
  /** 是否显示底部字数/快捷键提示 */
  showFooter?: boolean;
  /** 自定义上传处理：返回 false 表示已自行处理（例如上传到对象存储后插入链接） */
  onUploadFile?: (file: File) => boolean | Promise<boolean>;
  className?: string;
  'aria-label'?: string;
};

type Snippet = {
  key: string;
  icon: React.ReactNode;
  title: string;
  before: string;
  after?: string;
  /** 按行前缀插入（标题/列表/引用），而不是包裹选区 */
  line?: boolean;
  group: 'full' | 'basic';
};

const SNIPPETS: Snippet[] = [
  { key: 'h2', icon: <FontSizeOutlined />, title: '标题（Ctrl+1~3）', before: '## ', line: true, group: 'basic' },
  { key: 'bold', icon: <BoldOutlined />, title: '加粗（Ctrl+B）', before: '**', after: '**', group: 'basic' },
  { key: 'italic', icon: <ItalicOutlined />, title: '斜体（Ctrl+I）', before: '*', after: '*', group: 'full' },
  { key: 'code', icon: <BlockOutlined />, title: '行内代码（Ctrl+`）', before: '`', after: '`', group: 'full' },
  { key: 'codeblock', icon: <CodeOutlined />, title: '代码块', before: '```bash\n', after: '\n```', group: 'basic' },
  { key: 'ul', icon: <UnorderedListOutlined />, title: '无序列表', before: '- ', line: true, group: 'basic' },
  { key: 'ol', icon: <OrderedListOutlined />, title: '有序列表', before: '1. ', line: true, group: 'full' },
  { key: 'quote', icon: <MinusOutlined />, title: '引用', before: '> ', line: true, group: 'full' },
  { key: 'link', icon: <LinkOutlined />, title: '链接（Ctrl+K）', before: '[', after: '](https://)', group: 'full' },
  { key: 'table', icon: <TableOutlined />, title: '表格', before: '| 步骤 | 命令 |\n| --- | --- |\n| 1 | kubectl get pods |', line: true, group: 'full' },
];

const MODE_OPTIONS = [
  { value: 'edit', label: <span><EditOutlined /> 编辑</span> },
  { value: 'both', label: '分栏' },
  { value: 'preview', label: <span><EyeOutlined /> 预览</span> },
];

export default function MarkdownEditor({
  value = '',
  onChange,
  rows = 14,
  placeholder,
  readOnly = false,
  defaultMode = 'both',
  showUpload = true,
  uploadAccept = '.md,.markdown,.txt',
  maxChars,
  toolbar = 'full',
  showFooter = true,
  onUploadFile,
  className,
  'aria-label': ariaLabel,
}: MarkdownEditorProps) {
  const [mode, setMode] = useState<MarkdownEditorMode>(defaultMode);
  const [fullscreen, setFullscreen] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const text = value || '';
  const overLimit = typeof maxChars === 'number' && text.length > maxChars;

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

  const readFile = useCallback(async (file: File) => {
    // 自定义处理优先（例如上传到对象存储后插入图片/链接）
    if (onUploadFile) {
      const shouldDefault = await onUploadFile(file);
      if (!shouldDefault) return false;
    }
    const accept = uploadAccept.split(',').map((s) => s.trim().replace(/^\./, '')).join('|');
    if (accept && !new RegExp(`\\.(${accept})$`, 'i').test(file.name)) {
      message.warning(`只支持 ${uploadAccept} —— PDF、Word 请先转成 Markdown，否则切块会碎`);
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
  }, [onChange, onUploadFile, text, uploadAccept]);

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

  // 只读：不渲染编辑器外壳，直接把渲染结果交出去（详情页/版本历史用）
  if (readOnly) {
    return <MarkdownView value={text} maxHeight={rows * 21 + 24} className={className} />;
  }

  const visibleSnippets = toolbar === 'none' ? [] : SNIPPETS.filter(
    (s) => toolbar === 'full' || s.group === 'basic',
  );

  return (
    <div className={`zb-md${fullscreen ? ' zb-md--fs' : ''}${className ? ` ${className}` : ''}`} aria-label={ariaLabel}>
      {toolbar !== 'none' && (
        <div className="zb-md__bar">
          {visibleSnippets.map((s) => (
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
          {showUpload && (
            <>
              <div className="zb-md__sep" />
              <Upload accept={uploadAccept} showUploadList={false} beforeUpload={readFile}>
                <Button size="small" type="text" icon={<UploadOutlined />}>上传</Button>
              </Upload>
            </>
          )}
          <div className="zb-md__right">
            <Segmented
              size="small"
              value={mode}
              onChange={(v) => setMode(v as MarkdownEditorMode)}
              options={MODE_OPTIONS}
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
      )}

      <div className={`zb-md__body${mode === 'both' && !fullscreen ? ' is-both' : ''}${fullscreen ? ' is-fs' : ''}`}>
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
              if (file) { e.preventDefault(); void readFile(file); }
            }}
          />
        )}
        {mode !== 'edit' && (
          <div className="zb-md__preview" style={fullscreen ? undefined : { height: rows * 21 + 24 }}>
            <MarkdownView
              value={text}
              emptyText="（预览为空，左侧写点什么）"
              className="zb-mdv--inline"
            />
          </div>
        )}
      </div>

      {showFooter && (
        <div className="zb-md__foot">
          <span className={overLimit ? 'zb-md__over' : undefined}>
            {text.length} 字符{maxChars ? ` / ${maxChars}` : ''} · {text.split('\n').length} 行
            {overLimit ? ' · 已超出上限' : ''}
          </span>
          <span>支持 Markdown · Ctrl+B 加粗 · Ctrl+K 链接 · 可拖入文件</span>
        </div>
      )}
    </div>
  );
}

export { default as MarkdownView } from './view';
export type { MarkdownViewProps } from './view';
