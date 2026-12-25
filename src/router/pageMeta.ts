/**
 * 页面头元数据（Design System v3 §6）：Eyebrow / Title / Description。
 *
 * 放在路由层而不是每个页面里：一是避免 40 个页面各写一套标题样式（必然走形），
 * 二是新页面默认就有统一头部，不需要作者记得加。
 * 页面内部不需要再写 h1；确有特殊头部需求时传 meta = null 自行处理。
 */
export interface PageMeta {
  eyebrow: string;
  title: string;
  description?: string;
}

export const pageMeta: Record<string, PageMeta> = {
  '/home': {
    eyebrow: 'OVERVIEW',
    title: '首页',
    description: '平台整体状态：待处理告警、执行中的编排、待审批动作与最近的变更。'
  },

  // —— 运维主线 ——
  '/alerts': {
    eyebrow: 'ALERT CENTER',
    title: '告警中心',
    description: '各来源告警统一归一、去重与关联变更；抖动自动降噪，未确认的按级别升级。'
  },
  '/jobs': {
    eyebrow: 'JOB SCHEDULER',
    title: '任务调度',
    description: '定时与编排任务：顺序步骤、条件分支、执行验证与人工审批；高危操作按风险要求多人批准。'
  },
  '/mappings': {
    eyebrow: 'INGEST MAPPINGS',
    title: '接入映射',
    description: '把各种来源的原生字段翻译成平台统一结构；改配置不改代码，用真实样本当场验证。'
  },
  '/notification': {
    eyebrow: 'NOTIFICATION ROUTING',
    title: '通知路由',
    description: '哪类告警发到哪个群、现在谁值班。路由按优先级匹配命中即停；值班按班次轮换（8/12/24 小时），支持临时换班。'
  },
  '/playbooks': {
    eyebrow: 'RESPONSE PLAYBOOKS',
    title: '处置预案',
    description: '把「哪条告警跑哪个编排」绑起来。告警侧只负责点火，执行、审批、验证全在任务调度。'
  },

  // —— 智能运维 ——
  '/agent/console': {
    eyebrow: 'INCIDENT CENTER',
    title: '事件中心',
    description: '事件状态机与处理时间线：观察、假设、计划、审批、执行、验证。'
  },
  '/agent/approvals': {
    eyebrow: 'APPROVAL QUEUE',
    title: '审批中心',
    description: '需要人工确认的高风险动作；审批记录操作者、影响范围与验证结果。'
  },
  '/agent/topology': {
    eyebrow: 'SERVICE TOPOLOGY',
    title: '系统架构',
    description: '服务依赖与实体关系；用于判断故障影响面与上下游传导路径。'
  },
  '/agent/capabilities': {
    eyebrow: 'CAPABILITIES',
    title: '能力管理',
    description: '平台对外开放的能力清单：接口、工具、动作与验证规则。'
  },
  '/agent/models': {
    eyebrow: 'MODEL CONFIG',
    title: '模型配置',
    description: '分析用模型的接入与用途分配；不在这里配置业务提示词。'
  },
  '/agent/memory': {
    eyebrow: 'MEMORY',
    title: '记忆管理',
    description: 'Agent 长期记忆条目；可检索、可删除，避免把过期结论当事实。'
  },
  '/agent/mcp': {
    eyebrow: 'MCP SERVERS',
    title: 'MCP 服务器',
    description: '外部工具接入：注册、连通性检测与工具清单。'
  },

  // —— 发布中心 ——
  '/publish/tasks': {
    eyebrow: 'DEPLOYMENTS',
    title: '发布任务',
    description: '构建与发布的执行记录：阶段、耗时、结果与回滚入口。'
  },
  '/publish/projects': {
    eyebrow: 'REPOSITORIES',
    title: '项目管理',
    description: '纳入平台的代码仓库与应用；决定哪些项目可以一键发布。'
  },
  '/publish/config/env': {
    eyebrow: 'ENVIRONMENTS',
    title: '环境配置',
    description: '环境与集群的映射关系；发布参数按环境隔离。'
  },
  '/publish/templates': {
    eyebrow: 'TEMPLATES',
    title: '发布模板',
    description: '把常用发布流程模板化，减少每次手填参数带来的偏差。'
  },
  '/publish/templates/build': {
    eyebrow: 'BUILD TEMPLATES',
    title: '构建模板',
    description: '构建阶段的参数定义与产物约定。'
  },
  '/publish/templates/deployment': {
    eyebrow: 'DEPLOY TEMPLATES',
    title: '部署模板',
    description: '部署阶段的策略定义：副本、探针、回滚方式。'
  },
  '/publish/templates/params/build': {
    eyebrow: 'BUILD PARAMS',
    title: '构建参数',
    description: '构建模板可配置的参数项。'
  },
  '/publish/templates/params/deployment': {
    eyebrow: 'DEPLOY PARAMS',
    title: '部署参数',
    description: '部署模板可配置的参数项。'
  },

  // —— 知识库 ——
  '/knowledge/search': {
    eyebrow: 'KNOWLEDGE SEARCH',
    title: '知识检索',
    description: '按问题检索文档与复盘，返回答案同时给出处，便于核对。'
  },
  '/knowledge/documents': {
    eyebrow: 'DOCUMENTS',
    title: '文档管理',
    description: '知识库文档的导入、切分与索引状态。'
  },
  '/knowledge/collections': {
    eyebrow: 'COLLECTIONS',
    title: '集合管理',
    description: '文档集合的检索配置：模型、切分策略与召回参数。'
  },

  // —— 基础设施 ——
  '/infra/git': {
    eyebrow: 'GIT SERVERS',
    title: '代码仓库',
    description: 'Git 服务接入与凭据管理；凭据不回显，只显示可用状态。'
  },
  '/infra/registry': {
    eyebrow: 'IMAGE REGISTRY',
    title: '镜像仓库',
    description: '构建产物落地位置与拉取凭据。'
  },
  '/infra/vendor': {
    eyebrow: 'CLOUD VENDORS',
    title: '云厂商',
    description: '云账号接入；用于资源查询与云事件告警。'
  },
  '/infra/k8s': {
    eyebrow: 'KUBERNETES',
    title: '容器集群',
    description: '集群、命名空间与工作负载；变更类操作受权限与审批约束。'
  },
  '/infra/linux': {
    eyebrow: 'LINUX HOSTS',
    title: '主机管理',
    description: '主机清单与连通性；命令执行属于高风险动作，需审批。'
  },
  '/infra/language': {
    eyebrow: 'RUNTIMES',
    title: '语言环境',
    description: '构建镜像与运行时版本约定。'
  },
  '/infra/audit': {
    eyebrow: 'AUDIT',
    title: '操作审计',
    description: '谁在什么时候改了什么；包含被权限拦下的请求。'
  },

  // —— 网关 ——
  '/gateway/routes': {
    eyebrow: 'GATEWAY ROUTES',
    title: '路由管理',
    description: '服务路由与转发规则；改动会影响所有经网关的请求。'
  },
  '/gateway/whitelist': {
    eyebrow: 'WHITELIST',
    title: '白名单',
    description: '免鉴权路径；只放行健康检查与登录等必要接口。'
  },

  // —— 治理 ——
  '/governance/logs': {
    eyebrow: 'REQUEST LOGS',
    title: '请求日志',
    description: '网关访问日志；包含权限拒绝，可定位「接口通但被拦」。'
  },
  // 这一页实际是「平台设置」（PlatformSettings：平台参数 / 服务生效状态 / 模型与向量），
  // 原来这里写的是旧的「治理配置 / 日志保留…」，与实际内容对不上（页面菜单、面包屑、
  // 首张卡片都叫平台设置）。菜单只挂 /settings 一条路径，那条元信息已无人使用，删掉。
  '/settings': {
    eyebrow: 'SETTINGS',
    title: '平台设置',
    description: '平台级参数与服务地址；改动会影响全站行为。'
  },
  '/governance/audit-replay': {
    eyebrow: 'AUDIT REPLAY',
    title: '审计回放',
    description: '按时间回放一次变更的完整链路：谁触发、改了什么、结果如何。'
  },

  // —— 组织与权限 ——
  '/org/dept': {
    eyebrow: 'ORGANIZATION',
    title: '组织管理',
    description: '部门树；决定资源可见范围。'
  },
  '/org/users': {
    eyebrow: 'USERS',
    title: '用户管理',
    description: '账号、状态与角色绑定；权限生效受网关缓存影响。'
  },
  '/org/positions': {
    eyebrow: 'POSITIONS',
    title: '职务管理',
    description: '职务定义，用于组织内职责划分。'
  },
  '/org/job': {
    eyebrow: 'JOB TITLES',
    title: '岗位管理',
    description: '岗位与职务的对应关系。'
  },
  '/permission/author': {
    eyebrow: 'AUTHORIZATION',
    title: '角色授权',
    description: '把功能点授给角色；授权变更后网关缓存约 5 分钟生效。'
  },
  '/permission/roles': {
    eyebrow: 'ROLES',
    title: '角色管理',
    description: '角色是权限的最小分发单位，避免逐人授权。'
  },
  '/permission/menus': {
    eyebrow: 'MENUS',
    title: '菜单管理',
    description: '导航结构；菜单可见性与权限点相互独立。'
  },
  '/permission/functions': {
    eyebrow: 'FUNCTIONS',
    title: '功能管理',
    description: '接口级权限点：方法 + 路径，网关据此判断放行。'
  },
  '/permission/groups': {
    eyebrow: 'GROUPS',
    title: '分组管理',
    description: '功能点分组，便于成批授权与审阅。'
  },
  '/permission/component': {
    eyebrow: 'COMPONENTS',
    title: '组件管理',
    description: '页面内按钮级权限标识。'
  },

  '/favorites': {
    eyebrow: 'FAVORITES',
    title: '收藏夹'
  },

  // —— 系统 ——
};

const dynamicMeta: Array<{ re: RegExp; meta: PageMeta }> = [
  {
    re: /^\/infra\/k8s\/[^/]+$/,
    meta: {
      eyebrow: 'KUBERNETES CLUSTER',
      title: '集群详情',
      description: '节点状态、工作负载、配置与存储、弹性伸缩及容器 Web 终端。'
    }
  },
  {
    re: /^\/infra\/linux\/[^/]+$/,
    meta: {
      eyebrow: 'LINUX HOST',
      title: '主机详情',
      description: '主机实时指标、容器与进程巡检及 Web SSH 终端。'
    }
  },
  {
    re: /^\/publish\/projects\/[^/]+$/,
    meta: {
      eyebrow: 'PROJECT DETAIL',
      title: '项目详情',
      description: '代码仓库基础配置、关联应用清单与多环境部署策略。'
    }
  }
];

export function metaFor(pathname: string): PageMeta | null {
  if (pageMeta[pathname]) return pageMeta[pathname];
  const hit = dynamicMeta.find((d) => d.re.test(pathname));
  if (hit) return hit.meta;
  // 子路径兜底：/publish/templates/params/build → 逐级回退
  const parts = pathname.split('/').filter(Boolean);
  while (parts.length > 1) {
    parts.pop();
    const key = `/${parts.join('/')}`;
    if (pageMeta[key]) return pageMeta[key];
  }
  return null;
}
