# ZebraAdmin

[中文](./README.md) | English

The single frontend console for the ZebraOps platform. React 19 + TypeScript + Vite; in production and the demo stack every request flows through `ZebraGateway` (`4121`), while in local Vite dev `/agent/api` proxies directly to `127.0.0.1:4125` and `/assistant` to `127.0.0.1:4126` (all other API prefixes proxy to `127.0.0.1:4121`). Menus are RBAC-driven, the design system is black/white/gray, and a built-in AI assistant ("Xiaoma") is available on every page.

![React](https://img.shields.io/badge/React-19-61dafb?logo=react)
![Vite](https://img.shields.io/badge/Vite-6-646cff?logo=vite)
![Ant Design](https://img.shields.io/badge/Ant%20Design-5-0170FE?logo=antdesign)

<!-- zebra-platform-map: identical in all 11 repos; change one, change them all -->
> **ZebraOps platform map (11 public repos, Apache-2.0).** Website <https://zops.org.cn> · Docs <https://zops.org.cn/docs> · One-command full demo: [zebraops](https://github.com/ZebraOps/zebraops) (source: [ZebraDemo](https://github.com/ZebraOps/zebra-demo))

| Repo / Service | Responsibility | Port |
| --- | --- | --- |
| [ZebraGateway](https://github.com/ZebraOps/zebra-gateway) | Single entry: JWT auth, dynamic routes, allowlist, access log | 4121 |
| [ZebraRBAC](https://github.com/ZebraOps/zebra-rbac) | Users, departments, roles, permission points, menu tree | 4122 |
| [ZebraCICD](https://github.com/ZebraOps/zebra-cicd) | Applications, builds, releases, K8s clusters and hosts | 4123 |
| [ZebraRAG](https://github.com/ZebraOps/zebra-rag) | Knowledge base, chunking, retrieval, evaluation | 4124 |
| [ZebraAgent](https://github.com/ZebraOps/zebra-agent) | Agent control plane, MCP tool surface, XiaoMa assistant | 4125 / 4126 |
| [ZebraAlert](https://github.com/ZebraOps/zebra-alert) | Alert ingest, normalize, noise control, on-call, incidents | 4127 |
| [ZebraJob](https://github.com/ZebraOps/zebra-job) | Scheduler kernel, multi-step orchestration, approvals, retries | 4128 |
| [**ZebraAdmin**](https://github.com/ZebraOps/zebra-admin) | Web console (React, the only frontend) | 4120 |
| [ZebraWeb](https://github.com/ZebraOps/zebra-web) | Public website & system docs (static multi-page, bilingual) | — |
| [ZebraDemo](https://github.com/ZebraOps/zebra-demo) | One-command demo stack source (13 containers, seed, acceptance) | 8080 (demo) |
| [zebraops](https://github.com/ZebraOps/zebraops) | Project front door, operations & governance docs, synced demo stack | — |

## 🧭 Position in the Platform

```text
Browser
  └─ ZebraAdmin (4120, React SPA)
        └─ ZebraGateway (4121, single entry: JWT / dynamic routes / allowlist / access log)
              ├─ ZebraRBAC   4122   Users, roles, permission points, menu tree
              ├─ ZebraCICD   4123   Applications, builds, releases, K8s clusters
              ├─ ZebraRAG    4124   Knowledge base, chunking, retrieval, evaluation
              ├─ ZebraAgent  4125   Control plane, MCP tool surface, Xiaoma (4126)
              ├─ ZebraAlert  4127   Alerts, incidents, on-call
              └─ ZebraJob    4128   Scheduling, orchestration, approvals
```

**Boundary**: UI and interaction only.

- Permission checks live in ZebraRBAC (the frontend uses `/rbac/authorization` only to show/hide buttons; real enforcement happens at the gateway and backend services);
- Release execution runs in ZebraCICD, alerting in ZebraAlert, and scheduling in ZebraJob — the console calls them and performs no domain execution itself;
- Never connects directly to databases: in production and the demo stack, nginx proxies every API prefix to `ZebraGateway` (`4121`); in local Vite dev (`vite.config.ts`), `/agent/api` proxies to `127.0.0.1:4125` and `/assistant` to `127.0.0.1:4126`, while all other API prefixes proxy to `127.0.0.1:4121`.

## 🧱 Tech Stack

| Category | Technology |
|---|---|
| Framework | [React 19](https://react.dev/) |
| Build | [Vite 6](https://vitejs.dev/) |
| UI | [Ant Design 5](https://ant.design/) + [Pro Components](https://procomponents.ant.design/) |
| Routing | [React Router v7](https://reactrouter.com/) |
| State | [Zustand 5](https://zustand.docs.pmnd.rs/) |
| CSS | [Tailwind CSS v4](https://tailwindcss.com/) |
| i18n | [react-i18next](https://react.i18next.com/) (zh / en) |
| Charts | [Recharts](https://recharts.org/) |
| HTTP | [Axios](https://axios-http.com/) |
| Testing | [Vitest](https://vitest.dev/) + jsdom |
| Multi-tab | [keepalive-for-react](https://github.com/irychen/keepalive-for-react) |

## 🗂️ Feature Modules

Organized around the lifecycle of a single alert — **7 top-level menu groups (46 page menu items, 58 menu nodes total) / 76 frontend routes (52 page routes + 24 redirects)**:

| Group | Pages |
|---|---|
| Overview | Home (on-call view, 24h alert trend) · Favorites |
| **Alert Handling** | Alert Center (topology impact correlation jump & 1-click `[现场证据]` Xiaoma triage) · Playbooks (1-click sync of **20 standard playbooks + 11 skills** & zero-side-effect dry-run sandbox drills) · Job Scheduling · Ingest Mappings · Notification Routing |
| **AI Ops** | Incident Center (alert escalation & 1-click `draft` postmortem generation) · **Unified 3-in-1 Approval Center** (`AI 写操作` + `编排预案` + `生产发布` inbox + global tab pending badge) · **Interactive System Architecture Topology** (4 views `业务服务 / 本地全栈 / 网络架构 / 发布链路`, animated flowing traffic lines & red alert pulses, free node drag-and-drop persisted in `localStorage`, canvas pan, cursor-centered wheel zoom, fullscreen inspection & node detail drawer) · Capabilities (**4-Layer Permission & Blast-Radius Inspector** tab & CSV export) · Model Config (primary-backup `fallback_model_id` failover, 30-day unified Xiaoma+RAG token/cost billing, daily/monthly budget quota & read-only circuit breaker) · Memory · MCP |
| Knowledge Base | Search · Documents · Collections |
| **Release Center** | Release Tasks (**Post-Deploy Watch Window Guard** auto-creating rollback approval on unsilenced P0/P1 alerts & immutable SHA-256 Evidence Receipt export) · Projects · Environments · Templates (build / deploy / param) |
| Infrastructure | Clusters · Hosts · Git Repos · Image Registries · Cloud Providers · Runtimes · Audit |
| **Platform Admin** | Organization · Menus & Permissions · Gateway Config · **Governance** (Request Logs with 1-click Xiaoma triage / Audit Replay with SHA-256 Evidence Receipt export & `draft` postmortem generation / Platform Settings: **35 hot-reloaded items** across 7 groups) |

The menu tree has two sources that must stay in sync: `src/router/menus.ts` (superadmin fallback)
and the `zebra_rbac.menus` table (what regular users actually see). Sync script:
`python scripts/sync-menus.py` (idempotent, rebuilds role visibility; a group node's path must not
equal a child's, or RBAC tree-building cycles).

## 📁 Project Structure

```
src/
├── assets/             # Static images and SVG icons
├── views/              # 17 business modules (home / login / org / permission / publish /
│                       #   gateway / knowledge / agent / alert / job / playbooks /
│                       #   mappings / notification / governance / settings / favorites / error)
├── components/         # 20 reusable components & groups (ZProTable / LogViewerBox / CodeEditor /
│                       #   CodeDiff / PreflightCard / EvidenceReceiptModal / Xiaoma /
│                       #   XiaomaMascot / PageHead / MarkdownEditor / dashboard / ui …)
├── service/
│   ├── request/        # Axios wrapper (envelope parse / token refresh queue / 401·400·403 / downloadFile)
│   └── api/            # ~40 domain-split API modules (auth / rbac / publish / gateway /
│                       #   knowledge / agent / alert / job / settings)
├── router/             # routes (76 frontend routes: 52 page routes + 24 redirects) / guard / menus / pageMeta / staticComponents / staticFunctions
├── store/              # 8 Zustand stores (auth / route / tab / app / theme / xiaoma / favorites / approvals)
├── layouts/            # BaseLayout (sidebar + header + multi-tab) / BlankLayout (login etc.)
├── hooks/              # usePermission / usePageSize etc.
├── lib/                # Tailwind class-merge helper (cn) and base utilities
├── locales/            # zh-CN / en-US
├── styles/             # zo-tokens.css (design tokens) + global styles
├── typings/            # Global and react-router type declarations (.d.ts)
├── utils/              # Shared utilities (logAppend / storage / time / recent / domPatch / evidenceReceipt)
└── test/               # vitest setup
```

## 🚀 Quick Start

**Requirements:** Node.js ≥ 20, pnpm ≥ 9

```bash
pnpm install          # install deps
pnpm dev              # dev server, default :4120 (loopback only)
pnpm typecheck        # type check (see "tsc -b is the source of truth" below)
pnpm build            # production build to dist/
pnpm preview          # preview the build, :9725
pnpm test             # vitest (watch)
pnpm test:ci          # vitest single run + coverage
```

## ⚙️ Environment Variables

Dev config lives in `.env` (removed from version control; copy from `.env.example`):

```env
VITE_BASE_URL=http://127.0.0.1:4121   # gateway address (dev-server proxy target, not direct browser→backend)
VITE_API_BASE=                        # browser baseURL; empty = same-origin via dev proxy
```

Dev-server proxy prefixes (`vite.config.ts`):

| Prefix | Forwarded to | Notes |
|---|---|---|
| `/rbac` `/admin` `/route` `/auth` | gateway | |
| `/cicd` | gateway | includes WebSocket (container terminals) |
| `/rag` `/alert/` `/job/` | gateway | gateway rewrites to the upstream |
| `/agent/api` | `127.0.0.1:4125` | AI control plane (`rewrite: ^/agent -> ''`; incidents / approvals / audit / topology / settings / billing / blast-radius / postmortem / deploy-guard / playbooks) |
| `/assistant` | `127.0.0.1:4126` | Xiaoma assistant (SSE) |

## ⚠️ Development Notes

1. **The dev server (4120) serves HMR source** — saving a file takes effect immediately; **do not use `pnpm build` to verify changes**. `dist/` does not affect the page running on 4120. Verify against the actual rendered page; to tell "didn't edit" from "edited but not effective", `curl http://127.0.0.1:4120/src/views/xxx.tsx` and inspect the module.
2. **`tsc -b` is the source of truth.** `tsc --noEmit` does not check all projects in project-reference mode and misses errors (it once let two through and broke the daily self-check). Local pre-push and the cross-repo `check-all.py` gate run `tsc -b` (`pnpm typecheck`), which must report 0 errors.
3. **The dev port must be in the gateway CORS whitelist** (4120 / 18080 / `zebra.zops.org.cn` …). Run on another port (e.g. 4132) and non-GET writes return **403 with an empty body** — GETs work, saves fail, which looks like a permission problem. Switch back to 4120 or add the port to the whitelist; don't go hunting in RBAC.
4. **Raw-JSON services use `httpRaw`**: `import { httpRaw as http }`, and `http.get(url, params)`'s second argument **is the query itself** — wrapping it again as `{ params }` produces `params[hours]=24` → 422. Use `Promise.allSettled` for parallel requests so a failing secondary block doesn't sink the page.
5. **Verification scripts hit 4120**: `scripts/check-antd-spacing.py`, `scripts/audit-table-actions.py` launch headless Chrome against the dev server, which must be running.

## 🔐 Permission System

Deep integration with ZebraRBAC + ZebraGateway for three-level control:

| Level | Granularity | Implementation |
|---|---|---|
| Function | API (Method + URI) | Intercepted at the gateway, transparent to the frontend |
| Menu | Page visibility | `getUserRoutes` after login feeds the dynamic menu; route guard injects it; ancestors auto-completed; icons prefer backend value, fall back to `menus.ts` |
| Component | Button / element visibility | `usePermission().hasComp('name')` conditional render |

Component permissions are named `{module}_{entity}_{action}` (e.g. `org_user_add`, `publish_task_cancel`);
the registry is `src/router/staticComponents.ts`, and the Permission → Component Management page has a
"Sync Components" button that pushes them to the database. Auth chain: login `POST /rbac/login/access-token`
→ JWT → `Authorization: Bearer` → gateway verifies + checks permissions + rewrites path (`/rbac/* → /api/*`)
+ reverse-proxies.

## 🎨 Theme & i18n

- **v3 black/white/gray design system** (`src/styles/zo-tokens.css`): dark surfaces `#060606` (bg) / `#191919` (surface) / `#232323` (surface-2) / `#3E3E3E` (border), light surfaces `#F5F5F5 / #FFFFFF / #F0F0F0 / #E5E5E5`, layered by lightness; primary interactive emphasis is monochrome contrast (`#111111` light / `#F5F5F5` dark), with safety orange `#F97316` reserved for AI/Xiaoma and dark-mode accent highlights. Semantic colors (danger / warning / success / info): `#B42318 / #B45309 / #067647 / #475467` (light) and `#F97066 / #FDB022 / #47CD89 / #98A2B3` (dark).
- **Light / Dark** theme toggle (antd `ConfigProvider` + CSS design tokens).
- **Chinese / English** language switch (`react-i18next`, packs in `src/locales/`).
- Design spec & tokens: [`docs/DESIGN-v3.md`](./docs/DESIGN-v3.md) (active v3 spec) and [`DESIGN.md`](./DESIGN.md) (legacy v2 archive; current spec is `docs/DESIGN-v3.md`).

## 📐 Development Conventions

- **All log views go through `src/components/LogViewerBox.tsx`** (wraps `@patternfly/react-log-viewer`: line numbers / search / ANSI color / virtual scroll / auto-tail) — don't write `<pre>`. Incremental fetches deduplicate via `src/utils/logAppend.ts`'s `appendLogDedup()` (K8s `SinceSeconds` is second-granular and re-emits boundary lines). **Do not import `@patternfly/react-core`'s base.css** — it overrides antd's look.
- **Expandable rows + refresh**: where a table row expands and the expanded area fetches its own data (workload→Pods, node→containers…), the parent's refresh button must bump a `refreshToken` so the child's `useEffect` re-fetches — otherwise users see stale data and assume refresh is broken. Clear expanded state on namespace switch / row deletion / drawer close.

## 🧪 Testing

- **Vitest + jsdom**: `pnpm test` / `pnpm test:ci`. Covers the axios layer (`src/service/request/`) — envelope parsing, token refresh queue, 401 / 400 / 403 handling and the `_handled` flag, the `httpRaw` raw-JSON channel, and `downloadFile` content-type sniffing.
- **No E2E** — UI changes are verified by screenshot comparison + CDP-driven real-browser scripts.
- After a frontend change you **must**: ① `tsc -b` passes; ② a Vite module URL returns 200; ③ screenshot for line-height.

## 🚧 Known Limitations

- **No E2E** — regression coverage is unit tests + manual.
- **Tables don't virtualise** — a few thousand rows on one page stutters.
- **Mobile is read-only in practice** — pages scroll and render, interactions aren't adapted.
- **Terminal sessions are not audited**: a shell can be opened and used, but "who ran what against which container" is not recorded; the `k8s:exec` permission and full audit are not yet in place.
- **Uploads are not validated**: 50 MB cap, no type/path allow-list, no overwrite protection. Downloads stream a tar built in memory, so a huge directory can exhaust the CICD pod.
- **K8s pod log increments are second-granular** — `SinceSeconds` can duplicate or drop lines across a second boundary; the UI de-duplicates by maximum overlapping lines.
- **Batch execution order is fixed once it starts** — reordering only while waiting/not-started; finished steps stay pinned; "retry from failure" only reruns what did not succeed.
- **Credentials are hidden at the API** (`has_credential` + empty string, leave blank to keep) — field-level encryption at rest is the CICD service's responsibility (`enc:v1:` AES-256-GCM).

## 🔑 Credentials & Config

This repo **contains no real credentials**: local override files (`.env`, `.env.*.local`) are gitignored, while `.env.example` (local dev template) and `.env.production` (public build-time constants only, such as `VITE_APP_TITLE`, status codes and route mode — zero secrets) are tracked. For local runs, `cp .env.example .env` and point `VITE_BASE_URL` at your gateway.

## 🔗 Related Repositories

ZebraOps is open-sourced across 11 public repositories under the GitHub [`ZebraOps`](https://github.com/ZebraOps) organization (Apache-2.0):

| Repo | Role |
|---|---|
| [zebraops](https://github.com/ZebraOps/zebraops) | Project front door, platform docs & synced demo stack |
| [zebra-demo](https://github.com/ZebraOps/zebra-demo) | One-command demo stack source (13 containers / seed / 13-section acceptance) |
| [zebra-admin](https://github.com/ZebraOps/zebra-admin) | Frontend operations console (this repo) |
| [zebra-gateway](https://github.com/ZebraOps/zebra-gateway) | API gateway (auth + dynamic routing + reverse proxy) |
| [zebra-rbac](https://github.com/ZebraOps/zebra-rbac) | Identity & permissions (JWT issuer) |
| [zebra-cicd](https://github.com/ZebraOps/zebra-cicd) | Release center / K8s execution hub |
| [zebra-rag](https://github.com/ZebraOps/zebra-rag) | Knowledge base & hybrid retrieval |
| [zebra-agent](https://github.com/ZebraOps/zebra-agent) | AI layer: MCP tool surface + Xiaoma assistant |
| [zebra-alert](https://github.com/ZebraOps/zebra-alert) | Alert intake & response |
| [zebra-job](https://github.com/ZebraOps/zebra-job) | Scheduler & orchestration |
| [zebra-web](https://github.com/ZebraOps/zebra-web) | Public website & system docs |

## 📚 Documentation

- Design system & frontend spec: [`docs/DESIGN-v3.md`](./docs/DESIGN-v3.md) (active v3 spec), [`DESIGN.md`](./DESIGN.md) (legacy v2 archive; current spec is `docs/DESIGN-v3.md`)
- Platform architecture & operations manual: [`zebra-agent/docs/`](https://github.com/ZebraOps/zebra-agent/tree/main/docs) (ARCHITECTURE / OPERATIONS / ROADMAP) and [`zebraops/docs/`](https://github.com/ZebraOps/zebraops/tree/main/docs)

## 📄 License

[Apache-2.0](./LICENSE)
