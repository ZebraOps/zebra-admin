import { useCallback, useEffect, useState } from 'react';
import { Drawer, Table, Tag, Button, Input, Space, Tooltip, Empty, message, Modal, Switch, Alert, Popconfirm } from 'antd';
import {
  ArrowLeftOutlined,
  ReloadOutlined,
  RobotOutlined,
  FileTextOutlined,
  BellOutlined,
  CodeOutlined,
  PoweroffOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, WorkloadPod, WorkloadSummary } from '@/service/api/publish/k8s-cluster';
import { useXiaomaStore } from '@/store/xiaoma';
import { isHandledError } from '@/service/request';

const STATUS_COLOR: Record<string, string> = {
  Healthy: 'success',
  Degraded: 'warning',
  Down: 'error',
};

/** 没有采集到的指标显示「未采集」，绝不显示 0 —— 0% 会被误读成「服务很闲」 */
function fmtCPU(v?: number) {
  if (v === undefined || v === null) return <span style={{ color: 'var(--zb-text-3)' }}>未采集</span>;
  if (v === 0) return '<1m';
  return `${v}m`;
}

function fmtMem(v?: number) {
  if (v === undefined || v === null) return <span style={{ color: 'var(--zb-text-3)' }}>未采集</span>;
  if (v >= 1024 * 1024 * 1024) return `${(v / 1024 / 1024 / 1024).toFixed(1)} GiB`;
  return `${(v / 1024 / 1024).toFixed(0)} MiB`;
}

interface Props {
  open: boolean;
  cluster: K8sCluster | null;
  onClose: () => void;
}

/**
 * 工作负载工作台
 *
 * 第一屏是「服务」，不是 Pod：运维关心的是 zebra-demo 这个服务好不好，
 * Pod 是实现细节，点进去才看。
 */
export default function WorkloadDrawer({ open, cluster, onClose }: Props) {
  const [namespace, setNamespace] = useState('default');
  const [loading, setLoading] = useState(false);
  const [workloads, setWorkloads] = useState<WorkloadSummary[]>([]);
  const [current, setCurrent] = useState<WorkloadSummary | null>(null);
  const [pods, setPods] = useState<WorkloadPod[]>([]);
  const [podsLoading, setPodsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // 日志弹窗
  const [logOpen, setLogOpen] = useState(false);
  const [logPod, setLogPod] = useState<WorkloadPod | null>(null);
  const [logText, setLogText] = useState('');
  const [logPrevious, setLogPrevious] = useState(false);
  const [logLoading, setLogLoading] = useState(false);

  // 事件弹窗
  const [eventsOpen, setEventsOpen] = useState(false);
  const [events, setEvents] = useState<api.PodEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // 终端（非交互 exec：一次一条命令）
  const [termOpen, setTermOpen] = useState(false);
  const [termPod, setTermPod] = useState<WorkloadPod | null>(null);
  const [termCmd, setTermCmd] = useState('ls -la /');
  const [termOut, setTermOut] = useState('');
  const [termLoading, setTermLoading] = useState(false);

  const xiaoma = useXiaomaStore();

  const loadWorkloads = useCallback(
    async (ns: string) => {
      if (!cluster) return;
      setLoading(true);
      try {
        const list = await api.listWorkloads(cluster.id, ns);
        setWorkloads(Array.isArray(list) ? list : []);
        setLoadError(null);
      } catch (e: any) {
        const msg = e?.message || '获取工作负载失败';
        setLoadError(msg);
        if (!isHandledError(e)) message.error(msg);
        setWorkloads([]);
      } finally {
        setLoading(false);
      }
    },
    [cluster]
  );

  const loadPods = useCallback(
    async (w: WorkloadSummary) => {
      if (!cluster) return;
      setPodsLoading(true);
      try {
        const list = await api.listWorkloadPods(cluster.id, w.kind, w.name, namespace);
        setPods(Array.isArray(list) ? list : []);
      } catch (e: any) {
        if (!isHandledError(e)) message.error(e?.message || '获取 Pod 失败');
        setPods([]);
      } finally {
        setPodsLoading(false);
      }
    },
    [cluster, namespace]
  );

  const openLogs = useCallback(
    async (pod: WorkloadPod, previous = false) => {
      if (!cluster) return;
      setLogPod(pod);
      setLogOpen(true);
      setLogPrevious(previous);
      setLogLoading(true);
      try {
        const res = await api.getPodLogs(cluster.id, pod.namespace, pod.name, {
          container: pod.containers?.[0]?.name,
          tail: 500,
          previous,
        });
        setLogText(res?.content || '');
      } catch (e: any) {
        setLogText(`读取日志失败：${e?.message || '未知错误'}`);
      } finally {
        setLogLoading(false);
      }
    },
    [cluster]
  );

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

  const runCommand = useCallback(async () => {
    if (!cluster || !termPod || !termCmd.trim()) return;
    setTermLoading(true);
    try {
      const res = await api.execPodCommand(cluster.id, termPod.namespace, termPod.name, {
        container: termPod.containers?.[0]?.name,
        command: termCmd,
      });
      setTermOut((prev) => `${prev}$ ${termCmd}
${res?.output || '(无输出)'}
[退出码 ${res?.exit_code} · ${res?.duration}]
`);
    } catch (e: any) {
      setTermOut((prev) => `${prev}$ ${termCmd}
[执行失败] ${e?.message || '未知错误'}
`);
    } finally {
      setTermLoading(false);
    }
  }, [cluster, termPod, termCmd]);

  useEffect(() => {
    if (!open || !cluster) return;
    const ns = cluster.namespace || 'default';
    setNamespace(ns);
    setCurrent(null);
    setPods([]);
    loadWorkloads(ns);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cluster?.id]);

  const workloadColumns: ColumnsType<WorkloadSummary> = [
    {
      title: '名称',
      dataIndex: 'name',
      render: (v: string, row) => (
        <Space size={6}>
          <a onClick={() => { setCurrent(row); loadPods(row); }}>{v}</a>
          <Tag>{row.kind}</Tag>
        </Space>
      ),
    },
    {
      title: '就绪',
      dataIndex: 'ready',
      width: 90,
      render: (v: number, row) => (
        <span style={{ color: v < row.desired ? 'var(--zb-danger, #d4380d)' : undefined }}>
          {v}/{row.desired}
        </span>
      ),
    },
    { title: 'CPU', dataIndex: 'cpu_milli', width: 100, render: (v: number) => fmtCPU(v) },
    { title: '内存', dataIndex: 'mem_bytes', width: 120, render: (v: number) => fmtMem(v) },
    {
      title: '使用率',
      key: 'usage',
      width: 150,
      render: (_, row) => (
        <span style={{ color: 'var(--zb-text-2)' }}>
          CPU {row.cpu_percent === undefined ? '—' : `${row.cpu_percent.toFixed(0)}%`}
          {' / '}
          内存 {row.mem_percent === undefined ? '—' : `${row.mem_percent.toFixed(0)}%`}
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 130,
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
      title: '镜像',
      dataIndex: 'images',
      render: (v: string[]) => <span style={{ fontSize: 12 }}>{v?.join(', ')}</span>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 170,
      fixed: 'right',
      render: (_, row) => (
        <Space size={0}>
          <Button type="link" size="small" onClick={() => { setCurrent(row); loadPods(row); }}>
            查看 Pod
          </Button>
          <Tooltip title="滚动重启（会重建 Pod，滚动进行不断服）">
            <Popconfirm
              title={`重启 ${row.kind} ${row.name}？`}
              description={`将重建 ${row.desired} 个 Pod，滚动进行；出问题可在部署任务里回滚到上一版本。`}
              okText="确认重启"
              cancelText="取消"
              onConfirm={async () => {
                try {
                  const r = await api.restartWorkload(cluster!.id, row.namespace, row.kind, row.name);
                  message.success(r?.message || '已触发重启');
                  setTimeout(() => loadPods(row), 3000);
                } catch (e: any) {
                  if (!isHandledError(e)) message.error(e?.message || '重启失败');
                }
              }}
            >
              <Button type="link" size="small" icon={<PoweroffOutlined />} />
            </Popconfirm>
          </Tooltip>
          <Tooltip title="让小马诊断这个服务">
            <Button
              type="link"
              size="small"
              icon={<RobotOutlined />}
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
        </Space>
      ),
    },
  ];

  const podColumns: ColumnsType<WorkloadPod> = [
    {
      title: 'Pod',
      dataIndex: 'name',
      render: (v: string, row) => (
        <Space size={6}>
          <span>{v}</span>
          {row.restarts > 0 && <Tag color="warning">重启 {row.restarts}</Tag>}
        </Space>
      ),
    },
    { title: '状态', dataIndex: 'status', width: 130 },
    {
      title: '就绪',
      dataIndex: 'ready',
      width: 70,
      render: (v: boolean) => (v ? '是' : <span style={{ color: '#d4380d' }}>否</span>),
    },
    { title: 'CPU', dataIndex: 'cpu_milli', width: 80, render: (v: number) => fmtCPU(v) },
    { title: '内存', dataIndex: 'mem_bytes', width: 100, render: (v: number) => fmtMem(v) },
    { title: '节点', dataIndex: 'node_name', width: 150, ellipsis: true },
    { title: 'IP', dataIndex: 'pod_ip', width: 120 },
    {
      title: '容器',
      dataIndex: 'containers',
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
      width: 200,
      fixed: 'right',
      render: (_, row) => (
        <Space size={0}>
          <Tooltip title="查看日志（含上一次容器）">
            <Button type="link" size="small" icon={<FileTextOutlined />} onClick={() => openLogs(row)} />
          </Tooltip>
          <Tooltip title="查看事件">
            <Button type="link" size="small" icon={<BellOutlined />} onClick={() => openEvents(row)} />
          </Tooltip>
          <Tooltip title="进入容器执行命令">
            <Button
              type="link"
              size="small"
              icon={<CodeOutlined />}
              onClick={() => {
                setTermPod(row);
                setTermOut('');
                setTermCmd('ls -la /');
                setTermOpen(true);
              }}
            />
          </Tooltip>
          <Tooltip title="让小马诊断这个 Pod">
            <Button
              type="link"
              size="small"
              icon={<RobotOutlined />}
              onClick={() =>
                xiaoma.setPendingDiagnosis({
                  source: 'k8s_pod',
                  cluster_id: cluster?.id,
                  namespace: row.namespace,
                  workload: current?.name,
                  pod: row.name,
                  question: `Pod ${row.name} 状态 ${row.status}，重启 ${row.restarts} 次，帮我定位原因。先看事件和上一次容器的日志。`,
                })
              }
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <>
      <Drawer
        title={
          <Space size={8}>
            {current && (
              <Button
                type="text"
                size="small"
                icon={<ArrowLeftOutlined />}
                onClick={() => { setCurrent(null); setPods([]); }}
              />
            )}
            <span>{current ? `${current.kind} · ${current.name}` : '工作负载'}</span>
            <Tag>{cluster?.name}</Tag>
          </Space>
        }
        width="88%"
        open={open}
        onClose={onClose}
        destroyOnClose
        extra={
          <Space>
            <Input.Search
              key="ns"
              defaultValue={namespace}
              style={{ width: 200 }}
              placeholder="命名空间"
              onSearch={(v) => {
                const ns = v.trim() || 'default';
                setNamespace(ns);
                setCurrent(null);
                loadWorkloads(ns);
              }}
            />
            <Button
              icon={<ReloadOutlined />}
              onClick={() => (current ? loadPods(current) : loadWorkloads(namespace))}
            >
              刷新
            </Button>
          </Space>
        }
      >
        {workloads.length === 0 && !loading && !current ? (
          <Empty
            description={
              loadError
                ? `连不上集群或读取失败：${loadError}`
                : `命名空间 ${namespace} 下没有工作负载`
            }
          />
        ) : current ? (
          <Table
            rowKey="name"
            size="small"
            loading={podsLoading}
            columns={podColumns}
            dataSource={pods}
            pagination={false}
            scroll={{ x: 1200 }}
          />
        ) : (
          <Table
            rowKey={(r) => `${r.kind}/${r.name}`}
            size="small"
            loading={loading}
            columns={workloadColumns}
            dataSource={workloads}
            pagination={false}
            scroll={{ x: 1400 }}
          />
        )}
      </Drawer>

      <Modal
        title={`日志 · ${logPod?.name ?? ''}`}
        open={logOpen}
        onCancel={() => setLogOpen(false)}
        footer={null}
        width={980}
      >
        <Space style={{ marginBottom: 12 }}>
          <Switch size="small" checked={logPrevious} onChange={(v) => logPod && openLogs(logPod, v)} />
          <span style={{ color: 'var(--zb-text-2)' }}>看上一次容器的日志（崩溃前那次）</span>
        </Space>
        <pre
          style={{
            background: 'var(--zb-surface2)',
            padding: 12,
            borderRadius: 4,
            maxHeight: 520,
            overflow: 'auto',
            fontSize: 12,
            lineHeight: 1.6,
            margin: 0,
          }}
        >
          {logLoading ? '加载中…' : logText || '（空）'}
        </pre>
      </Modal>

      <Modal
        title={`终端 · ${termPod?.name ?? ''}（非交互，一次一条命令）`}
        open={termOpen}
        onCancel={() => setTermOpen(false)}
        footer={null}
        width={900}
      >
        <Space.Compact style={{ width: '100%', marginBottom: 10 }}>
          <Input
            value={termCmd}
            onChange={(e) => setTermCmd(e.target.value)}
            onPressEnter={runCommand}
            placeholder="例如：ps aux | head、cat /etc/os-release"
          />
          <Button type="primary" loading={termLoading} onClick={runCommand}>
            执行
          </Button>
        </Space.Compact>
        <pre
          style={{
            background: '#111',
            color: '#d7d7d7',
            padding: 12,
            borderRadius: 4,
            minHeight: 260,
            maxHeight: 460,
            overflow: 'auto',
            fontSize: 12,
            lineHeight: 1.55,
            margin: 0,
            whiteSpace: 'pre-wrap',
          }}
        >
          {termOut || '（等待命令）'}
        </pre>
        <div style={{ marginTop: 8, color: 'var(--zb-text-3)', fontSize: 12 }}>
          只是单命令执行，不是 TTY 终端；交互式操作（vim/top）请用 kubectl exec -it。
        </div>
      </Modal>

      <Modal title="Pod 事件" open={eventsOpen} onCancel={() => setEventsOpen(false)} footer={null} width={880}>
        {events.length === 0 && !eventsLoading ? (
          <Alert type="info" showIcon message="该 Pod 没有事件（K8s 事件默认只保留 1 小时）" />
        ) : (
          <Table
            rowKey={(r) => `${r.time}-${r.reason}`}
            size="small"
            loading={eventsLoading}
            dataSource={events}
            pagination={false}
            scroll={{ y: 460 }}
            columns={[
              { title: '时间', dataIndex: 'time', width: 170 },
              {
                title: '类型',
                dataIndex: 'type',
                width: 90,
                render: (v: string) => <Tag color={v === 'Warning' ? 'error' : 'default'}>{v}</Tag>,
              },
              { title: '原因', dataIndex: 'reason', width: 160 },
              { title: '次数', dataIndex: 'count', width: 70 },
              { title: '消息', dataIndex: 'message' },
            ]}
          />
        )}
      </Modal>
    </>
  );
}
