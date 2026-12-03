import http from '../../request';

export interface K8sCluster {
  id: number;
  name: string;
  description?: string;
  api_server: string;
  ca_cert?: string;
  client_cert?: string;
  client_key?: string;
  token?: string;
  skip_verify?: boolean;
  namespace?: string;
  is_active?: boolean;
  vendor?: string;
  environment?: string;
  enabled?: boolean;
  created_at?: string;
  image_tag?: string;
  updated_at?: string;
}

type PageResult<T> = { total: number; records: T[] };

export interface PodInfo {
  name: string;
  status: string;
  node_name?: string;
  namespace: string;
  start_time?: string;
  labels?: Record<string, string>;
}

export const fetchK8sClusters = (params?: Record<string, unknown>) =>
  http.get<PageResult<K8sCluster>>('/cicd/api/k8s/clusters', params);

export const fetchK8sClusterById = (id: number) =>
  http.get<K8sCluster>(`/cicd/api/k8s/clusters/${id}`);

export const createK8sCluster = (data: Omit<K8sCluster, 'id' | 'created_at' | 'updated_at'>) =>
  http.post<K8sCluster>('/cicd/api/k8s/clusters', data);

export const updateK8sCluster = (id: number, data: Partial<K8sCluster>) =>
  http.put<K8sCluster>(`/cicd/api/k8s/clusters/${id}`, data);

export const deleteK8sCluster = (id: number) =>
  http.delete(`/cicd/api/k8s/clusters/${id}`);

/** 测试 K8s 集群连通性 */
export const testK8sConnection = (id: number) =>
  http.post<{ message: string }>(`/cicd/api/k8s/clusters/${id}/connect`);

/** 获取集群指定命名空间下的 Pod 列表 */
export const listK8sPods = (id: number, namespace?: string) =>
  http.get<PodInfo[]>(`/cicd/api/k8s/clusters/${id}/pods`, namespace ? { namespace } : undefined);

/** 工作负载摘要（P0：副本 + 指标 + 异常摘要） */
export interface WorkloadSummary {
  name: string;
  kind: 'Deployment' | 'StatefulSet' | 'DaemonSet';
  namespace: string;
  ready: number;
  desired: number;
  available: number;
  updated: number;
  images: string[];
  status: 'Healthy' | 'Degraded' | 'Down';
  issues: string[] | null;
  age_seconds: number;
  /** 被 HPA 接管时：HPA 名字 + 副本区间，用于提示「手改副本会被拉回」 */
  hpa_name?: string;
  hpa_min?: number;
  hpa_max?: number;
  // 没有 metrics-server 时后端不返回这些字段（不是 0）
  cpu_milli?: number;
  mem_bytes?: number;
  cpu_limit_milli?: number;
  mem_limit_bytes?: number;
  cpu_percent?: number;
  mem_percent?: number;
}

export interface WorkloadContainer {
  name: string;
  image: string;
  spec_image?: string;
  image_id?: string;
  ready: boolean;
  restarts: number;
  state: string;
  reason?: string;
  last_exit_code?: number;
  last_reason?: string;
}

export interface WorkloadPod {
  name: string;
  namespace: string;
  status: string;
  node_name: string;
  pod_ip: string;
  restarts: number;
  ready: boolean;
  start_time?: string;
  containers: WorkloadContainer[];
  cpu_milli?: number;
  mem_bytes?: number;
  age_seconds: number;
  created_at?: string;
  image_tag?: string;
  image_digest?: string;
}

export const listWorkloads = (clusterId: number, namespace?: string, opts?: { timeout?: number }) =>
  http.get<WorkloadSummary[]>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads`,
    namespace ? { namespace } : undefined,
    opts
  );

export const listWorkloadPods = (
  clusterId: number,
  kind: string,
  name: string,
  opts?: { namespace?: string; keyword?: string; page?: number; size?: number }
) =>
  http.get<PageResult<WorkloadPod>>(`/cicd/api/k8s/clusters/${clusterId}/workloads/${kind}/${name}/pods`, {
    namespace: opts?.namespace,
    keyword: opts?.keyword || undefined,
    page: opts?.page ?? 1,
    size: opts?.size ?? 10
  });

export interface PodEvent {
  time: string;
  type: string;
  reason: string;
  message: string;
  count: number;
  object: string;
}

export const listPodEvents = (clusterId: number, namespace: string, pod: string) =>
  http.get<PodEvent[]>(`/cicd/api/k8s/clusters/${clusterId}/pods/${pod}/events`, { namespace });

export const getPodLogs = (
  clusterId: number,
  namespace: string,
  pod: string,
  opts?: { container?: string; tail?: number; previous?: boolean; since?: number }
) =>
  http.get<{ content: string; previous: boolean; since: number }>(
    `/cicd/api/k8s/clusters/${clusterId}/pods/${pod}/logs`,
    {
      namespace,
      container: opts?.container,
      tail: opts?.tail ?? 500,
      previous: opts?.previous ? 'true' : undefined,
      since: opts?.since ?? 0
    }
  );

/** 诊断上下文包：服务端组装现场，前端只传定位 */
export const fetchDiagnosisContext = (
  clusterId: number,
  opts: { namespace?: string; workload?: string; kind?: string; pod?: string }
) =>
  http.get<{
    source: string;
    namespace: string;
    pods?: unknown[];
    events?: unknown[];
    log_tail?: string;
    log_previous?: boolean;
    summary: string;
  }>(`/cicd/api/k8s/clusters/${clusterId}/diagnose-context`, {
    namespace: opts.namespace,
    workload: opts.workload,
    kind: opts.kind,
    pod: opts.pod
  });

/** 容器内执行一条命令（非交互） */
export const execPodCommand = (
  clusterId: number,
  namespace: string,
  pod: string,
  body: { container?: string; command: string }
) =>
  http.post<{ output: string; exit_code: number; command: string; duration: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/pods/${pod}/exec?namespace=${encodeURIComponent(namespace)}`,
    body
  );

/** 工作负载滚动重启 */
export const restartWorkload = (clusterId: number, namespace: string, kind: string, name: string) =>
  http.post<{ message: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads/${kind}/${name}/restart?namespace=${encodeURIComponent(namespace)}`
  );

/** 容器内文件下载地址（浏览器直接打开，tar 流） */
export const podDownloadUrl = (
  clusterId: number,
  namespace: string,
  pod: string,
  path: string,
  container?: string
) => {
  const qs = new URLSearchParams({ namespace, path });
  if (container) qs.set('container', container);
  return `/cicd/api/k8s/clusters/${clusterId}/pods/${pod}/download?${qs.toString()}`;
};

/** 上传文件到容器（服务端打成 tar 再解开） */
export const uploadToPod = (
  clusterId: number,
  namespace: string,
  pod: string,
  file: File,
  opts?: { container?: string; dir?: string }
) => {
  const fd = new FormData();
  fd.append('file', file);
  const qs = new URLSearchParams({ namespace, dir: opts?.dir || '/tmp' });
  if (opts?.container) qs.set('container', opts.container);
  return http.post<{ message: string; filename: string; size: number }>(
    `/cicd/api/k8s/clusters/${clusterId}/pods/${pod}/upload?${qs.toString()}`,
    fd
  );
};

/** 命名空间列表（下拉用） */
export const listNamespaces = (clusterId: number) =>
  http.get<string[]>(`/cicd/api/k8s/clusters/${clusterId}/namespaces`);

/** 集群节点视图 */
export interface ClusterNode {
  name: string;
  status: string;
  roles: string[];
  version: string;
  internal_ip: string;
  cpu_capacity_milli: number;
  mem_capacity_bytes: number;
  cpu_allocated_milli: number;
  mem_allocated_bytes: number;
  pod_count: number;
  pod_capacity: number;
  cpu_usage_milli?: number | null;
  mem_usage_bytes?: number | null;
  age: string;
  unschedulable: boolean;
  taints?: string;
}

// 首页/概览这类「快速看一眼」的场景传 opts.timeout：一个黑洞的 api_server
// 会让请求一直挂在默认 30s 上，首屏就永远出不来数字。
export const listClusterNodes = (clusterId: number, opts?: { timeout?: number }) =>
  http.get<ClusterNode[]>(`/cicd/api/k8s/clusters/${clusterId}/nodes`, undefined, opts);

/** 集群事件 */
export interface ClusterEvent {
  type: string;
  reason: string;
  message: string;
  object: string;
  namespace: string;
  count: number;
  last_seen: string;
  age: string;
}

export const listClusterEvents = (
  clusterId: number,
  opts?: { namespace?: string; workload?: string; type?: string; limit?: number; timeout?: number }
) =>
  http.get<ClusterEvent[]>(
    `/cicd/api/k8s/clusters/${clusterId}/events`,
    {
      namespace: opts?.namespace,
      workload: opts?.workload,
      type: opts?.type,
      limit: opts?.limit ?? 200,
    },
    // timeout 是请求选项，不是查询参数 —— 早前漏传，events 一直吃实例的 30s（实测一条卡 21s）
    { timeout: opts?.timeout }
  );

/* ── 配置 / 密钥 / 存储 ───────────────────────────────────── */

export interface ConfigMapItem {
  name: string;
  namespace: string;
  keys: string[];
  data_bytes: number;
  age: string;
}

export interface SecretItem {
  name: string;
  namespace: string;
  type: string;
  keys: string[];
  age: string;
}

export interface PVCItem {
  name: string;
  namespace: string;
  status: string;
  capacity: string;
  storage_class: string;
  access_modes: string[];
  volume_name: string;
  age: string;
}

export const listConfigMaps = (clusterId: number, namespace?: string) =>
  http.get<ConfigMapItem[]>(`/cicd/api/k8s/clusters/${clusterId}/configmaps`, { namespace });

export const getConfigMap = (clusterId: number, name: string, namespace?: string) =>
  http.get<{ name: string; namespace: string; data: Record<string, string>; binary_keys: string[]; age: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/configmaps/${name}`,
    { namespace }
  );

export const listSecrets = (clusterId: number, namespace?: string) =>
  http.get<SecretItem[]>(`/cicd/api/k8s/clusters/${clusterId}/secrets`, { namespace });

export const getSecret = (clusterId: number, name: string, namespace?: string) =>
  http.get<{ name: string; namespace: string; type: string; keys: string[]; key_bytes: Record<string, number>; age: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/secrets/${name}`,
    { namespace }
  );

export const listPVCs = (clusterId: number, namespace?: string) =>
  http.get<PVCItem[]>(`/cicd/api/k8s/clusters/${clusterId}/pvcs`, { namespace });

/* ── 定时任务 ─────────────────────────────────────────────── */

export interface CronJobItem {
  name: string;
  namespace: string;
  schedule: string;
  suspend: boolean;
  last_schedule: string;
  active: number;
  age: string;
  job_count: number;
}

export interface JobItem {
  name: string;
  namespace: string;
  cronjob: string;
  status: string;
  succeeded: number;
  failed: number;
  completions: number;
  start_time: string;
  duration: string;
  age: string;
}

export const listCronJobs = (clusterId: number, namespace?: string) =>
  http.get<CronJobItem[]>(`/cicd/api/k8s/clusters/${clusterId}/cronjobs`, { namespace });

/** 暂停 / 恢复定时任务（spec.suspend，不删对象） */
export const cronJobSuspend = (clusterId: number, namespace: string, name: string, suspend: boolean) =>
  http.post<{ suspend: boolean; message: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/cronjobs/${encodeURIComponent(name)}/suspend?namespace=${encodeURIComponent(namespace)}`,
    { suspend },
  );

/** 立刻跑一次（等价 kubectl create job --from=cronjob/xxx） */
export const cronJobTrigger = (clusterId: number, namespace: string, name: string) =>
  http.post<{ job: string; message: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/cronjobs/${encodeURIComponent(name)}/trigger?namespace=${encodeURIComponent(namespace)}`,
    {},
  );

/** Job 日志（只取最新一个 Pod，按行截断） */
export const jobLogs = (clusterId: number, namespace: string, job: string, tail = 300) =>
  http.get<{ log: string }>(`/cicd/api/k8s/clusters/${clusterId}/jobs/${encodeURIComponent(job)}/logs`,
    { namespace, tail });

export const listJobs = (clusterId: number, namespace?: string, cronjob?: string, limit = 20) =>
  http.get<JobItem[]>(`/cicd/api/k8s/clusters/${clusterId}/jobs`, { namespace, cronjob, limit });

/* ── 配置 / 密钥 写入 ─────────────────────────────────────── */

export interface ConfigChange {
  dry_run: boolean;
  added: string[];
  updated: string[];
  removed: string[];
  applied: boolean;
  message: string;
}

export const updateConfigMap = (clusterId: number, name: string, namespace: string, data: Record<string, string>, dryRun = false) =>
  http.put<ConfigChange>(`/cicd/api/k8s/clusters/${clusterId}/configmaps/${name}?namespace=${encodeURIComponent(namespace)}`, {
    data,
    dry_run: dryRun,
  });

export const updateSecret = (
  clusterId: number,
  name: string,
  namespace: string,
  set: Record<string, string>,
  remove: string[] = [],
  dryRun = false
) =>
  http.put<ConfigChange>(`/cicd/api/k8s/clusters/${clusterId}/secrets/${name}?namespace=${encodeURIComponent(namespace)}`, {
    set,
    remove,
    dry_run: dryRun,
  });

/* ── 伸缩 ─────────────────────────────────────────────────── */

export interface HPAItem {
  name: string;
  namespace: string;
  target_kind: string;
  target_name: string;
  min_replicas: number;
  max_replicas: number;
  /** 现有 CPU 利用率阈值；非 CPU 指标时为 0 */
  cpu_target?: number;
  current_replicas: number;
  desired_replicas: number;
  metrics: string[];
  conditions: string[];
  age: string;
}

export interface ScaleResult {
  kind: string;
  name: string;
  namespace: string;
  previous: number;
  desired: number;
  applied: boolean;
  dry_run: boolean;
  hpa_warning: string;
  message: string;
}

export interface HPAUpdateResult {
  name: string;
  namespace: string;
  min_replicas: number;
  max_replicas: number;
  cpu_target: number;
  memory_target?: number;
  scale_down_window?: number;
  prev_min: number;
  prev_max: number;
  prev_cpu: number;
  applied: boolean;
  message: string;
}

/** 调整 HPA：min/max 副本 + CPU 阈值（dry_run 只做服务端校验） */
/** ConfigMap / Secret 的历史版本（平台侧快照，k8s 本身没有历史） */
export interface ObjectVersion {
  id: number;
  kind: string;
  namespace: string;
  name: string;
  keys: string;
  operator: string;
  action: string;
  created_at: string;
}

export const listObjectVersions = (clusterId: number, kind: 'configmap' | 'secret', namespace: string, name: string) =>
  http.get<ObjectVersion[]>(
    `/cicd/api/k8s/clusters/${clusterId}/${kind === 'configmap' ? 'configmaps' : 'secrets'}/${encodeURIComponent(name)}/versions`,
    { namespace },
  );

export const restoreObjectVersion = (clusterId: number, kind: 'configmap' | 'secret', versionId: number) =>
  http.post<{ message: string }>(
    `/cicd/api/k8s/clusters/${clusterId}/${kind === 'configmap' ? 'configmaps' : 'secrets'}/versions/${versionId}/restore`,
    {},
  );

export const updateHPA = (
  clusterId: number,
  name: string,
  body: {
    namespace: string;
    min_replicas?: number;
    max_replicas?: number;
    cpu_target?: number;
    memory_target?: number;
    scale_down_stabilization_seconds?: number;
    scale_up_stabilization_seconds?: number;
    dry_run?: boolean;
  },
) => http.put<HPAUpdateResult>(`/cicd/api/k8s/clusters/${clusterId}/hpas/${name}`, body);

export const listHPAs = (clusterId: number, namespace?: string) =>
  http.get<HPAItem[]>(`/cicd/api/k8s/clusters/${clusterId}/hpas`, { namespace });

export const scaleWorkload = (
  clusterId: number,
  kind: string,
  name: string,
  namespace: string,
  replicas: number,
  dryRun = false
) =>
  http.post<ScaleResult>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads/${kind}/${name}/scale?namespace=${encodeURIComponent(namespace)}`,
    { replicas, dry_run: dryRun }
  );

/* ── 资源 requests / limits ───────────────────────────────── */

export interface ContainerResource {
  name: string;
  image: string;
  request_cpu: string;
  request_memory: string;
  limit_cpu: string;
  limit_memory: string;
  request_missing: boolean;
}

export interface WorkloadResources {
  kind: string;
  name: string;
  namespace: string;
  init: ContainerResource[];
  containers: ContainerResource[];
  warnings: string[];
}

export interface ResourceEditResult {
  applied: boolean;
  dry_run: boolean;
  changed: string[];
  warnings: string[];
  message: string;
}

export const getWorkloadResources = (clusterId: number, kind: string, name: string, namespace: string) =>
  http.get<WorkloadResources>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads/${kind}/${name}/resources?namespace=${encodeURIComponent(namespace)}`
  );

export const updateWorkloadResources = (
  clusterId: number,
  kind: string,
  name: string,
  namespace: string,
  containers: Array<Record<string, string>>,
  dryRun = false
) =>
  http.put<ResourceEditResult>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads/${kind}/${name}/resources?namespace=${encodeURIComponent(namespace)}`,
    { containers, dry_run: dryRun }
  );

export interface PodDeleteResult {
  name: string;
  namespace: string;
  owner: string;
  will_recreate: boolean;
  message: string;
}

/** 批量删除 Pod：逐个返回结果，部分失败不影响其它 */
export const batchDeletePods = (clusterId: number, namespace: string, names: string[]) =>
  http.post<{ results: { name: string; ok: boolean; owner?: string; will_recreate: boolean; error?: string }[];
    ok: number; failed: number }>(`/cicd/api/k8s/clusters/${clusterId}/pods/batch-delete`, { namespace, names });

export const deletePod = (clusterId: number, namespace: string, pod: string) =>
  http.delete<PodDeleteResult>(`/cicd/api/k8s/clusters/${clusterId}/pods/${namespace}/${pod}`);

/* ── 集群概览（详情页仪表盘） ─────────────────────────────── */

export interface ClusterOverview {
  cluster_id: number;
  name: string;
  version: string;
  status: string;
  namespaces: number;
  nodes: {
    total: number; ready: number; unschedulable: number;
    cpu_capacity_milli: number; cpu_requested_milli: number; cpu_percent: number;
    mem_capacity_bytes: number; mem_requested_bytes: number; mem_percent: number;
  };
  pods: { total: number; running: number; pending: number; failed: number; succeeded: number };
  load: {
    available: boolean; cpu_used_milli: number; cpu_percent: number;
    mem_used_bytes: number; mem_percent: number; measured_at: string; unavailable_reason: string;
  };
  workloads: { total: number; healthy: number; degraded: number; down: number };
  hpas: number;
  cronjobs: number;
  pvcs: number;
  recent_events: Array<{ type: string; reason: string; object: string; namespace: string; message: string; count: number; last_seen: string }>;
  collected_at: string;
}

export const getClusterOverview = (clusterId: number) =>
  http.get<ClusterOverview>(`/cicd/api/k8s/clusters/${clusterId}/overview`);

export interface WorkloadStats {
  total: number;
  healthy: number;
  degraded: number;
  down: number;
  by_kind: Record<string, number>;
  zero_scale: number;
}

/** 服务端搜索 + 分页：服务多了以后前端不能拉全量 */
export const listWorkloadsPaged = (
  clusterId: number,
  params: { namespace?: string; keyword?: string; status?: string; page?: number; size?: number }
) =>
  http.get<{ total: number; records: WorkloadSummary[]; stats: WorkloadStats }>(
    `/cicd/api/k8s/clusters/${clusterId}/workloads`,
    params as Record<string, unknown>
  );

/* ── KubeConfig 导入 ──────────────────────────────────────── */

export interface KubeconfigImport {
  name: string;
  api_server: string;
  ca_cert: string;
  client_cert: string;
  client_key: string;
  token: string;
  namespace: string;
  context: string;
  skip_verify: boolean;
  warnings: string[];
}

/** 只解析、不落库：结果回填到表单，由用户确认后保存 */
export const parseKubeconfig = (content: string) =>
  http.post<KubeconfigImport>('/cicd/api/k8s/clusters/parse-kubeconfig', { content });
