---
version: 2.1
name: ZEBRA INK — ZebraOps Console Design
updated: 2026-11-03
description: 运维控制台的设计系统。黑白灰为底、青绿为唯一信号色、字大而紧、表格小而密。结构参考 VoltAgent/awesome-design-md 中 Sentry 那份（type scale / 8px 节奏 / 密集表格 / 微标题）；「值必须解析到 token、具名文本样式、嵌套圆角」三条硬规则来自 elayadesign/ai-design-skills。品牌仍是 ZEBRA INK 的青绿，不照搬 Sentry 的紫色 + 柠檬绿。
colors:
  accent: "#14B8A6"
  accent-dim: "#0D9488"
  accent-2: "#2DD4BF"
  accent-glow: "rgba(20,184,166,0.20)"
  success: "#10B981"
  warning: "#F59E0B"
  danger: "#EF4444"
  info: "#6366F1"
  bg: "#F8F8F8"
  surface: "#FFFFFF"
  surface-2: "#F3F3F3"
  border: "rgba(0,0,0,0.08)"
  text-1: "#0A0A0A"
  text-2: "#525252"
  text-3: "#A3A3A3"
typography:
  display:  { fontFamily: "Rubik, Outfit, PingFang SC", fontSize: 30px, fontWeight: 700, lineHeight: 1.15, letterSpacing: "-0.02em" }
  h2:       { fontSize: 24px, fontWeight: 600, lineHeight: 1.25 }
  h3:       { fontSize: 20px, fontWeight: 600, lineHeight: 1.3, letterSpacing: "-0.01em" }
  body-lg:  { fontSize: 16px, fontWeight: 400, lineHeight: 1.65 }
  ui:       { fontSize: 14px, fontWeight: 400, lineHeight: 1.5 }
  table:    { fontSize: 13px, lineHeight: 1.45 }
  th:       { fontSize: 12px, fontWeight: 600, letterSpacing: "0.04em" }
  micro:    { fontSize: 11px, fontWeight: 500, letterSpacing: "0.02em" }
  code:     { fontFamily: "JetBrains Mono", fontSize: 12px }
rounded: { sm: 4px, base: 6px, lg: 10px, xl: 12px, pill: 9999px }
spacing: { s1: 4px, s2: 8px, s3: 12px, s4: 16px, s5: 24px, s6: 32px }
---

# Design System: ZEBRA INK

## 1. Overview & Creative North Star

**"ZEBRA INK"** — 纯黑白结构，配一道手术刀式的青绿信号。

斑马纹的隐喻不是装饰，是原则：**高对比 = 高清晰**。运维场景里每个像素都要有用。

三条不可让步：

1. **颜色只表达状态**。青绿 = 活着 / 可操作，红黄 = 危险，其余全黑白灰。颜色一旦用于装饰，危险色就失效了。
2. **信息密度优先**。运维看的是表格、状态、时间戳，一屏能读多少比留白多好看重要。
3. **层级靠字号和字重**，不靠色块。色块抢注意力，字号梯度更安静。

> **v2.0 变更**：字体主栈换为 Rubik（开源，Sentry 同款），字阶改为 30/24/20/16/14/13/12/11，圆角从 3/5/8 放宽到 4/6/10/12，表格改为「小而密」并统一行高策略。理由见第 3、5 节。

## 2. Colors

> **主色的唯一来源是 `--color-primary`**（主题配置写进 `documentElement` 的那个变量）。
> `--zb-accent` / `--zb-accent-dim` / `--zb-accent-glow` / `--zb-accent2` 全部由它 `color-mix` 派生。
> 任何地方都**不许再写死 `#14b8a6` 或 `teal-*` 工具类** —— 一旦写死，换主题就只有菜单变色，
> 按钮/分页/图表仍是青绿（本仓库真实踩过这个坑）。
> 语义色（成功 `#10b981` / 警告 / 危险）保持固定，不跟主色走，否则状态区分会丢。

### 品牌与强调

| Token | Light | Dark | 用途 |
|---|---|---|---|
| `--zb-accent` | `#14B8A6` | `#14B8A6` | 主按钮、选中、链接、开关 |
| `--zb-accent-dim` | `#0D9488` | `#0D9488` | 按下 / hover 深化 |
| `--zb-accent2` | `#2DD4BF` | `#2DD4BF` | 焦点、微高亮 |
| `--zb-accent-glow` | `rgba(20,184,166,.2)` | 同 | 焦点环、选中行底 |

**青绿只有一个含义：可以安全操作。** 不做装饰线、不做图标底色、不做标题色。

### 表面（三层，不要第四层）

`--zb-bg` 页面底 → `--zb-surface` 卡片 → `--zb-surface2` 表头 / 内嵌区
暗色：`#09090B` → `#0F0F11` → `#141416`

### 文字

`--zb-text-1` 标题与表格正文 → `--zb-text-2` 说明 → `--zb-text-3` 元信息（时间、id、单位）

### 语义

| 用途 | 色 | 用法 |
|---|---|---|
| Success | `#10B981` | 发布成功、健康 |
| Warning | `#F59E0B` | 降级、需注意 |
| Danger | `#EF4444` | 失败、高危操作 |
| Info | `#6366F1` | 计数、提示 |

语义色只出现在状态标签和告警里。

## 3. Typography

### 字体族

- **UI / 正文**：`Rubik` → `Outfit` → `PingFang SC` → `Noto Sans SC` → `system-ui`
- **数据 / id / 代码**：`JetBrains Mono`

Rubik 是 SIL OFL 开源字体，含拉丁与西里尔，中文自动回落 PingFang / 思源黑体。

### 字阶

| 角色 | 字号 | 字重 | 行高 | 字距 | 用在哪 |
|---|---|---|---|---|---|
| Display | 30 | 700 | 1.15 | -0.02em | 页面主标题 |
| H2 | 24 | 600 | 1.25 | 0 | 区块标题 |
| H3 | 20 | 600 | 1.3 | -0.01em | 卡片 / 弹框标题 |
| Body-lg | 16 | 400 | 1.65 | 0 | 页面说明段落 |
| UI | 14 | 400 | 1.5 | 0 | 默认正文、控件 |
| Table | 13 | 400 | 1.45 | 0 | 表格正文 |
| TH | 12 | 600 | 1.4 | +0.04em | 表头 |
| Micro | 11 | 500 | 1.35 | +0.02em | 标签、元信息 |
| Code | 12 | 400 | 1.5 | 0 | id、时间戳、代码 |

**规则一**：字号越大，行高越紧、字距越负；字号越小，字距越正。这条让 30px 标题不散、11px 标签不糊。

### 具名文本样式（唯一允许的写法）

**文本只能引用下表的 class，不许在元素上散写 `font-size` / `font-weight` / `line-height` 的组合。**

| 样式 | class | 字号 / 行高 | 字重 | 字距 | 用在哪 |
|---|---|---|---|---|---|
| Page title | `.zb-page__title` | **17 / 1.3** | 700 | 0 | 页面头标题（与 ProTable `headerTitle` 一致） |
| Display | `.zb-text-display` | 30 / 1.15 | 700 | -0.02em | **仅仪表盘 hero** |
| Heading 2 | `.zb-text-h2` | 24 / 1.25 | 600 | -0.01em | 弹框 / 大区块（页面头不用） |
| Heading 3 | `.zb-text-h3` | 20 / 1.3 | 600 | -0.01em | 卡片 / 弹框标题 |
| Body | `.zb-text-body` | 16 / 1.65 | 400 | 0 | 长说明段落 |
| UI | `.zb-text-ui` | 14 / 1.5 | 400 | 0 | 默认正文、控件 |
| Table | `.zb-text-table` | 13 / 1.45 | 400 | 0 | 表格正文 |
| Table strong | `.zb-text-table-strong` | 13 / 1.45 | 500 | 0 | 表格里的行标题（工具名、单号） |
| Caption | `.zb-text-caption` | 12 / 1.45 | 400 | 0 | 表格里的说明文字、次要字段 |
| Table header | `.zb-text-th` | 12 / 1.4 | 600 | +0.04em | 表头 |
| Micro | `.zb-text-micro` | 11 / 1.35 | 500 | +0.02em | 标签、eyebrow、元信息 |
| Code | `.zb-text-code` | 12 / 1.5 | 400 | 0 | id、时间戳、代码（等宽） |

控件字号也收到同一密度：分段器 `13`、Tabs `14`、Alert 标题 `14`、Alert 说明 `12`。

**规则二（硬性）**：**任何字号都必须解析到上表的一档。**

- 禁止 `text-[17px]`、`font-size: 22px`、`1.4rem` 这类值
- 需要的字号不在表里 → 说明这条需求还没进设计系统，**先加一档 token，再用**
- 不是"就近取整"——随手取整会让 11 和 13 逐渐塌成 12，表格密度就没了

改造现有页面时按文件逐个迁移，不要一次性全局替换（会踩到 antd 自有字号）。

### 不要做的

- `display`（30px）不能用于卡片标题——卡片一律 `h3`（20px）
- 表头字距不要超过 `0.06em`，中文会散架
- 表格正文不用 16px——7 列装不下
- 中文不要用 700 字重（回落后会显得脏），600 足够
- 不用斜体（中英文都不行）、不用 900 字重

## 4. Layout

### 间距（8px 基准）

| 位置 | 值 |
|---|---|
| 页面外边距 | `24px`（≤1280px 降为 16px） |
| 卡片内边距 | `24px` |
| 卡片头高度 | `52px` |
| 表格单元内边距 | 上下 `10px` / 左右 `12px` |
| 表单项垂直间距 | `16px` |
| 卡片之间 | `16px` |

### 栅格

内容区自适应，**不设固定最大宽度**——运维表格越宽越好用。列宽策略：

- 文本列：`flex`，允许换行到 2 行
- 短字段列（风险、动作数、开关）：固定宽度
- 密集标签列（动作、验证覆盖）：**固定宽度 + 单行 + 溢出折叠**，见第 5 节

### 圆角与嵌套

只有四档：`4` 标签/小徽章 · `6` 控件 · `10` 卡片 · `12` 弹框。不用 2px，也不用 >12px（胶囊标签和头像除外）。

**嵌套圆角公式**：当一个形状嵌在另一个形状里，且两者之间空隙 **< 32px** 时：

```
inner radius = outer radius − gap
```

- 结果 **≤ 2px** 就视为不做圆角（内层直角或原样）
- 空隙 ≥ 32px 时不套公式，内层用标准档位即可
- 例：外层卡片 `10px` + 内边距 `8px` → 内层 `2px`（视为直角）；外层 `12px` + 内边距 `4px` → 内层 `8px`

实现：`.zb-nest-radius` + `--zb-outer-r` / `--zb-gap` 两个变量。

> 为什么要有这条：卡片里套按钮/选中块时，内层圆角偏大会看起来"糊在一起"，偏小又像另一个组件。公式能让两层共用同一个圆心。

### 留白哲学

**事务性页面（列表、表格、审批）密；说明性页面（详情、事件时间线）疏。**

## 5. Components

### 页面头

```
eyebrow   11px 微标签（可选，等宽 + 大写）
title     17px / 700 主标题 —— 与组织管理等 ProTable 页面一致
desc      13px 一句话说明（max 68ch）
```

> 全站页面标题统一 17px：既有的管理页（组织、用户、角色）都是 ProTable 的 `headerTitle`，agent 页必须跟它们一致，否则一个后台出现两种标题大小。30px 只留给仪表盘 hero。

右上操作组：**主操作唯一**（青绿实心），其余描边或文字按钮。

### 表格（本系统最核心的组件）

| 部位 | 规格 |
|---|---|
| 表头 | 12px / 600 / `text-1` / `surface2` 底，**无分隔线** |
| 行 | 13px，行高 ≈ 44px，hover 时青绿 4% 底 |
| 标签 | 表格内 12px，全局 11px |
| 数字列 | 右对齐 + `tabular-nums` |

**行高必须一致**——这是最容易被忽略、也最显廉价的地方。做法：

1. 标签数量超过 3 个 → 折叠为 `+N` + Popover 展开全部
2. 多档位统计（如验证覆盖）→ 固定宽度 + `flex-nowrap`，超出用 tooltip 说明
3. 说明性文本 `line-clamp-2`，不无限换行

### 标签体系

| 类型 | 表现 |
|---|---|
| 风险 | 中文主文案（只读 / 可写 / 高危）+ 英文小字，灰 / 黄 / 红 |
| 验证强度 | 动作标签后缀：`[强] [中] [弱] [不可验]` |
| 状态 | 浅色实底 + 深色文字，不用描边 |

同一单元格最多两种颜色。

### 按钮

- 高 34px，圆角 6px，字重 600
- 主按钮青绿实心，**无阴影、无渐变**
- 每屏最多一个主按钮

### 分页器（两种形态，一套外观）

系统里有两个分页器，**视觉必须一致**，否则同一个人会觉得是两个产品：

| 场景 | 用什么 | 文件 |
|---|---|---|
| 自写列表（事件中心、时间线） | `<Pager />` | `src/components/Pager.tsx` |
| ProTable / Table | antd `pagination` | 由 `index.css` 里的 `.ant-pagination` 统一改写 |

规格：

- 控件高 **28px**（比按钮矮一档），圆角 6px，字号 13px，数字 `tabular-nums`
- 左：`共 16 条`（数字 600 字重）+ `第 1–10 条`（12px，`--zb-text-2`，不用 `text-3`）
- 文案必须与 antd 版一致（`antdPagination()` 里配置 `showTotal`），否则两套说法像两个模块
- 右：上一页 → 页码 → 下一页 → **每页选择（放最右，与 antd 一致）**；当前页青绿实心白字，其余透明底
- **翻页禁用态**：箭头 `opacity .4`，不可 click；禁用不能靠颜色变淡冒充
- 页码折叠：首尾常驻 + 当前页左右各 1；`···` 点一下跳 5 页（可点，不是装饰）
- 改每页条数 → 回第 1 页；`total` 变化导致当前页越界 → 自动收敛到最后一页
- 容器宽度 < 480px（侧栏卡片）用 `compact`：隐藏每页选择器，只留「共 N 条 / 第 x–y 条 / 页码」
- 默认单行；`flex-wrap` 只作兜底，正常情况下靠 `compact` 降级保证单行（换行会让行高从 28 跳到 54）

## 6. Surfaces & Elevation

分层靠色调，不靠阴影：

- 卡片：`1px solid var(--zb-border)` + `0 2px 8px rgba(0,0,0,.06)`
- 浮层（Modal / Drawer / Dropdown）：antd 默认阴影
- **表格行不加阴影**——会盖住状态色

## 7. Signature Elements

- **Zebra Stripe**：`--zb-stripe`，135° 斜纹，只在 hero 和空状态用
- **Accent Top Bar**：卡片 hover 时 2px `transparent → teal → transparent`
- **Active Sidebar Indicator**：3px 右侧竖条 + 青绿微光
- **Status Dots**：6px 圆点 + 2px 光晕环
- **Logo Block**：4px 圆角方块，青绿渐变，"ZB" 用 JetBrains Mono
- **English Eyebrow**：每页标题上方一行英文小标（`APPROVAL QUEUE` / `USERS` / `DEPLOY TASKS`），11px、`0.13em` 字距、`--zb-text-3`、全大写。作用是在中文标题之上给一个「模块身份」，扫一眼就知道自己在哪一层

### English Eyebrow 的两种落位

| 页面类型 | 怎么加 | 代码 |
|---|---|---|
| 自建页面（智能运维那 6 页） | 页面头三段：eyebrow → `h1` → 说明 | `<div className="zb-page__eyebrow">Approval Queue</div>` |
| ProTable 页面（组织 / 权限 / 发布 / 网关） | 包在 `headerTitle` 里，两行堆叠 | `<ProTableTitle en="Users">用户管理</ProTableTitle>` |

规则：

- 英文全大写、Title Case 输入、不改中文标题 ── 中文标题仍走 i18n `route.*`
- 英文与中文之间 `gap: 4px`，英文行高收紧到 `1`（默认行高会把视觉间距吃掉）
- 卡片头里保留 eyebrow 前面的青绿短横线，但缩短到 14px（页面头是 22px），间距 8px
- 新增页面必须同时给 eyebrow，不允许出现「有标题没英文标」的页面

## 8. Do's & Don'ts

### Do

- 用 `{colors.accent}` 只表达「可操作 / 已选中 / 成功」
- 标题靠字号字重拉层级，不用彩色标题
- 表格密集列折叠成 `+N` + Popover，保持行高一致
- 数字用 `tabular-nums`，列才对得齐
- 说明文字控制在 68 字符宽

### Don't

- 不引入第二个强调色（紫 / 橙 / 粉）
- 不给卡片套彩色描边表示状态，用标签
- 不在表格单元格里堆多行标签区
- 不用 16px 做表格正文
- 不给主按钮加投影或渐变
- 不用圆角 > 12px（除胶囊标签和头像）

## 9. Responsive Behavior

| 断点 | 变化 |
|---|---|
| ≥1440 | 边距 24px，表格全列 |
| 1280–1440 | 边距 16px |
| <1280 | 侧栏收成图标，隐藏次要列（动作数、验证覆盖） |
| <768 | 表格横向滚动，不折行 |

控制台不追求手机端完整功能，只保证「能看、能滚」。

## 10. Iteration Guide

给后续接手的人（或 AI）：

1. **改颜色只改 `src/index.css` 的 `--zb-*` 变量**，不在内联样式写 hex
2. **文本只用 `.zb-text-*` 具名样式**；需要新字号先加 token，不写 `text-[17px]`
3. **新增表格列先判断能否固定宽度**；不能固定就要说明它会挤爆谁
4. **卡片内元素按 `outer − gap` 算圆角**，别让内外两层圆角打架
5. **UI 改完三件套**：`npx tsc --noEmit` → 拉一次 Vite 模块 URL 确认 200 → 截图看行高
6. **不要用脚本生成 `.tsx`**：`\n` 会被转义成真实换行，报 `Unterminated string constant`；用 patch / write_file 直接写
7. **不要在 antd 组件上用 Tailwind 的 `mb-*`/`mt-*`**：Tailwind v4 的 utilities 在 `@layer` 里，antd 的样式是运行时注入的**无层级**样式，无层级优先级高于任何 layer —— 写在 `<Alert className="mb-3">` 上的间距会被压成 0。要么用 wrapper 包一层，要么在 `index.css` 里给组件类统一加间距。**改完跑一次 `python scripts/check-antd-spacing.py --strict`**，它会列出所有静默失效的写法（`!m-0` 这类带 `!` 的除外，它们有效）。

> 这三条（具名样式 / 值必须解析到 token / 嵌套圆角）来自 [`elayadesign/ai-design-skills`](https://github.com/elayadesign/ai-design-skills)。**没有整包装它的原因**：它要求字号一律落在 Tailwind 默认步长上，而我们的 13 / 11 不在步长里，照它执行会把表格密度改成 12，等于推翻已经调好的东西。取规则，不取工具。

## 11. Known Gaps

- **暗色模式已过对比度校验**（主要页面实测 5.8:1 ~ 18.3:1，过 WCAG AA）；但图表配色未纳入体系
- **具名样式已迁移 2 个页面**（能力管理、审批台，含页面头组件）；其余页面仍是 Tailwind 工具类，需逐个文件迁移
- **图表未纳入体系**：首页若有趋势图，配色未定义
- **空状态 / 骨架屏**沿用 antd 默认
- **动效**只有 100ms 过渡，没有统一曲线规范
- **中文字重回落后偏轻**：Rubik 不含中文，回落到系统字体时视觉字重会轻一档，未引入中文专用字体
- **打印样式**未定义
