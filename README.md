# ZebraAdmin

[English](./README.en.md) | 中文

ZebraOps 平台的唯一前端控制台。React 19 + TypeScript + Vite，生产与演示栈中所有请求经 `ZebraGateway`（`4121`）统一入口转发（本地 Vite 开发期除 `/agent/api` 直连 `4125`、`/assistant` 直连 `4126` 外，其余 API 前缀均代理至 `4121`）。
菜单由 RBAC 驱动，黑白灰设计体系，内置小马 AI 助手。

![React](https://img.shields.io/badge/React-19-61dafb?logo=react)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite)
![Ant Design](https://img.shields.io/badge/Ant%20Design-5-0170FE?logo=antdesign)

<!-- zebra-platform-map: 各仓库同一份，改一处要跟着改其余 10 个 -->
> **ZebraOps 平台仓库导航（11 个公开仓，Apache-2.0）。** 官网 <https://zops.org.cn> · 系统文档 <https://zops.org.cn/docs> · 一条命令起全套演示见 [zebraops](https://github.com/ZebraOps/zebraops)（源仓 [ZebraDemo](https://github.com/ZebraOps/zebra-demo)）

| 仓库 / 服务 | 职责 | 端口 |
| --- | --- | --- |
| [ZebraGateway](https://github.com/ZebraOps/zebra-gateway) | 唯一入口：JWT 认证、动态路由、白名单、访问日志 | 4121 |
| [ZebraRBAC](https://github.com/ZebraOps/zebra-rbac) | 用户 / 部门 / 角色 / 权限点 / 菜单树 | 4122 |
| [ZebraCICD](https://github.com/ZebraOps/zebra-cicd) | 应用、构建、发布、K8s 集群与主机 | 4123 |
| [ZebraRAG](https://github.com/ZebraOps/zebra-rag) | 知识库、切片、检索、评测 | 4124 |
| [ZebraAgent](https://github.com/ZebraOps/zebra-agent) | 智能体控制面、MCP 工具面、小马助手 | 4125 / 4126 |
| [ZebraAlert](https://github.com/ZebraOps/zebra-alert) | 告警接入、归一、降噪、值班、事件 | 4127 |
| [ZebraJob](https://github.com/ZebraOps/zebra-job) | 调度内核、多步编排、审批、重试 | 4128 |
| [**ZebraAdmin**](https://github.com/ZebraOps/zebra-admin) | 管理控制台（React，唯一前端） | 4120 |
| [ZebraWeb](https://github.com/ZebraOps/zebra-web) | 对外官网与系统文档（静态多页，双语） | — |
| [ZebraDemo](https://github.com/ZebraOps/zebra-demo) | 一键演示栈源仓（13 容器编排、种子、验收） | 8080 (demo) |
| [zebraops](https://github.com/ZebraOps/zebraops) | 项目门面、架构与运维总文档、同步演示栈 | — |


## 🧭 在平台里的位置

```text
浏览器
  └─ ZebraAdmin（4120，React SPA）
        └─ ZebraGateway（4121，唯一入口：JWT / 动态路由 / 白名单 / 访问日志）
              ├─ ZebraRBAC  4122             用户、角色、权限点、菜单树
              ├─ ZebraCICD  4123             应用、构建、发布、K8s 集群
              ├─ ZebraRAG   4124             知识库、切片、检索、评测
              ├─ ZebraAgent 4125 / 小马 4126 控制面、MCP 工具面、内置小马助手
              ├─ ZebraAlert 4127             告警、事件、值班
              └─ ZebraJob   4128             调度、编排、审批
```

**边界**：只负责界面与交互。

- 权限判定在 ZebraRBAC（前端拿 `/rbac/authorization` 的结果做按钮显隐，真正的拦截在网关和服务端）；
- 发布执行在 ZebraCICD，告警在 ZebraAlert，调度在 ZebraJob——控制台只调用它们，不自己算；
- 不直连数据库：生产期与演示栈由 nginx 统一反代到 `ZebraGateway`（`4121`）；本地开发期由 Vite（`vite.config.ts`）将 `/agent/api` 代理至 `127.0.0.1:4125`、`/assistant` 代理至 `127.0.0.1:4126`，其余所有 API 前缀代理到 `127.0.0.1:4121`。

## 🧱 技术栈

| 分类 | 技术 |
|---|---|
| 框架 | [React 19](https://react.dev/) |
| 构建 | [Vite 6](https://vitejs.dev/) |
| UI | [Ant Design 5](https://ant.design/) + [Pro Components](https://procomponents.ant.design/) |
| 路由 | [React Router v7](https://reactrouter.com/) |
| 状态 | [Zustand 5](https://zustand.docs.pmnd.rs/) |
| CSS | [Tailwind CSS v4](https://tailwindcss.com/) |
| 国际化 | [react-i18next](https://react.i18next.com/)（中 / 英） |
| 图表 | [Recharts](https://recharts.org/) |
| HTTP | [Axios](https://axios-http.com/) |
| 测试 | [Vitest](https://vitest.dev/) + jsdom |
| 多标签页 | [keepalive-for-react](https://github.com/irychen/keepalive-for-react) |

## 🗂️ 功能模块

按「一条告警的生命周期」组织，**7 个一级菜单组（46 个页面菜单项，共 58 个菜单节点）/ 76 条前端路由（52 个实际页面 + 24 条重定向）**：

| 组 | 页面 |
|---|---|
| 总览 | 首页（值班视角，近 24h 告警趋势） · 收藏夹 |
| **告警处置** | 告警中心（含拓扑影响范围关联跳转、一键带 `[现场证据]` 唤起小马研判） · 处置预案（一键同步 **20 条标准预案 + 11 项排障技能**、零副作用沙箱空跑演练） · 任务调度 · 接入映射 · 通知路由 |
| **智能运维** | 事件中心（告警升级联动、一键生成知识库 `draft` 复盘初稿） · **三合一统一审批台**（聚合 `AI 写操作` + `编排预案` + `生产发布` 待办 + 全局标签栏待办角标） · **交互式系统架构拓扑**（`业务服务 / 本地全栈 / 网络架构 / 发布链路` 四视图、动态流动流量线与红色告警脉冲、节点自由拖拽 `localStorage` 持久化、画布平移、光标中心滚轮缩放、全屏检视与节点详情抽屉） · 能力管理（含 **四层权限与爆炸半径透视台** Tab 及 CSV 导出） · 模型配置（主备 `fallback_model_id` 自动故障转移、近 30 天小马+RAG 统一 Token/成本账单、日/月预算配额与只读熔断） · 记忆管理 · MCP |
| 知识库 | 知识检索 · 文档管理 · 集合管理 |
| **发布中心** | 发布任务（含 **发版后观察窗守卫**——命中未静默 P0/P1 告警自动建回滚审批单、不可篡改 SHA-256 证据回执导出） · 项目管理 · 环境配置 · 发布模板（构建 / 部署 / 参数） |
| 基础设施 | 容器集群 · 主机管理 · 代码仓库 · 镜像仓库 · 云厂商 · 语言环境 · 操作审计 |
| **平台管理** | 组织管理 · 菜单权限 · 网关配置 · **平台治理**（请求日志：一键带上下文唤起小马排查 / 审计回放：SHA-256 证据回执导出与 `draft` 复盘初稿生成 / 平台设置：7 组 **35 项**热生效配置） |

菜单结构有两处来源，必须同时改：前端 `src/router/menus.ts`（超管兜底）与数据库
`zebra_rbac.menus`（普通用户实际看到的树）。同步脚本 `python scripts/sync-menus.py`（幂等，
同时重建角色可见性；组节点 path 不能与子节点相同，否则 RBAC 拼树成环）。

## 📁 项目结构

```
src/
├── assets/             # 静态图片与 SVG 图标资源
├── views/              # 17 个业务模块（home / login / org / permission / publish /
│                       #   gateway / knowledge / agent / alert / job / playbooks /
│                       #   mappings / notification / governance / settings / favorites / error）
├── components/         # 20 个复用组件与组件集（ZProTable / LogViewerBox / CodeEditor /
│                       #   CodeDiff / PreflightCard / EvidenceReceiptModal / Xiaoma /
│                       #   XiaomaMascot / PageHead / MarkdownEditor / dashboard / ui …）
├── service/
│   ├── request/        # Axios 封装（信封解析 / token 刷新队列 / 401·400·403 / downloadFile）
│   └── api/            # ~40 个按域拆分的 API 模块（auth / rbac / publish / gateway /
│                       #   knowledge / agent / alert / job / settings）
├── router/             # routes（76 条前端路由：52 个实际页面 + 24 条重定向）/ guard / menus / pageMeta / staticComponents / staticFunctions
├── store/              # 8 个 Zustand store（auth / route / tab / app / theme / xiaoma / favorites / approvals）
├── layouts/            # BaseLayout（侧边栏 + 顶栏 + 多标签页）/ BlankLayout（登录等）
├── hooks/              # usePermission / usePageSize 等
├── lib/                # Tailwind class 合并（cn）等基础辅助函数
├── locales/            # zh-CN / en-US
├── styles/             # zo-tokens.css（设计 token）+ 全局样式
├── typings/            # 全局与 react-router 类型声明（.d.ts）
├── utils/              # 通用工具（logAppend / storage / time / recent / domPatch / evidenceReceipt）
└── test/               # vitest setup
```

## 🚀 快速开始

**环境要求：** Node.js ≥ 20，pnpm ≥ 9

```bash
pnpm install          # 安装依赖
pnpm dev              # 开发服务器，默认 :4120（仅监听 127.0.0.1）
pnpm typecheck        # 类型检查（见下方「tsc -b 是准绳」）
pnpm build            # 生产构建到 dist/
pnpm preview          # 预览构建产物，:9725
pnpm test             # vitest（watch）
pnpm test:ci          # vitest 单次跑 + coverage
```

## ⚙️ 环境变量

开发配置在 `.env`（已从版本库移除，本地用 `.env.example` 复制）：

```env
VITE_BASE_URL=http://127.0.0.1:4121   # 网关地址（dev server 代理目标，不是浏览器直连）
VITE_API_BASE=                        # 浏览器端 baseURL，留空 = 同源走 dev proxy
```

dev server 代理前缀（`vite.config.ts`）：

| 前缀 | 转发 | 说明 |
|---|---|---|
| `/rbac` `/admin` `/route` `/auth` | 网关 | |
| `/cicd` | 网关 | 含 WebSocket（容器终端） |
| `/rag` `/alert/` `/job/` | 网关 | 网关 rewrite 到对应上游 |
| `/agent/api` | `127.0.0.1:4125` | AI 控制面（`rewrite: ^/agent -> ''`；事件 / 审批 / 审计 / 拓扑 / 平台设置 / 账单 / 爆炸半径 / 复盘 / 发版守卫 / 标准预案） |
| `/assistant` | `127.0.0.1:4126` | 小马助手（SSE） |

## ⚠️ 开发注意

1. **dev server（4120）是 HMR 源码**，改完保存即生效，**不要靠 `pnpm build` 验证改动**——`dist/` 不影响 4120 上跑着的页面。验证以打开页面的实际渲染为准；要区分「没改到」与「改到没生效」可 `curl http://127.0.0.1:4120/src/views/xxx.tsx` 看模块返回。
2. **`tsc -b` 是准绳**，`tsc --noEmit` 在项目引用模式下不检查全部工程、会漏错（曾漏过两处让每日自检变红）。本地推送前门禁与跨仓 `check-all.py` 验收均执行 `tsc -b`（`pnpm typecheck`），须 0 错误。
3. **dev 端口必须在网关 CORS 白名单**（4120 / 18080 / `zebra.zops.org.cn` 等）。换端口（如 4132）验收时，非 GET 写操作会 403 且响应体为空——GET 正常、一保存就失败，极具误导性。换回 4120 或把端口加进白名单，别去查 RBAC 权限点。
4. **裸 JSON 服务用 `httpRaw`**：`import { httpRaw as http }`，`http.get(url, params)` 的第二个参数**就是 query 本身**，再包一层 `{ params }` 会变 `params[hours]=24` → 后端 422。多请求并列用 `Promise.allSettled`，别让次要区块拖垮整页。
5. **验证脚本连 4120**：`scripts/check-antd-spacing.py`、`scripts/audit-table-actions.py` 起 headless Chrome 连 dev server，前提是 dev server 在跑。

## 🔐 权限体系

与 ZebraRBAC + ZebraGateway 深度集成，三级权限：

| 级别 | 粒度 | 实现 |
|---|---|---|
| 功能权限 | API（Method + URI） | 网关层拦截，前端无感 |
| 菜单权限 | 页面可见性 | 登录后 `getUserRoutes` 拉动态菜单，路由守卫注入；祖先菜单自动补全；图标后端值优先、`menus.ts` 兜底 |
| 组件权限 | 按钮 / 元素可见性 | `usePermission().hasComp('name')` 条件渲染 |

组件权限命名规范 `{module}_{entity}_{action}`（如 `org_user_add`、`publish_task_cancel`），
注册表在 `src/router/staticComponents.ts`，权限管理页「同步组件」一键推到数据库。
鉴权链路：登录 `POST /rbac/login/access-token` → JWT → `Authorization: Bearer` → 网关验签 + 权限校验 + 路径重写（`/rbac/* → /api/*`）+ 反向代理。

## 🎨 主题与国际化

- **v3 黑白灰设计系统**（Token 定义见 `src/styles/zo-tokens.css`）：暗色底 `#060606` / 卡片 `#191919` / 嵌套 `#232323` / 边框 `#3E3E3E`，亮色 `#F5F5F5 / #FFFFFF / #F0F0F0 / #E5E5E5`，靠明度阶梯分块；主交互强调为黑白对比（亮色 `#111111` / 暗色 `#F5F5F5`），安全橙 `#F97316` 专用于 AI / 小马与暗色高亮强调。语义色（危险 / 警告 / 成功 / 信息）：亮色 `#B42318 / #B45309 / #067647 / #475467`，暗色 `#F97066 / #FDB022 / #47CD89 / #98A2B3`。
- **亮 / 暗主题**一键切换（antd `ConfigProvider` + CSS 设计变量）。
- **中 / 英**切换（react-i18next，语言包 `src/locales/`）。
- 设计规范与 token 见 [`docs/DESIGN-v3.md`](./docs/DESIGN-v3.md)（现行规范）与 [`DESIGN.md`](./DESIGN.md)（v2 历史归档，现行规范以 `docs/DESIGN-v3.md` 为准）。

## 📐 开发约定

- **日志视图统一走 `src/components/LogViewerBox.tsx`**（基于 `@patternfly/react-log-viewer`：行号 / 搜索 / ANSI 着色 / 虚拟滚动 / 自动滚底），不要再写 `<pre>`。增量拉取用 `src/utils/logAppend.ts` 的 `appendLogDedup()` 去重（K8s `SinceSeconds` 秒级精度会重行）。**不要 import `@patternfly/react-core` 的 base.css**——会覆盖 antd 观感。
- **展开行 + 刷新**：表格行可展开、展开区自己发请求时（工作负载→Pod、节点→容器等），父级刷新按钮必须 bump 一个 `refreshToken` 让子级 `useEffect` 重拉，否则用户看到旧数据会以为刷新坏了。切换命名空间 / 行删除 / 抽屉关闭时清空展开态。

## 🧪 测试

- **Vitest + jsdom**：`pnpm test` / `pnpm test:ci`。已覆盖 axios 层（`src/service/request/`）——信封解析、token 刷新队列、401 / 400 / 403 处理与 `_handled` 标记、`httpRaw` 裸通道、`downloadFile` content-type 嗅探。
- **无 E2E**，UI 改动靠截图比对 + CDP 脚本驱动真实浏览器。
- 改完前端**必须**：① `tsc -b` 通过；② 拉一次 Vite 模块 URL 确认 200；③ 截图看行高。

## 🚧 已知限制

- **无 E2E**，回归靠单测 + 手工。
- **表格无虚拟滚动**：单页几千行会卡。
- **移动端只保证「能看、能滚」**，交互未适配。
- **终端无审计记录**：能开终端、能敲命令，但「谁在何时对哪个容器执行了什么」未记录；`k8s:exec` 权限点与全量审计尚未落地。
- **文件上传只落目录不校验**：50MB 上限，无类型 / 路径白名单、不防覆盖；下载无大小限制（内存打 tar，超大目录会顶满 CICD）。
- **K8s Pod 日志增量只到秒级**：`SinceSeconds` 跨秒可能重复 / 漏行，前端按最大重叠行去重兜底。
- **批次执行中不能调顺序**：只在等待 / 未开始时允许；已成功任务固定队首；「从失败处重试」只重跑未成功的任务。
- **凭据接口不回显**（`has_credential` + 空串，留空表示不修改），但库内字段级加密由 CICD 服务负责（`enc:v1:` AES-256-GCM）。

## 🔑 凭据与配置

本仓库**不含任何真实凭据**：本地私密覆盖文件 `.env` / `.env.*.local` 已加入 `.gitignore` 不入库；仓库内跟踪 `.env.example`（本地开发模板）与 `.env.production`（仅包含 `VITE_APP_TITLE`、业务状态码与路由模式等公开构建期常量，不含任何密钥或口令）。本地运行执行 `cp .env.example .env` 后按需调整网关地址即可。

## 🔗 相关仓库

全平台共 11 个公开仓库，以 Apache-2.0 协议托管在 GitHub [`ZebraOps`](https://github.com/ZebraOps) 组织：

| 仓库 | 角色 |
|---|---|
| [zebraops](https://github.com/ZebraOps/zebraops) | 项目门面 + 平台总文档 + 同步演示栈 |
| [zebra-demo](https://github.com/ZebraOps/zebra-demo) | 一键演示栈源仓（13 容器编排 / 种子 / 13 段验收） |
| [zebra-admin](https://github.com/ZebraOps/zebra-admin) | 前端管理控制台（本仓库） |
| [zebra-gateway](https://github.com/ZebraOps/zebra-gateway) | API 网关（鉴权 + 动态路由 + 反向代理） |
| [zebra-rbac](https://github.com/ZebraOps/zebra-rbac) | 身份与权限中心（JWT 签发） |
| [zebra-cicd](https://github.com/ZebraOps/zebra-cicd) | 发布中心 / K8s 执行中枢 |
| [zebra-rag](https://github.com/ZebraOps/zebra-rag) | 知识库与混合检索 |
| [zebra-agent](https://github.com/ZebraOps/zebra-agent) | AI 层：MCP 工具面 + 小马助手 |
| [zebra-alert](https://github.com/ZebraOps/zebra-alert) | 告警接入与响应 |
| [zebra-job](https://github.com/ZebraOps/zebra-job) | 调度与编排 |
| [zebra-web](https://github.com/ZebraOps/zebra-web) | 对外官网与系统文档 |

## 📚 文档

- 设计系统与前端规范：[`docs/DESIGN-v3.md`](./docs/DESIGN-v3.md)（现行 v3 规范）、[`DESIGN.md`](./DESIGN.md)（v2 历史归档，现行规范以 `docs/DESIGN-v3.md` 为准）
- 平台整体架构与运维手册：[`zebra-agent/docs/`](https://github.com/ZebraOps/zebra-agent/tree/main/docs)（ARCHITECTURE / OPERATIONS / ROADMAP）与 [`zebraops/docs/`](https://github.com/ZebraOps/zebraops/tree/main/docs)

## 📄 License

[Apache-2.0](./LICENSE)
