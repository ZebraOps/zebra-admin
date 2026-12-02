import { CommandButton } from '@/components/ui';
import { fmtCount } from '@/utils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Drawer, Table, Tag, Button, Space, Tooltip, Empty, message, Modal, Switch, Alert, Select, Input, InputNumber,
} from 'antd';
import {
  ReloadOutlined, RobotOutlined, FileTextOutlined, BellOutlined, CodeOutlined,
  PoweroffOutlined, ExpandOutlined, CompressOutlined, DashboardOutlined, DeleteOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';

// 「全部命名空间」不是真实命名空间：接口传空串就是跨命名空间列举。
// 用真实名字当默认值会让刚发布到新命名空间的服务看起来「不存在」。
const NS_ALL = '__all__';

// 列全部命名空间时把 kube-system 这类系统组件排到最后：不是不让看，
// 而是用户上来找的是自己刚发的服务，前面十条全是 coredns/kindnet 会以为没发上去。
const SYSTEM_NS = new Set(['kube-system', 'kube-public', 'kube-node-lease', 'local-path-storage']);

/**
 * 可复制的单元格：点右侧小图标把完整值写进剪贴板。
 *
 * 为什么不用 Typography.Text copyable：它在 ellipsis 的单元格里会被一起裁掉，
 * 而 IP / 节点名恰恰是又长又要复制的。这里自己控制省略与图标。
 * 非安全上下文（http 访问）没有 navigator.clipboard，退回 execCommand。
 */
function CopyCell({ value, label, width = 150 }: { value?: string; label: string; width?: number }) {
  if (!value) return <span style={{ color: 'var(--zb-text-3)' }}>—</span>;
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      message.success(`已复制 ${label}：${value}`);
    } catch {
      message.error('复制失败，请手动选中复制');
    }
  };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, maxWidth: width }}>
      <Tooltip title={value}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
          {value}
        </span>
      </Tooltip>
      <Tooltip title={`复制 ${label}`}>
        <Button
          type="text"
          size="small"
          icon={<CopyOutlined style={{ fontSize: 12 }} />}
          style={{ padding: 0, height: 18, minWidth: 18, flex: '0 0 auto' }}
          onClick={copy}
        />
      </Tooltip>
    </span>
  );
}
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, WorkloadPod, WorkloadSummary } from '@/service/api/publish/k8s-cluster';
import PodTerminal from './PodTerminal';
import ResourcesEditor from './ResourcesEditor';
import LogViewerBox from '@/components/LogViewerBox';
import { appendLogDedup } from '@/utils/logAppend';
import { useXiaomaStore } from '@/store/xiaoma';
import useCapabilities from '@/hooks/useCapabilities';
import { usePermission } from '@/hooks/usePermission';
import { isHandledError } from '@/service/request';
import EmbeddableDrawer from './EmbeddableDrawer';

const STATUS_COLOR: Record<string, string> = { Healthy: 'success', Degraded: 'warning', Down: 'error' };

/** 没有采集到的指标显示「未采集」，绝不显示 0 —— 0% 会被误读成「服务很闲」 */
function fmtCPU(v?: number) {
  if (v === undefined || v === null) return <span style={{ color: 'var(--zb-text-3)' }}>未采集</span>;
  if (v === 0) return '<1m';
  return `${v}m`;
}

// shortImage 把镜像压成一行能看的长度：repo:tag 或 repo@sha256:前12位
function shortImage(img: string) {
  const repo = img.split('/').pop() || img;
  const at = repo.indexOf('@sha256:');
  if (at >= 0) return repo.slice(0, at) + '@sha256:' + repo.slice(at + 8, at + 20);
  return repo;
}

function fmtAge(sec?: number) {
  if (!sec && sec !== 0) return '-';
  if (sec < 60) return `${sec} 秒`;
  if (sec < 3600) return `${Math.floor(sec / 60)} 分钟`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} 小时`;
  return `${Math.floor(sec / 86400)} 天`;
}

function fmtMem(v?: number) {
  if (v === undefined || v === null) return <span style={{ color: 'var(--zb-text-3)' }}>未采集</span>;
  if (v >= 1024 * 1024 * 1024) return `${(v / 1024 / 1024 / 1024).toFixed(1)} GiB`;
  return `${(v / 1024 / 1024).toFixed(0)} MiB`;
}

/**
 * 展开行里的 Pod 面板
 *
 * 自带加载、按 Pod 名 / IP 过滤、分页。放在独立组件里，
 * 每个展开行各自持状态，互不干扰。
 */
function PodsPanel({
  cluster, workload, namespace, refreshToken, onLogs, onEvents, onTerminal, onDiagnose,
}: {
  cluster: K8sCluster;
  workload: WorkloadSummary;
  namespace: string;
  refreshToken?: number; // 外层点「刷新」时递增，展开中的 Pod 面板跟着重拉
  onLogs: (pod: WorkloadPod) => void;
  onEvents: (pod: WorkloadPod) => void;
  onTerminal: (pod: WorkloadPod) => void;
  onDiagnose: (pod: WorkloadPod) => void;
}) {
  const can = useCapabilities();
  const { hasComp } = usePermission();
  const [pods, setPods] = useState<WorkloadPod[]>([]);
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  // 删除确认：单删要手抄 Pod 名，批量删要抄 DELETE —— 挡住「点快了」把生产 Pod 删掉
  const [delTarget, setDelTarget] = useState<WorkloadPod | null>(null);
  const [delInput, setDelInput] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkInput, setBulkInput] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);

  // 输入防抖：真实环境 Pod 可能上百个，每敲一个字都打接口没意义
  useEffect(() => {
    const t = setTimeout(() => setDebounced(keyword.trim()), 300);
    return () => clearTimeout(t);
  }, [keyword]);

  // 关键字变化回到第一页
  useEffect(() => {
    setPage(1);
  }, [debounced]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .listWorkloadPods(cluster.id, workload.kind, workload.name, { namespace, keyword: debounced, page, size })
      .then((res) => {
        if (!alive) return;
        setPods(Array.isArray(res?.records) ? res.records : []);
        setTotal(res?.total ?? 0);
      })
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '获取 Pod 失败');
        if (alive) {
          setPods([]);
          setTotal(0);
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [cluster.id, namespace, workload.kind, workload.name, debounced, page, size, refresh, refreshToken]);

  const columns: ColumnsType<WorkloadPod> = [
    {
      title: 'Pod',
      dataIndex: 'name',
      // 必须给宽度：antd 会把没写宽的列压到最小（实测 26px），
      // 表头文字直接压到「状态」列上，看着就是列重叠。
      width: 250,
      render: (v: string, row) => (
        <Space size={6}>
          <CopyCell value={v} label="Pod" width={row.restarts > 0 ? 150 : 185} />
          {row.restarts > 0 && <Tag color="warning">重启 {row.restarts}</Tag>}
        </Space>
      ),
    },
    { title: '状态', dataIndex: 'status', width: 130 },
    {
      title: '就绪', dataIndex: 'ready', width: 70,
      render: (v: boolean) => (v ? '是' : <span style={{ color: 'var(--zb-danger)' }}>否</span>),
    },
    { title: 'CPU', dataIndex: 'cpu_milli', width: 80, render: (v: number) => fmtCPU(v) },
    { title: '内存', dataIndex: 'mem_bytes', width: 100, render: (v: number) => fmtMem(v) },
    {
      title: '创建时间', dataIndex: 'created_at', width: 170,
      render: (v: string, row: WorkloadPod) => (
        <Tooltip title={row.age_seconds ? `已存在 ${fmtAge(row.age_seconds)}` : ''}>
          <span style={{ fontSize: 12 }}>{v || '—'}</span>
        </Tooltip>
      ),
    },
    {
      title: '镜像', dataIndex: 'containers', width: 240, ellipsis: true,
      render: (v: WorkloadPod['containers'], row: WorkloadPod) => {
        // 优先显示 spec 声明的镜像（和工作负载列表、部署记录对得上）；
        // status 里的镜像可能是同 digest 的旧 tag，两者不一致时在 tooltip 里都列出来
        const declared = Array.from(new Set((v || []).map((c) => c.spec_image || c.image).filter(Boolean)));
        if (!declared.length) return <span style={{ color: 'var(--zb-text-3)' }}>—</span>;
        const running = Array.from(new Set((v || []).map((c) => c.image).filter(Boolean)));
        // 按 digest 部署时，声明值是 repo@sha256:xxx、运行时是 imageID（同 digest），
        // 只要 digest 对得上就不算漂移——用 tag 字符串比较会把正常情况误报成差异
        // 期望 digest 优先用注解（部署时写入的权威 digest），没有再看 spec 里是否写成 @sha256
        const declaredDigest = /sha256:[0-9a-f]{64}/.exec(row.image_digest || '');
        const digests = declaredDigest
          ? [declaredDigest[0]]
          : (v || []).map((c) => {
              const m = /sha256:[0-9a-f]{64}/.exec(c.spec_image || '');
              return m ? m[0] : '';
            }).filter(Boolean);
        const idDigests = (v || []).map((c) => {
          const m = /sha256:[0-9a-f]{64}/.exec(c.image_id || '');
          return m ? m[0] : '';
        }).filter(Boolean);
        const digestMatch = digests.length > 0 && idDigests.length > 0 && digests.every((d) => idDigests.includes(d));
        const drift = !digestMatch && running.some((r) => !declared.includes(r));
        return (
          <Tooltip
            title={
              <div style={{ fontSize: 12 }}>
                {row.image_tag && <div>构建版本：{row.image_tag.split('/').pop()}（从镜像 tag 看构建时间）</div>}
                <div>声明：{declared.join(' / ')}</div>
                {drift && <div>运行：{running.join(' / ')}</div>}
                {drift && <div style={{ color: '#ffd666' }}>两个 tag 不同，但可能是同一 digest（重新打标签的情况）</div>}
              </div>
            }
          >
            <span style={{ fontSize: 12 }}>
              {row.image_tag ? shortImage(row.image_tag.split('/').pop() || row.image_tag) : declared.map(shortImage).join(', ')}
              {drift && <Tag color="orange" style={{ marginLeft: 4 }}>tag 有差异</Tag>}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: 'IP', dataIndex: 'pod_ip', width: 160,
      render: (v: string) => <CopyCell value={v} label="IP" width={125} />,
    },
    {
      title: '节点', dataIndex: 'node_name', width: 190,
      render: (v: string) => <CopyCell value={v} label="节点" width={160} />,
    },
    {
      title: '容器',
      dataIndex: 'containers',
      width: 110,
      render: (v: WorkloadPod['containers']) => (
        <Space size={4} wrap>
          {v?.map((c) => (
            <Tag key={c.name} color={c.ready ? 'success' : c.state === 'waiting' ? 'error' : 'default'}>
              {c.name}
              {c.reason ? `: ${c.reason}` : ''}
              {c.last_exit_code !== undefined ? ` (exit ${c.last_exit_code})` : ''}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 170,
      fixed: 'right',
      render: (_, row) => (
        <Space size={0}>
          {hasComp('infra_k8s_pod_logs') && (
            <Tooltip title="查看日志">
              <Button type="link" size="small" icon={<FileTextOutlined />} onClick={() => onLogs(row)} />
            </Tooltip>
          )}
          {hasComp('infra_k8s_pod_events') && (
            <Tooltip title="查看事件">
              <Button type="link" size="small" icon={<BellOutlined />} onClick={() => onEvents(row)} />
            </Tooltip>
          )}
          {hasComp('infra_k8s_pod_terminal') && can['pod.terminal'] && (
            <Tooltip title="进入容器终端">
              <Button type="link" size="small" icon={<CodeOutlined />} onClick={() => onTerminal(row)} />
            </Tooltip>
          )}
          {hasComp('infra_k8s_pod_delete') && can['pod.delete'] && (
            <Tooltip title="删除这个 Pod（控制器会自动重建）">
              <Button
                type="link" size="small" danger icon={<DeleteOutlined />}
                onClick={() => { setDelTarget(row); setDelInput(''); }}
              />
            </Tooltip>
          )}
          {hasComp('infra_k8s_pod_diagnose') && can['pod.diagnostics'] && (
            <Tooltip title="让小马诊断这个 Pod">
              <Button type="link" size="small" icon={<RobotOutlined />} onClick={() => onDiagnose(row)} />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '4px 0' }}>
      <Space style={{ marginBottom: 8 }}>
        <Input
          allowClear
          size="small"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="按 Pod 名称或 IP 过滤"
          style={{ width: 260 }}
        />
        <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>
          共 {total} 个 Pod{debounced ? `（含关键字 "${debounced}"）` : ''}
        </span>
        {hasComp('infra_k8s_pod_delete') && can['pod.delete'] && selected.length > 0 && (
          <Button size="small" danger icon={<DeleteOutlined />}
            onClick={() => { setBulkOpen(true); setBulkInput(''); }}>
            批量删除（{selected.length}）
          </Button>
        )}
      </Space>
      <Table
        // 行键带命名空间：在「全部命名空间」视图里，两个 ns 下同名的 Pod 会撞 key，
        // 勾选状态会串（勾了 A 的 nginx，B 的 nginx 也变勾选）
        rowKey={(r: WorkloadPod) => `${r.namespace}/${r.name}`}
        size="small"
        loading={loading}
        columns={columns}
        dataSource={pods}
        rowSelection={
          hasComp('infra_k8s_pod_delete') && can['pod.delete']
            ? {
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
                getCheckboxProps: (r: WorkloadPod) => ({ disabled: !r.name }),
              }
            : undefined
        }
        pagination={{
          current: page,
          pageSize: size,
          total,
          size: 'small',
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          showTotal: (t, range) => `${range[0]}-${range[1]} / 共 ${t} 个`,
          onChange: (p, s2) => {
            setPage(p);
            setSize(s2);
          },
        }}
        // 列宽合计已经超过容器，用 max-content 让表格自己撑开并横向滚动
        scroll={{ x: 'max-content' }}
      />

      {/* 单个删除：必须手抄 Pod 名。弹窗里写明「控制器会重建」，
          但确认按钮只认名字——防的是不看说明直接回车的人。 */}
      <Modal
        open={Boolean(delTarget)}
        title={delTarget ? `删除 Pod ${delTarget.name}` : '删除 Pod'}
        okText="确认删除"
        okButtonProps={{ danger: true, disabled: delInput !== delTarget?.name }}
        onCancel={() => setDelTarget(null)}
        onOk={async () => {
          if (!delTarget) return;
          try {
            const r = await api.deletePod(cluster!.id, delTarget.namespace, delTarget.name);
            message.success(r?.message || '已删除');
            setDelTarget(null);
            setRefresh((k) => k + 1);
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '删除失败');
          }
        }}
      >
        <p style={{ fontSize: 13 }}>
          这个 Pod 由控制器管理，删掉之后<b>会立刻自动创建一个新的</b>——效果相当于重启这一个副本，副本总数不会减少。
        </p>
        <p style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
          请输入 Pod 名称 <b>{delTarget?.name}</b> 以确认：
        </p>
        <Input
          autoFocus
          value={delInput}
          onChange={(e) => setDelInput(e.target.value)}
          placeholder={delTarget?.name}
        />
      </Modal>

      {/* 批量删除：要求输入 DELETE。批量操作没有「只删错一个」这种运气。 */}
      <Modal
        open={bulkOpen}
        title={`批量删除 ${selected.length} 个 Pod`}
        okText="确认删除"
        okButtonProps={{ danger: true, disabled: bulkInput !== 'DELETE' }}
        confirmLoading={bulkRunning}
        onCancel={() => setBulkOpen(false)}
        onOk={async () => {
          setBulkRunning(true);
          try {
            // 每个 Pod 自带命名空间（ns/name），跨命名空间视图下不能默认成 default：
            // 之前那样会删掉 default 里的同名 Pod，别的 ns 里的那个还在
            const r = await api.batchDeletePods(cluster!.id, namespace === NS_ALL ? '' : namespace, selected);
            if (r?.failed) message.warning(`完成：成功 ${r.ok} 个，失败 ${r.failed} 个`);
            else message.success(`已删除 ${r?.ok ?? selected.length} 个 Pod`);
            setBulkOpen(false);
            setSelected([]);
            setRefresh((k) => k + 1);
          } catch (e: any) {
            if (!isHandledError(e)) message.error(e?.message || '批量删除失败');
          } finally {
            setBulkRunning(false);
          }
        }}
      >
        <p style={{ fontSize: 13 }}>
          将删除 <b>{selected.length}</b> 个 Pod，控制器会各自重建。范围：<b>{namespace === NS_ALL ? '各 Pod 自己所在的命名空间（列表里可看到）' : namespace}</b>
        </p>
        <p style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>请输入 DELETE 以确认：</p>
        <Input autoFocus value={bulkInput} onChange={(e) => setBulkInput(e.target.value)} placeholder="DELETE" />
      </Modal>
    </div>
  );
}

interface Props {
  open: boolean;
  embedded?: boolean;
  cluster: K8sCluster | null;
  onClose: () => void;
  /** 跳到「自动伸缩」tab：被 HPA 管着时手改副本会被覆盖，直接把人送过去 */
  onOpenHpa?: () => void;
}

export default function WorkloadDrawer({ open, embedded, cluster, onClose, onOpenHpa }: Props) {
  const can = useCapabilities();
  const { hasComp } = usePermission();
  const [namespace, setNamespace] = useState(NS_ALL);
  const [namespaces, setNamespaces] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [workloads, setWorkloads] = useState<WorkloadSummary[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 日志弹窗
  const [logOpen, setLogOpen] = useState(false);
  const [logPod, setLogPod] = useState<WorkloadPod | null>(null);
  const [logText, setLogText] = useState('');
  const [logPrevious, setLogPrevious] = useState(false);
  const [logLoading, setLogLoading] = useState(false);
  const [logFull, setLogFull] = useState(false);
  const [logFollow, setLogFollow] = useState(false);
  const logSinceRef = useRef<number>(0);

  // 事件弹窗
  const [eventsOpen, setEventsOpen] = useState(false);
  const [events, setEvents] = useState<api.PodEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // 交互式终端
  const [termOpen, setTermOpen] = useState(false);
  const [termPod, setTermPod] = useState<WorkloadPod | null>(null);

  const xiaoma = useXiaomaStore();

  // 服务端搜索/分页状态：一个集群几十上百个服务，前端拉全量再过滤撑不住
  const [keyword, setKeyword] = useState('');
  const [debouncedKw, setDebouncedKw] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<api.WorkloadStats | null>(null);

  const loadWorkloads = useCallback(
    async (ns: string, opts?: { page?: number; size?: number; keyword?: string; status?: string }) => {
      if (!cluster) return;
      setLoading(true);
      try {
        const res = await api.listWorkloadsPaged(cluster.id, {
          namespace: ns === NS_ALL ? undefined : ns,
          keyword: (opts?.keyword ?? debouncedKw) || undefined,
          status: (opts?.status ?? statusFilter) || undefined,
          page: opts?.page ?? page,
          size: opts?.size ?? pageSize,
        });
        const rows = Array.isArray(res?.records) ? [...res.records] : [];
        if (ns === NS_ALL) {
          // 业务命名空间在前，系统组件在后（组内按命名空间、名称）
          rows.sort((a, b) => {
            const sa = SYSTEM_NS.has(a.namespace) ? 1 : 0;
            const sb = SYSTEM_NS.has(b.namespace) ? 1 : 0;
            if (sa !== sb) return sa - sb;
            if (a.namespace !== b.namespace) return String(a.namespace).localeCompare(String(b.namespace));
            return String(a.name).localeCompare(String(b.name));
          });
        }
        setWorkloads(rows);
        setTotal(res?.total ?? 0);
        setStats(res?.stats ?? null);
        setLoadError(null);
      } catch (e: any) {
        const msg = e?.message || '获取工作负载失败';
        setLoadError(msg);
        if (!isHandledError(e)) message.error(msg);
        setWorkloads([]);
        setTotal(0);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cluster, debouncedKw, statusFilter, page, pageSize]
  );

  const loadNamespaces = useCallback(async () => {
    if (!cluster) return;
    try {
      const list = await api.listNamespaces(cluster.id);
      setNamespaces(Array.isArray(list) ? list : []);
    } catch {
      setNamespaces([]);
    }
  }, [cluster]);

  const openLogs = useCallback(
    async (pod: WorkloadPod, previous = false, mode: 'init' | 'follow' = 'init') => {
      if (!cluster) return;
      if (mode === 'init') {
        setLogPod(pod);
        setLogOpen(true);
        setLogPrevious(previous);
        setLogFollow(false);
        logSinceRef.current = 0;
        setLogLoading(true);
      }
      try {
        const res = await api.getPodLogs(cluster.id, pod.namespace, pod.name, {
          container: pod.containers?.[0]?.name,
          tail: 500,
          previous,
          since: mode === 'follow' ? logSinceRef.current : 0,
        });
        const content = res?.content || '';
        if (mode === 'follow') {
          if (content.trim()) setLogText((prev) => appendLogDedup(prev, content));
        } else {
          setLogText(content);
        }
        logSinceRef.current = res?.since || Math.floor(Date.now() / 1000);
      } catch (e: any) {
        if (mode === 'init') setLogText(`读取日志失败：${e?.message || '未知错误'}`);
      } finally {
        if (mode === 'init') setLogLoading(false);
      }
    },
    [cluster]
  );

  useEffect(() => {
    if (!logOpen || !logFollow || !logPod) return;
    const timer = setInterval(() => void openLogs(logPod, logPrevious, 'follow'), 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logOpen, logFollow, logPod, logPrevious]);

  const openEvents = useCallback(
    async (pod: WorkloadPod) => {
      if (!cluster) return;
      setEventsOpen(true);
      setEventsLoading(true);
      try {
        const list = await api.listPodEvents(cluster.id, pod.namespace, pod.name);
        setEvents(Array.isArray(list) ? list : []);
      } catch (e: any) {
        if (!isHandledError(e)) message.error(e?.message || '获取事件失败');
        setEvents([]);
      } finally {
        setEventsLoading(false);
      }
    },
    [cluster]
  );

  // 关键字 300ms 防抖；变化后回第一页，否则停在第 5 页会看到空白
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKw(keyword.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  // 关键字/状态/页大小变化后重新拉取
  useEffect(() => {
    if (!(open || embedded) || !cluster) return;
    void loadWorkloads(namespace || cluster.namespace || 'default');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedKw, statusFilter, pageSize]);

  useEffect(() => {
    if (!(open || embedded) || !cluster) return;
    setNamespace(NS_ALL);
    void loadNamespaces();
    void loadWorkloads(NS_ALL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  // 扩容：目标工作负载 + 输入副本数 + 校验结果
  const [scaleRow, setScaleRow] = useState<WorkloadSummary | null>(null);
  const [scaleValue, setScaleValue] = useState<number>(1);
  const [scaleResult, setScaleResult] = useState<api.ScaleResult | null>(null);
  const [scaleBusy, setScaleBusy] = useState(false);
  const [resRow, setResRow] = useState<WorkloadSummary | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [refreshedAt, setRefreshedAt] = useState('');

  const openScale = (row: WorkloadSummary) => {
    setScaleRow(row);
    setScaleValue(row.desired);
    setScaleResult(null);
  };

  // 目标值落在 HPA 区间外时，先把 HPA 边界改过去，再改副本——
  // 不然「改成 1 副本」这种诉求永远会被 HPA 拉回 2。
  const doScaleWithHpa = async () => {
    if (!scaleRow || !cluster?.id || !scaleRow.hpa_name) return;
    const min = scaleRow.hpa_min ?? 1;
    const max = scaleRow.hpa_max ?? 10;
    if (scaleValue >= min && scaleValue <= max) {
      await doScale(false);
      return;
    }
    setScaleBusy(true);
    try {
      const body: { namespace: string; min_replicas?: number; max_replicas?: number } = { namespace: scaleRow.namespace };
      if (scaleValue < min) body.min_replicas = scaleValue;
      if (scaleValue > max) body.max_replicas = scaleValue;
      const r = await api.updateHPA(cluster.id, scaleRow.hpa_name, body);
      message.success(`HPA 已调整：${r.message}`);
      setScaleRow(null);
      void loadWorkloads(namespace);
      void loadNamespaces();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '调整 HPA 失败');
    } finally {
      setScaleBusy(false);
    }
  };

  const doScale = async (dryRun: boolean) => {
    if (!scaleRow || !cluster?.id) return;
    setScaleBusy(true);
    try {
      const r = await api.scaleWorkload(cluster.id, scaleRow.kind, scaleRow.name, scaleRow.namespace || namespace, scaleValue, dryRun);
      if (dryRun) {
        setScaleResult(r);
        message.info(r.message);
      } else {
        message.success(r.message);
        if (r.hpa_warning) message.warning(r.hpa_warning);
        setScaleRow(null);
        void loadWorkloads(namespace);
      }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '调整副本数失败');
    } finally {
      setScaleBusy(false);
    }
  };

  const workloadColumns: ColumnsType<WorkloadSummary> = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (v: string, row) => (
        <Space size={6}>
          <span style={{ fontWeight: 500 }}>{v}</span>
          <Tag>{row.kind}</Tag>
        </Space>
      ),
    },
    // 列全部命名空间时，不知道这条在哪个 ns 就没法排查
    {
      title: '命名空间', dataIndex: 'namespace', width: 130,
      render: (v: string) => <span style={{ fontSize: 12, color: 'var(--zb-text-2)' }}>{v || '—'}</span>,
    },
    {
      title: '就绪', dataIndex: 'ready', width: 90,
      render: (v: number, row) => (
        <span style={{ color: v < row.desired ? 'var(--zb-danger, var(--zb-danger))' : undefined }}>
          {v}/{row.desired}
        </span>
      ),
    },
    {
      title: '副本区间', key: 'hpa', width: 120,
      render: (_: unknown, row) =>
        row.hpa_name ? (
          <Tooltip title={`由 HPA ${row.hpa_name} 管理：直接改副本会被拉回 ${row.hpa_min}–${row.hpa_max}，要改区间请去「自动伸缩」`}>
            <Tag color="blue">HPA {row.hpa_min}–{row.hpa_max}</Tag>
          </Tooltip>
        ) : (
          <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>手动</span>
        ),
    },
    { title: 'CPU', dataIndex: 'cpu_milli', width: 100, render: (v: number) => fmtCPU(v) },
    { title: '内存', dataIndex: 'mem_bytes', width: 120, render: (v: number) => fmtMem(v) },
    {
      title: '使用率', key: 'usage', width: 150,
      render: (_, row) => (
        <span style={{ color: 'var(--zb-text-2)' }}>
          CPU {row.cpu_percent === undefined ? '—' : `${row.cpu_percent.toFixed(0)}%`}
          {' / '}
          内存 {row.mem_percent === undefined ? '—' : `${row.mem_percent.toFixed(0)}%`}
        </span>
      ),
    },
    {
      title: '状态', dataIndex: 'status', width: 130,
      render: (v: string, row) => (
        <Space size={4}>
          <Tag color={STATUS_COLOR[v] ?? 'default'}>{v}</Tag>
          {row.issues && row.issues.length > 0 ? (
            <Tooltip title={row.issues.join('；')}>
              <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>!</span>
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    {
      title: '镜像', dataIndex: 'images',
      render: (v: string[]) => (
        <Tooltip title={(v || []).join(' / ')}>
          <span style={{ fontSize: 12 }}>{(v || []).map(shortImage).join(', ')}</span>
        </Tooltip>
      ),
    },
    {
      title: '操作', key: 'actions', width: 110, fixed: 'right',
      render: (_, row) => (
        <Space size={0}>
          {hasComp('infra_k8s_workload_restart') && can['workload.restart'] && (
          <Tooltip title="滚动重启（会重建 Pod，滚动进行不断服）">
            <Button
              type="link" size="small" icon={<PoweroffOutlined />}
              onClick={() => {
                Modal.confirm({
                  title: `重启 ${row.kind} ${row.name}？`,
                  content: `将重建 ${row.desired} 个 Pod，滚动进行；出问题可在部署任务里回滚到上一版本。`,
                  okText: '确认重启',
                  cancelText: '取消',
                  onOk: async () => {
                    try {
                      const r = await api.restartWorkload(cluster!.id, row.namespace, row.kind, row.name);
                      message.success(r?.message || '已触发重启');
                    } catch (e: any) {
                      if (!isHandledError(e)) message.error(e?.message || '重启失败');
                    }
                  },
                });
              }}
            />
          </Tooltip>
          )}
          {hasComp('infra_k8s_workload_resources') && can['workload.resources'] && (
            <Tooltip title="资源 requests / limits">
              <Button
                type="link" size="small" icon={<DashboardOutlined />}
                onClick={() => setResRow(row)}
              />
            </Tooltip>
          )}
          {hasComp('infra_k8s_workload_scale') && can['workload.scale'] && (
            <Tooltip title="调整副本数（扩容 / 缩容）">
              <Button
                type="link" size="small" icon={<ExpandOutlined />}
                onClick={() => openScale(row)}
              />
            </Tooltip>
          )}
          {hasComp('infra_k8s_pod_diagnose') && (
            <Tooltip title="让小马诊断这个服务">
            <Button
              type="link" size="small" icon={<RobotOutlined />}
              onClick={() =>
                xiaoma.setPendingDiagnosis({
                  source: 'k8s_workload',
                  cluster_id: cluster?.id,
                  namespace: row.namespace,
                  workload: row.name,
                  workload_kind: row.kind,
                  question: `${row.kind} ${row.name} 状态 ${row.status}（就绪 ${row.ready}/${row.desired}），帮我定位原因。先看 Pod 状态和事件，再给结论。`,
                })
              }
            />
          </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  return (
    <>
      <EmbeddableDrawer
        title={
          <Space size={8}>
            <span>工作负载</span>
            <Tag>{cluster?.name}</Tag>
          </Space>
        }
        width="88%"
        embedded={embedded}
        open={open}
        onClose={onClose}
        destroyOnClose
        extra={
          <Space>
            <Select
              showSearch
              value={namespace}
              style={{ width: 220 }}
              placeholder="选择命名空间"
              optionFilterProp="label"
              onChange={(v) => {
                setNamespace(v);
                void loadWorkloads(v);
              }}
              options={[{ label: '全部命名空间', value: NS_ALL },
                ...namespaces.map((n) => ({ label: n, value: n }))]}
            />
            <CommandButton
              defaultOpen
              shortcut={null}
              width={240}
              placeholder="按服务名或镜像搜索"
              value={keyword}
              onChange={setKeyword}
            />
            <Select
              value={statusFilter}
              style={{ width: 130 }}
              onChange={(v) => { setStatusFilter(v); setPage(1); }}
              options={[
                { label: '全部状态', value: '' },
                { label: '健康', value: 'Healthy' },
                { label: '降级', value: 'Degraded' },
                { label: '不可用', value: 'Down' },
              ]}
            />
            <Tooltip title={refreshedAt ? `上次刷新 ${refreshedAt}` : '重新拉取工作负载与已展开的 Pod'}>
              <Button
                icon={<ReloadOutlined />}
                loading={loading}
                onClick={async () => {
                  await loadWorkloads(namespace);
                  // 已展开的 Pod 面板不会因为工作负载刷新而重拉，用 token 带上它们一起刷
                  setRefreshToken((t) => t + 1);
                  setRefreshedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
                }}
              >
                刷新
              </Button>
            </Tooltip>
            {refreshedAt && (
              <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{refreshedAt}</span>
            )}
          </Space>
        }
      >
        {stats && (
          <Space size={12} wrap style={{ marginBottom: 10, fontSize: 12, color: 'var(--zb-text-2)' }}>
            <span>共 <b>{stats.total}</b> 个服务</span>
            <Tag color="success">健康 {stats.healthy}</Tag>
            {stats.degraded > 0 && <Tag color="warning">降级 {stats.degraded}</Tag>}
            {stats.down > 0 && <Tag color="error">不可用 {stats.down}</Tag>}
            {stats.zero_scale > 0 && <Tag>已缩容到 0：{stats.zero_scale}</Tag>}
            <span style={{ color: 'var(--zb-text-3)' }}>
              类型：{Object.entries(stats.by_kind || {}).map(([k, v]) => `${k} ${v}`).join(' · ')}
            </span>
            {(debouncedKw || statusFilter) && (
              <span style={{ color: 'var(--zb-text-3)' }}>
                当前筛选结果 {total} 个
              </span>
            )}
          </Space>
        )}

        {workloads.length === 0 && !loading ? (
          <Empty
            description={
              loadError
                ? `连不上集群或读取失败：${loadError}`
                : debouncedKw || statusFilter
                  ? '没有匹配的服务，换个关键字或状态试试'
                  : `${namespace === NS_ALL ? '所有命名空间' : `命名空间 ${namespace}`} 下没有工作负载`
            }
          />
        ) : (
          <Table
            rowKey={(r) => `${r.kind}/${r.name}`}
            size="small"
            loading={loading}
            columns={workloadColumns}
            dataSource={workloads}
            pagination={{
              current: page,
              pageSize,
              total,
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: (t, range) => `共 ${t} 条  第 ${range[0]}–${range[1]} 条`,
              onChange: (p, ps) => {
                setPage(p);
                setPageSize(ps);
                void loadWorkloads(namespace, { page: p, size: ps });
              },
            }}
            scroll={{ x: 1300 }}
            expandable={{
              expandedRowRender: (row) =>
                cluster ? (
                  <PodsPanel
                    cluster={cluster}
                    workload={row}
                    // 列「全部命名空间」时不能用选择的那个值，否则 Pod 列表会串到别的 ns
                    namespace={row.namespace || (namespace === NS_ALL ? '' : namespace)}
                    refreshToken={refreshToken}
                    onLogs={(p) => void openLogs(p)}
                    onEvents={(p) => void openEvents(p)}
                    onTerminal={(p) => {
                      setTermPod(p);
                      setTermOpen(true);
                    }}
                    onDiagnose={(p) =>
                      xiaoma.setPendingDiagnosis({
                        source: 'k8s_pod',
                        cluster_id: cluster.id,
                        namespace: p.namespace,
                        workload: row.name,
                        pod: p.name,
                        question: `Pod ${p.name} 状态 ${p.status}，重启 ${p.restarts} 次，帮我定位原因。先看事件和上一次容器的日志。`,
                      })
                    }
                  />
                ) : null,
            }}
          />
        )}
      </EmbeddableDrawer>

      <Modal
        title={
          <Space size={8}>
            <span>{`日志 · ${logPod?.name ?? ''}`}</span>
            <Button
              type="text" size="small"
              icon={logFull ? <CompressOutlined /> : <ExpandOutlined />}
              onClick={() => setLogFull((v) => !v)}
              title={logFull ? '退出全屏' : '全屏展开'}
            />
          </Space>
        }
        open={logOpen}
        onCancel={() => { setLogFull(false); setLogOpen(false); }}
        footer={null}
        width={logFull ? '98%' : 980}
        style={logFull ? { top: 8, maxWidth: '98vw' } : undefined}
      >
        <Space style={{ marginBottom: 12 }}>
          <Switch size="small" checked={logPrevious} onChange={(v) => logPod && void openLogs(logPod, v)} />
          <span style={{ color: 'var(--zb-text-2)' }}>看上一次容器的日志（崩溃前那次）</span>
          <Button
            size="small" icon={<ReloadOutlined />} loading={logLoading}
            onClick={() => logPod && void openLogs(logPod, logPrevious)}
          >
            刷新
          </Button>
          <Switch size="small" checked={logFollow} onChange={setLogFollow} />
          <span style={{ color: 'var(--zb-text-2)' }}>跟随最新（每 2 秒）</span>
        </Space>
        <LogViewerBox
          text={logText}
          loading={logLoading}
          height={logFull ? 'calc(100vh - 250px)' : 520}
          autoScroll={logFollow}
        />
      </Modal>

      <PodTerminal
        open={termOpen}
        clusterId={cluster?.id}
        namespace={termPod?.namespace}
        pod={termPod?.name}
        container={termPod?.containers?.[0]?.name}
        onClose={() => setTermOpen(false)}
      />

      <Modal title="Pod 事件" open={eventsOpen} onCancel={() => setEventsOpen(false)} footer={null} width={880}>
        {events.length === 0 && !eventsLoading ? (
          <Alert type="info" showIcon message="该 Pod 没有事件（K8s 事件默认只保留 1 小时）" />
        ) : (
          <Table
            rowKey={(r) => `${r.time}-${r.reason}`}
            size="small"
            loading={eventsLoading}
            dataSource={events}
            columns={[
              { title: '时间', dataIndex: 'time', width: 170 },
              {
                title: '类型', dataIndex: 'type', width: 90,
                render: (v: string) => <Tag color={v === 'Warning' ? 'error' : 'default'}>{v}</Tag>,
              },
              { title: '原因', dataIndex: 'reason', width: 160 },
              { title: '次数', dataIndex: 'count', width: 70, render: (v: number) => fmtCount(v) },
              { title: '消息', dataIndex: 'message' },
            ]}
            pagination={false}
            scroll={{ y: 460 }}
          />
        )}
      </Modal>

      <ResourcesEditor
        open={!!resRow}
        clusterId={cluster?.id}
        kind={resRow?.kind || 'Deployment'}
        name={resRow?.name || ''}
        namespace={resRow?.namespace || namespace}
        onClose={() => setResRow(null)}
        onSaved={() => void loadWorkloads(namespace)}
      />

      <Modal
        title={scaleRow ? `调整副本数 · ${scaleRow.kind} ${scaleRow.name}` : ''}
        open={!!scaleRow}
        onCancel={() => setScaleRow(null)}
        width={520}
        footer={
          <Space>
            <Button onClick={() => setScaleRow(null)}>取消</Button>
            <Button loading={scaleBusy} onClick={() => doScale(true)}>先校验</Button>
            <Button type="primary" loading={scaleBusy} onClick={() => doScale(false)}>确认调整</Button>
          </Space>
        }
      >
        <Space direction="vertical" size={10} style={{ width: '100%' }}>
          <div style={{ fontSize: 12, color: 'var(--zb-text-2)' }}>
            当前期望副本：<b>{scaleRow?.desired ?? '-'}</b>
            {'  '}就绪：{scaleRow?.ready ?? '-'}
            {'  '}命名空间：{scaleRow?.namespace}
          </div>
          <Space>
            <span style={{ fontSize: 12 }}>调整为</span>
            <InputNumber min={0} max={500} value={scaleValue} onChange={(v) => setScaleValue(Number(v ?? 0))} style={{ width: 120 }} />
            <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>个副本</span>
          </Space>
          {scaleValue === 0 && (
            <Alert
              type="warning" showIcon
              message="填 0 等于停止服务"
              description="副本数 0 会让所有 Pod 退出（工作负载本身还在，随时可以扩回来）。对外提供服务的应用请不要填 0。"
            />
          )}
          {scaleRow?.hpa_name && (
            <Alert
              type="warning"
              showIcon
              message={`这个工作负载由 HPA ${scaleRow.hpa_name} 管着（${scaleRow.hpa_min}–${scaleRow.hpa_max} 副本）`}
              description="改副本数会生效，但 HPA 会按 CPU 把它拉回区间内——把副本固定在某个值的正确做法是改 HPA 的下限/上限。"
              action={
                <Button size="small" type="link" onClick={() => { setScaleRow(null); onOpenHpa?.(); }}>
                  去调整 HPA
                </Button>
              }
            />
          )}
          {scaleRow?.hpa_name && scaleValue > 0 && (scaleValue < (scaleRow.hpa_min ?? 0) || scaleValue > (scaleRow.hpa_max ?? 0)) && (
            <Alert
              type="info"
              showIcon
              message={`${scaleValue} 不在 ${scaleRow.hpa_min}–${scaleRow.hpa_max} 之间，只改副本会被 HPA 拉回去`}
              action={
                <Button size="small" type="link" loading={scaleBusy} onClick={() => void doScaleWithHpa()}>
                  {scaleValue < (scaleRow.hpa_min ?? 0)
                    ? `把 HPA 下限改成 ${scaleValue}`
                    : `把 HPA 上限改成 ${scaleValue}`}
                </Button>
              }
            />
          )}
          {scaleResult?.hpa_warning && (
            <Alert
              type="warning"
              showIcon
              message={scaleResult.hpa_warning}
              description="要改副本区间或阈值，去「自动伸缩」页点「调整」——那里改的是 HPA 本身，不会被覆盖。"
              action={
                <Button size="small" type="link" onClick={() => { setScaleRow(null); onOpenHpa?.(); }}>
                  去调整 HPA
                </Button>
              }
            />
          )}
          {scaleResult && (
            <div style={{ padding: 10, borderRadius: 6, background: 'var(--zb-surface2)', fontSize: 12 }}>
              校验结果：{scaleResult.message}
            </div>
          )}
          <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
            调整后新 Pod 要等镜像拉取 + 就绪探针通过才算生效；缩容按 K8s 优雅退出流程处理。
          </div>
        </Space>
      </Modal>
    </>
  );
}
