import type { MenuNode } from '@/store/route';

/**
 * 静态菜单（后端菜单表不可用时的兜底，也是菜单结构的唯一说明）。
 *
 * 分组原则（2026-11 重排，7 组）：
 *   1. 总览          —— 一屏看清「现在有没有事」
 *   2. 告警处置      —— 从「收到信号」到「处置完成」的整条链路，按使用顺序排
 *   3. AI 智能运维    —— 平台智能能力：事件、审批、拓扑、能力、模型、记忆、MCP
 *   4. 知识库        —— 值班查资料（检索优先）
 *   5. 发布与变更     —— 变更侧；和告警并列，因为变更是主要故障来源
 *   6. 基础设施      —— 被管的对象（集群/主机/仓库/云/语言）
 *   7. 平台管理      —— 管「平台自己」：组织、权限、网关、治理、设置
 *
 * 三条重排理由：
 *   1) 「告警中心 / 处置预案 / 任务调度 / 接入映射」原来散在顶层四个位置，其实是一条流水线
 *      的四个环节：信号进来 → 绑预案 → 跑编排 → 看执行；顺序即使用顺序。
 *   2) 网关与治理从顶层收进「平台管理」：它们是平台自身的配置，不是被管的业务对象。
 *   3) 知识库独立成组而不并进 AI 组：它是值班高频入口，藏在 AI 下面会被找不到。
 */
export const staticMenus: MenuNode[] = [
  {
    key: 'overview',
    label: 'route.overview',
    icon: 'mdi:monitor-dashboard',
    // 目录不挂 path：它自己不是页面，页面是下面的「首页」。
    // 之前这里也写了 /home，于是侧栏分组点一下就跳转、收起态弹层里出现两个 /home。
    order: 1,
    children: [
      { key: 'home', label: 'route.home', icon: 'mdi:monitor-dashboard', path: '/home' },
      { key: 'favorites', label: 'route.favorites', icon: 'mdi:star-outline', path: '/favorites', order: 2 }
    ]
  },

  {
    key: 'alert_ops',
    label: 'route.alert_ops',
    icon: 'mdi:bullhorn-outline',
    path: '/alerting',
    order: 2,
    children: [
      // 顺序 = 一条告警的生命周期：看告警 → 该跑哪个预案 → 执行编排 → 来源怎么接
      { key: 'alert', label: 'route.alert', icon: 'mdi:bell-alert-outline', path: '/alerts', order: 1 },
      { key: 'playbooks', label: 'route.playbooks', icon: 'mdi:lightning-bolt-outline', path: '/playbooks', order: 2 },
      { key: 'jobs', label: 'route.jobs', icon: 'mdi:clock-time-eight-outline', path: '/jobs', order: 3 },
      { key: 'mappings', label: 'route.mappings', icon: 'mdi:table-arrow-down', path: '/mappings', order: 4 },
      { key: 'notification', label: 'route.notification', icon: 'mdi:send-outline', path: '/notification', order: 5 }
    ]
  },

  {
    key: 'agent',
    label: 'route.agent',
    icon: 'mdi:robot-outline',
    path: '/agent',
    order: 3,
    children: [
      // 按使用频度排序：先看事件、再批审批，然后调能力；配置类靠后，MCP 登记最少用放最底
      { key: 'agent_console', label: 'route.agent_console', icon: 'mdi:timeline-clock-outline', path: '/agent/console', order: 1 },
      { key: 'agent_approvals', label: 'route.agent_approvals', icon: 'mdi:clipboard-check-outline', path: '/agent/approvals', order: 2 },
      { key: 'agent_topology', label: 'route.agent_topology', icon: 'mdi:transit-connection-variant', path: '/agent/topology', order: 3 },
      { key: 'agent_capabilities', label: 'route.agent_capabilities', icon: 'mdi:puzzle-outline', path: '/agent/capabilities', order: 4 },
      { key: 'agent_models', label: 'route.agent_models', icon: 'mdi:robot-outline', path: '/agent/models', order: 5 },
      { key: 'agent_memory', label: 'route.agent_memory', icon: 'mdi:brain', path: '/agent/memory', order: 6 },
      { key: 'agent_mcp', label: 'route.agent_mcp', icon: 'mdi:server-network', path: '/agent/mcp', order: 7 }
    ]
  },

  {
    key: 'knowledge',
    label: 'route.knowledge',
    icon: 'mdi:book-open-page-variant',
    path: '/knowledge',
    order: 4,
    children: [
      // 检索是值班人天天用的，放第一个
      { key: 'knowledge_search', label: 'route.knowledge_search', icon: 'mdi:magnify', path: '/knowledge/search', order: 1 },
      { key: 'knowledge_documents', label: 'route.knowledge_documents', icon: 'mdi:file-document-multiple', path: '/knowledge/documents', order: 2 },
      { key: 'knowledge_collections', label: 'route.knowledge_collections', icon: 'mdi:database', path: '/knowledge/collections', order: 3 }
    ]
  },

  {
    key: 'publish',
    label: 'route.publish',
    icon: 'ic:baseline-rocket-launch',
    path: '/publish',
    order: 5,
    children: [
      // 构建任务是每天都要看的入口，放最上面
      { key: 'publish_tasks', label: 'route.publish_tasks', icon: 'mdi:rocket-launch', path: '/publish/tasks', order: 1 },
      // 项目 = 代码仓库；应用是项目下的 1:N，进项目详情里管，不再单独占菜单
      { key: 'publish_projects', label: 'route.publish_projects', icon: 'mdi:source-repository', path: '/publish/projects', order: 2 },
      // 环境是发布语义（dev/test/prod）：紧跟在项目下面，配项目时就手能选
      { key: 'publish_config_env', label: 'route.publish_config_env', icon: 'mdi:environment', path: '/publish/config/env', order: 3 },
      {
        key: 'publish_templates',
        label: 'route.publish_templates',
        icon: 'ic:baseline-dashboard-customize',
        path: '/publish/templates',
        order: 4,
        children: [
          { key: 'publish_templates_build', label: 'route.publish_templates_build', icon: 'ic:baseline-playlist-add-check', path: '/publish/templates/build' },
          { key: 'publish_templates_deployment', label: 'route.publish_templates_deployment', icon: 'carbon:deployment-policy', path: '/publish/templates/deployment' },
          { key: 'publish_params_build', label: 'route.publish_params_build', icon: 'mdi:tune-variant', path: '/publish/templates/params/build' },
          { key: 'publish_params_deployment', label: 'route.publish_params_deployment', icon: 'mdi:tune', path: '/publish/templates/params/deployment' }
        ]
      }
    ]
  },

  {
    key: 'infra',
    label: 'route.infra',
    icon: 'carbon:data-center',
    path: '/infra',
    order: 6,
    children: [
      // 先「看资源」（集群/主机），再「看来源」（仓库/镜像/云/语言），最后是审计
      { key: 'publish_container_k8s', label: 'route.publish_container_k8s', icon: 'mdi:kubernetes', path: '/infra/k8s', order: 1 },
      { key: 'publish_container_linux', label: 'route.publish_container_linux', icon: 'mdi:linux', path: '/infra/linux', order: 2 },
      { key: 'publish_config_git', label: 'route.publish_config_git', icon: 'mdi:git', path: '/infra/git', order: 3 },
      { key: 'publish_config_registry', label: 'route.publish_config_registry', icon: 'carbon:container-registry', path: '/infra/registry', order: 4 },
      { key: 'publish_config_vendor', label: 'route.publish_config_vendor', icon: 'ic:baseline-cloud-sync', path: '/infra/vendor', order: 5 },
      { key: 'publish_config_language', label: 'route.publish_config_language', icon: 'mdi:code-tags', path: '/infra/language', order: 6 },
      { key: 'infra_audit', label: 'route.infra_audit', icon: 'mdi:shield-search', path: '/infra/audit', order: 7 }
    ]
  },

  {
    key: 'platform',
    label: 'route.platform',
    icon: 'mdi:cog-outline',
    path: '/platform',
    order: 7,
    children: [
      {
        key: 'org',
        label: 'route.org',
        icon: 'mdi:account-group-outline',
        path: '/org',
        order: 1,
        children: [
          { key: 'org_users', label: 'route.org_users', icon: 'mdi:account-cog', path: '/org/users' },
          { key: 'org_dept', label: 'route.org_dept', icon: 'mdi:office-building-cog', path: '/org/dept' },
          { key: 'org_positions', label: 'route.org_positions', icon: 'ic:sharp-switch-account', path: '/org/positions' },
          { key: 'org_job', label: 'route.org_job', icon: 'ic:baseline-emoji-food-beverage', path: '/org/job' }
        ]
      },
      {
        key: 'permission',
        label: 'route.permission',
        icon: 'ic:baseline-lock-person',
        path: '/permission',
        order: 2,
        children: [
          { key: 'permission_author', label: 'route.permission_author', icon: 'ri:shield-user-fill', path: '/permission/author' },
          { key: 'permission_roles', label: 'route.permission_roles', icon: 'ph:user-switch-fill', path: '/permission/roles' },
          { key: 'permission_functions', label: 'route.permission_functions', icon: 'mdi:function', path: '/permission/functions' },
          { key: 'permission_menus', label: 'route.permission_menus', icon: 'mdi:card-bulleted', path: '/permission/menus' },
          { key: 'permission_groups', label: 'route.permission_groups', icon: 'ic:sharp-category', path: '/permission/groups' },
          { key: 'permission_component', label: 'route.permission_component', icon: 'mdi:puzzle-edit', path: '/permission/component' }
        ]
      },
      {
        key: 'gateway',
        label: 'route.gateway',
        icon: 'mdi:api',
        path: '/gateway',
        order: 3,
        children: [
          { key: 'gateway_routes', label: 'route.gateway_routes', icon: 'mdi:routes', path: '/gateway/routes', order: 1 },
          { key: 'gateway_whitelist', label: 'route.gateway_whitelist', icon: 'mdi:format-list-checks', path: '/gateway/whitelist', order: 2 }
        ]
      },
      {
        key: 'governance',
        label: 'route.governance',
        icon: 'mdi:shield-check-outline',
        path: '/governance',
        order: 4,
        children: [
          { key: 'governance_logs', label: 'route.governance_logs', icon: 'mdi:format-list-bulleted', path: '/governance/logs', order: 1 },
          { key: 'governance_audit_replay', label: 'route.governance_audit_replay', icon: 'mdi:history', path: '/governance/audit-replay', order: 2 },
          { key: 'governance_settings', label: 'route.governance_settings', icon: 'mdi:cog-outline', path: '/governance/settings', order: 3 }
        ]
      },
      { key: 'system', label: 'route.system', icon: 'mdi:cog', path: '/settings', order: 5 }
    ]
  }
];
