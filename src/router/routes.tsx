import { lazy } from 'react';
import { createBrowserRouter, Navigate } from 'react-router';
import type { RouteObject } from 'react-router';
import BaseLayout from '@/layouts/BaseLayout';
import BlankLayout from '@/layouts/BlankLayout';
import { AuthGuard, RouteOutlet } from './guard';

// Lazy-loaded views
const LoginPage = lazy(() => import('@/views/login'));
const HomePage = lazy(() => import('@/views/home'));
const AlertCenter = lazy(() => import('@/views/alert'));
const JobCenter = lazy(() => import('@/views/job'));
const Playbooks = lazy(() => import('@/views/playbooks'));
const Mappings = lazy(() => import('@/views/mappings'));
const NotificationCenter = lazy(() => import('@/views/notification'));
const Favorites = lazy(() => import('@/views/favorites'));
const Page403 = lazy(() => import('@/views/error/403'));
const Page404 = lazy(() => import('@/views/error/404'));
const Page500 = lazy(() => import('@/views/error/500'));

// Org module
const OrgDept = lazy(() => import('@/views/org/dept'));
const OrgJob = lazy(() => import('@/views/org/job'));
const OrgPositions = lazy(() => import('@/views/org/positions'));
const OrgUsers = lazy(() => import('@/views/org/users'));

// Permission module
const PermissionAuthor = lazy(() => import('@/views/permission/author'));
const PermissionComponent = lazy(() => import('@/views/permission/component'));
const PermissionFunctions = lazy(() => import('@/views/permission/functions'));
const PermissionGroups = lazy(() => import('@/views/permission/groups'));
const PermissionMenus = lazy(() => import('@/views/permission/menus'));
const PermissionRoles = lazy(() => import('@/views/permission/roles'));

// Knowledge module（知识库：检索 / 文档 / 集合）
const KnowledgeSearch = lazy(() => import('@/views/knowledge/search'));
const KnowledgeDocuments = lazy(() => import('@/views/knowledge/documents'));
const KnowledgeCollections = lazy(() => import('@/views/knowledge/collections'));
const PlatformSettings = lazy(() => import('@/views/settings'));
const AuditReplay = lazy(() => import('@/views/governance/audit-replay'));

// Publish module
const PublishProjects = lazy(() => import('@/views/publish/projects'));
const PublishProjectDetail = lazy(() => import('@/views/publish/ProjectDetail'));
const PublishTasks = lazy(() => import('@/views/publish/tasks'));
const PublishTemplatesBuild = lazy(() => import('@/views/publish/templates/build'));
const PublishTemplatesDeployment = lazy(() => import('@/views/publish/templates/deployment'));
const PublishTemplatesParams = lazy(() => import('@/views/publish/templates/params'));
const PublishConfigEnv = lazy(() => import('@/views/publish/config/env'));
const PublishConfigRegistry = lazy(() => import('@/views/publish/config/registry'));
const PublishConfigVendor = lazy(() => import('@/views/publish/config/vendor'));
const PublishConfigLanguage = lazy(() => import('@/views/publish/config/language'));
const PublishConfigGitServer = lazy(() => import('@/views/publish/config/git-server'));
const InfraAudit = lazy(() => import('@/views/publish/container/audit'));
const GatewayLogs = lazy(() => import('@/views/gateway/logs'));
const PublishContainerK8s = lazy(() => import('@/views/publish/container/k8s'));
const ClusterDetail = lazy(() => import('@/views/publish/container/ClusterDetail'));
const PublishContainerLinux = lazy(() => import('@/views/publish/container/linux'));
const PublishHostDetail = lazy(() => import('@/views/publish/container/HostDetail'));

// AI 运维（agent 控制面）
const AgentConsole = lazy(() => import('@/views/agent'));
const AgentModels = lazy(() => import('@/views/agent/models'));
const AgentCapabilities = lazy(() => import('@/views/agent/capabilities'));
const AgentMcp = lazy(() => import('@/views/agent/mcp'));
const AgentApprovals = lazy(() => import('@/views/agent/approvals'));
const AgentMemory = lazy(() => import('@/views/agent/memory'));
const AgentTopology = lazy(() => import('@/views/agent/topology'));

// Gateway module
const GatewayRoutes = lazy(() => import('@/views/gateway/routes'));
const GatewayWhitelist = lazy(() => import('@/views/gateway/whitelist'));

const routeConfig: RouteObject[] = [
  // Blank layout (login, error pages) — no auth required
  {
    element: <BlankLayout />,
    children: [
      { path: '/login', element: <RouteOutlet><LoginPage /></RouteOutlet> },
      { path: '/403', element: <RouteOutlet><Page403 /></RouteOutlet> },
      { path: '/404', element: <RouteOutlet><Page404 /></RouteOutlet> },
      { path: '/500', element: <RouteOutlet><Page500 /></RouteOutlet> }
    ]
  },
  // Base layout (authenticated)
  {
    element: <AuthGuard><BaseLayout /></AuthGuard>,
    children: [
      { path: '/home', element: <RouteOutlet><HomePage /></RouteOutlet> },
      // 告警中心（ZebraAlert）
      { path: '/alerting', element: <Navigate to="/alerts" replace /> },
      { path: '/alerts', element: <RouteOutlet><AlertCenter /></RouteOutlet> },
      // 任务调度（ZebraJob）
      { path: '/jobs', element: <RouteOutlet><JobCenter /></RouteOutlet> },
      // 处置预案（告警 → 编排绑定）
      { path: '/playbooks', element: <RouteOutlet><Playbooks /></RouteOutlet> },
      { path: '/mappings', element: <RouteOutlet><Mappings /></RouteOutlet> },
      { path: '/notification', element: <RouteOutlet><NotificationCenter /></RouteOutlet> },
      // 收藏夹（本地存储，按用户隔离）
      { path: '/favorites', element: <RouteOutlet><Favorites /></RouteOutlet> },
      // Platform & Org parent redirects
      { path: '/platform', element: <Navigate to="/org/users" replace /> },
      { path: '/org', element: <Navigate to="/org/users" replace /> },
      { path: '/org/dept', element: <RouteOutlet><OrgDept /></RouteOutlet> },
      { path: '/org/job', element: <RouteOutlet><OrgJob /></RouteOutlet> },
      { path: '/org/positions', element: <RouteOutlet><OrgPositions /></RouteOutlet> },
      { path: '/org/users', element: <RouteOutlet><OrgUsers /></RouteOutlet> },
      // Permission
      { path: '/permission', element: <Navigate to="/permission/author" replace /> },
      { path: '/permission/author', element: <RouteOutlet><PermissionAuthor /></RouteOutlet> },
      { path: '/permission/component', element: <RouteOutlet><PermissionComponent /></RouteOutlet> },
      { path: '/permission/functions', element: <RouteOutlet><PermissionFunctions /></RouteOutlet> },
      { path: '/permission/groups', element: <RouteOutlet><PermissionGroups /></RouteOutlet> },
      { path: '/permission/menus', element: <RouteOutlet><PermissionMenus /></RouteOutlet> },
      { path: '/permission/roles', element: <RouteOutlet><PermissionRoles /></RouteOutlet> },
      // Knowledge
      // 菜单表里 /knowledge 是父节点，没有独立页面：给它一个重定向，否则点父节点 404
      { path: '/settings', element: <RouteOutlet><PlatformSettings /></RouteOutlet> },
      { path: '/knowledge', element: <Navigate to="/knowledge/search" replace /> },
      { path: '/knowledge/search', element: <RouteOutlet><KnowledgeSearch /></RouteOutlet> },
      { path: '/knowledge/documents', element: <RouteOutlet><KnowledgeDocuments /></RouteOutlet> },
      { path: '/knowledge/collections', element: <RouteOutlet><KnowledgeCollections /></RouteOutlet> },
      // Publish
      { path: '/publish', element: <Navigate to="/publish/tasks" replace /> },
      // 应用不再有独立页面：统一进「项目详情」管
      { path: '/publish/applications', element: <Navigate to="/publish/projects" replace /> },
      { path: '/publish/projects', element: <RouteOutlet><PublishProjects /></RouteOutlet> },
      // 项目详情：新开页面（仓库基础信息 + 基于它创建的应用）
      { path: '/publish/projects/:id', element: <RouteOutlet><PublishProjectDetail /></RouteOutlet> },
      { path: '/publish/repos', element: <Navigate to="/publish/projects" replace /> },
      // 菜单表里 /publish/project、/publish/templates 是分组节点（没有独立页面），
      // 没有重定向时点它会 404 —— 系统地图的“菜单无前端路由”检查就是这么发现的。
      { path: '/publish/project', element: <Navigate to="/publish/projects" replace /> },
      { path: '/publish/templates', element: <Navigate to="/publish/templates/build" replace /> },
      { path: '/publish/tasks', element: <RouteOutlet><PublishTasks /></RouteOutlet> },
      { path: '/publish/templates/build', element: <RouteOutlet><PublishTemplatesBuild /></RouteOutlet> },
      { path: '/publish/templates/deployment', element: <RouteOutlet><PublishTemplatesDeployment /></RouteOutlet> },
      // 参数模板：部署模板/构建模板里 {{KEY}} 的取值来源（按 kind 区分）
      { path: '/publish/templates/params/:kind', element: <RouteOutlet><PublishTemplatesParams /></RouteOutlet> },
      { path: '/publish/config/env', element: <RouteOutlet><PublishConfigEnv /></RouteOutlet> },
      { path: '/infra', element: <Navigate to="/infra/k8s" replace /> },
      { path: '/infra/registry', element: <RouteOutlet><PublishConfigRegistry /></RouteOutlet> },
      { path: '/infra/vendor', element: <RouteOutlet><PublishConfigVendor /></RouteOutlet> },
      { path: '/infra/language', element: <RouteOutlet><PublishConfigLanguage /></RouteOutlet> },
      { path: '/infra/git', element: <RouteOutlet><PublishConfigGitServer /></RouteOutlet> },
      { path: '/infra/audit', element: <RouteOutlet><InfraAudit /></RouteOutlet> },
      { path: '/infra/logs', element: <Navigate to="/governance/logs" replace /> },
      { path: '/governance', element: <Navigate to="/governance/logs" replace /> },
      { path: '/governance/logs', element: <RouteOutlet><GatewayLogs /></RouteOutlet> },
      { path: '/governance/settings', element: <Navigate to="/settings" replace /> },
      { path: '/governance/audit-replay', element: <RouteOutlet><AuditReplay /></RouteOutlet> },
      { path: '/infra/k8s', element: <RouteOutlet><PublishContainerK8s /></RouteOutlet> },
      { path: '/infra/k8s/:id', element: <RouteOutlet><ClusterDetail /></RouteOutlet> },
      { path: '/infra/linux', element: <RouteOutlet><PublishContainerLinux /></RouteOutlet> },
      // 节点详情：和集群详情一样新开页面，列表只留「详情 / 编辑 / 删除」
      { path: '/infra/linux/:id', element: <RouteOutlet><PublishHostDetail /></RouteOutlet> },
      // 旧地址保留重定向：菜单从发布中心挪到基础设施后，书签/外链不至于 404
      { path: '/publish/config/git', element: <Navigate to="/infra/git" replace /> },
      { path: '/publish/config/registry', element: <Navigate to="/infra/registry" replace /> },
      { path: '/publish/config/vendor', element: <Navigate to="/infra/vendor" replace /> },
      { path: '/publish/config/language', element: <Navigate to="/infra/language" replace /> },
      { path: '/publish/container/k8s', element: <Navigate to="/infra/k8s" replace /> },
      { path: '/publish/container/linux', element: <Navigate to="/infra/linux" replace /> },
      // AI 运维
      { path: '/agent', element: <Navigate to="/agent/console" replace /> },
      { path: '/agent/console', element: <RouteOutlet><AgentConsole /></RouteOutlet> },
      { path: '/agent/models', element: <RouteOutlet><AgentModels /></RouteOutlet> },
      { path: '/agent/capabilities', element: <RouteOutlet><AgentCapabilities /></RouteOutlet> },
      { path: '/agent/mcp', element: <RouteOutlet><AgentMcp /></RouteOutlet> },
      { path: '/agent/approvals', element: <RouteOutlet><AgentApprovals /></RouteOutlet> },
      { path: '/agent/memory', element: <RouteOutlet><AgentMemory /></RouteOutlet> },
      { path: '/agent/topology', element: <RouteOutlet><AgentTopology /></RouteOutlet> },
      // Gateway
      { path: '/gateway', element: <Navigate to="/gateway/routes" replace /> },
      { path: '/gateway/routes', element: <RouteOutlet><GatewayRoutes /></RouteOutlet> },
      { path: '/gateway/whitelist', element: <RouteOutlet><GatewayWhitelist /></RouteOutlet> }
    ]
  },
  // Redirects
  { path: '/', element: <Navigate to="/home" replace /> },
  { path: '*', element: <Navigate to="/404" replace /> }
];

export const router = createBrowserRouter(routeConfig);
