import { useCallback, useEffect, useState } from 'react';
import { Drawer, Table, Tag, Button, Input, Space, Tooltip, Empty, message } from 'antd';
import { ArrowLeftOutlined, ReloadOutlined, RobotOutlined } from '@ant-design/icons';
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

function fmtPercent(v?: number) {
  if (v === undefined || v === null) return null;
  return ` (${v.toFixed(0)}%)`;
}

interface Props {
  open: boolean;
  cluster: K8sCluster | null;
  onClose: () => void;
}

/**
 * 工作负载工作台（P0）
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
    { title: 'CPU', dataIndex: 'cpu_milli', width: 110, render: (v: number) => <span>{fmtCPU(v)}{fmtPercent(undefined)}</span> },
    { title: '内存', dataIndex: 'mem_bytes', width: 130, render: (v: number) => fmtMem(v) },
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
          {row.issues?.length ? (
            <Tooltip title={row.issues.join('；')}>
              <span style={{ color: 'var(--zb-text-3)', fontSize: 12 }}>!</span>
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    { title: '镜像', dataIndex: 'images', render: (v: string[]) => <span style={{ fontSize: 12 }}>{v?.join(', ')}</span> },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      fixed: 'right',
      render: (_, row) => (
        <Space size={2}>
          <Button type="link" size="small" onClick={() => { setCurrent(row); loadPods(row); }}>
            查看 Pod
          </Button>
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
    { title: '就绪', dataIndex: 'ready', width: 80, render: (v: boolean) => (v ? '是' : <span style={{ color: '#d4380d' }}>否</span>) },
    { title: 'CPU', dataIndex: 'cpu_milli', width: 90, render: (v: number) => fmtCPU(v) },
    { title: '内存', dataIndex: 'mem_bytes', width: 110, render: (v: number) => fmtMem(v) },
    { title: '节点', dataIndex: 'node_name', width: 160, ellipsis: true },
    { title: 'IP', dataIndex: 'pod_ip', width: 130 },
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
      width: 130,
      fixed: 'right',
      render: (_, row) => (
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
      ),
    },
  ];

  return (
    <Drawer
      title={
        <Space size={8}>
          {current && (
            <Button type="text" size="small" icon={<ArrowLeftOutlined />} onClick={() => { setCurrent(null); setPods([]); }} />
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
  );
}
