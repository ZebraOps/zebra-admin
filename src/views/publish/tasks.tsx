import { useCallback, useEffect, useRef, useState } from 'react';
import { ModalForm, ProFormText, ProFormSelect, ProFormDependency, ProForm, ProFormRadio, type ActionType, type ProColumns } from '@ant-design/pro-components';
import ProTable from '@/components/ZProTable';
import {
  Button, Tag, message, Space, Alert, Tooltip, Drawer, Timeline, Descriptions, Table, Card,
  Select, Empty, Spin, Typography, Popconfirm, Modal, Switch, Collapse, Tabs,
} from 'antd';
import { isHandledError } from '@/service/request';
import type { ProFormInstance } from '@ant-design/pro-components';
import {
  RollbackOutlined, StopOutlined, PlusOutlined, ApartmentOutlined, SwapOutlined, ReloadOutlined, InfoCircleOutlined, ProfileOutlined,
  RedoOutlined, FileTextOutlined, CheckOutlined, CloseOutlined, RobotOutlined, SafetyCertificateOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import dayjs from 'dayjs';
import { agentJsonFetch } from '@/service/api/agent/client';
import PreflightCard from '@/components/PreflightCard';
import CodeDiff from '@/components/CodeDiff';
import CountdownButton from '@/components/CountdownButton';
import EvidenceReceiptModal from '@/components/EvidenceReceiptModal';
import type { EvidenceReceiptInput } from '@/utils/evidenceReceipt';
import { useXiaomaStore } from '@/store/xiaoma';
import * as api from '@/service/api/publish/deploy-task';
import type { DeployTask, DeployTaskEvent, CreateDeployTaskRequest } from '@/service/api/publish/deploy-task';
import { fetchK8sClusters } from '@/service/api/publish/k8s-cluster';
import { fetchEnvironments } from '@/service/api/publish/environment';
import { fetchApplications } from '@/service/api/publish/applications';
import { fetchRepos } from '@/service/api/publish/repos';
import usePageSize, { antdPagination } from '../../hooks/usePageSize';
import { usePermission } from '@/hooks/usePermission';
import ProTableTitle from '../../components/ProTableTitle';

// 进行中的状态：这些状态下才允许取消
const ACTIVE_STATUSES = new Set(['PENDING', 'BUILDING', 'PUSHING', 'DEPLOYING']);

const STATUS_CONFIG: Record<string, { color: string; label: string }> = {
  PENDING:   { color: 'default',    label: '等待中' },
  BUILDING:  { color: 'processing', label: '构建中' },
  PUSHING:   { color: 'processing', label: '推送中' },
  DEPLOYING: { color: 'warning',    label: '部署中' },
  SUCCESS:   { color: 'success',    label: '成功'   },
  FAILED:    { color: 'error',      label: '失败'   },
  CANCELLED: { color: 'default',    label: '已取消' },
  // 生产发布等人批准：不是「等待中」，别让用户以为它在排队跑
  PENDING_APPROVAL: { color: 'gold', label: '待审批' },
};

const STATUS_OPTIONS = Object.entries(STATUS_CONFIG).map(([value, cfg]) => ({ value, label: cfg.label }));

const TERMINAL_STATUSES = new Set(['SUCCESS', 'FAILED', 'CANCELLED']);
const POLL_INTERVAL = 5000;

function StatusTag({ status }: { status?: string }) {
  const key = String(status ?? 'PENDING').toUpperCase();
  const cfg = STATUS_CONFIG[key] ?? { color: 'default', label: String(status ?? '-') };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
}


/** /deploys/:id 返回的 changes 元素 */
interface ChangeRow {
  kind: string;
  namespace?: string;
  name: string;
  action: string;
  before?: string;
  after?: string;
}

/** registry/project/name:tag → name:tag，详情里省地方 */
const shortImage = (img: string) => {
  // 只对镜像名做截短：ConfigMap 的 key 变化、Service 的端口描述不能按 / 切
  if (!/^([\w.-]+(:\d+)?\/)+[\w.-]+:[\w.-]+$/.test(img)) return img;
  const parts = img.split('/');
  return parts.slice(-1)[0];
};

/** 后端 time.Time 的零值会序列化成 0001-01-01，这里统一显示成「—」，别让用户以为时间是真实的 */
const fmtTime = (v?: string) => {
  if (!v) return '—';
  const d = dayjs(v);
  if (!d.isValid() || d.year() < 2000) return '—';
  return d.format('YYYY-MM-DD HH:mm:ss');
};

/**
 * 任务详情里的「本次参数」：构建参数 / 部署参数各一页。
 *
 * 数据是建任务那一刻拍下的快照（后端 deploy_tasks.build_params / deploy_params），
 * 不是现读模板——模板后来改了，历史任务显示的仍是当时那套值。
 */
const PARAM_ORDER = [
  'REPLICAS', 'CPU_REQUEST', 'CPU_LIMIT', 'MEM_REQUEST', 'MEM_LIMIT',
  'ENABLE_HPA', 'HPA_MIN', 'HPA_MAX', 'HPA_CPU_TARGET',
  'SERVICE_PORT', 'HEALTH_PATH',
  'READINESS_INITIAL_DELAY', 'READINESS_PERIOD', 'READINESS_TIMEOUT', 'READINESS_FAILURE', 'READINESS_SUCCESS',
  'LIVENESS_INITIAL_DELAY', 'LIVENESS_PERIOD', 'LIVENESS_TIMEOUT', 'LIVENESS_FAILURE', 'LIVENESS_SUCCESS',
];

function parseParams(raw?: string): { k: string; v: string }[] {
  if (!raw) return [];
  let obj: Record<string, unknown> = {};
  try {
    obj = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return [];
  }
  const keys = Object.keys(obj);
  const rank = (k: string) => {
    const i = PARAM_ORDER.indexOf(k);
    return i === -1 ? PARAM_ORDER.length + 1 : i;
  };
  return keys
    .sort((a, b) => (rank(a) - rank(b)) || a.localeCompare(b))
    .map((k) => ({ k, v: obj[k] === null || obj[k] === undefined ? '' : String(obj[k]) }));
}

function ParamTable({ rows, hint }: { rows: { k: string; v: string }[]; hint: string }) {
  if (rows.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={hint} />;
  }
  return (
    <>
      <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginBottom: 8 }}>{hint}</div>
      <Table
        rowKey="k"
        size="small"
        pagination={false}
        dataSource={rows}
        scroll={{ y: 260 }}
        columns={[
          {
            title: '参数', dataIndex: 'k', width: 240,
            render: (v: string) => <Typography.Text code style={{ fontSize: 12 }}>{v}</Typography.Text>,
          },
          { title: '值', dataIndex: 'v', ellipsis: true },
        ]}
      />
    </>
  );
}

export default function PublishTasks() {
  const [pageSize] = usePageSize();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const actionRef = useRef<ActionType>(null);
  const [watchMap, setWatchMap] = useState<Record<number, {
    task_id: number;
    state: 'observing' | 'passed' | 'alert_triggered';
    watch_until?: string;
    trigger_alert_id?: number | null;
    trigger_alert_name?: string | null;
    trigger_summary?: string | null;
    rollback_approval_id?: number | null;
  }>>({});

  // 只读账号不该看到「发布 / 重新发布 / 回滚 / 取消」——后端会 403，但让人点了才失败是坏体验。
  const { canDo } = usePermission();
  const canCreate = canDo('POST', '/cicd/api/deploys');
  const canRedeploy = canDo('POST', '/cicd/api/deploys/{id}/redeploy');
  const canRollback = canDo('POST', '/cicd/api/deploys/{id}/rollback');
  const canCancel = canDo('POST', '/cicd/api/deploys/{id}/cancel');
  const canBatch = canDo('POST', '/cicd/api/deploys/batch');

  const [modalOpen, setModalOpen] = useState(false);
  const [tasks, setTasks] = useState<DeployTask[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);

  // 自动刷新：默认开着。用户手动关掉后不再轮询（比如正盯着某一行看，不想被换掉）。
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const polling = useRef(false);

  // 筛选条件：状态 / 应用 / 环境
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [appFilter, setAppFilter] = useState<number | undefined>();
  const [envFilter, setEnvFilter] = useState<number | undefined>();

  // 详情抽屉
  const [detail, setDetail] = useState<DeployTask | null>(null);
  // 内容级差异（发布前快照）：和下方「本次改动的资源」是两回事 —
  // 那是 apply 后从集群读回来的实际变化，这是「本来要部署什么」
  const [releaseDiff, setReleaseDiff] = useState<api.ReleaseDiffRow[]>([]);
  const [releaseDiffMsg, setReleaseDiffMsg] = useState('');
  const [diffRow, setDiffRow] = useState<api.ReleaseDiffRow | null>(null);
  const [events, setEvents] = useState<DeployTaskEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // 构建日志弹窗（C19）
  const [logOpen, setLogOpen] = useState(false);
  const [logText, setLogText] = useState('');
  const [logSource, setLogSource] = useState('');
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState('');
  const [redeploying, setRedeploying] = useState<number | null>(null);
  const [approving, setApproving] = useState<number | null>(null);
  const [deployReceipt, setDeployReceipt] = useState<EvidenceReceiptInput | null>(null);

  // 「应用 × 环境」解析出来的发布参数（Jenkins 任务/模板/镜像都由它来，不再手填）
  const [preflight, setPreflight] = useState<api.DeployPreflight | null>(null);
  const [preflightLoading, setPreflightLoading] = useState(false);
  // 「回滚到上一版本」需要知道上一成功版本是谁，打开详情时查一次
  const [prevSuccess, setPrevSuccess] = useState<DeployTask | null>(null);
  // Git 引用：选完应用+环境后从站点拉分支/标签；拉不到就退回手填
  const [gitRefs, setGitRefs] = useState<{ kind: 'branch' | 'tag' | 'release'; refs: api.GitRefOption[] } | null>(null);
  const [gitRefsLoading, setGitRefsLoading] = useState(false);
  const [gitRefsError, setGitRefsError] = useState('');

  // 分支/标签可能上百个：输入即搜（防抖 400ms），后端按关键字过滤
  const refSearchTimer = useRef<number | undefined>(undefined);
  const searchGitRefs = (text: string) => {
    window.clearTimeout(refSearchTimer.current);
    refSearchTimer.current = window.setTimeout(() => {
      const cur = formRef.current?.getFieldsValue?.() ?? {};
      if (!cur.project_id || !cur.env_id) return;
      void api
        .fetchGitRefs(cur.project_id, cur.env_id, { search: text })
        .then((res) => setGitRefs(res ?? null))
        .catch(() => { /* 搜索失败保留原列表 */ });
    }, 400);
  };


  // 批量发布
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchTarget, setBatchTarget] = useState<string>('');
  const [batchDetail, setBatchDetail] = useState<api.BatchDetail | null>(null);
  const [batchLoading, setBatchLoading] = useState(false);
  const [reorderOpen, setReorderOpen] = useState(false);
  const [reorderIds, setReorderIds] = useState<number[]>([]);
  const [reorderSaving, setReorderSaving] = useState(false);

  const openBatch = async (batchId: string) => {
    setBatchTarget(batchId);
    setBatchDetail(null);
    setBatchLoading(true);
    try {
      setBatchDetail(await api.fetchDeployBatch(batchId));
    } catch (e: any) {
      message.error(e?.message || '读取批次失败');
    } finally {
      setBatchLoading(false);
    }
  };

  const refreshBatch = async () => {
    if (!batchTarget) return;
    try { setBatchDetail(await api.fetchDeployBatch(batchTarget)); } catch { /* 忽略轮询失败 */ }
  };

  // 历史版本（回滚到任意版本）
  const [versions, setVersions] = useState<api.DeployVersion[]>([]);
  const [canceling, setCanceling] = useState(false);
  // 发布前预览（dry-run）：选完应用+环境就知道"会改哪个资源、镜像从哪到哪"
  const [preview, setPreview] = useState<api.DeployPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const formRef = useRef<ProFormInstance | undefined>(undefined);

  // 下拉选项
  const [appOptions, setAppOptions] = useState<{ label: string; value: number }[]>([]);
  const [envOptions, setEnvOptions] = useState<{ label: string; value: number }[]>([]);
  const [clusterOptions, setClusterOptions] = useState<{ label: string; value: number }[]>([]);
  // 项目（仓库）id → 名称：任务里的 project_id 历史上有两种含义（应用 id / 仓库 id），
  // 应用里查不到时用项目名兜底，别在页面上露出裸数字。
  const [repoMap, setRepoMap] = useState<Record<number, { c_name: string; e_name: string }>>({});
  // 应用 id → 所属仓库 id：点「应用」要跳到它所属的项目，而不是应用 id 本身
  const [appRepoMap, setAppRepoMap] = useState<Record<number, number>>({});

  // 加载下拉数据
  useEffect(() => {
    Promise.all([
      // 不带 repo_id 取全部应用（后端已支持）；返回可能是数组，也可能被包成 {records}
      fetchApplications().catch(() => null),
      fetchRepos({ size: 200 }).catch(() => null),
      fetchEnvironments({ size: 200 }).catch(() => null),
      fetchK8sClusters({ size: 200 }).catch(() => null),
    ]).then(([apps, repos, envs, clusters]) => {
      const repoList = ((repos as any)?.records ?? []) as { id: number; c_name: string; e_name: string }[];
      const map: Record<number, { c_name: string; e_name: string }> = {};
      repoList.forEach((r) => { map[r.id] = { c_name: r.c_name, e_name: r.e_name }; });
      setRepoMap(map);
      const appList = Array.isArray(apps) ? apps : ((apps as any)?.records ?? []);
      setAppOptions(appList.map((e: any) => ({ label: `${e.c_name} (${e.e_name})`, value: e.id })));
      const a2r: Record<number, number> = {};
      appList.forEach((e: any) => { if (e.repo_id) a2r[e.id] = e.repo_id; });
      setAppRepoMap(a2r);
      setEnvOptions((((envs as any)?.records) ?? []).map((e: any) => ({ label: `${e.name}${e.type ? ` (${e.type})` : ''}`, value: e.id })));
      setClusterOptions((((clusters as any)?.records) ?? []).map((e: any) => ({ label: `${e.name}${e.environment ? ` [${e.environment}]` : ''}`, value: e.id })));
    });
  }, []);

  // 服务端列表：刷新页面、换台机器、其他同事都能看到同一条历史
  // silent=true 时不显示加载态：后台轮询不应该让表格闪一下骨架屏，
  // 否则每 5 秒一次的「刷新感」比没有自动刷新更烦人。
  const reloadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.fetchDeployTasks({
        status: statusFilter,
        project_id: appFilter,
        env_id: envFilter,
        page,
        size: pageSize,
      });
      const list = res?.records ?? [];
      setTasks(list);
      setTotal(Number(res?.total ?? 0));
      setLastUpdated(new Date());
      const okIds = list.filter((x) => x.status === 'SUCCESS').map((x) => x.id);
      if (okIds.length) {
        agentJsonFetch<{ items: any[] }>(`/agent/api/deploy-watches?task_ids=${okIds.join(',')}`)
          .then((wRes) => {
            const next: Record<number, any> = {};
            (wRes.items || []).forEach((w) => { next[Number(w.task_id)] = w; });
            setWatchMap(next);
          })
          .catch(() => { /* 观察窗查询失败不影响发布列表主流程 */ });
      }
    } catch (e: any) {
      // 轮询失败不打扰用户：网络抖一下弹一串红字比数据旧几秒更烦
      if (!silent && !isHandledError(e)) message.error(e?.message || '加载发布任务失败');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, appFilter, envFilter, page, pageSize]);

  useEffect(() => { reloadTasks(); }, [reloadTasks]);

  // 后台静默轮询：页面不可见时暂停，避免开着十几个标签页狂刷接口
  useEffect(() => {
    if (!autoRefresh) return;
    const poll = async () => {
      if (document.hidden || polling.current) return;
      polling.current = true;
      try { await reloadTasks(true); } finally { polling.current = false; }
    };
    const timer = setInterval(poll, POLL_INTERVAL);
    const onVisible = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [autoRefresh, reloadTasks]);

  // 详情抽屉里的任务还在跑时，也让它自己更新（不用关掉再点开）
  useEffect(() => {
    if (!detail) return;
    if (TERMINAL_STATUSES.has(String(detail.status ?? 'PENDING').toUpperCase())) return;
    if (!autoRefresh) return;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const fresh = await api.getDeployTask(detail.id);
        if (fresh) setDetail(fresh as DeployTask);
        const list = await api.fetchDeployTaskEvents(detail.id);
        setEvents(Array.isArray(list) ? list : []);
      } catch { /* 详情刷新失败静默，等下一轮 */ }
    }, POLL_INTERVAL);
    return () => clearInterval(timer);
  }, [detail, autoRefresh]);

  // 打开详情：拉状态时间线
  const openDetail = async (row: DeployTask) => {
    setDetail(row);
    // 列表行是精简过的（没有参数快照），详情要用接口那份：构建参数 / 部署参数只在详情里返回
    void api
      .getDeployTask(row.id)
      .then((fresh) => { if (fresh) setDetail(fresh as DeployTask); })
      .catch(() => undefined);
    setPrevSuccess(null);
    void api
      .fetchPreviousSuccess(row.id)
      .then((prev) => setPrevSuccess(prev ?? null))
      .catch(() => setPrevSuccess(null));
    void api
      .fetchDeployVersions(row.id)
      .then((items) => setVersions(items ?? []))
      .catch(() => setVersions([]));
    // 内容差异单独拉：取不到（快照上线前的旧任务）不该把整个详情判成失败
    setReleaseDiff([]);
    setReleaseDiffMsg('');
    void api
      .fetchReleaseDiff(row.id)
      .then((r) => setReleaseDiff(r?.changes ?? []))
      .catch((e: any) => setReleaseDiffMsg(e?.message || '取不到发布快照（快照上线前的旧任务没有）'));

    setEvents([]);
    setEventsLoading(true);
    try {
      const list = await api.fetchDeployTaskEvents(row.id);
      setEvents(Array.isArray(list) ? list : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载任务时间线失败');
    } finally {
      setEventsLoading(false);
    }
  };

  // C19：看构建日志。取不到时把后端的原话显示出来（比如「还没触发构建」），
  // 而不是一句「加载失败」。
  const openLog = async (row: DeployTask) => {
    setLogOpen(true);
    setLogLoading(true);
    setLogText('');
    setLogSource('');
    setLogError('');
    try {
      const res = await api.fetchDeployTaskLogs(row.id);
      setLogText(res?.log ?? '');
      setLogSource(res?.source ?? '');
    } catch (e: any) {
      setLogError(e?.message || '取构建日志失败');
    } finally {
      setLogLoading(false);
    }
  };

  // 生产审批：批准/拒绝。后端会再校验一次「不能批自己」，这里不做假拦截
  const handleApprove = async (row: DeployTask) => {
    setApproving(row.id);
    try {
      await api.approveTask(row.id);
      message.success(`已批准 #${row.id}，进入构建队列`);
      await reloadTasks();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '批准失败');
    } finally {
      setApproving(null);
    }
  };

  const handleReject = async (row: DeployTask) => {
    setApproving(row.id);
    try {
      await api.rejectTask(row.id, '审批人拒绝');
      message.success(`已拒绝 #${row.id}`);
      await reloadTasks();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '拒绝失败');
    } finally {
      setApproving(null);
    }
  };

  // C18：以这条任务为模板重新发布（新开一条，原记录保留）
  const handleRedeploy = async (row: DeployTask) => {
    setRedeploying(row.id);
    try {
      const created = await api.redeployDeployTask(row.id);
      message.success(`已重新发布，新任务 #${created?.id}`);
      setPage(1);
      await reloadTasks();
      if (created?.id) await openDetail(created);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '重新发布失败');
    } finally {
      setRedeploying(null);
    }
  };

  // 选了应用 + 环境就解析一次：把「这次要发什么」摆出来，并暴露缺失项
  const loadPreflight = async (applicationId?: number, envId?: number) => {
    if (!applicationId || !envId) {
      setPreflight(null);
      return;
    }
    setPreflightLoading(true);
    try {
      const pre = await api.fetchDeployPreflight(applicationId, envId);
      setPreflight(pre ?? null);
      // 部署配置里指定了集群/命名空间就直接填上：用户不必再记「这个环境发哪个集群」
      if (pre) {
        const cur = formRef.current?.getFieldsValue?.() ?? {};
        const patch: Record<string, unknown> = {};
        if (pre.k8s_cluster_id && !cur.k8s_cluster_id) patch.k8s_cluster_id = pre.k8s_cluster_id;
        if (pre.k8s_namespace && !cur.k8s_namespace) patch.k8s_namespace = pre.k8s_namespace;
        if (Object.keys(patch).length) formRef.current?.setFieldsValue?.(patch);
      }
      // 顺带把该应用的分支/标签拉下来：用户不用自己敲，也不会敲错
      setGitRefs(null);
      setGitRefsError('');
      setGitRefsLoading(true);
      void api
        .fetchGitRefs(applicationId, envId)
        .then((res) => {
          setGitRefs(res ?? null);
          const cur = formRef.current?.getFieldsValue?.() ?? {};
          const def = res?.refs?.find((r) => r.default)?.name;
          if (!cur.git_ref && def) formRef.current?.setFieldsValue?.({ git_ref: def });
        })
        .catch((e: any) => {
          setGitRefsError(e?.message || '拉取分支/标签失败');
        })
        .finally(() => setGitRefsLoading(false));

      // 预览：拿预检解析出来的集群/命名空间，跟真正提交时保持一致
      if (pre) {
        void loadPreview({
          project_id: applicationId,
          env_id: envId,
          k8s_cluster_id: pre.k8s_cluster_id || undefined,
          k8s_namespace: pre.k8s_namespace || undefined,
          deployment_name: pre.deployment_name || undefined,
        });
      }
    } catch {
      setPreflight(null);
    } finally {
      setPreflightLoading(false);
    }
  };

  const findLabel = (opts: { label: string; value: number }[], v?: number) =>
    opts.find((o) => o.value === v)?.label ?? (v ? `#${v}` : '-');

  // 发布前预览：dry-run 失败通常就意味着「点确定也会失败」，所以错误要直接显示出来
  const loadPreview = async (params: Parameters<typeof api.previewDeploy>[0]) => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await api.previewDeploy(params);
      setPreview(res ?? null);
    } catch (e: any) {
      setPreview(null);
      setPreviewError(e?.message || '预览失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  // 取消进行中的任务：卡住时唯一的出路，否则互斥会把环境锁 40 分钟
  const handleCancel = async (task: DeployTask) => {
    setCanceling(true);
    try {
      await api.cancelDeployTask(task.id);
      message.success(`任务 #${task.id} 已取消`);
      setDetail(null);
      await reloadTasks();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '取消失败');
    } finally {
      setCanceling(false);
    }
  };

  // 回滚到任意历史版本
  const handleRollbackTo = async (version: api.DeployVersion) => {
    setRollingBack(true);
    try {
      const created = await api.rollbackDeployTask(version.id, 'self');
      message.success(`回滚任务 #${created.id} 已创建：镜像 ${version.image_tag}`);
      setDetail(null);
      await reloadTasks();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '回滚失败');
    } finally {
      setRollingBack(false);
    }
  };

  // 一键回滚：用上一个成功版本的镜像重新部署（跳过构建），并新建一条任务
  const handleRollback = async (task: DeployTask) => {
    if (!prevSuccess) {
      message.warning('找不到更早的成功版本，无法回滚');
      return;
    }
    setRollingBack(true);
    try {
      const created = await api.rollbackDeployTask(task.id, 'previous');
      message.success(`回滚任务 #${created.id} 已创建：镜像 ${prevSuccess.image_tag}`);
      setDetail(null);
      await reloadTasks();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '回滚失败');
    } finally {
      setRollingBack(false);
    }
  };

  const columns: ProColumns<DeployTask>[] = [
    { title: '任务ID', dataIndex: 'id', width: 80 },
    {
      title: '状态',
      dataIndex: 'status',
      width: 148,
      render: (_, row) => {
        const w = watchMap[row.id];
        return (
          <Space size={4} wrap>
            <StatusTag status={row.status} />
            {w?.state === 'observing' ? (
              <Tooltip title={`观察窗盯防告警中，截止 ${fmtTime(w.watch_until)}`}>
                <Tag color="processing">观察中</Tag>
              </Tooltip>
            ) : w?.state === 'passed' ? (
              <Tooltip title="发布后观察窗内零未静默 P0/P1 告警">
                <Tag color="cyan">观察通过</Tag>
              </Tooltip>
            ) : w?.state === 'alert_triggered' ? (
              <Tooltip title={`${w.trigger_alert_name || '观察期告警'} · ${w.rollback_approval_id ? `已生成回滚审批 #${w.rollback_approval_id}` : ''}`}>
                <Tag
                  color="red"
                  style={{ cursor: w.rollback_approval_id ? 'pointer' : undefined }}
                  onClick={() => w.rollback_approval_id && navigate('/agent/approvals')}
                >
                  观察期告警
                </Tag>
              </Tooltip>
            ) : null}
          </Space>
        );
      }
    },
    {
      title: '版本', dataIndex: 'image_tag', width: 260, search: false,
      render: (_, row) => (
        <Space size={4}>
          <Typography.Text code style={{ fontSize: 12 }}>{row.image_tag || '—'}</Typography.Text>
          {row.rollback_from ? <Tag color="orange">回滚</Tag> : null}
          {row.batch_id ? (
            <Tag color="purple" style={{ cursor: 'pointer' }} onClick={() => openBatch(row.batch_id!)}>
              批次 {row.batch_seq}
            </Tag>
          ) : null}
        </Space>
      ),
    },
    {
      // 失败原因以前只在日志里，页面上只有一个「失败」；现在后端落库，这里给摘要，
      // 完整链路在详情抽屉的时间线里。
      title: '失败原因 / 说明', dataIndex: 'message', ellipsis: true,
      render: (_, row) => {
        const text = String(row.message ?? '').trim();
        if (!text) return <Typography.Text type="secondary">—</Typography.Text>;
        const failed = String(row.status ?? '').toUpperCase() === 'FAILED';
        return (
          <Tooltip title={text} placement="topLeft">
            <Typography.Text
              style={failed ? { color: '#cf1322' } : undefined}
              ellipsis
            >
              {text}
            </Typography.Text>
          </Tooltip>
        );
      },
    },
    // 列表只放排障时扫一眼要看的字段；集群/命名空间/镜像/Jenkins/Deployment
    // 都在详情抽屉里，列表全摆出来会横向溢出一屏，时间和原因反而要左右拖才看得见。
    {
      title: '操作人', dataIndex: 'operator', width: 110, search: false,
      render: (v) => (v ? String(v) : '—'),
    },
    {
      title: '应用', dataIndex: 'project_id', width: 200,
      render: (_, row) => {
        const app = appOptions.find((o) => o.value === row.project_id);
        // 老任务的 project_id 是仓库 id：没有同名应用时用项目名，避免出现「#3」这种裸数字
        const repo = repoMap[row.project_id];
        const name = app?.label ?? (repo ? `${repo.c_name}（${repo.e_name}）` : null);
        const repoId = appRepoMap[row.project_id] ?? row.project_id;
        if (!name) {
          return <Typography.Text type="secondary">已删除（#{row.project_id}）</Typography.Text>;
        }
        // 新开页面到「项目管理」，并带上 repo_id 让那边高亮这一行
        return (
          <a href={`/publish/repos?repo_id=${repoId}`} target="_blank" rel="noreferrer" title="在新页面打开项目管理">
            {name}
          </a>
        );
      },
    },
    {
      title: '环境', dataIndex: 'env_id', width: 150,
      render: (_, row) => {
        const label = envOptions.find((o) => o.value === row.env_id)?.label;
        return label ?? <Typography.Text type="secondary">已删除（#{row.env_id}）</Typography.Text>;
      },
    },
    { title: '开始时间', dataIndex: 'started_at', width: 165, render: (_, r) => fmtTime(r.started_at) },
    { title: '结束时间', dataIndex: 'finished_at', width: 165, render: (_, r) => fmtTime(r.finished_at) },
    {
      // 详情 / 重新发布 / 取消 三个按钮，190px 装不下（实测内容超出表格右边界 50px）
      title: '操作', key: 'actions', valueType: 'option', fixed: 'right', width: 210,      render: (_, row) => [
        <Button key="detail" type="link" size="small" icon={<ProfileOutlined />} onClick={() => openDetail(row)}>
          详情
        </Button>,
        canRedeploy ? (
        <Popconfirm
          key="redeploy"
          title="按同样参数重新发布？"
          description={`会新建一条任务（应用 #${row.project_id} · 环境 #${row.env_id} · ${row.git_ref ?? ''}），原任务记录保持不变。`}
          okText="重新发布"
          cancelText="取消"
          onConfirm={() => handleRedeploy(row)}
        >
          <Button type="link" size="small" icon={<RedoOutlined />} loading={redeploying === row.id}>
            重新发布
          </Button>
        </Popconfirm>
        ) : null,
        // 待审批：批准/拒绝直接放在行内（审批人不需要再点进详情）
        String(row.status ?? '').toUpperCase() === 'PENDING_APPROVAL' ? (
          <>
            <Popconfirm
              key="approve"
              title="批准这次生产发布？"
              description="批准后立即进入构建队列；发起人不能审批自己。"
              okText="批准" cancelText="取消"
              onConfirm={() => handleApprove(row)}
            >
              <Button type="link" size="small" icon={<CheckOutlined />} loading={approving === row.id}>批准</Button>
            </Popconfirm>
            <Popconfirm
              key="reject"
              title="拒绝这次生产发布？"
              okText="拒绝" cancelText="再想想"
              onConfirm={() => handleReject(row)}
            >
              <Button type="link" size="small" danger icon={<CloseOutlined />} loading={approving === row.id}>拒绝</Button>
            </Popconfirm>
          </>
        ) : null,
        // 进行中的任务才给「取消」：卡住时唯一的出路
        canCancel && ACTIVE_STATUSES.has(String(row.status ?? '').toUpperCase()) ? (
          <Popconfirm
            key="cancel"
            title="取消这条任务？"
            description="worker 会在下一个阶段边界停下；已经推上去的镜像不会回退。"
            okText="取消任务"
            cancelText="再想想"
            onConfirm={() => handleCancel(row)}
          >
            {/* 纯图标：行内已经有「详情/重新发布」两段文字，再加「取消」会把 210px 的列撑破 */}
            <Button type="link" size="small" danger icon={<StopOutlined />} loading={canceling} title="取消任务" aria-label="取消任务" />
          </Popconfirm>
        ) : null,
      ]
    }
  ];

  return (
    <>
      <Alert
        type="info" showIcon style={{ marginBottom: 16 }}
        icon={<InfoCircleOutlined />}
        message="发布任务由服务端统一记录：刷新页面、换台机器、其他同事都能看到同一条历史。进行中的任务每 5 秒自动刷新。"
      />
      <ProTable<DeployTask>
        rowKey="id" actionRef={actionRef} columns={columns}
        // 不加 scroll 时，列宽合计超过容器会让 antd 压缩普通列，
        // 定宽的右侧固定「操作」列会整体溢出到表格之外（实测 50px）
        scroll={{ x: 'max-content' }}
        dataSource={tasks} loading={loading}
        headerTitle={<ProTableTitle en="Deploy Tasks">{t('route.publish_tasks', { defaultValue: '发布任务' })}</ProTableTitle>}
        toolBarRender={() => [
          <Space key="bar" wrap>
            <Select
              allowClear placeholder="状态" style={{ width: 120 }}
              value={statusFilter} options={STATUS_OPTIONS}
              onChange={(v) => { setStatusFilter(v); setPage(1); }}
            />
            <Select
              allowClear showSearch placeholder="应用" style={{ width: 200 }}
              value={appFilter} options={appOptions} optionFilterProp="label"
              onChange={(v) => { setAppFilter(v); setPage(1); }}
            />
            <Select
              allowClear showSearch placeholder="环境" style={{ width: 160 }}
              value={envFilter} options={envOptions} optionFilterProp="label"
              onChange={(v) => { setEnvFilter(v); setPage(1); }}
            />
            <Tooltip title={autoRefresh ? '每 5 秒自动更新（切到别的标签页时暂停）' : '自动刷新已关闭，数据不会自己变'}>
              <Space size={6}>
                <Switch size="small" checked={autoRefresh} onChange={setAutoRefresh} />
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  自动刷新{lastUpdated ? ` · ${lastUpdated.toLocaleTimeString()}` : ''}
                </Typography.Text>
              </Space>
            </Tooltip>
            <Tooltip title="立即拉一次（不刷新页面）">
              <Button icon={<ReloadOutlined />} loading={loading} onClick={() => reloadTasks()}>刷新</Button>
            </Tooltip>
            {canBatch && (
              <Button icon={<ApartmentOutlined />} onClick={() => setBatchOpen(true)}>
                批量发布
              </Button>
            )}
            {canCreate && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
                {t('common.add', { defaultValue: '创建发布任务' })}
              </Button>
            )}
          </Space>
        ]}
        search={false}
        options={false}
        pagination={{
          ...antdPagination(pageSize),
          current: page,
          total,
          onChange: (p) => setPage(p),
        }}
      />

      <Drawer
        title={detail ? `发布任务 #${detail.id}` : '发布任务'}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        width={820}
        destroyOnHidden
        extra={
          detail ? (
            <Space size={8}>
              <Button
                size="small"
                icon={<SafetyCertificateOutlined />}
                onClick={async () => {
                  const [evRes, diffRes, apRes] = await Promise.allSettled([
                    api.fetchDeployTaskEvents(detail.id),
                    api.fetchReleaseDiff(detail.id),
                    api.fetchTaskApproval(detail.id)
                  ]);
                  const evs = evRes.status === 'fulfilled' ? evRes.value || [] : [];
                  const diffs = diffRes.status === 'fulfilled' ? diffRes.value?.changes || [] : [];
                  const ap = apRes.status === 'fulfilled' ? apRes.value : null;
                  setDeployReceipt({
                    kind: 'deploy_task',
                    receiptId: `DEPLOY-${detail.id}`,
                    title: `应用发布 #${detail.id} · ${findLabel(appOptions, detail.project_id)} (${findLabel(envOptions, detail.env_id)})`,
                    initiator: detail.operator || '—',
                    startedAt: detail.started_at || detail.created_at,
                    finishedAt: detail.finished_at || detail.updated_at,
                    finalStatus: detail.status || 'UNKNOWN',
                    verifyStatus: detail.status === 'SUCCESS' ? 'verified' : detail.status === 'FAILED' ? 'failed' : 'n/a',
                    rollbackStatus: prevSuccess
                      ? `可一键回滚至上一成功版本 ${prevSuccess.image_tag}（任务 #${prevSuccess.id}）`
                      : detail.rollback_from
                        ? `本次即为回滚任务（源任务 #${detail.rollback_from}）`
                        : '尚无历史成功版本快照',
                    targetSummary: `集群 ${findLabel(clusterOptions, detail.k8s_cluster_id)} / 命名空间 ${detail.k8s_namespace || 'default'} / Deployment ${detail.deployment_name || '—'} / 镜像 ${detail.image_tag || '—'}`,
                    preStateOrDiff: diffs.length ? JSON.stringify(diffs, null, 2) : undefined,
                    approvalSummary: ap
                      ? `生产发布审批 #${ap.id}：${ap.decision}（申请人 ${ap.requested_by}，审批人 ${ap.decided_by || '—'}）`
                      : '非生产审批环境或无需额外审批单',
                    verificationSummary: detail.message || undefined,
                    steps: evs.map(e => ({
                      time: e.created_at,
                      actor: detail.operator || 'cicd-worker',
                      stage: `${e.from || 'INIT'} → ${e.to}`,
                      status: e.to,
                      detail: e.message || '状态流转'
                    }))
                  });
                }}
              >
                导出证据单
              </Button>
              <Button
                size="small"
                icon={<RobotOutlined />}
                onClick={async () => {
                  let logTail = '';
                  if (!detail.skip_build) {
                    try {
                      const lr = await api.fetchDeployTaskLogs(detail.id);
                      if (lr?.log) {
                        logTail = lr.log.split(/\r?\n/).slice(-35).join('\n');
                      }
                    } catch {
                      // 构建日志未生成时忽略
                    }
                  }
                  const evidence = [
                    `- 发布任务：#${detail.id}（状态 ${detail.status}，发起人 ${detail.operator || '-'}）`,
                    `- 应用 / 环境：${findLabel(appOptions, detail.project_id)} / ${findLabel(envOptions, detail.env_id)}`,
                    `- K8s 目标：集群 ${findLabel(clusterOptions, detail.k8s_cluster_id)} · 命名空间 ${detail.k8s_namespace || 'default'} · Deployment ${detail.deployment_name || '-'}`,
                    `- Git 引用 / 镜像：${detail.git_ref || '-'} / ${detail.image_tag || '-'}`,
                    detail.message ? `- 状态说明：${detail.message}` : '',
                    logTail ? `- 构建/执行日志末尾：\n\`\`\`\n${logTail.slice(-1500)}\n\`\`\`` : ''
                  ]
                    .filter(Boolean)
                    .join('\n');

                  useXiaomaStore.getState().setPendingDiagnosis({
                    source: 'deploy_task',
                    task_id: detail.id,
                    cluster_id: detail.k8s_cluster_id,
                    namespace: detail.k8s_namespace,
                    workload: detail.deployment_name,
                    workload_kind: 'Deployment',
                    question: `发布任务 #${detail.id}（${findLabel(appOptions, detail.project_id)} → ${findLabel(envOptions, detail.env_id)}，状态 ${detail.status}）请帮我结合日志、K8s 工作负载状态与 SOP 排查原因并给出修复或回滚建议。`,
                    evidence
                  });
                }}
              >
                小马排障
              </Button>
            </Space>
          ) : null
        }
      >
        {detail && (
          <>
            {watchMap[detail.id]?.state === 'alert_triggered' ? (
              <Alert
                type="error"
                showIcon
                style={{ marginBottom: 12 }}
                message={`发布后观察窗捕获关联告警：${watchMap[detail.id].trigger_alert_name || ''}（#${watchMap[detail.id].trigger_alert_id || ''}）`}
                description={
                  <Space wrap>
                    <span>{watchMap[detail.id].trigger_summary || '观察期内同服务触发未静默 P0/P1 告警。'}</span>
                    {watchMap[detail.id].rollback_approval_id ? (
                      <Button size="small" type="primary" danger onClick={() => navigate('/agent/approvals')}>
                        前往审批回滚单 #{watchMap[detail.id].rollback_approval_id}
                      </Button>
                    ) : null}
                  </Space>
                }
              />
            ) : watchMap[detail.id]?.state === 'observing' ? (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                message={`发布后观察窗盯防中（截止 ${fmtTime(watchMap[detail.id].watch_until)}）`}
                description="观察期内若同服务出现未静默 P0/P1 告警，系统将自动关联上一成功版本快照并拉起人工回滚审批单。"
              />
            ) : watchMap[detail.id]?.state === 'passed' ? (
              <Alert
                type="success"
                showIcon
                style={{ marginBottom: 12 }}
                message="发布后观察窗守卫已通过（窗口期内零未静默 P0/P1 告警）"
              />
            ) : null}
            <Descriptions
              column={2} size="small" bordered
              items={[
                { key: 'status', label: '状态', children: <StatusTag status={detail.status} /> },
                { key: 'message', label: '当前说明', children: detail.message || '—', span: 2 },
                { key: 'app', label: '应用', children: findLabel(appOptions, detail.project_id) },
                { key: 'env', label: '环境', children: findLabel(envOptions, detail.env_id) },
                { key: 'cluster', label: 'K8s 集群', children: findLabel(clusterOptions, detail.k8s_cluster_id) },
                { key: 'ns', label: '命名空间', children: detail.k8s_namespace || 'default' },
                { key: 'git', label: 'Git 引用', children: detail.git_ref || '—' },
                { key: 'tag', label: '发布版本', children: detail.image_tag ? <Typography.Text code>{detail.image_tag}</Typography.Text> : '—' },
                {
                  key: 'rollback', label: '回滚来源',
                  children: detail.rollback_from ? `#${detail.rollback_from}（跳过构建，沿用旧镜像）` : '—',
                },
                { key: 'jenkins', label: 'Jenkins 任务', children: detail.jenkins_job_name || '—' },
                { key: 'build', label: 'Jenkins 构建号', children: detail.jenkins_build_number ? `#${detail.jenkins_build_number}` : '—' },
                { key: 'deploy', label: 'Deployment', children: detail.deployment_name || '—' },
                { key: 'operator', label: '发起人', children: detail.operator || '—' },
                {
                  key: 'batch', label: '所属批次',
                  children: detail.batch_id ? (
                    <Space size={6}>
                      <Tag color="purple">第 {detail.batch_seq} 个</Tag>
                      <Button size="small" type="link" onClick={() => openBatch(detail.batch_id!)}>查看整批</Button>
                    </Space>
                  ) : '—',
                },
                { key: 'start', label: '开始时间', children: detail.started_at || '—' },
                { key: 'end', label: '结束时间', children: fmtTime(detail.finished_at) },
              ]}
            />

            <Space style={{ marginTop: 20 }} wrap>
              {detail.skip_build ? (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>本次跳过构建（回滚），没有构建日志</Typography.Text>
              ) : (
                <Button icon={<FileTextOutlined />} onClick={() => openLog(detail)}>查看构建日志</Button>
              )}
              {canCancel && ACTIVE_STATUSES.has(String(detail.status ?? '').toUpperCase()) ? (
                <Popconfirm
                  title="取消这条任务？"
                  description="worker 会在下一个阶段边界停下；已经推上去的镜像不会回退。"
                  okText="取消任务"
                  cancelText="再想想"
                  onConfirm={() => handleCancel(detail)}
                >
                  <Button danger icon={<StopOutlined />} loading={canceling}>取消任务</Button>
                </Popconfirm>
              ) : null}
              {canRollback && <Popconfirm
                title={prevSuccess ? `回滚到版本 ${prevSuccess.image_tag}？` : '没有可回滚的历史版本'}
                description={prevSuccess
                  ? `会用任务 #${prevSuccess.id} 的镜像重新部署，跳过 Jenkins 构建，并新建一条任务。`
                  : '该应用在这个环境下还没有更早的成功版本。'}
                okText="回滚"
                cancelText="取消"
                disabled={!prevSuccess}
                onConfirm={() => handleRollback(detail)}
              >
                <Button danger icon={<RollbackOutlined />} disabled={!prevSuccess} loading={rollingBack}>
                  回滚到上一版本{prevSuccess ? `（${prevSuccess.image_tag}）` : ''}
                </Button>
              </Popconfirm>}
              {canRedeploy && <Popconfirm
                title="按同样参数重新发布？"
                description="会新建一条任务，原任务记录保持不变。"
                okText="重新发布"
                cancelText="取消"
                onConfirm={() => handleRedeploy(detail)}
              >
                <Button icon={<RedoOutlined />} loading={redeploying === detail.id}>重新发布</Button>
              </Popconfirm>}
            </Space>

            <Typography.Title level={5} style={{ marginTop: 24 }}>本次参数</Typography.Title>
            {(() => {
              const buildRows = parseParams(detail.build_params);
              const deployRows = parseParams(detail.deploy_params);
              return (
                <Tabs
                  size="small"
                  items={[
                    {
                      key: 'build',
                      label: `构建参数（${buildRows.length}）`,
                      children: (
                        <ParamTable
                          rows={buildRows}
                          hint="Jenkins 构建时传给 pipeline 的参数（BUILD_PATH / DOCKERFILE / BUILD_ARGS 等）"
                        />
                      ),
                    },
                    {
                      key: 'deploy',
                      label: `部署参数（${deployRows.length}）`,
                      children: (
                        <ParamTable
                          rows={deployRows}
                          hint="渲染 K8s 清单时用的参数（副本 / 资源 / HPA / 探针），含应用上的端口与探活路径"
                        />
                      ),
                    },
                  ]}
                />
              );
            })()}

            <Typography.Title level={5} style={{ marginTop: 24 }}>历史版本</Typography.Title>
            {versions.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有成功版本" />
            ) : (
              <Table<api.DeployVersion>
                size="small" pagination={false} rowKey="id"
                dataSource={versions}
                columns={[
                  { title: '版本', dataIndex: 'image_tag', render: (v: string) => <Typography.Text code style={{ fontSize: 12 }}>{v}</Typography.Text> },
                  { title: '任务', dataIndex: 'id', width: 70, render: (v: number) => `#${v}` },
                  { title: '发起人', dataIndex: 'operator', width: 110, render: (v: string) => v || '—' },
                  {
                    title: '操作', width: 110,
                    render: (_: unknown, v: api.DeployVersion) => (
                      <Popconfirm
                        title={`回滚到版本 ${v.image_tag}？`}
                        description="用该版本的镜像重新部署，跳过构建，新建一条任务。"
                        okText="回滚" cancelText="取消"
                        onConfirm={() => handleRollbackTo(v)}
                      >
                        canRollback && <Button type="link" size="small" loading={rollingBack}>回滚到此版本</Button>
                      </Popconfirm>
                    ),
                  },
                ]}
              
                scroll={{ x: 'max-content' }}/>
            )}

            <Typography.Title level={5} style={{ marginTop: 24 }}>配置内容差异（发布前快照）</Typography.Title>
            {releaseDiff.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={releaseDiffMsg || '与上一次成功发布相比没有配置变化'} />
            ) : (
              <Table<api.ReleaseDiffRow>
                size="small" pagination={false}
                rowKey={(r: api.ReleaseDiffRow) => `${r.kind}/${r.namespace}/${r.name}`}
                dataSource={releaseDiff}
                columns={[
                  { title: '类型', dataIndex: 'kind', width: 110 },
                  { title: '资源', width: 200, render: (_: unknown, r: api.ReleaseDiffRow) => `${r.namespace ? r.namespace + '/' : ''}${r.name}` },
                  {
                    title: '变化', dataIndex: 'action', width: 90,
                    render: (v: string) => {
                      const m: Record<string, [string, string]> = { created: ['green', '新增'], updated: ['blue', '修改'], removed: ['red', '删除'] };
                      const [color, label] = m[v] ?? ['default', v];
                      return <Tag color={color}>{label}</Tag>;
                    },
                  },
                  {
                    title: '内容', width: 110,
                    render: (_: unknown, r: api.ReleaseDiffRow) => (
                      <Button type="link" size="small" onClick={() => setDiffRow(r)}>查看差异</Button>
                    ),
                  },
                ]}
                scroll={{ x: 'max-content' }}/>
            )}

            <Typography.Title level={5} style={{ marginTop: 24 }}>本次改动的资源</Typography.Title>
            {(() => {
              let rows: ChangeRow[] = [];
              try {
                rows = detail.changes ? (JSON.parse(detail.changes) as ChangeRow[]) : [];
              } catch {
                rows = [];
              }
              if (rows.length === 0) {
                return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有改动记录（改动记录上线前的旧任务没有这项）" />;
              }
              return (
                <Table<ChangeRow>
                  size="small" pagination={false} rowKey={(r: ChangeRow) => `${r.kind}/${r.namespace}/${r.name}`}
                  dataSource={rows}
                  columns={[
                    { title: '类型', dataIndex: 'kind', width: 100 },
                    { title: '资源', width: 200, render: (_: unknown, r: ChangeRow) => `${r.namespace ? r.namespace + '/' : ''}${r.name}` },
                    {
                      title: '动作', dataIndex: 'action', width: 90,
                      render: (v: string) => {
                        const m: Record<string, [string, string]> = { created: ['green', '新建'], updated: ['blue', '更新'], applied: ['default', '已应用'] };
                        const [color, label] = m[v] ?? ['default', v];
                        return <Tag color={color}>{label}</Tag>;
                      },
                    },
                    {
                      title: '变更内容', render: (_: unknown, r: ChangeRow) => (
                        r.before || r.after ? (
                          <Typography.Text style={{ fontSize: 12 }}>
                            {r.before ? shortImage(r.before) : '（无）'} → {r.after ? shortImage(r.after) : '（无）'}
                          </Typography.Text>
                        ) : '—'
                      ),
                    },
                  ]}
                
                  scroll={{ x: 'max-content' }}/>
              );
            })()}

            <Typography.Title level={5} style={{ marginTop: 24 }}>执行过程</Typography.Title>
            {eventsLoading ? (
              <Spin />
            ) : events.length === 0 ? (
              <Empty description="暂无时间线记录（事件表上线前的旧任务没有记录）" />
            ) : (
              <Timeline
                items={events.map((ev) => {
                  const cfg = STATUS_CONFIG[String(ev.to).toUpperCase()];
                  const failed = String(ev.to).toUpperCase() === 'FAILED';
                  return {
                    color: failed ? 'red' : ev.to === 'SUCCESS' ? 'green' : 'blue',
                    children: (
                      <div>
                        <Space size={8} wrap>
                          <Tag color={cfg?.color ?? 'default'}>{cfg?.label ?? ev.to}</Tag>
                          <Typography.Text type="secondary">
                            {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                          </Typography.Text>
                        </Space>
                        {ev.message && (
                          <div style={{ marginTop: 4 }}>
                            <Typography.Text style={failed ? { color: '#cf1322' } : undefined}>{ev.message}</Typography.Text>
                          </div>
                        )}
                      </div>
                    ),
                  };
                })}
              />
            )}
          </>
        )}
      </Drawer>

      <Drawer
        title={batchTarget ? `批量发布 · ${batchTarget}` : '批量发布'}
        open={Boolean(batchTarget)}
        onClose={() => { setBatchTarget(''); setBatchDetail(null); }}
        width={820}
        destroyOnHidden
      >
        {batchLoading ? <Spin /> : batchDetail ? (
          <>
            <Space size={12} wrap style={{ marginBottom: 12 }}>
              <Typography.Text>共 {batchDetail.summary.total} 个应用（按顺序串行）</Typography.Text>
              <Tag color="green">成功 {batchDetail.summary.success}</Tag>
              <Tag color="red">失败/取消 {batchDetail.summary.failed}</Tag>
              <Tag color="blue">进行中 {batchDetail.summary.running}</Tag>
              <Tag>待执行 {batchDetail.summary.waiting}</Tag>
              <Space size={6}>
                <Button size="small" icon={<ReloadOutlined />} onClick={refreshBatch}>刷新</Button>
                <CountdownButton
                  size="small" danger text="取消整批"
                  onConfirm={async () => {
                    const r = await api.cancelDeployBatch(batchTarget);
                    message.success(`已取消 ${r.cancelled} 条`);
                    await refreshBatch();
                    await reloadTasks();
                  }}
                />
                <Button
                  size="small" icon={<RedoOutlined />}
                  onClick={async () => {
                    try {
                      const r = await api.retryDeployBatch(batchTarget);
                      message.success(`已重新排队 ${r.retried} 条，从 #${r.first_task_id} 开始`);
                      await refreshBatch();
                      await reloadTasks();
                    } catch (e: any) {
                      if (!isHandledError(e)) message.error(e?.message || '重试失败');
                    }
                  }}
                >重试未成功</Button>
                <Button
                  size="small" icon={<SwapOutlined />}
                  onClick={() => {
                    setReorderIds(batchDetail?.tasks?.filter((t) => t.status !== 'SUCCESS').map((t) => t.id) ?? []);
                    setReorderOpen(true);
                  }}
                >调整顺序</Button>
              </Space>
            </Space>
            <Table<DeployTask>
              size="small" pagination={false} rowKey="id"
              dataSource={batchDetail.tasks}
              columns={[
                { title: '顺序', dataIndex: 'batch_seq', width: 60 },
                { title: '任务', dataIndex: 'id', width: 70, render: (v: number) => `#${v}` },
                {
                  title: '应用', dataIndex: 'project_id', width: 180,
                  render: (v: number) => findLabel(appOptions, v) ?? `应用 ${v}`,
                },
                {
                  title: '状态', dataIndex: 'status', width: 100,
                  render: (v: string) => {
                    const c = STATUS_CONFIG[String(v).toUpperCase()];
                    return <Tag color={c?.color ?? 'default'}>{c?.label ?? v}</Tag>;
                  },
                },
                { title: '说明', dataIndex: 'message', ellipsis: true },
              ]}
            
              scroll={{ x: 'max-content' }}/>
          </>
        ) : <Empty description="没有读到批次" />}
      </Drawer>

      <Modal
        title="调整执行顺序"
        open={reorderOpen}
        onCancel={() => setReorderOpen(false)}
        onOk={async () => {
          setReorderSaving(true);
          try {
            await api.reorderDeployBatch(batchTarget, reorderIds);
            message.success('顺序已保存');
            setReorderOpen(false);
            await refreshBatch();
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '保存失败');
          } finally {
            setReorderSaving(false);
          }
        }}
        confirmLoading={reorderSaving}
        okText="保存顺序"
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          只列出还没成功的任务；已成功的任务位置固定在最前面（重试时不会重跑它们）。
        </Typography.Paragraph>
        {reorderIds.map((id, idx) => {
          const t = batchDetail?.tasks?.find((x) => x.id === id);
          return (
            <Space key={id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0' }}>
              <Typography.Text>
                {idx + 1}. #{id} {findLabel(appOptions, t?.project_id ?? 0) ?? ''}
              </Typography.Text>
              <Space size={4}>
                <Button size="small" disabled={idx === 0} onClick={() => {
                  const next = [...reorderIds];
                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                  setReorderIds(next);
                }}>上移</Button>
                <Button size="small" disabled={idx === reorderIds.length - 1} onClick={() => {
                  const next = [...reorderIds];
                  [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                  setReorderIds(next);
                }}>下移</Button>
              </Space>
            </Space>
          );
        })}
        {reorderIds.length === 0 ? <Empty description="没有可调整的任务" /> : null}
      </Modal>

      <ModalForm<api.BatchRequest>
        title="批量发布（串行）"
        open={batchOpen}
        onOpenChange={(v) => setBatchOpen(v)}
        modalProps={{ onCancel: () => setBatchOpen(false), transitionName: '', maskTransitionName: '' }}
        initialValues={{ on_failure: 'stop', git_ref: 'main' }}
        onFinish={async (values) => {
          try {
            const res = await api.createDeployBatch({
              env_id: values.env_id,
              application_ids: values.application_ids,
              on_failure: values.on_failure,
              git_ref: values.git_ref || undefined,
            });
            message.success(`批次已创建：${res.count} 条任务，从 #${res.task_ids?.[0]} 开始串行执行`);
            setBatchOpen(false);
            setPage(1);
            await reloadTasks();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '创建批次失败');
            return false;
          }
        }}
      >
        <ProFormSelect name="env_id" label="环境" rules={[{ required: true }]} options={envOptions}
          showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
          tooltip="批次里所有应用都发到这个环境" />
        <ProFormSelect
          name="application_ids" label="应用（按选择顺序串行执行）" rules={[{ required: true }]}
          options={appOptions} mode="multiple" showSearch
          fieldProps={{ optionFilterProp: 'label' }}
          tooltip="一个成功才发下一个。只要有一个应用没配好部署配置，整批会被拒绝（不会发一半）"
        />
        <ProFormText name="git_ref" label="Git 引用（分支/标签）" placeholder="main"
          tooltip="批次里所有应用用同一个引用" />
        <ProFormRadio.Group
          name="on_failure" label="失败策略"
          options={[
            { label: '失败即停（后面的不执行）', value: 'stop' },
            { label: '继续发剩余应用', value: 'continue' },
          ]}
          tooltip="默认失败即停：一个环境里半新半旧比整体没发更危险"
        />
      </ModalForm>

      <Modal
        title={detail ? `构建日志 · 任务 #${detail.id}` : '构建日志'}
        open={logOpen}
        onCancel={() => setLogOpen(false)}
        footer={null}
        width={900}
        destroyOnHidden
      >
        {logLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div>
        ) : logError ? (
          <Empty description={logError} />
        ) : (
          <>
            <Typography.Text type="secondary">来源：{logSource || '—'}</Typography.Text>
            <pre
              style={{
                marginTop: 8,
                maxHeight: '60vh',
                overflow: 'auto',
                background: '#0a0a0a',
                color: '#d4d4d8',
                padding: 12,
                borderRadius: 6,
                fontSize: 12.5,
                lineHeight: 1.55,
                // 日志按原样排版：不折行、横向滚动。折行会把 git URL / 镜像名
                // 从中间断开，复制出来对不上，排障时反而更麻烦。
                whiteSpace: 'pre',
                overflowX: 'auto',
              }}
            >
              {logText || '（空日志）'}
            </pre>
          </>
        )}
      </Modal>

      {/* 内容差异：左右并排看渲染前后的 YAML，方向固定「左旧右新」 */}
      <Modal
        open={!!diffRow}
        title={diffRow ? `${diffRow.kind} ${diffRow.namespace}/${diffRow.name} 的配置差异` : ''}
        width={1100}
        footer={null}
        onCancel={() => setDiffRow(null)}
        destroyOnClose
      >
        {diffRow && (
          <CodeDiff
            oldValue={diffRow.before || ''}
            newValue={diffRow.after || ''}
            language="yaml"
            height={520}
            oldLabel="上一次成功发布"
            newLabel="本次发布"
          />
        )}
      </Modal>

      <ModalForm<CreateDeployTaskRequest>
        title="创建发布任务"
        formRef={formRef}
        open={modalOpen}
        onOpenChange={(v) => { setModalOpen(v); if (!v) { setPreflight(null); setPreview(null); setPreviewError(null); formRef.current?.resetFields?.(); } }}
        modalProps={{ onCancel: () => setModalOpen(false), transitionName: '', maskTransitionName: '' }}
        onValuesChange={(_, all) => { void loadPreflight(all.project_id, all.env_id); }}
        submitter={{
          // 阻断时禁用「确定」。
          // 注意：不要在这里给 resetButtonProps 塞 onClick —— 会顶掉 ModalForm 默认的
          // 「重置表单 + 关闭弹窗」行为，表现就是点「取消」没反应（踩过）。
          submitButtonProps: { disabled: !preflight?.ready },
        }}
        onFinish={async (values) => {
          // 阻断项没清掉就不许提交：这些参数不是「建议」，缺了就发不出去
          if (!preflight?.ready) {
            message.error(preflight?.blockers?.length ? `配置不完整：${preflight.blockers[0]}` : '请先选择应用与环境');
            return false;
          }
          try {
            const res = await api.createDeployTask({
              project_id: values.project_id,
              env_id: values.env_id,
              k8s_cluster_id: values.k8s_cluster_id,
              k8s_namespace: values.k8s_namespace,
              git_ref: values.git_ref,
              deployment_name: values.deployment_name,
              // Jenkins 任务名 / Harbor 项目 / 镜像名由后端按部署配置解析，这里不再手填
            } as api.CreateDeployTaskRequest);
            const taskId = (res as any)?.task_id;
            if (!taskId) {
              message.warning('任务已提交，但未返回任务ID');
              return true;
            }
            message.success(`任务创建成功，任务ID: ${taskId}`);
            setPage(1);
            await reloadTasks();
            return true;
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '创建失败');
            return false;
          }
        }}
      >
        {/* 只需选「应用 + 环境」：Jenkins 任务、模板、镜像都由部署配置解析出来 */}
        <ProForm.Group>
          <ProFormSelect name="project_id" label="应用" rules={[{ required: true }]} options={appOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="用这个应用在「项目详情 → 部署配置」里设置的发布参数" />
          <ProFormSelect name="env_id" label="环境" rules={[{ required: true }]} options={envOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="同一应用在不同环境可以配不同的模板与镜像" />
        </ProForm.Group>
        <ProForm.Group>
          <ProFormSelect name="k8s_cluster_id" label="K8s 集群" rules={[{ required: true }]} options={clusterOptions}
            showSearch width="md" fieldProps={{ optionFilterProp: 'label' }}
            tooltip="选了应用+环境会自动带出部署配置里的集群；改了就以你改的为准" />
          <ProFormText name="k8s_namespace" label="K8s 命名空间" placeholder="default" width="md"
            tooltip="留空则用 default；命名空间不存在会直接失败" />
        </ProForm.Group>
        {gitRefsLoading ? (
          <div style={{ paddingBottom: 12 }}>
            <Spin size="small" /> <Typography.Text type="secondary">正在拉取该应用的分支/标签…</Typography.Text>
          </div>
        ) : gitRefs ? (
          <ProFormSelect
            name="git_ref"
            label={`Git 引用（${gitRefs.kind === 'tag' ? '标签' : gitRefs.kind === 'release' ? '标签，自动选最新' : '分支'}）`}
            rules={gitRefs.kind === 'release' ? [] : [{ required: true }]}
            showSearch
            placeholder={gitRefs.kind === 'release' ? '留空 = 按前缀自动取最新标签' : undefined}
            options={gitRefs.refs.map((r) => ({
              label: `${r.name}${r.default ? '（默认）' : ''}${r.commit ? `  ${r.commit}` : ''}`,
              value: r.name,
            }))}
            fieldProps={{ optionFilterProp: 'label', onSearch: searchGitRefs, filterOption: false }}
            tooltip={gitRefs.kind === 'release'
              ? `发布源是 release：留空就自动挑「${preflight?.release_prefix || '前缀'} 开头、版本号最大」的标签；` +
                '也可以在这里手动指定某一次'
              : `发布源是「${gitRefs.kind === 'tag' ? '标签' : '分支'}」，列表来自应用关联的代码仓库站点；` +
                '分支取最新提交，标签固定到那一次提交'}
          />
        ) : (
          <ProFormText
            name="git_ref" label="Git 引用（分支/标签）" rules={[{ required: true }]} placeholder="main"
            tooltip={gitRefsError
              ? `自动拉取失败，请手填：${gitRefsError}`
              : '分支会取最新提交，标签则固定到你指定的那一次'}
          />
        )}

        {preflightLoading ? (
          <div style={{ padding: 12 }}><Spin size="small" /> <Typography.Text type="secondary">正在解析该应用的发布配置…</Typography.Text></div>
        ) : preflight ? (
          <>
            <PreflightCard
              rows={[
                { label: '应用', ok: true, value: preflight.application_name },
                { label: '环境', ok: true, value: preflight.env_name },
                { label: 'Jenkins 任务', ok: Boolean(preflight.jenkins_job_name), value: preflight.jenkins_job_name || '未配置' },
                { label: '构建模板', ok: Boolean(preflight.build_template_name), value: preflight.build_template_name || '未配置' },
                { label: '部署模板', ok: Boolean(preflight.deployment_template_name), value: preflight.deployment_template_name || '未配置' },
                { label: '镜像', ok: Boolean(preflight.harbor_project && preflight.image_name), value: preflight.harbor_project && preflight.image_name ? `${preflight.harbor_project}/${preflight.image_name}:<tag>` : '未配置' },
                { label: '目标集群', ok: Boolean(preflight.k8s_cluster_id), blocking: false,
                  value: preflight.k8s_cluster_name || '未指定（手动选择）' },
                { label: '命名空间', ok: true, value: preflight.k8s_namespace || '集群默认' },
                { label: 'Deployment', ok: true, blocking: false, value: preflight.deployment_name || '-' },
              ]}
            />
            {preflight.blockers?.length ? (
              <Alert
                type="error" showIcon style={{ marginTop: 12 }}
                message="发布配置不完整，先去「项目列表 → 详情 → 部署配置」补齐"
                action={
                  <Space size={4}>
                    <Button size="small" type="link" onClick={() => window.open('/publish/projects', '_blank')}>去项目列表</Button>
                    <Button size="small" type="link" onClick={() => window.open('/publish/templates/build', '_blank')}>去模板配置</Button>
                  </Space>
                }
                description={<ul style={{ margin: 0, paddingLeft: 18 }}>{preflight.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
              />
            ) : null}
            {preflight.warnings?.length ? (
              <Alert
                type="warning" showIcon style={{ marginTop: 12 }}
                message="这次会使用回退配置"
                description={<ul style={{ margin: 0, paddingLeft: 18 }}>{preflight.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
              />
            ) : null}
          </>
        ) : null}

        {previewLoading ? (
          <div style={{ padding: 12 }}>
            <Spin size="small" /> <Typography.Text type="secondary">正在预览这次发布会改动哪些资源（服务端 dry-run）…</Typography.Text>
          </div>
        ) : previewError ? (
          <Alert type="error" showIcon style={{ marginTop: 12 }}
            message="预览失败，提交大概率也会失败" description={previewError} />
        ) : preview ? (
          <Card size="small" style={{ marginTop: 12 }} title="将改动的资源（dry-run，不会写集群）">
            <Table<ChangeRow>
              size="small" pagination={false} rowKey={(r: ChangeRow) => `${r.kind}/${r.namespace}/${r.name}`}
              dataSource={preview.changes as unknown as ChangeRow[]}
              columns={[
                { title: '类型', dataIndex: 'kind', width: 100 },
                { title: '资源', width: 190, render: (_: unknown, r: ChangeRow) => `${r.namespace ? r.namespace + '/' : ''}${r.name}` },
                {
                  title: '动作', dataIndex: 'action', width: 80,
                  render: (v: string) => <Tag color={v === 'created' ? 'green' : v === 'updated' ? 'blue' : 'default'}>{v === 'created' ? '新建' : v === 'updated' ? '更新' : String(v)}</Tag>,
                },
                {
                  title: '镜像变化', render: (_: unknown, r: ChangeRow) => (
                    <Typography.Text style={{ fontSize: 12 }}>
                      {r.before ? shortImage(r.before) : '（新建）'} → {r.after ? r.after.replace(/^.*\//, '') : '—'}
                    </Typography.Text>
                  ),
                },
              ]}
            
              scroll={{ x: 'max-content' }}/>
            {preview.warnings?.length ? (
              <div style={{ marginTop: 8 }}>
                {preview.warnings.map((w: string) => (
                  <div key={w}><Typography.Text type="warning" style={{ fontSize: 12 }}>· {w}</Typography.Text></div>
                ))}
              </div>
            ) : null}
          </Card>
        ) : null}

        <Collapse
          ghost
          style={{ marginTop: 8 }}
          items={[{
            key: 'advanced',
            label: <Typography.Text type="secondary">高级（通常不用改）</Typography.Text>,
            children: (
              <ProFormText name="deployment_name" label="K8s Deployment 名称"
                placeholder="留空则用应用英文名" tooltip="仅当模板里的 name 不是应用名时才需要覆盖" />
            ),
          }]}
        />
      </ModalForm>
      <EvidenceReceiptModal receipt={deployReceipt} onClose={() => setDeployReceipt(null)} />
    </>
  );
}
