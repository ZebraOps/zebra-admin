import { useEffect, useMemo, useState } from 'react';
import { Row, Col, Segmented, Tag, Empty, Skeleton, Result, Typography, Button } from 'antd';
import {
  AppstoreOutlined, ClusterOutlined, ThunderboltOutlined, AlertOutlined,
  CheckCircleFilled, CloseCircleFilled, SyncOutlined, SafetyOutlined, RobotOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router';
import { useXiaomaStore } from '@/store/xiaoma';
import { useAuthStore } from '@/store/auth';
import { useRouteStore } from '@/store/route';
import * as appApi from '@/service/api/publish/applications';
import * as taskApi from '@/service/api/publish/deploy-task';
import * as k8sApi from '@/service/api/publish/k8s-cluster';
import * as auditApi from '@/service/api/publish/audit';
import * as statsApi from '@/service/api/publish/stats';
import AlertTrend from './components/AlertTrend';
import StatusStrip from './components/StatusStrip';
import Panel from '@/components/dashboard/Panel';
import StatTile from '@/components/dashboard/StatTile';
import Donut from '@/components/dashboard/Donut';
import Gauge from '@/components/dashboard/Gauge';
import LensBars from '@/components/dashboard/LensBars';
import { getAlertStats } from '@/service/api/alert';

// 首页只有两种视图，都是「看数据」：
//   平台状态 —— 「平台整体健康吗、哪里在告警、谁动了什么」（默认，值班第一屏）
//   我的发布 —— 「我发的东西成了没、为什么没成」
// 小马不是视图，是随时可召唤的助手：顶栏常驻入口 + 本页右上角「问小马」。
// 数据一律来自真实接口，拿不到就显示「—」或空态，绝不编数字。

type View = 'dev' | 'sre';

type Task = {
  id: number;
  status?: string;
  git_ref?: string;
  image_tag?: string;
  operator?: string;
  created_at?: string;
  message?: string;
};

type ClusterHealth = {
  id: number;
  name: string;
  /** 拿不到数据（无凭据 / 超时）：列表里仍然要出现，但数字改成说明文字 */
  unavailable?: boolean;
  note?: string;
  notReady: number;
  totalNodes: number;
  badWorkloads: number;
  totalWorkloads: number;
};

const statusTag = (s?: string) => {
  if (s === 'SUCCESS') return <Tag color="green">成功</Tag>;
  if (s === 'FAILED') return <Tag color="red">失败</Tag>;
  if (s === 'CANCELLED') return <Tag>已取消</Tag>;
  return <Tag color="blue">进行中</Tag>;
};

const statusIcon = (s?: string) => {
  if (s === 'SUCCESS') return <CheckCircleFilled style={{ color: 'var(--zb-success)', fontSize: 14 }} />;
  if (s === 'FAILED' || s === 'CANCELLED') return <CloseCircleFilled style={{ color: 'var(--zb-danger)', fontSize: 14 }} />;
  return <SyncOutlined spin style={{ color: 'var(--zb-accent)', fontSize: 14 }} />;
};

export default function HomePage() {
  const navigate = useNavigate();
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;
  const userName = useAuthStore((s) => s.userInfo?.userName) ?? '';
  const dynamicMenus = useRouteStore((s) => s.menus);
  const noPermission = !menusAll && (dynamicMenus?.length ?? 0) <= 1;

  // 默认「平台状态」：登录后第一屏先回答「有没有事」。
  // 老版本把首页默认设成「小马」并把选择存在 zb_home_view，历史值 'xiaoma' 一律归到平台状态。
  const [view, setView] = useState<View>(() => {
    localStorage.removeItem('zb_home_view_default_xiaoma');
    return localStorage.getItem('zb_home_view') === 'dev' ? 'dev' : 'sre';
  });

  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<number | string>('—');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clusters, setClusters] = useState<ClusterHealth[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  // 未恢复告警的级别分布：环形图用它。拿不到就空着，不编数字。
  const [severity, setSeverity] = useState<Record<string, number> | null>(null);
  // 集群探测单独一条链（要等 k8s 连接，最多 4s），不跟着整页 loading 走
  const [clusterLoading, setClusterLoading] = useState(true);
  // 服务端按天聚合（前端只有一页数据，历史一多就不准）
  const [serverWeek, setServerWeek] = useState<statsApi.DailyStat[] | null>(null);
  const [myWeekTotal, setMyWeekTotal] = useState<number | null>(null);
  // 项目 id → 应用名（研发视角展示「我发布过的应用」用）
  const [appNames, setAppNames] = useState<Record<number, string>>({});

  useEffect(() => {
    localStorage.setItem('zb_home_view', view);
  }, [view]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [appRes, taskRes, clusterRes] = await Promise.allSettled([
        appApi.fetchApplications({ page: 1, size: 1 }),
        taskApi.fetchDeployTasks({ page: 1, size: 100 } as never),
        k8sApi.fetchK8sClusters({ page: 1, size: 20 } as never),
      ]);
      if (!alive) return;

      // 应用列表接口返回的是数组（不是 {total, records}），所以「应用数量」不能用 .total，
      // 否则永远是 0。用全量那一页的长度兜底。
      const countOf = (v: any): number =>
        Array.isArray(v) ? v.length : Number(v?.total ?? v?.records?.length ?? 0);
      if (appRes.status === 'fulfilled') setApps(countOf(appRes.value));
      // 应用名映射：取全量（最多 200），失败不影响页面
      try {
        const allApps = await appApi.fetchApplications({ page: 1, size: 200 });
        const rows: any[] = Array.isArray(allApps) ? (allApps as any[]) : ((allApps as any)?.records ?? []);
        const map: Record<number, string> = {};
        for (const a of rows) {
          map[a.id] = a.c_name || a.e_name || `应用 ${a.id}`;
        }
        if (alive) {
          setAppNames(map);
          if (rows.length) setApps(rows.length);
        }
      } catch {
        /* 拿不到就显示项目 id */
      }
      const list: Task[] = taskRes.status === 'fulfilled' ? (((taskRes.value as any)?.records ?? []) as Task[]) : [];
      setTasks(list);

      // 集群健康：并行探，每个请求 4s 超时，而且**不挡数字块**。
      // 以前是「逐集群串行 await」——一个黑洞的 api_server 吃满 30s 默认超时，
      // 四个数字块就一直是骨架（实测首屏 26s，Network 里是 21.8s / 30s 的 canceled）。
      // 现在：无凭据的集群不去探（必然 500），有凭据的并行探，超时的标「取数超时」；
      // 探测链独立跑完再填这块面板，别的读数不用等它。
      const PROBE_TIMEOUT = 4000;
      const cl: any[] = clusterRes.status === 'fulfilled' ? (((clusterRes.value as any)?.records ?? []) as any[]) : [];
      const usable = cl.filter((c) => c.has_credential !== false && c.enabled !== false);
      const skipped = cl.filter((c) => c.has_credential === false || c.enabled === false);

      void (async () => {
        const health: ClusterHealth[] = await Promise.all(
          usable.slice(0, 5).map(async (c) => {
            const [nodesRes, wlRes] = await Promise.allSettled([
              k8sApi.listClusterNodes(c.id, { timeout: PROBE_TIMEOUT }),
              k8sApi.listWorkloads(c.id, c.namespace || 'default', { timeout: PROBE_TIMEOUT }),
            ]);
            const nodes = nodesRes.status === 'fulfilled' ? ((nodesRes.value as any[]) ?? []) : null;
            const wls = wlRes.status === 'fulfilled' ? ((wlRes.value as any[]) ?? []) : null;
            return {
              id: c.id,
              name: c.name,
              unavailable: !nodes && !wls,
              note: !nodes && !wls ? '取数超时' : undefined,
              totalNodes: nodes?.length ?? 0,
              notReady: (nodes ?? []).filter((n: any) => n.status !== 'Ready').length,
              totalWorkloads: wls?.length ?? 0,
              badWorkloads: (wls ?? []).filter((w: any) => w.status && w.status !== 'Healthy').length,
            };
          })
        );
        if (alive) {
          setClusters([
            ...health,
            ...skipped.map((c) => ({
              id: c.id,
              name: c.name,
              unavailable: true,
              note: '未接入凭据',
              totalNodes: 0,
              notReady: 0,
              totalWorkloads: 0,
              badWorkloads: 0,
            })),
          ]);
          setClusterLoading(false);
        }

        const evCluster = usable[0];
        if (!evCluster) return;
        try {
          const ev = await k8sApi.listClusterEvents(evCluster.id, {
            type: 'Warning',
            limit: 20,
            timeout: PROBE_TIMEOUT,
          });
          if (alive && (ev?.length ?? 0) > 0) setEvents(ev as any[]);
        } catch {
          /* 事件拿不到不影响其它块 */
        }
      })();

      // 统计 / 告警级别 / 审计：三条互不依赖，并行取，别一条一条排队
      const [statsRes, alertRes, auditRes] = await Promise.allSettled([
        (async () => {
          const [all, mine] = await Promise.all([
            statsApi.fetchDeployStats(7),
            statsApi.fetchDeployStats(7, 'me'),
          ]);
          return { all, mine };
        })(),
        getAlertStats(),
        auditApi.listAuditLogs({ page: 1, size: 10 }),
      ]);
      if (alive) {
        if (statsRes.status === 'fulfilled') {
          setServerWeek(statsRes.value.all?.days ?? null);
          setMyWeekTotal(statsRes.value.mine?.total ?? 0);
        }
        if (alertRes.status === 'fulfilled') {
          setSeverity(((alertRes.value as any)?.open_by_severity ?? null) as Record<string, number> | null);
        }
        if (auditRes.status === 'fulfilled') {
          setAudits(((auditRes.value as any)?.records ?? []) as any[]);
        }
      }

      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const todayTasks = useMemo(
    () => tasks.filter((t) => t.created_at && dayjs(t.created_at).isSame(dayjs(), 'day')),
    [tasks]
  );
  const todayFailed = todayTasks.filter((t) => t.status === 'FAILED');
  const myTasks = tasks.filter((t) => userName && t.operator === userName);
  const week = useMemo(() => {
    if (serverWeek?.length) {
      return serverWeek.map((d) => ({
        day: dayjs(d.date).format('MM-DD'),
        total: Number(d.total) || 0,
        failed: Number(d.failed) || 0,
      }));
    }
    return Array.from({ length: 7 }, (_, i) => {
    const d = dayjs().subtract(6 - i, 'day');
    const rows = tasks.filter((t) => t.created_at && dayjs(t.created_at).isSame(d, 'day'));
    return { day: d.format('MM-DD'), total: rows.length, failed: rows.filter((t) => t.status === 'FAILED').length };
  });
  }, [tasks, serverWeek]);

  // 我发布过的应用：按 project_id 归并我的任务，取最近一次状态
  const myApps = useMemo(() => {
    const map = new Map<number, { pid: number; lastStatus?: string; lastAt?: string; failed: number; total: number }>();
    for (const t of myTasks) {
      const pid = (t as any).project_id as number;
      if (!pid) continue;
      const cur = map.get(pid) || { pid, failed: 0, total: 0 };
      cur.total += 1;
      if (t.status === 'FAILED') cur.failed += 1;
      if (!cur.lastAt || (t.created_at && t.created_at > cur.lastAt)) {
        cur.lastAt = t.created_at;
        cur.lastStatus = t.status;
      }
      map.set(pid, cur);
    }
    return Array.from(map.values()).sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''));
  }, [myTasks]);

  if (noPermission) {
    return (
      <Result
        status="info"
        title="当前账号尚未授权任何模块"
        subTitle="请联系管理员为你分配角色。授权后刷新页面即可看到对应菜单。"
        extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>角色与功能点都在「菜单权限 → 角色 / 授权」里维护。</Typography.Text>}
      />
    );
  }

  const notReadyTotal = clusters.reduce((a, c) => a + c.notReady, 0);
  const badWorkloadTotal = clusters.reduce((a, c) => a + c.badWorkloads, 0);
  const nodeTotal = clusters.reduce((a, c) => a + c.totalNodes, 0);
  const auditToday = audits.filter((a) => a.created_at && dayjs(a.created_at).isSame(dayjs(), 'day')).length;

  // 告警级别 → 环图。顺序固定 P0→P3，颜色跟状态色走，不按数据量排序：
  // 同一级别在任何时候都是同一个颜色，扫一眼就能对上。
  const SEV_LABEL: Record<string, string> = { P0: 'P0 严重', P1: 'P1 警告', P2: 'P2 提示', P3: 'P3 其他' };
  const sevSlices = ['P0', 'P1', 'P2', 'P3']
    .filter((k) => (severity?.[k] ?? 0) > 0)
    .map((k, i) => ({
      key: k,
      label: SEV_LABEL[k] ?? k,
      value: severity?.[k] ?? 0,
      color: ['var(--zb-danger)', 'var(--zb-warning)', 'var(--zb-accent)', 'var(--zb-info)'][i] ?? 'var(--zb-info)',
    }));
  const sevTotal = Object.values(severity ?? {}).reduce((a, b) => a + (Number(b) || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 先回答「有没有事」，再让人选视角 */}
      <StatusStrip />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Segmented
          value={view}
          onChange={(v) => setView(v as View)}
          options={[
            { label: '平台状态', value: 'sre' },
            { label: '我的发布', value: 'dev' },
          ]}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
            {view === 'dev'
              ? '我发的东西成了没、为什么没成'
              : '平台整体是否健康、哪里在告警、谁动了什么'}
          </span>
          {/* .ant-btn-text 用 var(--zb-btn-text, #333) !important 定色，内联 color 会被压掉，
              想在按钮上换色只能就地改这个变量 */}
          <Button
            type="text"
            size="small"
            icon={<RobotOutlined style={{ fontSize: 13 }} />}
            style={{ fontSize: 12, paddingInline: 8, '--zb-btn-text': 'var(--zb-xiaoma)' } as React.CSSProperties}
            onClick={() => useXiaomaStore.getState().setOpen(true)}
          >
            问小马
          </Button>
        </div>
      </div>

      {view === 'dev' ? (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="dev-mine" label="我的发布" value={myTasks.length} loading={loading}
                hint={`近 100 条内 · ${userName || '-'}`} icon={<ThunderboltOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="dev-today" label="今日发布" value={todayTasks.length} loading={loading}
                hint="按创建时间统计" icon={<AppstoreOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="dev-failed" label="今日失败" value={todayFailed.length} loading={loading}
                tone={todayFailed.length ? 'danger' : 'ok'}
                hint={todayFailed.length ? '下方有失败原因' : '今天还没失败过'} icon={<AlertOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="dev-apps" label="应用数量" value={apps} loading={loading}
                hint="来自应用管理" icon={<ClusterOutlined />} />
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={14}>
              <Panel title="今日失败与原因" en="FAILED TODAY">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : todayFailed.length ? (
                  todayFailed.slice(0, 6).map((t) => (
                    <div key={t.id} className="zb-row-item">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CloseCircleFilled style={{ color: 'var(--zb-danger)', fontSize: 14 }} />
                        <span style={{ fontSize: 13, fontWeight: 500 }}>#{t.id}</span>
                        <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)' }}>
                          {t.git_ref || ''} {t.image_tag || ''}
                        </span>
                        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--zb-text-3)' }}>
                          {t.created_at ? dayjs(t.created_at).format('MM-DD HH:mm') : ''}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 4 }}>
                        {t.message || '没有失败原因（早期任务未记录）'}
                      </div>
                    </div>
                  ))
                ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="今天没有失败任务" />}
              </Panel>
            </Col>
            <Col xs={24} xl={10}>
              <Panel
                title="最近 7 天发布"
                en="LAST 7 DAYS"
                extra={<span style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>红段为失败</span>}
              >
                {week.every((w) => w.total === 0) ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="最近 7 天没有发布" />
                ) : (
                  <LensBars data={week.map((w) => ({ label: w.day, total: w.total, failed: w.failed }))} unit=" 次" />
                )}
              </Panel>
            </Col>
          </Row>

          <Panel title="我发布过的应用" en="MY APPLICATIONS">
            {loading ? <Skeleton active paragraph={{ rows: 2 }} /> : myApps.length ? (
              myApps.slice(0, 8).map((a) => (
                <div key={a.pid} className="zb-row-item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {statusIcon(a.lastStatus)}
                  <span style={{ fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {appNames[a.pid] || `项目 ${a.pid}`}
                  </span>
                  {statusTag(a.lastStatus)}
                  <span style={{ fontSize: 12, color: a.failed ? 'var(--zb-danger)' : 'var(--zb-text-3)' }}>
                    {a.total} 次 · 失败 {a.failed}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
                    {a.lastAt ? dayjs(a.lastAt).format('MM-DD HH:mm') : ''}
                  </span>
                </div>
              ))
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有你发起过的发布" />}
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--zb-text-3)' }}>
              这里是「最近一次发布状态」，不是线上运行时状态（运行时请看集群工作负载）。
            </div>
          </Panel>

          <Panel title="我的最近发布" en="MY RECENT DEPLOYS">
            {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : myTasks.length ? (
              myTasks.slice(0, 8).map((t) => (
                <div key={t.id} className="zb-row-item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {statusIcon(t.status)}
                  <span style={{ fontSize: 13, fontWeight: 500 }}>#{t.id}</span>
                  {statusTag(t.status)}
                  <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.git_ref} {t.image_tag}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{t.created_at ? dayjs(t.created_at).format('MM-DD HH:mm') : ''}</span>
                </div>
              ))
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`最近 100 条发布里没有 ${userName || '当前账号'} 的记录`} />}
          </Panel>
        </>
      ) : (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="sre-nodes" label="非 Ready 节点" value={notReadyTotal} loading={loading || clusterLoading}
                tone={notReadyTotal ? 'danger' : 'ok'}
                hint={`共 ${nodeTotal} 个已探测节点`} icon={<ClusterOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="sre-workloads" label="异常工作负载" value={badWorkloadTotal} loading={loading || clusterLoading}
                tone={badWorkloadTotal ? 'danger' : 'ok'}
                hint={`共 ${clusters.reduce((a, c) => a + c.totalWorkloads, 0)} 个已探测负载`} icon={<AlertOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="sre-failed" label="今日失败发布" value={todayFailed.length} loading={loading}
                tone={todayFailed.length ? 'danger' : 'ok'}
                hint="点发布中心看详情" icon={<ThunderboltOutlined />} />
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <StatTile key="sre-audit" label="今日高危操作" value={auditToday} loading={loading} tone="warn"
                hint="终端 / 批量命令 / 启停" icon={<SafetyOutlined />} />
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={16}>
              <Panel title="近 24 小时告警趋势" en="ALERT TREND">
                <AlertTrend />
              </Panel>
            </Col>
            <Col xs={24} xl={8}>
              <Panel title="告警级别分布" en="OPEN BY SEVERITY">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : sevSlices.length ? (
                  <Donut
                    data={sevSlices}
                    centerValue={sevTotal}
                    centerLabel="未恢复"
                    legend="bottom"
                  />
                ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前没有未恢复告警" />}
              </Panel>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={12}>
              <Panel title="集群健康" en="CLUSTER HEALTH">
                {clusterLoading ? <Skeleton active paragraph={{ rows: 3 }} /> : clusters.length ? (
                  <div style={{ display: 'flex', gap: 24, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Gauge
                      value={nodeTotal ? (nodeTotal - notReadyTotal) / nodeTotal : 0}
                      caption={`${nodeTotal - notReadyTotal}/${nodeTotal} 节点就绪`}
                    />
                    <div style={{ flex: 1, minWidth: 220 }}>
                      {clusters.map((c) => (
                        <div
                          key={c.id}
                          className="zb-row-item"
                          onClick={() => navigate(`/infra/k8s/${c.id}`)}
                          style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              background: c.unavailable
                                ? 'var(--zb-text-3)'
                                : (c.notReady || c.badWorkloads)
                                  ? 'var(--zb-danger)'
                                  : 'var(--zb-success)',
                            }}
                          />
                          <span style={{ fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {c.name || `集群 ${c.id}`}
                          </span>
                          {c.unavailable ? (
                            <Tag style={{ marginInlineEnd: 0 }}>{c.note ?? '离线 / 超时'}</Tag>
                          ) : (
                            <>
                              <span style={{ fontSize: 12, color: 'var(--zb-text-2)', fontVariantNumeric: 'tabular-nums' }}>
                                节点 {c.totalNodes - c.notReady}/{c.totalNodes}
                              </span>
                              <span style={{ fontSize: 12, color: c.badWorkloads ? 'var(--zb-danger)' : 'var(--zb-text-2)', fontVariantNumeric: 'tabular-nums' }}>
                                负载异常 {c.badWorkloads}/{c.totalWorkloads}
                              </span>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有接入集群" />}
              </Panel>
            </Col>
            <Col xs={24} xl={12}>
              <Panel title="最近集群告警事件" en="RECENT WARNINGS">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : events.length ? events.slice(0, 6).map((e, i) => (
                  <div key={i} className="zb-row-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Tag color="red">{e.type}</Tag>
                      <span style={{ fontSize: 12, fontWeight: 500 }}>{e.reason}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--zb-text-3)' }}>{e.age}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.object} · {e.message}
                    </div>
                  </div>
                )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="最近没有告警事件" />}
              </Panel>
            </Col>
          </Row>

          <Panel title="最近高危操作" en="RECENT AUDIT">
            {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : audits.length ? audits.slice(0, 8).map((a) => (
              <div key={a.id} className="zb-row-item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Tag color="orange">{a.action}</Tag>
                <span style={{ fontSize: 13 }}>{a.user}</span>
                <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {a.target}
                </span>
                <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>{dayjs(a.created_at).format('MM-DD HH:mm')}</span>
              </div>
            )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有审计记录" />}
          </Panel>
        </>
      )}
    </div>
  );
}
