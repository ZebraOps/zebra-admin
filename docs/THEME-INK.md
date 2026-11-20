# ZebraOps 黑白灰主题（Ink Theme）

> 品牌句：**黑白分明，运维有道。** / Distinctive Clarity, Masterful Operations.
> 落地目标：全站一次性去掉色相，强调靠**反白**而不是换颜色。

## 一、只有两个强调色

| 模式 | 强调色 | 主按钮 | 变量 |
|---|---|---|---|
| 浅色 | 墨 `#0F0F10` | 黑底白字 | `--zb-accent` / `--color-primary` |
| 深色 | 纸 `#F2F2EF` | 白底黑字 | 同上（`--zb-on-accent` 同时翻转） |

强调色**不再由用户自选**——`src/store/theme.ts` 里 `primaryColor` 由明暗模式推导，
主题抽屉（`ThemeDrawer`）原来的取色器与 8 个彩色预设已删除，只留一段说明。
旧版本存在 `localStorage` 的彩色主色在启动时 `localStg.remove('primaryColor')` 清掉，
否则老用户下次打开还是青绿。

## 二、灰阶与语义色

- 底：`#F8F8F8` / 面：`#FFFFFF` / 面 2：`#F3F3F3`（深色：`#09090B` / `#111114` / `#16161A`）
- 文字：`#0A0A0A` / `#525252` / `#737373`（深色反向提亮，`--zb-text-3` 从 `#a3a3a3` 提到 `#737373` 是为过对比度）
- 状态色（允许存在，面积 < 5%）：success `#54785F`、warning `#8E6F3C`、danger `#9C4F48`、info `#5F6B72`；
  深色提亮一档（`#86A48D` / `#C2A56D` / `#C8827B` / `#9B9B96`）。
- 状态**底色**一律中性灰（`colorSuccessBg`/`colorErrorBg`… 覆盖为 `rgba(15,15,16,.05)`），
  不再出现「浅粉底红字」「浅绿底绿字」的色块。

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
- 状态语义色仍带极低饱和色相（判断为「状态必须有区分度」的取舍，见上）。
