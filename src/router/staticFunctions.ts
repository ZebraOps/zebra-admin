/** ZebraRBAC 所有 API 端点的静态功能定义，用于同步到功能权限数据库 */
export interface StaticFunction {
  func_name: string;
  uri: string;
  method_type: 'GET' | 'POST' | 'PUT' | 'DELETE';
  group_name: string;
}

export const staticFunctions: StaticFunction[] = [
  // === 登录认证 ===
  { func_name: '用户登录', uri: '/rbac/login', method_type: 'POST', group_name: '功能管理' },

  // === 用户管理 ===
  { func_name: '获取用户列表', uri: '/rbac/users', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建用户', uri: '/rbac/users', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取用户详情', uri: '/rbac/users/{user_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新用户', uri: '/rbac/users/{user_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除用户', uri: '/rbac/users/{user_id}', method_type: 'DELETE', group_name: '功能管理' },

  // === 角色权限 ===
  { func_name: '获取角色列表', uri: '/rbac/roles', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建角色', uri: '/rbac/roles', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取角色详情', uri: '/rbac/roles/{role_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新角色', uri: '/rbac/roles/{role_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除角色', uri: '/rbac/roles/{role_id}', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取角色用户', uri: '/rbac/roles/{role_id}/users', method_type: 'GET', group_name: '功能管理' },
  { func_name: '分配角色用户', uri: '/rbac/roles/{role_id}/users', method_type: 'POST', group_name: '功能管理' },
  { func_name: '移除角色用户', uri: '/rbac/roles/{role_id}/users', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取角色菜单', uri: '/rbac/roles/{role_id}/menus', method_type: 'GET', group_name: '功能管理' },
  { func_name: '分配角色菜单', uri: '/rbac/roles/{role_id}/menus', method_type: 'POST', group_name: '功能管理' },
  { func_name: '移除角色菜单', uri: '/rbac/roles/{role_id}/menus', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取角色功能', uri: '/rbac/roles/{role_id}/functions', method_type: 'GET', group_name: '功能管理' },
  { func_name: '分配角色功能', uri: '/rbac/roles/{role_id}/functions', method_type: 'POST', group_name: '功能管理' },
  { func_name: '移除角色功能', uri: '/rbac/roles/{role_id}/functions', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取角色组件', uri: '/rbac/roles/{role_id}/components', method_type: 'GET', group_name: '功能管理' },
  { func_name: '分配角色组件', uri: '/rbac/roles/{role_id}/components', method_type: 'POST', group_name: '功能管理' },
  { func_name: '移除角色组件', uri: '/rbac/roles/{role_id}/components', method_type: 'DELETE', group_name: '功能管理' },

  // === 菜单管理 ===
  { func_name: '获取菜单列表', uri: '/rbac/menus', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建菜单', uri: '/rbac/menus', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取菜单树', uri: '/rbac/menus/tree', method_type: 'GET', group_name: '功能管理' },
  { func_name: '同步菜单', uri: '/rbac/menus/sync', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取菜单详情', uri: '/rbac/menus/{menu_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新菜单', uri: '/rbac/menus/{menu_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除菜单', uri: '/rbac/menus/{menu_id}', method_type: 'DELETE', group_name: '功能管理' },

  // === 功能管理 ===
  { func_name: '获取功能列表', uri: '/rbac/functions', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建功能', uri: '/rbac/functions', method_type: 'POST', group_name: '功能管理' },
  { func_name: '同步功能', uri: '/rbac/functions/sync', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取功能详情', uri: '/rbac/functions/{func_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新功能', uri: '/rbac/functions/{func_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除功能', uri: '/rbac/functions/{func_id}', method_type: 'DELETE', group_name: '功能管理' },

  // === 分组管理 ===
  { func_name: '获取分组列表', uri: '/rbac/groups', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建分组', uri: '/rbac/groups', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取分组详情', uri: '/rbac/groups/{group_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新分组', uri: '/rbac/groups/{group_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除分组', uri: '/rbac/groups/{group_id}', method_type: 'DELETE', group_name: '功能管理' },

  // === 组件管理 ===
  { func_name: '获取组件列表', uri: '/rbac/components', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建组件', uri: '/rbac/components', method_type: 'POST', group_name: '功能管理' },
  { func_name: '同步组件', uri: '/rbac/components/sync', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取组件详情', uri: '/rbac/components/{comp_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新组件', uri: '/rbac/components/{comp_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除组件', uri: '/rbac/components/{comp_id}', method_type: 'DELETE', group_name: '功能管理' },

  // === 组织管理 ===
  { func_name: '获取组织列表', uri: '/rbac/organizations', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建组织', uri: '/rbac/organizations', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取组织详情', uri: '/rbac/organizations/{org_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新组织', uri: '/rbac/organizations/{org_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除组织', uri: '/rbac/organizations/{org_id}', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取岗位列表', uri: '/rbac/positions', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建岗位', uri: '/rbac/positions', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取岗位详情', uri: '/rbac/positions/{position_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新岗位', uri: '/rbac/positions/{position_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除岗位', uri: '/rbac/positions/{position_id}', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取职务列表', uri: '/rbac/jobs', method_type: 'GET', group_name: '功能管理' },
  { func_name: '创建职务', uri: '/rbac/jobs', method_type: 'POST', group_name: '功能管理' },
  { func_name: '获取职务详情', uri: '/rbac/jobs/{job_id}', method_type: 'GET', group_name: '功能管理' },
  { func_name: '更新职务', uri: '/rbac/jobs/{job_id}', method_type: 'PUT', group_name: '功能管理' },
  { func_name: '删除职务', uri: '/rbac/jobs/{job_id}', method_type: 'DELETE', group_name: '功能管理' },
  { func_name: '获取用户组织关系', uri: '/rbac/user-organizations', method_type: 'GET', group_name: '功能管理' },
  { func_name: '绑定用户组织', uri: '/rbac/user-organizations', method_type: 'POST', group_name: '功能管理' },
  { func_name: '解绑用户组织', uri: '/rbac/user-organizations', method_type: 'DELETE', group_name: '功能管理' },

  // === 授权管理 ===
  { func_name: '获取授权信息', uri: '/rbac/authorization', method_type: 'GET', group_name: '功能管理' },

  // === 路由管理 ===
  { func_name: '获取前端路由', uri: '/rbac/route', method_type: 'GET', group_name: '功能管理' },

  // === 基础设施（ZebraCICD）===
  { func_name: '容器终端', uri: '/cicd/api/k8s/clusters/{id}/pods/{pod}/terminal', method_type: 'GET', group_name: '基础设施' },
  { func_name: '容器文件上传', uri: '/cicd/api/k8s/clusters/{id}/pods/{pod}/upload', method_type: 'POST', group_name: '基础设施' },
  { func_name: '容器文件下载', uri: '/cicd/api/k8s/clusters/{id}/pods/{pod}/download', method_type: 'GET', group_name: '基础设施' },
  { func_name: '重启工作负载', uri: '/cicd/api/k8s/clusters/{id}/workloads/{kind}/{name}/restart', method_type: 'POST', group_name: '基础设施' },
  { func_name: '小马诊断上下文', uri: '/cicd/api/k8s/clusters/{id}/diagnose-context', method_type: 'GET', group_name: '基础设施' },
  { func_name: '节点SSH终端', uri: '/cicd/api/linux-machines/{id}/terminal', method_type: 'GET', group_name: '基础设施' },
  { func_name: '进入容器终端', uri: '/cicd/api/linux-machines/{id}/containers/{cid}/terminal', method_type: 'GET', group_name: '基础设施' },
  { func_name: '容器启停重启', uri: '/cicd/api/linux-machines/{id}/containers/{cid}/{action}', method_type: 'POST', group_name: '基础设施' },
  { func_name: '节点文件上传', uri: '/cicd/api/linux-machines/{id}/upload', method_type: 'POST', group_name: '基础设施' },
  { func_name: '节点文件下载', uri: '/cicd/api/linux-machines/{id}/download', method_type: 'GET', group_name: '基础设施' },
  { func_name: '批量命令', uri: '/cicd/api/linux-machines/batch-command', method_type: 'POST', group_name: '基础设施' },
  { func_name: '高危能力清单', uri: '/cicd/api/authz/capabilities', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-查询', uri: '/cicd/api/k8s/clusters', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-详情', uri: '/cicd/api/k8s/clusters/{id}', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-创建', uri: '/cicd/api/k8s/clusters', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-集群-更新', uri: '/cicd/api/k8s/clusters/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-集群-删除', uri: '/cicd/api/k8s/clusters/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-集群-连接测试', uri: '/cicd/api/k8s/clusters/{id}/connect', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-集群-命名空间', uri: '/cicd/api/k8s/clusters/{id}/namespaces', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-工作负载', uri: '/cicd/api/k8s/clusters/{id}/workloads', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-节点', uri: '/cicd/api/k8s/clusters/{id}/nodes', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-事件', uri: '/cicd/api/k8s/clusters/{id}/events', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-Pod列表', uri: '/cicd/api/k8s/clusters/{id}/workloads/{kind}/{name}/pods', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-Pod日志', uri: '/cicd/api/k8s/clusters/{id}/pods/{pod}/logs', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-Pod事件', uri: '/cicd/api/k8s/clusters/{id}/pods/{pod}/events', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-集群-删除Pod', uri: '/cicd/api/k8s/clusters/{id}/pods/{namespace}/{name}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-节点-查询', uri: '/cicd/api/linux-machines', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-节点-详情', uri: '/cicd/api/linux-machines/{id}', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-节点-创建', uri: '/cicd/api/linux-machines', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-节点-更新', uri: '/cicd/api/linux-machines/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-节点-删除', uri: '/cicd/api/linux-machines/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-节点-连接测试', uri: '/cicd/api/linux-machines/{id}/connect', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-节点-容器列表', uri: '/cicd/api/linux-machines/{id}/containers', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-节点-容器日志', uri: '/cicd/api/linux-machines/{id}/containers/{cid}/logs', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-节点-主机指标', uri: '/cicd/api/linux-machines/{id}/metrics', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-镜像仓库-查询', uri: '/cicd/api/image-registries', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-镜像仓库-创建', uri: '/cicd/api/image-registries', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-镜像仓库-更新', uri: '/cicd/api/image-registries/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-镜像仓库-删除', uri: '/cicd/api/image-registries/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-云服务商-查询', uri: '/cicd/api/vendors', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-云服务商-创建', uri: '/cicd/api/vendors', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-云服务商-更新', uri: '/cicd/api/vendors/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-云服务商-删除', uri: '/cicd/api/vendors/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-开发语言-查询', uri: '/cicd/api/languages', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-开发语言-创建', uri: '/cicd/api/languages', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-开发语言-更新', uri: '/cicd/api/languages/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-开发语言-删除', uri: '/cicd/api/languages/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-代码仓库-查询', uri: '/cicd/api/git-servers', method_type: 'GET', group_name: '基础设施' },
  { func_name: '接口-代码仓库-创建', uri: '/cicd/api/git-servers', method_type: 'POST', group_name: '基础设施' },
  { func_name: '接口-代码仓库-更新', uri: '/cicd/api/git-servers/{id}', method_type: 'PUT', group_name: '基础设施' },
  { func_name: '接口-代码仓库-删除', uri: '/cicd/api/git-servers/{id}', method_type: 'DELETE', group_name: '基础设施' },
  { func_name: '接口-审计-查询', uri: '/cicd/api/audit-logs', method_type: 'GET', group_name: '基础设施' },
];
