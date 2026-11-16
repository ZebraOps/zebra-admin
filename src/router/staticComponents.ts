// 静态组件权限注册表
// 命名规范：{module}_{entity}_{action}，如 org_user_add、permission_role_delete
// 仅注册“操作类”按钮，查看/搜索不需要组件权限

export interface StaticComponent {
  component_name: string;
  comp_desc: string;
  group_name: string;
}

export const staticComponents: StaticComponent[] = [
  // 组织管理
  { component_name: 'org_user_add', comp_desc: '组织-新增用户', group_name: '组织管理' },
  { component_name: 'org_user_edit', comp_desc: '组织-编辑用户', group_name: '组织管理' },
  { component_name: 'org_user_delete', comp_desc: '组织-删除用户', group_name: '组织管理' },
  { component_name: 'org_dept_add', comp_desc: '组织-新增部门', group_name: '组织管理' },
  { component_name: 'org_dept_edit', comp_desc: '组织-编辑部门', group_name: '组织管理' },
  { component_name: 'org_dept_delete', comp_desc: '组织-删除部门', group_name: '组织管理' },
  { component_name: 'org_job_add', comp_desc: '组织-新增岗位', group_name: '组织管理' },
  { component_name: 'org_job_edit', comp_desc: '组织-编辑岗位', group_name: '组织管理' },
  { component_name: 'org_job_delete', comp_desc: '组织-删除岗位', group_name: '组织管理' },
  { component_name: 'org_position_add', comp_desc: '组织-新增职位', group_name: '组织管理' },
  { component_name: 'org_position_edit', comp_desc: '组织-编辑职位', group_name: '组织管理' },
  { component_name: 'org_position_delete', comp_desc: '组织-删除职位', group_name: '组织管理' },

  // 权限-分组
  { component_name: 'permission_group_add', comp_desc: '权限-新增分组', group_name: '权限管理' },
  { component_name: 'permission_group_edit', comp_desc: '权限-编辑分组', group_name: '权限管理' },
  { component_name: 'permission_group_delete', comp_desc: '权限-删除分组', group_name: '权限管理' },

  // 权限-角色
  { component_name: 'permission_role_add', comp_desc: '权限-新增角色', group_name: '权限管理' },
  { component_name: 'permission_role_edit', comp_desc: '权限-编辑角色', group_name: '权限管理' },
  { component_name: 'permission_role_delete', comp_desc: '权限-删除角色', group_name: '权限管理' },

  // 权限-菜单
  { component_name: 'permission_menu_add', comp_desc: '权限-新增菜单', group_name: '权限管理' },
  { component_name: 'permission_menu_edit', comp_desc: '权限-编辑菜单', group_name: '权限管理' },
  { component_name: 'permission_menu_delete', comp_desc: '权限-删除菜单', group_name: '权限管理' },
  { component_name: 'permission_menu_sync', comp_desc: '权限-同步菜单', group_name: '权限管理' },

  // 权限-功能
  { component_name: 'permission_function_add', comp_desc: '权限-新增功能', group_name: '权限管理' },
  { component_name: 'permission_function_edit', comp_desc: '权限-编辑功能', group_name: '权限管理' },
  { component_name: 'permission_function_delete', comp_desc: '权限-删除功能', group_name: '权限管理' },
  { component_name: 'permission_function_sync', comp_desc: '权限-同步功能', group_name: '权限管理' },

  // 权限-组件
  { component_name: 'permission_component_add', comp_desc: '权限-新增组件', group_name: '权限管理' },
  { component_name: 'permission_component_edit', comp_desc: '权限-编辑组件', group_name: '权限管理' },
  { component_name: 'permission_component_delete', comp_desc: '权限-删除组件', group_name: '权限管理' },
  { component_name: 'permission_component_sync', comp_desc: '权限-同步组件', group_name: '权限管理' },

  // 网关-路由
  { component_name: 'gateway_route_add', comp_desc: '网关-新增路由', group_name: '网关管理' },
  { component_name: 'gateway_route_edit', comp_desc: '网关-编辑路由', group_name: '网关管理' },
  { component_name: 'gateway_route_delete', comp_desc: '网关-删除路由', group_name: '网关管理' },
  { component_name: 'gateway_route_reload', comp_desc: '网关-重载路由', group_name: '网关管理' },

  // 网关-白名单
  { component_name: 'gateway_whitelist_add', comp_desc: '网关-新增白名单', group_name: '网关管理' },
  { component_name: 'gateway_whitelist_delete', comp_desc: '网关-删除白名单', group_name: '网关管理' },

  // 基础设施（代码仓库 / 镜像仓库 / 云服务商 / 集群 / 节点 / 开发语言）
  { component_name: 'infra_git_add', comp_desc: '基础设施-新增代码仓库', group_name: '基础设施' },
  { component_name: 'infra_git_edit', comp_desc: '基础设施-编辑代码仓库', group_name: '基础设施' },
  { component_name: 'infra_git_delete', comp_desc: '基础设施-删除代码仓库', group_name: '基础设施' },
  { component_name: 'infra_git_test', comp_desc: '基础设施-测试代码仓库连接', group_name: '基础设施' },
  { component_name: 'infra_git_sync', comp_desc: '基础设施-同步代码仓库', group_name: '基础设施' },

  { component_name: 'infra_registry_add', comp_desc: '基础设施-新增镜像仓库', group_name: '基础设施' },
  { component_name: 'infra_registry_edit', comp_desc: '基础设施-编辑镜像仓库', group_name: '基础设施' },
  { component_name: 'infra_registry_delete', comp_desc: '基础设施-删除镜像仓库', group_name: '基础设施' },

  { component_name: 'infra_vendor_add', comp_desc: '基础设施-新增云服务商', group_name: '基础设施' },
  { component_name: 'infra_vendor_edit', comp_desc: '基础设施-编辑云服务商', group_name: '基础设施' },
  { component_name: 'infra_vendor_delete', comp_desc: '基础设施-删除云服务商', group_name: '基础设施' },

  { component_name: 'infra_k8s_add', comp_desc: '基础设施-新增集群', group_name: '基础设施' },
  { component_name: 'infra_k8s_edit', comp_desc: '基础设施-编辑集群', group_name: '基础设施' },
  { component_name: 'infra_k8s_delete', comp_desc: '基础设施-删除集群', group_name: '基础设施' },
  { component_name: 'infra_k8s_test', comp_desc: '基础设施-测试集群连接', group_name: '基础设施' },
  { component_name: 'infra_k8s_detail', comp_desc: '集群-查看详情', group_name: '基础设施' },

  { component_name: 'infra_linux_add', comp_desc: '基础设施-新增节点', group_name: '基础设施' },
  { component_name: 'infra_linux_edit', comp_desc: '基础设施-编辑节点', group_name: '基础设施' },
  { component_name: 'infra_linux_delete', comp_desc: '基础设施-删除节点', group_name: '基础设施' },
  { component_name: 'infra_linux_test', comp_desc: '基础设施-测试节点连接', group_name: '基础设施' },
  { component_name: 'infra_linux_metrics', comp_desc: '基础设施-查看主机指标', group_name: '基础设施' },
  { component_name: 'infra_linux_batch', comp_desc: '基础设施-批量执行命令', group_name: '基础设施' },
  { component_name: 'infra_linux_detail', comp_desc: '基础设施-节点详情', group_name: '基础设施' },

  { component_name: 'infra_language_add', comp_desc: '基础设施-新增开发语言', group_name: '基础设施' },
  { component_name: 'infra_language_edit', comp_desc: '基础设施-编辑开发语言', group_name: '基础设施' },
  { component_name: 'infra_language_delete', comp_desc: '基础设施-删除开发语言', group_name: '基础设施' },

  // 基础设施-集群工作负载（WorkloadDrawer 里的按钮）
  { component_name: 'infra_k8s_pod_logs', comp_desc: '集群-查看 Pod 日志', group_name: '基础设施' },
  { component_name: 'infra_k8s_pod_events', comp_desc: '集群-查看 Pod 事件', group_name: '基础设施' },
  { component_name: 'infra_k8s_pod_terminal', comp_desc: '集群-进入 Pod 终端', group_name: '基础设施' },
  { component_name: 'infra_k8s_pod_diagnose', comp_desc: '集群-小马诊断', group_name: '基础设施' },
  { component_name: 'infra_k8s_pod_delete', comp_desc: 'Pod-删除', group_name: '基础设施' },
  { component_name: 'infra_k8s_workload_restart', comp_desc: '集群-重启工作负载', group_name: '基础设施' },
  { component_name: 'infra_k8s_workload_scale', comp_desc: '工作负载-调整副本数', group_name: '基础设施' },
  { component_name: 'infra_k8s_workload_resources', comp_desc: '工作负载-资源限制', group_name: '基础设施' },
  { component_name: 'infra_k8s_workload_view', comp_desc: '集群-查看工作负载', group_name: '基础设施' },
  { component_name: 'infra_k8s_node_view', comp_desc: '集群-查看节点', group_name: '基础设施' },
  { component_name: 'infra_k8s_event_view', comp_desc: '集群-查看集群事件', group_name: '基础设施' },
  { component_name: 'infra_k8s_config_view', comp_desc: '集群-查看配置与存储', group_name: '基础设施' },
  { component_name: 'infra_k8s_config_edit', comp_desc: '集群-修改配置与密钥', group_name: '基础设施' },
  { component_name: 'infra_k8s_cronjob_view', comp_desc: '集群-查看定时任务', group_name: '基础设施' },
  { component_name: 'infra_k8s_hpa_view', comp_desc: '集群-查看自动伸缩', group_name: '基础设施' },

  // 发布管理（示例）
  { component_name: 'publish_app_add', comp_desc: '发布-新增应用', group_name: '发布管理' },
  { component_name: 'publish_app_edit', comp_desc: '发布-编辑应用', group_name: '发布管理' },
  { component_name: 'publish_app_delete', comp_desc: '发布-删除应用', group_name: '发布管理' },
  { component_name: 'publish_app_sync', comp_desc: '发布-同步应用', group_name: '发布管理' },

  // 知识库（RAG）：文档与集合的写操作各自受控；无权限不渲染
  { component_name: 'settings_update', comp_desc: '平台设置-修改配置', group_name: '平台设置' },
  { component_name: 'knowledge_doc_create', comp_desc: '知识库-新建文档', group_name: '知识库' },
  { component_name: 'knowledge_doc_update', comp_desc: '知识库-编辑文档', group_name: '知识库' },
  { component_name: 'knowledge_doc_delete', comp_desc: '知识库-删除文档', group_name: '知识库' },
  { component_name: 'knowledge_doc_publish', comp_desc: '知识库-发布/归档文档', group_name: '知识库' },
  { component_name: 'knowledge_collection_create', comp_desc: '知识库-新建集合', group_name: '知识库' },
  { component_name: 'knowledge_collection_update', comp_desc: '知识库-编辑集合', group_name: '知识库' },
  { component_name: 'knowledge_collection_delete', comp_desc: '知识库-删除集合', group_name: '知识库' },
];
