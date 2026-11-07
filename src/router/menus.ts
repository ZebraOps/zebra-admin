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
      {
        key: 'publish_project',
        // 项目（仓库）与应用是 1:N 的关系，放成一组，层级和实际数据关系一致
        label: 'route.publish_project',
        icon: 'mdi:source-repository',
        path: '/publish/project',
        order: 2,
        children: [
          { key: 'publish_repos', label: 'route.publish_repos', icon: 'mdi:source-repository', path: '/publish/repos' },
          { key: 'publish_applications', label: 'route.publish_applications', icon: 'material-symbols:apps', path: '/publish/applications' }
        ]
      },
      {
        key: 'publish_templates',
        label: 'route.publish_templates',
        icon: 'ic:baseline-dashboard-customize',
        path: '/publish/templates',
        order: 3,
        children: [
          { key: 'publish_templates_build', label: 'route.publish_templates_build', icon: 'ic:baseline-playlist-add-check', path: '/publish/templates/build' },
          { key: 'publish_templates_deployment', label: 'route.publish_templates_deployment', icon: 'carbon:deployment-policy', path: '/publish/templates/deployment' }
        ]
      },
      {
        key: 'publish_config',
        label: 'route.publish_config',
        icon: 'ic:baseline-tune',
        path: '/publish/config',
        order: 4,
        children: [
          { key: 'publish_config_git', label: 'route.publish_config_git', icon: 'mdi:git', path: '/publish/config/git' },
          { key: 'publish_config_vendor', label: 'route.publish_config_vendor', icon: 'ic:baseline-cloud-sync', path: '/publish/config/vendor' },
          { key: 'publish_config_env', label: 'route.publish_config_env', icon: 'mdi:environment', path: '/publish/config/env' },
          { key: 'publish_config_registry', label: 'route.publish_config_registry', icon: 'carbon:container-registry', path: '/publish/config/registry' },
          { key: 'publish_config_language', label: 'route.publish_config_language', icon: 'mdi:code-tags', path: '/publish/config/language' }
        ]
      },
      {
        key: 'publish_container',
        label: 'route.publish_container',
        icon: 'ic:baseline-view-in-ar',
        path: '/publish/container',
        order: 5,
        children: [
          { key: 'publish_container_k8s', label: 'route.publish_container_k8s', icon: 'mdi:kubernetes', path: '/publish/container/k8s' },
          { key: 'publish_container_linux', label: 'route.publish_container_linux', icon: 'mdi:linux', path: '/publish/container/linux' }
        ]
      }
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
  }
];
