# ZebraAdmin

[English](./README.en.md) | 中文

基于 React 19 + TypeScript + Vite 构建的现代化运维管理平台前端。

## 现状速览（2026-11-23）

| 项 | 现状 |
|---|---|
| 页面 | 40+ 页，7 组菜单；告警处置一条线 5 页（告警中心 / 处置预案 / 任务调度 / 接入映射 / 通知路由） |
| 主题色 | 预设色都过了 3:1；自定义色对比不足时保留色相自动加深并提示（不再静默退回墨色） |
| 设计 | v3 黑白灰；语义色 2026-11-23 换成干净色值（危险 `#B42318` / 警告 `#B45309` / 成功 `#067647` / 信息 `#475467`） |
| 表格状态 | 表内语义标签 = 6px 圆点 + 主文字色（危险级别留 6% 淡底）；表外仍是色块 |
| 深色 | 底 `#080808` / 卡片 `#131313` / 嵌套 `#1B1B1B` / 边框 `#2E2E2E`，靠明度阶梯 + 边框分块 |
| 破坏性动作 | 删除类文字按钮去边框去底色，hover 才加淡红；确认弹窗的「确定」是实底墨色 |
| 告警 | 告警中心顶部「进行中事件」卡片（L4 聚合：一次故障一个事件，可人工关闭） |
| 审批 | 「审批路由」抽屉：按域名/方法/关键字/任务名决定谁该批，带试算；待审批表有「该谁批」列 |
| 编排 | 每个步骤可设「重试 / 间隔(s)」；只对瞬时故障生效，任务级「重试次数」是整单重跑 |
| 值班 | 支持「仅工作日」轮换 + 节假日/调休维护（日历上非工作日淡化标「休」） |
| 值班 | 通知路由页「联系人绑定」：值班人 → 飞书 open_id，推送时真的 @ 到人 |
| 告警中心 | 支持多选批量确认 / 批量静默（上限 200；已恢复禁选；静默只停推不改状态） |
| 首页 | SRE 视角有「近 24 小时告警趋势」（真数据，来自 `/alert/api/metrics/series`）；通知路由页有「通道健康度」 |
| 类型检查 | **`npx tsc -b` 是准绳**；`tsc --noEmit` 会漏（2026-11-23 就是它漏过两处错误让每日自检变红） |

## 页面与菜单（2026-11-22 重排）

菜单按「一条告警的生命周期」组织，7 组：

| 组 | 页面 |
|---|---|
| 总览 | 首页（值班视角） |
| **告警处置** | 告警中心 · 处置预案 · 任务调度 · 接入映射 · 通知路由 |
| 智能运维 | 事件中心 · 审批中心 · 系统架构 · 能力管理 · 模型配置 · 记忆管理 · MCP |
| 知识库 | 知识检索 · 文档管理 · 集合管理 |
| 发布中心 | 发布任务 · 项目管理 · 环境配置 · 发布模板（构建/部署/参数） |
| 基础设施 | 容器集群 · 主机管理 · 代码仓库 · 镜像仓库 · 云厂商 · 语言环境 · 操作审计 |
| 平台管理 | 组织 · 菜单权限 · 网关配置 · 平台治理 · 平台设置 |

菜单结构有两处来源，必须同时改：前端 `src/router/menus.ts`（超管兜底）与数据库
`zebra_rbac.menus`（普通用户实际看到的树）。同步脚本：`python scripts/sync-menus.py`
（幂等，同时重建角色可见性；组节点 path 不能与子节点相同，否则 RBAC 拼树会成环）。

UI 规范见 `docs/DESIGN-v3.md`：token 在 `src/styles/zo-tokens.css`，页面头由布局层统一渲染
（元数据在 `src/router/pageMeta.ts`），表格/按钮/分页等 antd 规格全局收口。



![React](https://img.shields.io/badge/React-19-61dafb?logo=react)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite)
![Ant Design](https://img.shields.io/badge/Ant%20Design-5-0170FE?logo=antdesign)

## ✨ 技术栈

| 分类      | 技术                                                                                      |
| --------- | ----------------------------------------------------------------------------------------- |
| 框架      | [React 19](https://react.dev/)                                                            |
| 构建工具  | [Vite 6](https://vitejs.dev/)                                                             |
| UI 组件库 | [Ant Design 5](https://ant.design/) + [Pro Components](https://procomponents.ant.design/) |
| 路由      | [React Router v7](https://reactrouter.com/)                                               |
| 状态管理  | [Zustand 5](https://zustand.docs.pmnd.rs/)                                                |
| CSS       | [Tailwind CSS v4](https://tailwindcss.com/)                                               |
| 国际化    | [react-i18next](https://react.i18next.com/)（支持中/英文切换）                            |
| 图表      | [Recharts](https://recharts.org/)                                                         |
| HTTP      | [Axios](https://axios-http.com/)                                                          |
| 多标签页  | [keepalive-for-react](https://github.com/irychen/keepalive-for-react)                     |

## 🗂️ 功能模块

- **工作台** — 数据统计仪表盘，构建/部署趋势图、状态饼图
- **组织管理** — 部门、岗位、职位、用户
- **权限管理（RBAC）** — 菜单、角色、功能权限、组件权限、用户组、授权管理
- **系统管理** — 系统菜单、角色、用户、用户组、授权
- **发布中心** — 构建任务、**项目管理**（项目列表 / 应用管理）、模板配置（构建/部署模板）、环境配置
  - **构建任务 → Git 引用**：选完应用+环境后按部署配置的构建源自动列分支或标签（默认分支自动选中）
  - **发布任务页**：状态/应用/环境筛选 + 5s 自动刷新；新建前有「发布参数检查卡」（缺项禁用提交、可跳转到该补的页面）
  - **任务详情**：状态时间线、发布版本、回滚来源、本次改动的资源、历史版本列表（可回滚到任意版本）、构建日志
  - **取消**：进行中的任务在列表与详情都能取消（`CANCELLED` 是终态，不会被改回 FAILED）
  - **批量发布**：同一环境多应用按选择顺序串行执行；失败即停 / 继续发剩余；批次抽屉看进度、取消整批、
    **从失败处重试**（只重跑未成功的任务）、**调整未执行任务的顺序**（执行中禁止调整）
  - **应用管理 → 部署配置**：定义每个「应用 × 环境」的模板、镜像、集群、命名空间与两个策略开关；
    支持复制到其它环境；行内「历史」查看谁在什么时候改了什么
- **基础设施** — 代码仓库、镜像仓库、云服务商、集群管理、节点管理、开发语言
  - **代码仓库**：管理 Git 站点（本地/云上 × GitLab/GitHub/Gitee/Gitea，含自建），行内与表单内都能「测试连接」；
    **同步仓库**会读取站点仓库列表写入项目列表（新建/更新，不删除），同步前二次确认、完成后可直接跳转到项目列表；
    操作列四项平铺：测试连接 / 同步仓库 / 编辑 / 删除
  - **凭据一律「只写不读」**：节点私钥与密码、K8s Token 与客户端私钥、镜像仓库密码、云服务商 AK/SK
    在列表与详情接口都返回空串 + `has_credential` 标记，表单里留空表示不修改
  - **集群管理 → 工作负载工作台**：以工作负载（Deployment/StatefulSet/DaemonSet）为单位展示就绪副本、
    CPU/内存（metrics.k8s.io，未采集显示「未采集」而非 0%）、异常摘要；命名空间是可搜索下拉；
    **行内展开即可看到该工作负载的 Pod**（服务端分页 10/20/50/100，按 Pod 名或 IP **服务端过滤**）
  - **Pod 抽屉**：日志（含上一次容器、刷新、2 秒跟随 + 跨轮询去重、全屏）、事件、
    **交互式终端**（xterm.js + WebSocket + SPDY，真 TTY、可 resize）、
    **文件上传/下载**（目录也能打包下载）、**重启工作负载**、**小马诊断**
  - **小马诊断上下文包**：服务端组装工作负载状态 + **优先挑选异常 Pod**（未就绪/有重启/容器非 running/有过退出码，
    最多 10 个 + 2 个正常作对照）+ 事件 + 日志尾 8KB + 指标 + `recent_deploys` + `trace_id`
  - **节点管理**：主机与容器两级；**SSH 交互式终端**（xterm.js → WebSocket → Go x/crypto/ssh → sshd）、
    **进入容器 / 查看容器日志**（刷新 + 跟随 + 去重 + 全屏）、节点与容器内的**文件上传/下载**
- **网关管理** — 路由规则、白名单
- **知识库** — 三个页面：文档管理 / 集合管理 / 智能问答
  - **文档管理**：列表（类型/状态/集合/关键字筛选）、新建/编辑（CodeMirror 正文编辑器）、发布（真的重建切片）、删除、
    **切片预览**（序号/字数/是否向量化/正文，解释「录进去了为什么搜不到」）、**ZIP 批量导入**（≤50 文件，逐文件成败）、
    **版本历史**（列表 + 看某版本正文 + 回滚，回滚后自动重建切片）、单文件上传
  - **集合管理**：CRUD + `chunk_size` / `chunk_overlap`（按集合切，草稿也可随时改）
  - **智能问答**：**流式输出**（先出处、再逐字吐答案，显示「首字 X.Xs」）、出处折叠卡片（相似度/命中路径/章节位置）、
    拒答态单独提示（「知识库里没有相关内容」不上答案）、**召回调试** tab（只检索不调 LLM，可切 hybrid / rerank，
    显示相似度与重排分，用于排查「为什么这条没被召回」）
- **平台设置**（`/settings`）— 平台配置中心：**6 组 21 项**（模型与向量 / 检索与答案 / 入库与切片 / 发布策略 / 权限与会话 / 功能开关），
  敏感项只写不读（显示掩码尾号），标注「需重启」的项改完要重启对应服务；30 秒热生效
- **个人中心** — 改密码、改头像；非管理员只显示自己有的组件权限（管理员显示全量，不逐项列组件名）

## 📁 项目结构

```
src/
├── assets/             # 静态资源
├── components/
│   └── CountdownButton.tsx  # 倒计时确认删除按钮（Popconfirm + 3s 倒计时）
├── hooks/
│   └── usePermission.ts     # 组件权限检查 Hook（hasComp 方法）
├── layouts/            # 布局组件
│   ├── BaseLayout.tsx  # 主布局（侧边栏 + 顶栏 + 多标签页）
│   ├── BlankLayout.tsx # 空白布局（登录页等）
│   └── components/     # GlobalSider / GlobalHeader / GlobalTab / GlobalBreadcrumb
├── locales/            # i18n 语言包（zh-CN / en-US）
├── router/
│   ├── routes.tsx      # 路由配置（懒加载）
│   ├── guard.tsx       # 路由守卫（鉴权 + 动态菜单注入）
│   ├── menus.ts        # 静态菜单（图标兜底数据源）
│   ├── staticComponents.ts  # 静态组件权限注册表（38 个按钮权限）
│   └── staticFunctions.ts   # 静态功能权限注册表
├── service/
│   ├── request/        # Axios 封装（拦截器统一处理 400/403 错误弹窗）
│   └── api/            # 模块化 API（auth / route / rbac / publish / gateway）
├── store/              # Zustand 状态
│   ├── auth.ts         # 登录态、用户信息、权限（functions/menus/components）
│   ├── route.ts        # 动态菜单、路由转换、图标兜底
│   ├── tab.ts          # 多标签页管理（首页始终置顶）
│   ├── app.ts          # 全局应用状态
│   └── theme.ts        # 主题切换
├── typings/            # 全局类型声明
├── views/              # 页面视图
│   ├── home/           # 工作台
│   ├── login/          # 登录
│   ├── error/          # 403 / 404 / 500
│   ├── org/            # 组织管理（已集成组件权限）
│   ├── permission/     # 权限管理（已集成组件权限）
│   ├── system/         # 系统管理
│   ├── publish/        # 发布管理
│   └── gateway/        # 网关管理（已集成组件权限）
└── App.tsx
```

## 🧭 在 ZebraOps 中的位置

平台的唯一前端。所有页面都走网关拿数据（`VITE_API_BASE` 指向网关，不是直连后端服务）。

**业务页**：用户 / 角色 / 权限点 / 菜单 / 组织 / 岗位 / 发布中心（仓库、应用、环境、模板、部署）/ 镜像仓库 / K8s 集群 / 机器。

**AI 页**（`/agent/*`）：事件台、审批台、能力管理、模型配置、MCP 服务器、记忆。

**小马入口**：右上角机器人图标，全局抽屉，任何页面都能召唤；对话里可开「写模式」，写操作会走审批台。

> 视觉规范见仓库根目录 [`DESIGN.md`](./DESIGN.md)：配色、字阶、间距、表格密度、Do's & Don'ts、Known Gaps。

---

## 🚀 快速开始

**环境要求：** Node.js ≥ 20，pnpm ≥ 9

```bash
# 安装依赖
pnpm install

# 启动开发服务器（默认端口 4120）
pnpm dev

# 类型检查
pnpm typecheck

# 生产构建
pnpm build

# 预览构建产物（端口 9725）
pnpm preview
```

### 本地开发时的三个坑

**1. 4120 是 Vite dev server，不是构建产物。** 本地栈里跑的是 `node_modules/vite/bin/vite.js --port 4120`，页面直接从源码经 HMR 提供。改完源码保存就生效，**不需要 build**。

**2. `pnpm build` 只产出 `dist/`，不影响 4120 上跑着的页面。** 把 build 当成"验证改动生效"的手段会得到错误结论：改完看不到，往往以为是缓存，其实 `dist/` 里有、dev server 也早就热更新了，只是自己看错了表格/位置。验证一律以打开页面的实际渲染为准。

**3. 验证脚本量的是 dev server 的实时结果。** `scripts/check-antd-spacing.py`、`scripts/audit-table-actions.py` 都是起 headless Chrome 连 4120，所以它们反映当前源码，前提是 dev server 还在跑。

排查顺序建议：源码 → dev server 返回的模块（`curl http://127.0.0.1:4120/src/views/xxx.tsx | grep 关键文案`）→ 页面渲染。第二步能立刻区分"没改到"和"改到了但没生效"。

**4. 换了 dev 端口，所有写操作会 403（GET 却正常）。**
网关的 CORS 白名单是硬编码的（`ZebraGateway/main.go`：4120、18080、`zebra.zops.org.cn` 等）。
浏览器对非 GET 请求一律带 `Origin`，端口不在白名单 → gin-cors 直接返回 **403 且响应体为空**。
现象极具误导性：列表能查（GET 无 Origin 校验），一保存就失败，看着像「接口没权限」。
临时起在 4132 之类的端口验收时，要么换回 4120，要么把端口加进白名单——别去查 RBAC 权限点。

**5. 后端 helper 名别想当然。** 本项目的裸 JSON 实例在 `service/api/*` 里是
`import { httpRaw as http }`：写 `httpRaw.get(...)` 会 `ReferenceError`（整页白屏，
只弹一个「加载失败」）；`httpRaw.get(url, params)` 的第二个参数**就是 query 本身**，
再包一层 `{ params }` 会变成 `params[hours]=24`，后端 422，`Promise.all` 整体 reject，
页面所有数据变空。多个请求并列时用 `Promise.allSettled`，别让次要区块拖垮整页。

## ⚙️ 环境变量

在项目根目录创建 `.env.local` 文件（已在 `.gitignore` 中）：

```env
# 后端服务地址
VITE_BASE_URL=http://localhost:4121
```

内置代理转发规则（`vite.config.ts`）：

| 前缀     | 用途          |
| -------- | ------------- |
| `/rbac`  | RBAC 权限服务 |
| `/admin` | 管理后台服务  |
| `/cicd`  | CI/CD 服务    |
| `/route` | 网关路由服务  |
| `/auth`  | 认证服务      |

## 🔌 后端服务

本项目配套以下后端服务（均在 ZebraOps 项目根目录）：

| 服务                                  | 说明                               |
| ------------------------------------- | ---------------------------------- |
| [ZebraRBAC](../ZebraRBAC)             | Python FastAPI，权限/用户/角色管理 |
| [ZebraCICD](../ZebraCICD)             | Go，CI/CD 流水线管理               |
| [ZebraGateway](../ZebraGateway)       | Go，API 网关管理                   |
| [ZebraDeployment](../ZebraDeployment) | Docker Compose 部署脚本            |

## 🔐 权限体系集成

前端与 ZebraRBAC + ZebraGateway 深度集成，实现三级权限控制：

### 鉴权流程

```
登录 → POST /rbac/login/access-token → JWT Token
    │
请求 → Authorization: Bearer <token>
    │
    ▼
ZebraGateway（:4121）
    ├── 白名单放行
    ├── JWT 验证 + RBAC 权限校验
    ├── 路径重写（/rbac/* → /api/*）
    └── 反向代理到上游服务
```

### 三级权限模型

| 级别     | 控制粒度               | 前端实现                                            |
| -------- | ---------------------- | --------------------------------------------------- |
| 功能权限 | API 接口（Method+URI） | 网关层拦截，前端无感知                              |
| 菜单权限 | 页面可见性             | 动态菜单 `getUserRoutes`，路由守卫自动注入          |
| 组件权限 | 按钮/元素可见性        | `usePermission().hasComp('permission_name')` 条件渲染 |

### 动态菜单

- 登录后调用 `GET /rbac/route/getUserRoutes` 获取当前用户可见菜单
- 后端自动补全祖先菜单（子菜单有权限则父菜单自动可见）
- 图标优先取后端返回值，为空时从静态菜单 `menus.ts` 兜底
- 首页（`/home`）对所有角色始终可见

### 组件权限系统

本项目实现了完整的**组件级别权限控制**，可以精确控制每个按钮的可见性：

#### 权限命名规范

格式：`{module}_{entity}_{action}`

| 模块       | 前缀         | 示例                                         |
| ---------- | ------------ | -------------------------------------------- |
| 组织管理   | `org_`       | `org_user_add`, `org_dept_edit`              |
| 权限管理   | `permission_`| `permission_role_delete`, `permission_menu_sync` |
| 网关管理   | `gateway_`   | `gateway_route_add`, `gateway_whitelist_delete` |
| 发布管理   | `publish_`   | `publish_app_deploy`, `publish_task_cancel`  |
| 系统管理   | `system_`    | `system_config_edit`                         |

#### 使用方式

```tsx
import { usePermission } from '@/hooks/usePermission';

function MyPage() {
  const { hasComp } = usePermission();
  
  return (
    <div>
      {/* 条件渲染按钮 */}
      {hasComp('org_user_add') && (
        <Button type="primary" icon={<PlusOutlined />}>
          新增用户
        </Button>
      )}
      
      {/* ProTable 操作列中使用 filter(Boolean) 过滤 */}
      {[
        hasComp('org_user_edit') && <Button key="edit">编辑</Button>,
        hasComp('org_user_delete') && <Button key="del" danger>删除</Button>
      ].filter(Boolean)}
    </div>
  );
}
```

#### 静态权限注册

在 `src/router/staticComponents.ts` 中维护全局组件权限清单（共 38 个），支持一键同步到后端：

```typescript
export const staticComponents: StaticComponent[] = [
  { component_name: 'org_user_add', comp_desc: '新增用户', group_name: '组织管理' },
  { component_name: 'org_user_edit', comp_desc: '编辑用户', group_name: '组织管理' },
  // ... 更多权限
];
```

在**权限管理 → 组件管理**页面点击"同步组件"按钮，自动调用 `POST /rbac/components/sync` 将静态权限同步到数据库。

#### 已集成的页面

| 页面                  | 权限控制                                            |
| --------------------- | --------------------------------------------------- |
| 组织管理 - 用户       | add / edit / delete                                 |
| 组织管理 - 部门       | add / edit / delete                                 |
| 组织管理 - 职位       | add / edit / delete                                 |
| 组织管理 - 岗位       | add / edit / delete                                 |
| 权限管理 - 用户组     | add / edit / delete                                 |
| 权限管理 - 角色       | add / edit / delete                                 |
| 权限管理 - 菜单       | add / delete / sync                                 |
| 权限管理 - 功能       | add / delete / sync                                 |
| 权限管理 - 组件       | add / delete / sync                                 |
| 权限管理 - 授权       | edit / delete（角色授权）                           |
| 网关管理 - 路由       | add / edit / delete / reload                        |
| 网关管理 - 白名单     | add / delete                                        |

### 公共组件

- **CountdownButton**：替代原生 Popconfirm 的删除确认组件，点击"确定"后 3 秒倒计时自动执行，防止误操作
- **usePermission Hook**：从 Zustand store 读取用户权限，提供 `hasComp(name: string)` 方法检查组件权限

## 🎨 主题与国际化

- 支持 **亮色 / 暗色** 主题切换（顶栏一键切换，基于 Ant Design `ConfigProvider` + CSS 设计变量）
- 主色调为 **Carbon Amber** 风格（橙色 `#f97316`），深色模式采用纯碳黑背景
- 支持 **中文 / English** 切换（`react-i18next`，语言包位于 `src/locales/`）

## �️ 开发工具

### ZebraOps 代码生成器

项目配备了专用的代码生成 Skill（位于 `/.github/skills/zebraops-generator/`），可快速生成：

- ✅ **完整 CRUD 页面** — ProTable + Modal 表单 + 权限控制
- ✅ **后端 API 接口** — FastAPI 路由 + CRUD + 数据库迁移
- ✅ **React 组件** — TypeScript + Ant Design 集成
- ✅ **网关路由** — Go Gin Handler + 权限检查
- ✅ **权限批量注册** — 组件权限 + 功能权限

**使用方式：** 在 VS Code Copilot Chat 中输入

```
/zebraops-generator 创建设备管理页面,包含设备名称、IP地址、状态字段
```

详见：[ZebraOps Generator 快速指南](../.github/skills/zebraops-generator/README.md)

## �📄 License

[Apache-2.0](./LICENSE)

## 🧪 测试与质量现状

- `npx tsc -b` 必须为 0 错误（CI 前置条件）。**`tsc --noEmit` 不够**：项目引用模式下它不检查全部工程，`tsc -b` 才会真正报错。
- **无单元测试 / 无 E2E**。UI 改动靠截图比对 + CDP 脚本驱动真实浏览器验证。
- 改完前端**必须**：① `tsc` 通过；② 拉一次 Vite 模块 URL 确认 200（`curl -o /dev/null -w "%{http_code}" http://127.0.0.1:4120/src/views/...`）；③ 截图看行高。

> 教训：`tsc` 通过 ≠ Vite 能编译。用脚本生成 `.tsx` 时 `\n` 会被转义成真实换行，报 `Unterminated string constant`；源码一律用编辑器/patch 直接写。

## 📜 日志展示规范（统一走 LogViewerBox）

平台上所有「看日志」的地方一律用 `src/components/LogViewerBox.tsx`，不要再写 `<pre>`。

```tsx
<LogViewerBox text={logText} loading={logLoading} height={520} autoScroll={follow} />
```

它封装的是 `@patternfly/react-log-viewer`，提供：行号、关键字搜索（`1/N` + 上下跳转）、
ANSI 着色、虚拟滚动、横向滚动、自动滚底。

### 增量拉取（跟随最新）

后端日志接口统一支持 `since`（unix 秒）：

- 首次 / 刷新：`tail=500&since=0` → 整段替换
- 跟随：`since=<上次返回的 since>` → 只回增量，前端追加

拼接必须用 `src/utils/logAppend.ts` 的 `appendLogDedup()`。原因：K8s 的
`SinceSeconds` 精度只到秒、容器日志 `--since` 也有边界重合，不去重会出现重复行。

### 三条硬规则

1. **不要 import `@patternfly/react-core/dist/styles/base.css`** —— 它会覆盖 antd 的
   按钮/表单/表格，整个后台观感会崩。只引 `react-log-viewer/dist/css/log-viewer.css`。
2. **不引 base.css 就要自己补样式**：`pf-m-match` 没背景色（等于没高亮）、
   搜索框只有 18px 高、`__icon` 与输入框都定位在 left:0（放大镜压住占位文字）、
   导航按钮 `align-items: baseline`（图标贴底）。这些覆盖都写在 `LogViewerBox` 的
   `OVERRIDE_CSS` 里，改动时一次改完，别在业务页里散着写。
3. **弹窗要有全屏**：标题栏放展开/收起按钮，全屏时宽度 98%、日志区高度
   `calc(100vh - 2xx px)`。

新增一个日志视图时照这个顺序接：`<Modal>` 标题带全屏 → 工具条放「刷新 / 跟随最新」→
`<LogViewerBox>` 渲染 → 跟随时用 `appendLogDedup` 追加。

## 🔄 展开行与刷新（父级刷了子级也得刷）

凡是「表格行可以展开、展开区自己发请求」的地方（工作负载 → Pod 列表、
定时任务 → Job 记录、节点 → 容器列表……），父级的「刷新」按钮**必须把子级一起带上**：

```tsx
// 父级
const [refreshToken, setRefreshToken] = useState(0);

<Button loading={loading} onClick={async () => {
  await loadParent(namespace);
  setRefreshToken((t) => t + 1);   // ← 关键：子级跟着重拉
}}>刷新</Button>

// 子级
useEffect(() => { /* 拉数据 */ }, [..., refreshToken]);
```

三个必须做到的点：

1. **子级重拉要显式触发**。子组件各自持有 `useState` 和 `useEffect`，父级重新拉数据
   不会让它们重跑——用户刚删过 Pod / 刚发过版，目光就在展开区，看到旧数据会以为
   「刷新按钮坏了」，只能关掉抽屉重开。
2. **按钮要有 `loading`**，并且**在头部显示上次刷新时间**（`14:59:57`）。
   请求 200ms 就返回、数据又没变化时，没有反馈就等于没有功能。
3. **展开态要跟着生命周期清理**：切换命名空间、行被删除、抽屉关闭时清空。

同类坑：只想刷「当前页」而不是「父表」时，别把 `refreshToken` 塞进父级的
`useEffect` 依赖里，否则会连带重置分页和筛选。

## ⚠️ 已知限制

- **无自动化测试**，回归靠手工。
- **表格无虚拟滚动**：单页几千行会卡。
- **移动端只保证「能看、能滚」**，交互未适配。
- **暗色模式已过对比度校验**（主要页），但图表配色未纳入体系。
- **批次执行中不能调顺序**：只在等待/未开始时允许调整；已成功的任务固定队首（重试不重跑）；「从失败处重试」只重跑未成功的任务。
- **任务列表没有按批次筛选**：批次多了只能靠列表里的「批次 N」标记认。
- **antd 间距检查是脚本级的**（`scripts/check-antd-spacing.py --strict`），只能发现 `mb-*`/`mt-*` 这类明显混用。
- **终端没有审计记录**：能开终端、能敲命令，但没记录「谁在何时对哪个容器执行了什么」；共享环境下这是硬伤，`k8s:exec` 权限点与全量审计尚未落地。
- **文件上传只落目录不校验**：50MB 上限，但无文件类型/路径白名单、不防覆盖；下载无大小限制（内存打 tar，超大目录会顶满 CICD）。
- **K8s Pod 日志增量只到秒级**：`SinceSeconds` 跨秒可能重复/漏行，前端按最大重叠行去重兜底。
- **多副本健康检查未实测**：`health_check_all_pods=true` 的路径没在真实多副本应用上跑过。
- **凭据仍是明文存储**：只是接口不回显（`has_credential` + 空串），数据库字段未做字段级加密。
- **操作列布局用脚本巡检**：`scripts/audit-table-actions.py`（需先起 Chrome 远程调试端口），检查格内溢出 / 末按钮超格 / 可滚动但未固定；`--strict` 返回非 0。

---

## 🔐 凭据与配置

本仓库**不含任何真实凭据**：

- `.env` / `deploy/local/stack.env` 已从版本库移除并加入 `.gitignore`，只保留 `.env.example` / `stack.env.example` 模板。
- 配置文件（`config/configs.yaml`）中的 `DatabaseURL`、`JWTSecret`、`JenkinsPass`、`GitLabToken`、`redis.password` 等字段已清空，一律由环境变量注入。
- 需要本地运行时：`cp .env.example .env` 后填自己的值。

| 变量 | 用途 |
|---|---|
| `SECRET_KEY` / `ZEBRA_GW_APP_JWTSECRET` | JWT 签名密钥，RBAC 与 Gateway 必须一致 |
| `PG_*` / `ZEBRA_APP_DATABASEURL` | PostgreSQL 连接 |
| `ZEBRA_APP_JENKINSPASS`、`ZEBRA_APP_GITLABTOKEN` | 外部系统凭据 |

> 历史提交里可能仍残留早期明文口令。仓库为私有，但**建议轮换** Jenkins / GitLab / PG 口令，并把轮换后的值只放在本地 `.env`。

## 🔗 相关仓库

平台按仓库拆分，均托管在私有 GitLab（ZebraOps 组）：

| 仓库 | 角色 |
|---|---|
| [ZebraAdmin](https://gitlab.com/zebra-ops/zebra-admin) | 前端控制台 |
| [ZebraGateway](https://gitlab.com/zebra-ops/zebra-gateway) | API 网关（鉴权 + 反向代理） |
| [ZebraRBAC](https://gitlab.com/zebra-ops/zebra-rbac) | 身份与权限中心 |
| [ZebraCICD](https://gitlab.com/zebra-ops/zebra-cicd) | 发布 / K8s 执行中枢 |
| [ZebraRAG](https://gitlab.com/zebra-ops/zebra-rag) | 知识库与检索 |
| [ZebraAgent](https://gitlab.com/zebra-ops/zebra-agent) | AI 层：MCP 工具面 + 小马助手 |

## 📚 文档

- 设计系统与前端规范：`DESIGN.md`
- 平台总览、AI Native 改造记录、运维手册：Notion「ZebraOps」空间
- 本机落地笔记（含踩坑记录）：Obsidian vault `NumaStudio/300_Engineering/zebra-ops/`
