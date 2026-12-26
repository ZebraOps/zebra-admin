import { useCallback, useEffect, useState } from 'react';
import { fmtCount } from '@/utils';
import { useNavigate, useParams } from 'react-router';
import {
  Button, Card, Col, Descriptions, Empty, Row, Space, Table, Tag, Tooltip, Progress, message, Alert, Spin, Tabs,
} from 'antd';
import {
  ArrowLeftOutlined, ReloadOutlined, ApiOutlined, ClusterOutlined, WarningOutlined,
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

/** 仪表盘（环形刻度）：中间百分比，下面「已用 / 总量」；采集不到时显示「未采集」，不显示 0% */
function Gauge({ title, percent, usedText, totalText, unavailable }: {
  title: string; percent: number; usedText: string; totalText: string; unavailable?: string;
}) {
  if (unavailable) {
    return (
      <div style={{ textAlign: 'center', width: 156 }}>
        <Progress type="dashboard" percent={0} size={116} strokeColor="#d9d9d9" format={() => '—'} />
        <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 2 }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>未采集</div>
      </div>
    );
  }
  const color = percent >= 85 ? 'var(--zb-danger)' : percent >= 70 ? 'var(--zb-warning)' : 'var(--zb-accent)';
  return (
    <div style={{ textAlign: 'center', width: 156 }}>
      <Progress
        type="dashboard"
        percent={Math.min(percent, 100)}
        size={116}
        strokeColor={color}
        format={(p) => (
          <span style={{ fontSize: 18, fontWeight: 600 }}>
            {p}
            <span style={{ fontSize: 12 }}>%</span>
          </span>
        )}
      />
      <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 2 }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{usedText} / {totalText}</div>
    </div>
  );
}

/**
 * 集群详情页（/infra/k8s/:id）
 *
 * 列表页只留「测试 / 详情 / 编辑 / 删除」，其余入口都收进这里。
 * 布局：顶部结论 → 中部「资源水位仪表盘 + 最近告警」→ 底部 Tab 承载各运维视图。
 *
 * Tab 内容用 embedded 形态内嵌原有组件：不用侧边抽屉挡住仪表盘，
 * 也不用「关掉一个再看下一个」。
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
  const [tab, setTab] = useState('workload');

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
  const loadUnavailable = ov && !ov.load.available ? (ov.load.unavailable_reason || '未安装 metrics-server') : undefined;

  const tabs = [
    hasComp('infra_k8s_workload_view') && {
      key: 'workload', label: '工作负载',
      children: <WorkloadDrawer open embedded cluster={cluster} onClose={() => {}} onOpenHpa={() => setTab('hpa')} />,
    },
    hasComp('infra_k8s_node_view') && {
      key: 'nodes', label: '节点',
      children: <ClusterNodesDrawer open embedded cluster={cluster} onClose={() => {}} />,
    },
    hasComp('infra_k8s_event_view') && {
      key: 'events', label: '事件',
      children: <ClusterEventsDrawer open embedded cluster={cluster} onClose={() => {}} />,
    },
    hasComp('infra_k8s_cronjob_view') && {
      key: 'cron', label: '定时任务',
      children: <CronJobDrawer open embedded cluster={cluster} onClose={() => {}} />,
    },
    hasComp('infra_k8s_config_view') && {
      key: 'config', label: '配置与存储',
      children: <ConfigStorageDrawer open embedded cluster={cluster} onClose={() => {}} />,
    },
    hasComp('infra_k8s_hpa_view') && {
      key: 'hpa', label: '自动伸缩',
      children: <HpaDrawer open embedded cluster={cluster} onClose={() => {}} />,
    },
  ].filter(Boolean) as { key: string; label: string; children: React.ReactNode }[];

  // 默认 Tab 可能因权限被过滤掉，兜底到第一个可见的
  const activeTab = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;

  return (
    <div>
      {/* 头部：一眼看能不能用 */}
      <Card styles={{ body: { padding: 16 } }} style={{ marginBottom: 12 }}>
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
            <div style={{ fontSize: 12, color: nodes && nodes.ready < nodes.total ? 'var(--zb-danger)' : 'var(--zb-text-3)' }}>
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
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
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
            <div style={{ fontSize: 12, color: wl && (wl.degraded + wl.down) > 0 ? 'var(--zb-danger)' : 'var(--zb-text-3)' }}>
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
            <div style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{ov ? `PVC ${ov.pvcs} 个` : '-'}</div>
          </Card>
        </Col>
      </Row>

      <Row gutter={12} style={{ marginBottom: 12 }}>
        {/* 左：资源水位仪表盘 */}
        <Col xs={24} xl={14}>
          <Card
            size="small" title="资源水位"
            extra={<span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>已分配 = requests 之和，决定能否调度</span>}
            /* 和右侧「最近告警事件」等高：两张卡都锁 300，内容各自滚动 */
            style={{ height: 300 }}
            styles={{ body: { padding: '10px 8px', height: 244, overflow: 'auto' } }}
          >
            {nodes ? (
              <>
                <Space size={[4, 12]} wrap style={{ width: '100%', justifyContent: 'space-around' }}>
                  <Gauge
                    title="CPU 已分配" percent={nodes.cpu_percent}
                    usedText={fmtCPU(nodes.cpu_requested_milli)} totalText={fmtCPU(nodes.cpu_capacity_milli)}
                  />
                  <Gauge
                    title="内存已分配" percent={nodes.mem_percent}
                    usedText={fmtMem(nodes.mem_requested_bytes)} totalText={fmtMem(nodes.mem_capacity_bytes)}
                  />
                  <Gauge
                    title="CPU 实际使用"
                    percent={ov?.load.available ? ov.load.cpu_percent : 0}
                    usedText={ov?.load.available ? fmtCPU(ov.load.cpu_used_milli) : '-'}
                    totalText={fmtCPU(nodes.cpu_capacity_milli)}
                    unavailable={loadUnavailable}
                  />
                  <Gauge
                    title="内存实际使用"
                    percent={ov?.load.available ? ov.load.mem_percent : 0}
                    usedText={ov?.load.available ? fmtMem(ov.load.mem_used_bytes) : '-'}
                    totalText={fmtMem(nodes.mem_capacity_bytes)}
                    unavailable={loadUnavailable}
                  />
                </Space>
                <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginTop: 10, paddingLeft: 8 }}>
                  已分配远大于实际使用 → requests 给大了（节点被虚占）；实际接近甚至超过已分配 → 容易 OOMKilled。
                  {ov?.load.available ? ` 实际用量实测于 ${ov.load.measured_at}。` : ''}
                </div>
              </>
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有节点数据" />}
          </Card>
        </Col>

        {/* 右：最近告警事件 */}
        <Col xs={24} xl={10}>
          <Card
            size="small"
            title={<Space size={6}><WarningOutlined /><span>最近告警事件</span></Space>}
            extra={<span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>K8s 事件默认留 1 小时</span>}
            style={{ height: 300 }}
            styles={{ body: { padding: 0, height: 244, overflow: 'hidden' } }}
          >
            <Table
              rowKey={(r) => `${r.namespace}/${r.object}/${r.reason}/${r.last_seen}`}
              size="small"
              dataSource={ov?.recent_events || []}
              pagination={false}
              scroll={{ y: 200, x: 'max-content' }}
              columns={[
                // 原因列原来会被长原因撑宽、压到「对象」列上：固定宽度 + 省略 + 悬停看全文
                { title: '时间', dataIndex: 'last_seen', width: 92, ellipsis: true },
                {
                  title: '原因', dataIndex: 'reason', width: 150, ellipsis: { showTitle: false },
                  render: (v: string) => (
                    <Tooltip title={v}>
                      <Tag color="error" style={{ maxWidth: 132, overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-block', verticalAlign: 'bottom' }}>{v}</Tag>
                    </Tooltip>
                  ),
                },
                { title: '对象', dataIndex: 'object', width: 200, ellipsis: true },
                { title: '次数', dataIndex: 'count', width: 72, align: 'right', render: (v: number) => fmtCount(v) },
                { title: '消息', dataIndex: 'message', width: 260, ellipsis: true },
              ]}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有告警事件" /> }}
            />
          </Card>
        </Col>
      </Row>

      {/* 底部：运维视图 Tab 直接切换，默认工作负载 */}
      <Card size="small" styles={{ body: { padding: 12 } }}>
        <Tabs
          activeKey={activeTab}
          onChange={setTab}
          items={tabs.map((t) => ({ key: t.key, label: t.label, children: t.children }))}
        />
      </Card>

      <Descriptions
        size="small" column={3} style={{ marginTop: 12, padding: '0 4px' }}
        items={[
          { key: 'api', label: 'API Server', children: <span style={{ fontSize: 12 }}>{cluster?.api_server || '-'}</span> },
          { key: 'ns', label: '默认命名空间', children: <span style={{ fontSize: 12 }}>{cluster?.namespace || 'default'}</span> },
          { key: 'desc', label: '描述', children: <span style={{ fontSize: 12 }}>{cluster?.description || '-'}</span> },
        ]}
      />
    </div>
  );
}
