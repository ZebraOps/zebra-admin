# ZebraOps 黑白灰主题（Ink Theme）

> 品牌句：**黑白分明，运维有道。** / Distinctive Clarity, Masterful Operations.
> 落地目标：全站一次性去掉色相，强调靠**反白**而不是换颜色。

## 一、强调色：默认黑白两色，允许用户自定义

| 模式 | 默认强调色 | 主按钮 | 变量 |
|---|---|---|---|
| 浅色 | 墨 `#0F0F10` | 黑底白字 | `--zb-accent` / `--color-primary` |
| 深色 | 纸 `#F2F2EF` | 白底黑字 | 同上（`--zb-on-accent` 同时翻转） |

**默认值不是强制**：用户在「主题配置 → 主题色」里可以挑 8 个常用色或任意自定义色，
存在 `zebra_admin_primaryColor`；删掉这个 key（点「恢复默认」）就回到跟随明暗的墨/纸。

实现要点（`src/store/theme.ts`）：

- `customColor: string | null`，`null` = 跟随明暗；`primaryColor = customColor ?? accentFor(dark)`。
- `onAccentFor(hex)` 用 WCAG 相对亮度算前景色：亮底给墨字、暗底给白字。
  这样用户挑浅色（比如纸白）时主按钮不会变成白底白字。
- `syncAccentToDom(dark, custom)` 同时写 `--color-primary` 与 `--zb-on-accent` 两个内联变量；
  CSS 里 `.ant-btn-primary { color: var(--zb-on-accent, #fff) !important }` 统一消费。
- 主题抽屉（`ThemeDrawer`）恢复取色：8 个预设色 + `ColorPicker` + 「恢复默认」。
  预设第一个是墨（默认），其余是彩色，用户要彩色就自己挑，不再默认给彩色。

## 二、官方四色（唯一色板）

| 角色 | 色值 | 用在哪 |
|---|---|---|
| 黑 | `#0A0A0A` | 主视觉、品牌、深色模式底、浅色模式主按钮 |
| 白 | `#FFFFFF` | 内容空间（浅色底/卡片）、深色模式强调色与主文字 |
| 灰 | `#777777` | 层次、辅助信息、说明文字、占位符（浅色模式） |
| 深灰 | `#202020` | 产品展示、数据面板、卡片（深色模式） |

派生规则（只在需要层次时用，不引入第五个色相）：

- 浅色：底/卡 `#FFFFFF`，卡内层次 `#F4F4F4`，边框 `rgba(10,10,10,.12)`，正文 `#202020`，辅助 `#777777`。
- 深色：底 `#0A0A0A`，卡片/面板 `#202020`，卡内层次（表头等）`#2A2A2A`，边框 `rgba(255,255,255,.12)`，正文 `#FFFFFF`，辅助 `#999999`。
- `#777777` 压在白底是 4.48:1（AA 线附近），压在 `#202020` 上只有 3.6:1，所以深色模式把「灰」这一级提亮到 `#999999`（5.7:1）。
- 语义色（面积 < 5%）：success `#54785F` / warning `#8E6F3C` / danger `#9C4F48`；深色 `#86A48D` / `#C2A56D` / `#C8827B`。
- 状态**底色**一律中性灰（覆盖 `color*Bg`），不铺色块。

## 三、antd 侧的三个坑

1. `colorPrimary` 只改一处不够：`index.css:379` 有一条历史遗留的
   `.ant-btn-primary { color: #fff !important }`，会把深色下的纸白按钮写成白字（白字压白底 = 看不见）。
   现在它读 `var(--zb-on-accent, #fff)`，随明暗自翻转。**改主按钮文字色只改这一条。**
2. 不要用 `components.Button.primaryColor` 去翻——它同时作用在文字按钮上，浅色下会把文字按钮刷白。
3. xterm 终端是 canvas 绘制，CSS 变量进不去；`NodeTerminal.tsx` / `PodTerminal.tsx` 各写一套
   单色 + 低饱和 ANSI（红绿仍可辨），改终端观感只改这两处 theme。

## 四、写死颜色怎么处理

- 组件里能用变量的地方一律换 `var(--zb-*)`（topology SVG、HomeCharts、KPI、日志页…）。
- antd 的彩色预设 Tag（`<Tag color="purple|gold|cyan">` 40 余处）不逐个改，
  在 `index.css` 末尾做一层映射：
  `purple/magenta/geekblue/cyan/blue/lime/green → 中性灰`，`gold/orange/volcano → warning`，`red → danger`。

## 五、验收方式

```bash
npx tsc --noEmit && npx vite build      # 必须双绿
```
浅色 / 深色各看一遍「构建任务」页：
主按钮底色与文字必须互补（`#0F0F10/白` 或 `#F2F2EF/黑`），标签不出现紫/青/蓝。
证据图：`docs/theme-evidence/light-tasks.png`、`docs/theme-evidence/dark-tasks.png`。

## 六、已知未做

- 首页 SRE 视角的图表依赖 K8s 数据，开发库为空时只出骨架屏，**图表配色未在真实数据下复检**（配色代码已换变量）。
- 用户头像（Admin）是用户自传图片，保留本色。
- 自定义色是「个人偏好」，只存本机 localStorage，不写平台配置、不跨设备同步；
  深色模式下若用户偏挑了近黑色，主按钮会变成黑底白字（能看清，但贴合度靠用户自己判断）。
- 状态语义色仍带极低饱和色相（判断为「状态必须有区分度」的取舍，见上）。

### 强调色与底色的对比保护（必读）

自定义强调色会被拿去画「菜单选中底色、主按钮底色、链接文字」，所以它必须和**当前模式的页面底色**拉开距离。
`uiAccentFor(custom, dark)` 做了这件事：对比度 < 3:1 时，交互用的强调色退回当前模式的墨/纸，
但仍然保留用户选的颜色（`customColor`），切到另一模式会自动恢复。
典型场景：深色模式下选「黑」，不加保护就会得到黑底黑字的选中菜单和白字浮在空中的主按钮。

`ThemeDrawer` 的第一个色块不是色值，是「默认 · 跟随明暗」（`resetPrimaryColor`），
避免用户想「要黑色」时把 `#0A0A0A` 写进存储、切到深色后自己看不见。
