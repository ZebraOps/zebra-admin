import type { MenuNode } from '@/store/route';

/** Static fallback menus (mirrors elegant routes.ts) */
export const staticMenus: MenuNode[] = [
  {
    key: 'home',
    label: 'route.home',
    icon: 'mdi:monitor-dashboard',
    path: '/home',
    order: 1
  },
  {
    key: 'alert',
    label: 'route.alert',
    icon: 'mdi:bell-alert-outline',
    path: '/alerts',
    order: 2
  },
  {
    key: 'jobs',
    label: 'route.jobs',
    icon: 'mdi:clock-time-eight-outline',
    path: '/jobs',
    order: 3
  },
  {
    key: 'mappings',
    label: 'route.mappings',
    icon: 'mdi:table-arrow-down',
    path: '/mappings',
    order: 4
  },
  {
    key: 'playbooks',
    label: 'route.playbooks',
    icon: 'mdi:lightning-bolt-outline',
    path: '/playbooks',
    order: 4
  },
  {
    key: 'org',
    label: 'route.org',
    icon: 'mdi:account-group-outline',
    path: '/org',
    order: 2,
    children: [
      { key: 'org_dept', label: 'route.org_dept', icon: 'mdi:office-building-cog', path: '/org/dept' },
      { key: 'org_job', label: 'route.org_job', icon: 'ic:baseline-emoji-food-beverage', path: '/org/job' },
      { key: 'org_positions', label: 'route.org_positions', icon: 'ic:sharp-switch-account', path: '/org/positions' },
      { key: 'org_users', label: 'route.org_users', icon: 'mdi:account-cog', path: '/org/users' }
    ]
  },
  {
    key: 'agent',
    label: 'route.agent',
    icon: 'mdi:robot-outline',
    path: '/agent',
    order: 2,
    children: [
      // 按使用频度排序：先看事件、再批审批，然后调能力；配置类靠后，MCP 登记最少用放最底
      { key: 'agent_console', label: 'route.agent_console', icon: 'mdi:timeline-clock-outline', path: '/agent/console' },
      { key: 'agent_approvals', label: 'route.agent_approvals', icon: 'mdi:clipboard-check-outline', path: '/agent/approvals' },
      { key: 'agent_topology', label: 'route.agent_topology', icon: 'mdi:transit-connection-variant', path: '/agent/topology' },
      { key: 'agent_capabilities', label: 'route.agent_capabilities', icon: 'mdi:puzzle-outline', path: '/agent/capabilities' },
      { key: 'agent_models', label: 'route.agent_models', icon: 'mdi:robot-outline', path: '/agent/models' },
      { key: 'agent_memory', label: 'route.agent_memory', icon: 'mdi:brain', path: '/agent/memory' },
      { key: 'agent_mcp', label: 'route.agent_mcp', icon: 'mdi:server-network', path: '/agent/mcp' }
    ]
  },
  {
    key: 'permission',
    label: 'route.permission',
    icon: 'ic:baseline-lock-person',
    path: '/permission',
    order: 3,
    children: [
      { key: 'permission_author', label: 'route.permission_author', icon: 'ri:shield-user-fill', path: '/permission/author' },
      { key: 'permission_component', label: 'route.permission_component', icon: 'mdi:puzzle-edit', path: '/permission/component' },
      { key: 'permission_functions', label: 'route.permission_functions', icon: 'mdi:function', path: '/permission/functions' },
      { key: 'permission_groups', label: 'route.permission_groups', icon: 'ic:sharp-category', path: '/permission/groups' },
      { key: 'permission_menus', label: 'route.permission_menus', icon: 'mdi:card-bulleted', path: '/permission/menus' },
      { key: 'permission_roles', label: 'route.permission_roles', icon: 'ph:user-switch-fill', path: '/permission/roles' }
    ]
  },
  {
    key: 'publish',
    label: 'route.publish',
    icon: 'ic:baseline-rocket-launch',
    path: '/publish',
    order: 4,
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
      },
    ]
  },
  {
    key: 'knowledge',
    label: 'route.knowledge',
    icon: 'mdi:book-open-page-variant',
    path: '/knowledge',
    order: 5,
    children: [
      // 检索是值班人天天用的，放第一个
      { key: 'knowledge_search', label: 'route.knowledge_search', icon: 'mdi:magnify', path: '/knowledge/search', order: 1 },
      { key: 'knowledge_documents', label: 'route.knowledge_documents', icon: 'mdi:file-document-multiple', path: '/knowledge/documents', order: 2 },
      { key: 'knowledge_collections', label: 'route.knowledge_collections', icon: 'mdi:database', path: '/knowledge/collections', order: 3 }
    ]
  },
  {
    key: 'infra',
    label: 'route.infra',
    icon: 'carbon:data-center',
    path: '/infra',
    order: 5,
    children: [
      { key: 'publish_config_git', label: 'route.publish_config_git', icon: 'mdi:git', path: '/infra/git' },
      { key: 'infra_audit', label: 'route.infra_audit', icon: 'mdi:shield-search', path: '/infra/audit' },
      { key: 'publish_config_registry', label: 'route.publish_config_registry', icon: 'carbon:container-registry', path: '/infra/registry' },
      { key: 'publish_config_vendor', label: 'route.publish_config_vendor', icon: 'ic:baseline-cloud-sync', path: '/infra/vendor' },
      { key: 'publish_container_k8s', label: 'route.publish_container_k8s', icon: 'mdi:kubernetes', path: '/infra/k8s' },
      { key: 'publish_container_linux', label: 'route.publish_container_linux', icon: 'mdi:linux', path: '/infra/linux' },
      { key: 'publish_config_language', label: 'route.publish_config_language', icon: 'mdi:code-tags', path: '/infra/language' }
    ]
  },
  {
    key: 'gateway',
    label: 'route.gateway',
    icon: 'mdi:api',
    path: '/gateway',
    order: 5,
    children: [
      { key: 'gateway_routes', label: 'route.gateway_routes', icon: 'mdi:routes', path: '/gateway/routes', order: 1 },
      { key: 'gateway_whitelist', label: 'route.gateway_whitelist', icon: 'mdi:format-list-checks', path: '/gateway/whitelist', order: 2 }
    ]
  },
  // 平台治理：管「平台自己」的两件事——谁用过（全局日志）、平台怎么配（平台设置）。
  // 不放「基础设施」下面：那里是被管的对象（集群/节点/仓库），混着放会让人找错地方。
  {
    key: 'governance',
    label: 'route.governance',
    icon: 'mdi:shield-check-outline',
    path: '/governance',
    order: 6,
    children: [
      { key: 'governance_logs', label: 'route.governance_logs', icon: 'mdi:format-list-bulleted', path: '/governance/logs', order: 1 },
      { key: 'governance_settings', label: 'route.governance_settings', icon: 'mdi:cog-outline', path: '/governance/settings', order: 2 },
      { key: 'governance_audit_replay', label: 'route.governance_audit_replay', icon: 'mdi:history', path: '/governance/audit-replay', order: 3 }
    ]
  }
];
