# MarkdownEditor（公共组件）

知识库正文、版本历史、以及以后任何「让用户写 Markdown / 展示 Markdown」的地方都用它，
**不要各自再写一套 ReactMarkdown 配置或自己的 textarea**——样式会各歪各的。

## 两种用法

```tsx
import MarkdownEditor, { MarkdownView } from '@/components/MarkdownEditor';
```

### 1. 可编辑（写 SOP / 复盘 / 说明）

```tsx
const [value, setValue] = useState('');

<MarkdownEditor value={value} onChange={setValue} rows={14} placeholder="# 标题" />
```

放进 antd Form 里直接当受控字段（组件遵循 `value` / `onChange` 约定）：

```tsx
<Form.Item name="content" label="正文（Markdown）" rules={[{ required: true }]}>
  <MarkdownEditor rows={14} />
</Form.Item>
```

### 2. 只读展示（详情页 / 版本历史 / 卡片摘要）

```tsx
<MarkdownView value={doc.content} maxHeight={320} emptyText="（暂无内容）" />
```

或直接用编辑器的只读模式（省一层判断）：

```tsx
<MarkdownEditor value={doc.content} readOnly />
```

## 参数

| 参数 | 默认 | 说明 |
|---|---|---|
| `value` / `onChange` | `''` | 受控值；可直接用于 Form.Item |
| `rows` | `14` | 编辑区行数，**同时决定预览区高度**（两栏等高） |
| `placeholder` | — | 占位文案 |
| `readOnly` | `false` | 只渲染预览，不显示工具栏与编辑区 |
| `defaultMode` | `'both'` | `'edit' \| 'both' \| 'preview'`，初始视图 |
| `toolbar` | `'full'` | `'full'`（10 个按钮）/ `'basic'`（4 个）/ `'none'` |
| `showUpload` | `true` | 是否显示上传按钮 |
| `uploadAccept` | `.md,.markdown,.txt` | 允许的后缀；其它类型会提示转 Markdown |
| `onUploadFile` | — | 自定义上传处理，返回 `false` 表示已自行处理 |
| `maxChars` | — | 字数上限，超出**只提示不截断** |
| `showFooter` | `true` | 底部字数/快捷键提示 |
| `className` | — | 透传自定义样式类名 |
| `'aria-label'` | — | 无障碍标签（透传至编辑器根容器 `aria-label`） |

快捷键：`Ctrl/Cmd+B` 加粗、`I` 斜体、`K` 链接、`` ` `` 行内代码、`1~3` 标题。
支持把 `.md` 文件**直接拖进编辑区**；当 `toolbar !== 'none'` 时，工具栏右侧内置**全屏编辑/预览切换**按钮（`FullscreenOutlined` / `FullscreenExitOutlined`，挂载 `.zb-md--fs` 与 `.is-fs` 样式撑满视口并覆盖 `rows` 固定高度）。

## 设计约束（改之前先看）

1. **不引第三方编辑器库**。预览用项目已有的 `react-markdown` + `remark-gfm`，
   样式与「小马」回答一致。引 Monaco / TipTap 会让首屏多 300KB+。
2. **颜色一律走设计变量（`--zo-*` / 兼容别名 `--zb-*`），禁止写死亮色 hex**。曾经预览区写死 `bg-white` + `slate` 色，
   暗色主题下变成一块白板，正文浅色压上去完全看不见。
3. **非全屏态高度只有一处来源**：`rows`（全屏切换激活 `.zb-md--fs` / `.is-fs` 时自动放开 `rows` 高度限制撑满视口）。平时不要再用 CSS 给编辑区/预览区钉死 `height`，
   否则分栏时两边滚动条会错位。
4. **工具栏只放运维文档真用得上的语法**。加字号、颜色、对齐会让正文变成噪音——
   这些内容最终要进切块和检索，格式越花，检索质量越差。
5. 表格/代码块/引用/链接的渲染样式统一在 `src/index.css` 的 `.zb-mdv` 段里，
   改一处所有使用方一起变。

## 已知边界

- **不支持粘贴图片**。预览支持 `![](url)` 外链图片，但平台没有图床；
  需要图片时用外链，或通过 `onUploadFile` 自行上传后插入链接。
- 不做所见即所得（WYSIWYG）。这是刻意的：SOP 的价值在结构清晰，不在排版花哨。
