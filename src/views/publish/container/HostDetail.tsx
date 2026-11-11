import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Button, Card, Col, Descriptions, Empty, Row, Space, Spin, Table, Tabs, Tag, Tooltip, message,
} from 'antd';
import {
  ApiOutlined, ArrowLeftOutlined, CodeOutlined, ContainerOutlined,
  DashboardOutlined, ReloadOutlined,
} from '@ant-design/icons';
import * as api from '@/service/api/publish/linux-machine';
import type { DockerContainer, HostMetrics, LinuxMachine } from '@/service/api/publish/linux-machine';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import useCapabilities from '@/hooks/useCapabilities';
import NodeTerminal from './NodeTerminal';

/**
 * 节点详情页（/infra/linux/:id）
 *
 * 和集群管理保持一套结构：顶部一句结论 → KPI 卡片 → Tab 承载各视角。
 * 之前节点列表的操作列塞了「测试 / 容器 / 监控 / 终端 / 编辑 / 删除」六项，
 * 一列放不下、也看不出先看哪个；现在列表只留 详情 / 编辑 / 删除，其余都收进这里。
 */
function fmtBytes(v?: number) {
  if (!v || v <= 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = v;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(n >= 100 ? 0 : 1)} ${units[i]}`;
}

function Kpi({ label, value, hint, danger }: { label: string; value: string; hint?: string; danger?: boolean }) {
  return (
    <Card size="small" style={{ height: 92 }}>
      <div style={{ fontSize: 11, color: 'var(--zb-text-3)', marginBottom: 6 }}>{label}</div>
      <div style={{
        fontSize: 20, fontWeight: 600, fontFamily: 'var(--zb-font-mono)',
        color: danger ? 'var(--ant-color-error)' : 'var(--zb-text-1)',
      }}>{value}</div>
      {hint ? <div style={{ fontSize: 11, color: 'var(--zb-text-3)', marginTop: 4 }}>{hint}</div> : null}
    </Card>
  );
}

export default function HostDetail() {
  const { id } = useParams<{ id: string }>();
  const hostId = Number(id);
  const navigate = useNavigate();
  const perm = usePermission();
  const can = useCapabilities();

  const [host, setHost] = useState<LinuxMachine | null>(null);
  const [metrics, setMetrics] = useState<HostMetrics | null>(null);
  const [containers, setContainers] = useState<DockerContainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [containersLoading, setContainersLoading] = useState(false);
  const [metricsError, setMetricsError] = useState('');
  const [testing, setTesting] = useState(false);
  const [tab, setTab] = useState('overview');

  const [termOpen, setTermOpen] = useState(false);

  const loadHost = useCallback(async () => {
    if (!hostId) return;
    setLoading(true);
    try {
      const res = await api.fetchLinuxMachineById(hostId);
      setHost(res);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '节点不存在');
    } finally {
      setLoading(false);
    }
  }, [hostId]);

  const loadMetrics = useCallback(async () => {
    if (!hostId) return;
    setMetricsLoading(true);
    try {
      const res = await api.getHostMetrics(hostId);
      setMetrics(res);
      setMetricsError('');
    } catch (e: any) {
      setMetrics(null);
      setMetricsError(e?.message || '采集失败');
    } finally {
      setMetricsLoading(false);
    }
  }, [hostId]);

  const loadContainers = useCallback(async () => {
    if (!hostId) return;
    setContainersLoading(true);
    try {
      const res = await api.listLinuxContainers(hostId);
      setContainers(Array.isArray(res) ? res : []);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '拉取容器失败');
      setContainers([]);
    } finally {
      setContainersLoading(false);
    }
  }, [hostId]);

  useEffect(() => { void loadHost(); }, [loadHost]);
  useEffect(() => { void loadMetrics(); }, [loadMetrics]);
  useEffect(() => { if (tab === 'containers') void loadContainers(); }, [tab, loadContainers]);

  const handleTest = async () => {
    if (!hostId) return;
    setTesting(true);
    try {
      const res: any = await api.testLinuxConnection(hostId);
      message.success(res?.message || '连接成功');
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '连接失败');
    } finally {
      setTesting(false);
    }
  };

  const memPct = metrics?.mem_total_bytes ? Math.round((metrics.mem_used_bytes / metrics.mem_total_bytes) * 1000) / 10 : undefined;
  const diskPct = metrics?.disk_total_bytes ? Math.round((metrics.disk_used_bytes / metrics.disk_total_bytes) * 1000) / 10 : undefined;

  const containerColumns = [
    {
      title: '容器 ID', dataIndex: 'id', width: 130,
      render: (v: string) => <span style={{ fontFamily: 'var(--zb-font-mono)' }}>{String(v ?? '').slice(0, 12)}</span>,
    },
    {
      title: '名称', dataIndex: 'names', width: 220, ellipsis: true,
      render: (v: unknown) => Array.isArray(v) ? v.join(', ') : String(v ?? '-'),
    },
    { title: '镜像', dataIndex: 'image', ellipsis: true },
    {
      title: '状态', dataIndex: 'status', width: 180, ellipsis: true,
      render: (v: string) => {
        const s = String(v ?? '');
        const up = s.toLowerCase().includes('up');
        return <Tag color={up ? 'success' : 'default'}>{up ? '运行中' : s || '-'}</Tag>;
      },
    },
    { title: '端口', dataIndex: 'ports', width: 200, ellipsis: true },
  ];

  if (loading && !host) {
    return <div style={{ padding: 60, textAlign: 'center' }}><Spin /></div>;
  }
  if (!host) {
    return (
      <Empty description="节点不存在或已删除">
        <Button onClick={() => navigate('/infra/linux')}>返回节点列表</Button>
      </Empty>
    );
  }

  const online = metrics && !metricsError;

  return (
    <div>
      {/* 顶部结论条 */}
      <Card size="small" style={{ marginBottom: 12 }} styles={{ body: { padding: '10px 14px' } }}>
        <Space size={10} wrap>
          <Button size="small" icon={<ArrowLeftOutlined />} onClick={() => navigate('/infra/linux')}>返回节点列表</Button>
          <span style={{ fontWeight: 600, fontSize: 14 }}>{host.name}</span>
          <Tag color={host.is_active ? 'success' : 'default'}>{host.is_active ? '已启用' : '已停用'}</Tag>
          {metricsLoading
            ? <Tag>采集指标中…</Tag>
            : metricsError
              ? <Tooltip title={metricsError}><Tag color="error">指标不可用</Tag></Tooltip>
              : <Tag color="processing">在线 · 指标正常</Tag>}
          <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{host.username}@{host.host}:{host.port}</span>
          <Space size={4}>
            {perm.hasComp('infra_linux_test') ? (
              <Button size="small" icon={<ApiOutlined />} loading={testing} onClick={() => void handleTest()}>测试连接</Button>
            ) : null}
            {perm.hasComp('infra_linux_metrics') ? (
              <Button size="small" icon={<DashboardOutlined />} onClick={() => void loadMetrics()}>刷新指标</Button>
            ) : null}
            {can['node.terminal'] ? (
              <Button size="small" icon={<CodeOutlined />} onClick={() => setTermOpen(true)}>终端</Button>
            ) : null}
          </Space>
        </Space>
      </Card>

      {/* KPI */}
      <Row gutter={12} style={{ marginBottom: 12 }}>
        <Col xs={12} xl={6}>
          <Kpi label="CPU 负载（1 分钟）" value={metrics?.load1 != null ? metrics.load1.toFixed(2) : '-'}
            hint={metrics ? `${metrics.cores || '-'} 核 · CPU ${metrics.cpu_usage_pct != null ? metrics.cpu_usage_pct.toFixed(1) + '%' : '-'}` : '未采集'} />
        </Col>
        <Col xs={12} xl={6}>
          <Kpi label="内存" value={memPct != null ? `${memPct}%` : '-'}
            hint={metrics ? `${fmtBytes(metrics.mem_used_bytes)} / ${fmtBytes(metrics.mem_total_bytes)}` : '未采集'}
            danger={memPct != null && memPct >= 85} />
        </Col>
        <Col xs={12} xl={6}>
          <Kpi label="磁盘" value={diskPct != null ? `${diskPct}%` : '-'}
            hint={metrics ? `${fmtBytes(metrics.disk_used_bytes)} / ${fmtBytes(metrics.disk_total_bytes)}` : '未采集'}
            danger={diskPct != null && diskPct >= 85} />
        </Col>
        <Col xs={12} xl={6}>
          <Kpi label="运行中容器" value={containersLoading ? '…' : String(containers.filter((c) => String(c.status ?? '').toLowerCase().includes('up')).length)}
            hint={containers.length ? `共 ${containers.length} 个` : '进「容器」标签页加载'} />
        </Col>
      </Row>

      <Card size="small" styles={{ body: { padding: 12 } }}>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            {
              key: 'overview', label: '概览',
              children: (
                <>
                  <Descriptions size="small" column={3} items={[
                    { key: 'name', label: '主机名称', children: host.name },
                    { key: 'host', label: 'IP 地址', children: host.host },
                    { key: 'port', label: '端口', children: String(host.port ?? '-') },
                    { key: 'user', label: '用户名', children: host.username || '-' },
                    { key: 'auth', label: '认证方式', children: host.auth_type === 'key' ? 'SSH 密钥' : '密码' },
                    { key: 'cred', label: '凭据', children: host.password || host.private_key ? <span style={{ color: 'var(--zb-accent)' }}>已配置</span> : '未配置' },
                    { key: 'os', label: '系统', children: metrics?.os || '-' },
                    { key: 'up', label: '运行时长', children: metrics?.uptime || '-' },
                    { key: 'desc', label: '描述', children: host.description || '-' },
                  ]} />
                  {metricsError ? (
                    <div style={{ marginTop: 12, fontSize: 12, color: 'var(--ant-color-error)' }}>
                      指标采集失败：{metricsError}（常见原因：SSH 连不上、凭据过期、目标机没有 /proc 访问权限）
                    </div>
                  ) : null}
                </>
              ),
            },
            {
              key: 'containers', label: '容器',
              children: (
                <Table<DockerContainer>
                  rowKey={(r) => String(r.id)}
                  size="small"
                  loading={containersLoading}
                  dataSource={containers}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  columns={containerColumns as any}
                  locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="这台机器上没有容器" /> }}
                />
              ),
            },
          ]}
          tabBarExtraContent={(
            <Space size={4}>
              <Button size="small" icon={<ReloadOutlined />} onClick={() => { void loadHost(); void loadMetrics(); if (tab === 'containers') void loadContainers(); }}>
                刷新
              </Button>
            </Space>
          )}
        />
      </Card>

      {termOpen ? (
        <NodeTerminal
          open={termOpen}
          onClose={() => setTermOpen(false)}
          path={`/cicd/api/linux-machines/${hostId}/terminal`}
          title={`${host.name}（${host.username}@${host.host}）`}
          machineId={hostId}
        />
      ) : null}
    </div>
  );
}
