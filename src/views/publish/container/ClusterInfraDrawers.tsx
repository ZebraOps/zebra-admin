import { useEffect, useMemo, useState } from 'react';
import { fmtCount } from '@/utils';
import { Drawer, Table, Tag, Space, Button, Select, Input, message, Progress, Empty, Segmented } from 'antd';
import { CommandButton } from '@/components/ui';
import { ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import type { K8sCluster, ClusterNode, ClusterEvent } from '@/service/api/publish/k8s-cluster';
import EmbeddableDrawer from './EmbeddableDrawer';

const pct = (used?: number | null, total?: number) =>
  !used || !total ? undefined : Math.round((used / total) * 1000) / 10;

const humanMem = (b?: number) => {
  if (!b) return '-';
  const gib = b / 1024 / 1024 / 1024;
  return gib >= 1 ? `${gib.toFixed(1)} GiB` : `${Math.round(b / 1024 / 1024)} MiB`;
};

/** 集群节点视图：状态 / 容量 / 已分配 / 实际使用 / Pod 数 */
export function ClusterNodesDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [nodes, setNodes] = useState<ClusterNode[]>([]);
  const [loading, setLoading] = useState(false);

  const load = () => {
    if (!cluster?.id) return;
    setLoading(true);
    api
      .listClusterNodes(cluster.id)
      .then((list) => setNodes(Array.isArray(list) ? list : []))
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '获取节点失败');
        setNodes([]);
      })
      .finally(() => setLoading(false));
  };


  useEffect(() => {
    if (open || embedded) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  const columns = [
    {
      title: '节点', dataIndex: 'name', width: 220,
      render: (v: string, r: ClusterNode) => (
        <Space direction="vertical" size={0}>
          <Space size={6}>
            <span style={{ fontWeight: 600 }}>{v}</span>
            {r.roles?.map((role) => <Tag key={role} color={role === 'worker' ? undefined : 'blue'}>{role}</Tag>)}
          </Space>
          <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{r.internal_ip}</span>
        </Space>
      ),
    },
    {
      title: '状态', dataIndex: 'status', width: 110,
      render: (v: string, r: ClusterNode) => (
        <Space size={4} wrap>
          <Tag color={v === 'Ready' ? 'green' : 'red'}>{v}</Tag>
          {r.unschedulable && <Tag color="orange">已封锁</Tag>}
        </Space>
      ),
    },
    {
      title: 'CPU（使用 / 已分配 / 容量）', width: 240,
      render: (_: unknown, r: ClusterNode) => {
        const used = pct(r.cpu_usage_milli, r.cpu_capacity_milli);
        return (
          <Space direction="vertical" size={2} style={{ width: '100%' }}>
            <Progress
              percent={used ?? 0}
              size="small"
              status={used === undefined ? 'normal' : used >= 85 ? 'exception' : 'normal'}
              format={() => (used === undefined ? '未采集' : `${used}%`)}
            />
            <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
              已分配 {r.cpu_allocated_milli ? `${r.cpu_allocated_milli}m` : '0'} / 容量 {r.cpu_capacity_milli}m
            </span>
          </Space>
        );
      },
    },
    {
      title: '内存（使用 / 已分配 / 容量）', width: 260,
      render: (_: unknown, r: ClusterNode) => {
        const used = pct(r.mem_usage_bytes, r.mem_capacity_bytes);
        return (
          <Space direction="vertical" size={2} style={{ width: '100%' }}>
            <Progress
              percent={used ?? 0}
              size="small"
              status={used === undefined ? 'normal' : used >= 85 ? 'exception' : 'normal'}
              format={() => (used === undefined ? '未采集' : `${used}%`)}
            />
            <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
              已分配 {humanMem(r.mem_allocated_bytes)} / 容量 {humanMem(r.mem_capacity_bytes)}
            </span>
          </Space>
        );
      },
    },
    {
      title: 'Pod', dataIndex: 'pod_count', width: 110,
      render: (v: number, r: ClusterNode) => `${v} / ${r.pod_capacity || '-'}`,
    },
    { title: '版本', dataIndex: 'version', width: 120 },
    { title: '已运行', dataIndex: 'age', width: 90 },
    {
      title: '污点', dataIndex: 'taints', width: 200, ellipsis: true,
      render: (v: string) => v || <span style={{ color: 'var(--zb-text-3)' }}>无</span>,
    },
  ];

  const notReady = nodes.filter((n) => n.status !== 'Ready').length;

  return (
    <EmbeddableDrawer
      embedded={embedded}
      open={open}
      onClose={onClose}
      width={1180}
      title={`节点 · ${cluster?.name || ''}`}
      extra={(
        <Space>
          {notReady > 0 && <Tag color="red" icon={<WarningOutlined />}>{notReady} 个非 Ready</Tag>}
          <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={load}>刷新</Button>
        </Space>
      )}
    >
      <Table
        rowKey="name"
        size="small"
        loading={loading}
        dataSource={nodes}
        columns={columns as never}
        pagination={false}
        scroll={{ x: 1350 }}
        locale={{ emptyText: <Empty description="没有节点数据" /> }}
      />
      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>
        使用率来自 metrics.k8s.io，采集不到显示「未采集」；已分配 = 该节点上所有 Pod 的 requests 之和。
      </div>
    </EmbeddableDrawer>
  );
}

/** 集群事件中心：可按命名空间、类型、工作负载过滤 */
export const NS_ALL_EVENTS = '__all__';
export function ClusterEventsDrawer({
  open, embedded, cluster, onClose,
}: { open: boolean; embedded?: boolean; cluster?: K8sCluster | null; onClose: () => void }) {
  const [events, setEvents] = useState<ClusterEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<'' | 'Warning' | 'Normal'>('');
  const [workload, setWorkload] = useState('');
  const [namespace, setNamespace] = useState<string>(NS_ALL_EVENTS);
  const [namespaces, setNamespaces] = useState<string[]>([]);

  const load = () => {
    if (!cluster?.id) return;
    setLoading(true);
    api
      .listClusterEvents(cluster.id, {
        // 默认全部命名空间：只看集群的 default 会漏掉业务命名空间里的事件，
        // 而「为什么起不来」恰恰就在那些 ns 里
        namespace: namespace === NS_ALL_EVENTS ? undefined : namespace,
        workload: workload.trim() || undefined,
        type: type || undefined,
      })
      .then((list) => setEvents(Array.isArray(list) ? list : []))
      .catch((e) => {
        if (!isHandledError(e)) message.error(e?.message || '获取事件失败');
        setEvents([]);
      })
      .finally(() => setLoading(false));
  };

  // 命名空间下拉要列出集群里全部 ns：只看 default 会漏业务 ns 的事件
  useEffect(() => {
    if (!(open || embedded) || !cluster?.id) return;
    api.listNamespaces(cluster.id).then((l) => setNamespaces(Array.isArray(l) ? l : [])).catch(() => setNamespaces([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, embedded, cluster?.id]);

  useEffect(() => {
    if (open || embedded) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cluster?.id, type, namespace]);

  const warningCount = useMemo(() => events.filter((e) => e.type === 'Warning').length, [events]);

  const columns = [
    {
      title: '类型', dataIndex: 'type', width: 90,
      render: (v: string) => <Tag color={v === 'Warning' ? 'red' : 'blue'}>{v}</Tag>,
    },
    { title: '原因', dataIndex: 'reason', width: 170 },
    { title: '对象', dataIndex: 'object', width: 300, ellipsis: true },
    { title: '命名空间', dataIndex: 'namespace', width: 130 },
    { title: '次数', dataIndex: 'count', width: 70, render: (v: number) => fmtCount(v) },
    { title: '最近', dataIndex: 'age', width: 90 },
    {
      title: '消息', dataIndex: 'message', ellipsis: true,
      render: (v: string) => <TooltipText text={v} />,
    },
  ];

  return (
    <EmbeddableDrawer
      embedded={embedded}
      open={open}
      onClose={onClose}
      width={1180}
      title={`事件 · ${cluster?.name || ''}`}
      extra={<Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={load}>刷新</Button>}
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Segmented
          value={type || 'ALL'}
          options={[
            { label: '全部', value: 'ALL' },
            { label: `警告${warningCount ? ` (${warningCount})` : ''}`, value: 'Warning' },
            { label: '正常', value: 'Normal' },
          ]}
          onChange={(v) => setType(v === 'ALL' ? '' : (v as 'Warning' | 'Normal'))}
        />
        <Select
          allowClear
          showSearch
          placeholder="命名空间（全部）"
          style={{ width: 220 }}
          value={namespace}
          options={[{ label: '全部命名空间', value: NS_ALL_EVENTS },
            ...namespaces.map((n) => ({ label: n, value: n }))]}
          onChange={(v) => setNamespace(v || NS_ALL_EVENTS)}
        />
        <CommandButton
          defaultOpen
          shortcut={null}
          width={280}
          placeholder="按工作负载过滤（如 zebra-demo）"
          value={workload}
          onChange={setWorkload}
          onSearch={load}
        />
      </Space>
      <Table
        rowKey={(r) => `${r.object}-${r.reason}-${r.last_seen}`}
        size="small"
        loading={loading}
        dataSource={events}
        columns={columns as never}
        pagination={{ pageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100], showTotal: (t) => `共 ${t} 条` }}
        // 列宽合计超过容器：max-content 让表格撑开并横向滚动
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description="没有事件" /> }}
        rowClassName={(r) => (r.type === 'Warning' ? 'zb-row-warning' : '')}
      />
    </EmbeddableDrawer>
  );
}

function TooltipText({ text }: { text: string }) {
  return (
    <span title={text} style={{ display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      {text}
    </span>
  );
}
