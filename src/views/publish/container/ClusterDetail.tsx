import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Button, Card, Col, Descriptions, Empty, Row, Space, Table, Tag, Tooltip, Progress, message, Alert, Spin,
} from 'antd';
import {
  ArrowLeftOutlined, ReloadOutlined, ApiOutlined, ClusterOutlined, ContainerOutlined,
  WarningOutlined, ClockCircleOutlined, SettingOutlined, RiseOutlined, DashboardOutlined,
} from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { K8sCluster, ClusterOverview } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';
import { usePermission } from '@/hooks/usePermission';
import WorkloadDrawer from './WorkloadDrawer';
import CronJobDrawer from './CronJobDrawer';
import ConfigStorageDrawer from './ConfigStorageDrawer';
import HpaDrawer from './HpaDrawer';
import { ClusterNodesDrawer, ClusterEventsDrawer } from './ClusterInfraDrawers';

const fmtCPU = (milli: number) => (milli >= 1000 ? `${(milli / 1000).toFixed(2)} 核` : `${milli}m`);
const fmtMem = (bytes: number) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GiB` : `${Math.round(bytes / 1024 ** 2)} MiB`);

const STATUS_COLOR: Record<string, string> = { Healthy: 'success', Degraded: 'warning', Unreachable: 'error' };

/** 一行两列的「已分配 vs 容量」进度，颜色按水位走 */
function UsageBar({ label, used, total, percent, usedText, totalText }: {
  label: string; used: number; total: number; percent: number; usedText: string; totalText: string;
}) {
  const color = percent >= 85 ? '#d4380d' : percent >= 70 ? '#faad14' : '#14b8a6';
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
        <span style={{ color: 'var(--zb-text-2)' }}>{label}</span>
        <span>
          {usedText} / {totalText}
          <span style={{ color: 'var(--zb-text-3)', marginLeft: 6 }}>{percent}%</span>
        </span>
      </div>
      <Progress percent={Math.min(percent, 100)} showInfo={false} strokeColor={color} size={['100%', 8]} />
    </div>
  );
}

/**
 * 集群详情页（/infra/k8s/:id）
 *
 * 列表页只留「测试 / 详情 / 编辑 / 删除」，其余入口都收进这里：
 * 上面是仪表盘（能不能用、还剩多少、有没有告警），下面按分区进入各自的抽屉。
 * 分区顺序按排障习惯排：先看服务（工作负载），再看载体（节点），最后看配置与任务。
 */
export default function ClusterDetail() {
  const { id } = useParams<{ id: string }>();
  const clusterId = Number(id);
  const navigate = useNavigate();
  const { hasComp } = usePermission();

  const [cluster, setCluster] = useState<K8sCluster | null>(null);
  const [ov, setOv] = useState<ClusterOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);

  const [workloadOpen, setWorkloadOpen] = useState(false);
  const [nodesOpen, setNodesOpen] = useState(false);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [cronOpen, setCronOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [hpaOpen, setHpaOpen] = useState(false);

  const load = useCallback(async () => {
    if (!clusterId) return;
    setLoading(true);
    try {
      const [c, o] = await Promise.all([
        api.fetchK8sClusterById(clusterId),
        api.getClusterOverview(clusterId),
      ]);
      setCluster(c);
      setOv(o);
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '加载集群详情失败');
    } finally {
      setLoading(false);
    }
  }, [clusterId]);

  useEffect(() => { void load(); }, [load]);

  const testConn = async () => {
    setTesting(true);
    try {
      const r = await api.testK8sConnection(clusterId);
      message.success(r?.message || '连接正常');
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '连接失败');
    } finally {
      setTesting(false);
    }
  };

  if (loading && !ov) {
    return <div style={{ padding: 60, textAlign: 'center' }}><Spin size="large" /></div>;
  }

  // 集群被删掉 / id 不存在：给明确空态，不要渲染一堆 0
  if (!cluster && !ov) {
    return (
      <Card style={{ margin: 12 }}>
        <Empty description="集群不存在或已被删除">
          <Button type="primary" onClick={() => navigate('/infra/k8s')}>返回集群列表</Button>
        </Empty>
      </Card>
    );
  }

  const nodes = ov?.nodes;
  const pods = ov?.pods;
  const wl = ov?.workloads;

  return (
    <div>
      {/* 头部 */}
      <Card
        styles={{ body: { padding: 16 } }}
        style={{ marginBottom: 12 }}
      >
        <Space style={{ width: '100%', justifyContent: 'space-between', flexWrap: 'wrap' }} size={12}>
          <Space size={10} wrap>
            <Button icon={<ArrowLeftOutlined />} size="small" onClick={() => navigate('/infra/k8s')}>返回</Button>
            <ClusterOutlined style={{ fontSize: 18 }} />
            <span style={{ fontSize: 16, fontWeight: 600 }}>{cluster?.name || ov?.name || '-'}</span>
            {ov && <Tag color={STATUS_COLOR[ov.status]}>{ov.status}</Tag>}
            {ov?.version && <Tag>{ov.version}</Tag>}
          </Space>
          <Space size={8}>
            <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
              {ov?.collected_at ? `采集于 ${ov.collected_at}` : ''}
            </span>
            <Button size="small" icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>刷新</Button>
            {hasComp('infra_k8s_test') && (
              <Button size="small" icon={<ApiOutlined />} loading={testing} onClick={() => void testConn()}>测试连接</Button>
            )}
          </Space>
        </Space>
      </Card>

      {ov?.status === 'Unreachable' && (
        <Alert
          type="error" showIcon style={{ marginBottom: 12 }}
          message="集群连不上"
          description={ov.load.unavailable_reason || '请检查 API Server 地址、凭据与网络连通性'}
        />
      )}

      {/* 指标卡 */}
      <Row gutter={12} style={{ marginBottom: 12 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" styles={{ body: { padding: 14 } }}>
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>节点（就绪 / 总数）</div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>
              {nodes ? <>{nodes.ready}<span style={{ color: 'var(--zb-text-3)', fontSize: 14 }}> / {nodes.total}</span></> : '-'}
            </div>
            <div style={{ fontSize: 11, color: nodes && nodes.ready < nodes.total ? '#d4380d' : 'var(--zb-text-3)' }}>
              {nodes && nodes.unschedulable > 0 ? `${nodes.unschedulable} 个已封锁` : '全部可调度'}
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" styles={{ body: { padding: 14 } }}>
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>Pod（运行中 / 总数）</div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>
              {pods ? <>{pods.running}<span style={{ color: 'var(--zb-text-3)', fontSize: 14 }}> / {pods.total}</span></> : '-'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>
              {pods ? `Pending ${pods.pending} · Failed ${pods.failed}` : '-'}
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" styles={{ body: { padding: 14 } }}>
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>工作负载（健康 / 总数）</div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>
              {wl ? <>{wl.healthy}<span style={{ color: 'var(--zb-text-3)', fontSize: 14 }}> / {wl.total}</span></> : '-'}
            </div>
            <div style={{ fontSize: 11, color: wl && (wl.degraded + wl.down) > 0 ? '#d4380d' : 'var(--zb-text-3)' }}>
              {wl ? `降级 ${wl.degraded} · 不可用 ${wl.down}` : '-'}
            </div>
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card size="small" styles={{ body: { padding: 14 } }}>
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>命名空间 / HPA / 定时任务</div>
            <div style={{ fontSize: 22, fontWeight: 600 }}>
              {ov ? <>{ov.namespaces}<span style={{ color: 'var(--zb-text-3)', fontSize: 14 }}> / {ov.hpas} / {ov.cronjobs}</span></> : '-'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>{ov ? `PVC ${ov.pvcs} 个` : '-'}</div>
          </Card>
        </Col>
      </Row>

      <Row gutter={12}>
        {/* 资源分配与实际用量 */}
        <Col xs={24} lg={12}>
          <Card size="small" title="资源水位" styles={{ body: { padding: 14 } }} style={{ marginBottom: 12 }}>
            {nodes ? (
              <>
                <UsageBar
                  label="CPU 已分配（requests 之和）"
                  used={nodes.cpu_requested_milli} total={nodes.cpu_capacity_milli} percent={nodes.cpu_percent}
                  usedText={fmtCPU(nodes.cpu_requested_milli)} totalText={fmtCPU(nodes.cpu_capacity_milli)}
                />
                <UsageBar
                  label="内存已分配"
                  used={nodes.mem_requested_bytes} total={nodes.mem_capacity_bytes} percent={nodes.mem_percent}
                  usedText={fmtMem(nodes.mem_requested_bytes)} totalText={fmtMem(nodes.mem_capacity_bytes)}
                />
                <div style={{ borderTop: '1px dashed var(--zb-border, #f0f0f0)', margin: '10px 0' }} />
                {ov?.load.available ? (
                  <>
                    <UsageBar
                      label="CPU 实际使用（metrics-server）"
                      used={ov.load.cpu_used_milli} total={nodes.cpu_capacity_milli} percent={ov.load.cpu_percent}
                      usedText={fmtCPU(ov.load.cpu_used_milli)} totalText={fmtCPU(nodes.cpu_capacity_milli)}
                    />
                    <UsageBar
                      label="内存实际使用"
                      used={ov.load.mem_used_bytes} total={nodes.mem_capacity_bytes} percent={ov.load.mem_percent}
                      usedText={fmtMem(ov.load.mem_used_bytes)} totalText={fmtMem(nodes.mem_capacity_bytes)}
                    />
                    <div style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>实测于 {ov.load.measured_at}</div>
                  </>
                ) : (
                  <Alert
                    type="warning" showIcon
                    message="实际用量未采集"
                    description={ov?.load.unavailable_reason || '集群未安装 metrics-server'}
                  />
                )}
              </>
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有节点数据" />}
            <div style={{ fontSize: 11, color: 'var(--zb-text-3)', marginTop: 8 }}>
              「已分配」是 Pod requests 之和，决定调度能不能排下去；「实际使用」是真实负载。
              两者差很多说明 requests 给大了（资源浪费）或给太小（容易 OOM）。
            </div>
          </Card>
        </Col>

        {/* 功能入口 */}
        <Col xs={24} lg={12}>
          <Card size="small" title="运维入口" styles={{ body: { padding: 14 } }} style={{ marginBottom: 12 }}>
            <Space wrap size={[8, 8]}>
              {hasComp('infra_k8s_workload_view') && (
                <Button icon={<ContainerOutlined />} onClick={() => setWorkloadOpen(true)}>工作负载</Button>
              )}
              {hasComp('infra_k8s_node_view') && (
                <Button icon={<ClusterOutlined />} onClick={() => setNodesOpen(true)}>节点</Button>
              )}
              {hasComp('infra_k8s_event_view') && (
                <Button icon={<WarningOutlined />} onClick={() => setEventsOpen(true)}>事件</Button>
              )}
              {hasComp('infra_k8s_cronjob_view') && (
                <Button icon={<ClockCircleOutlined />} onClick={() => setCronOpen(true)}>定时任务</Button>
              )}
              {hasComp('infra_k8s_config_view') && (
                <Button icon={<SettingOutlined />} onClick={() => setConfigOpen(true)}>配置与存储</Button>
              )}
              {hasComp('infra_k8s_hpa_view') && (
                <Button icon={<RiseOutlined />} onClick={() => setHpaOpen(true)}>自动伸缩</Button>
              )}
            </Space>

            <div style={{ marginTop: 14 }}>
              <Descriptions size="small" column={1} colon={false}
                items={[
                  { key: 'api', label: <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>API Server</span>, children: <span style={{ fontSize: 12 }}>{cluster?.api_server || '-'}</span> },
                  { key: 'ns', label: <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>默认命名空间</span>, children: <span style={{ fontSize: 12 }}>{cluster?.namespace || 'default'}</span> },
                  { key: 'desc', label: <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>描述</span>, children: <span style={{ fontSize: 12 }}>{cluster?.description || '-'}</span> },
                ]}
              />
            </div>
          </Card>
        </Col>
      </Row>

      {/* 最近告警 */}
      <Card
        size="small"
        title={<Space size={6}><WarningOutlined /><span>最近告警事件</span></Space>}
        extra={hasComp('infra_k8s_event_view') && (
          <Button type="link" size="small" onClick={() => setEventsOpen(true)}>查看全部</Button>
        )}
        styles={{ body: { padding: 0 } }}
      >
        <Table
          rowKey={(r) => `${r.namespace}/${r.object}/${r.reason}/${r.last_seen}`}
          size="small"
          dataSource={ov?.recent_events || []}
          pagination={false}
          columns={[
            { title: '时间', dataIndex: 'last_seen', width: 110 },
            { title: '原因', dataIndex: 'reason', width: 170, render: (v: string) => <Tag color="error">{v}</Tag> },
            { title: '对象', dataIndex: 'object', width: 240, ellipsis: true },
            { title: '命名空间', dataIndex: 'namespace', width: 130 },
            { title: '次数', dataIndex: 'count', width: 70 },
            { title: '消息', dataIndex: 'message', ellipsis: true },
          ]}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有告警事件" /> }}
        />
      </Card>

      {/* 抽屉们 */}
      <WorkloadDrawer open={workloadOpen} cluster={cluster} onClose={() => setWorkloadOpen(false)} />
      <ClusterNodesDrawer open={nodesOpen} cluster={cluster} onClose={() => setNodesOpen(false)} />
      <ClusterEventsDrawer open={eventsOpen} cluster={cluster} onClose={() => setEventsOpen(false)} />
      <CronJobDrawer open={cronOpen} cluster={cluster} onClose={() => setCronOpen(false)} />
      <ConfigStorageDrawer open={configOpen} cluster={cluster} onClose={() => setConfigOpen(false)} />
      <HpaDrawer open={hpaOpen} cluster={cluster} onClose={() => setHpaOpen(false)} />
    </div>
  );
}
