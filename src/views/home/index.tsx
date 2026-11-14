import { useEffect, useMemo, useRef, useState } from 'react';
import { Row, Col, Segmented, Tag, Empty, Skeleton, Result, Typography } from 'antd';
import {
  AppstoreOutlined, ClusterOutlined, ThunderboltOutlined, AlertOutlined,
  CheckCircleFilled, CloseCircleFilled, SyncOutlined, SafetyOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useXiaomaStore } from '@/store/xiaoma';
import { useAuthStore } from '@/store/auth';
import { useRouteStore } from '@/store/route';
import * as appApi from '@/service/api/publish/applications';
import * as taskApi from '@/service/api/publish/deploy-task';
import * as k8sApi from '@/service/api/publish/k8s-cluster';
import * as auditApi from '@/service/api/publish/audit';
import * as statsApi from '@/service/api/publish/stats';

// 首页分两个视角：
//   研发 —— 「我发的东西成了没、为什么没成」
//   SRE  —— 「平台整体健康吗、哪里在告警、谁动了什么」
// 数据一律来自真实接口，拿不到就显示「—」或空态，绝不编数字。

type View = 'xiaoma' | 'dev' | 'sre';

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
  notReady: number;
  totalNodes: number;
  badWorkloads: number;
  totalWorkloads: number;
};

const cardStyle: React.CSSProperties = {
  background: 'var(--zb-surface)',
  border: '1px solid var(--zb-border)',
  borderRadius: 'var(--zb-r)',
  padding: '20px 24px',
  position: 'relative',
  overflow: 'hidden',
};

const statusTag = (s?: string) => {
  if (s === 'SUCCESS') return <Tag color="green">成功</Tag>;
  if (s === 'FAILED') return <Tag color="red">失败</Tag>;
  if (s === 'CANCELLED') return <Tag>已取消</Tag>;
  return <Tag color="blue">进行中</Tag>;
};

const statusIcon = (s?: string) => {
  if (s === 'SUCCESS') return <CheckCircleFilled style={{ color: '#10b981', fontSize: 14 }} />;
  if (s === 'FAILED' || s === 'CANCELLED') return <CloseCircleFilled style={{ color: '#ef4444', fontSize: 14 }} />;
  return <SyncOutlined spin style={{ color: 'var(--zb-accent)', fontSize: 14 }} />;
};

function Kpi({ label, value, hint, tone = 'accent', icon }: {
  label: string; value: number | string; hint: string; tone?: string; icon: React.ReactNode;
}) {
  return (
    <div style={cardStyle}>
      <div className="zb-kpi">
        <div className="zb-kpi__top">
          <span className="zb-kpi__label">{label}</span>
          <span className={`zb-kpi__icon is-${tone}`}>{icon}</span>
        </div>
        <div className="zb-kpi__value">{value}</div>
        <div className="zb-kpi__delta is-good"><em>{hint}</em></div>
      </div>
    </div>
  );
}

function Section({ title, en, children }: { title: string; en: string; children: React.ReactNode }) {
  return (
    <div style={{ ...cardStyle, height: '100%' }}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>{title}</div>
        <div className="zb-section-label" style={{ marginTop: 4 }}>{en}</div>
      </div>
      {children}
    </div>
  );
}

export default function HomePage() {
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;
  const userName = useAuthStore((s) => s.userInfo?.userName) ?? '';
  const dynamicMenus = useRouteStore((s) => s.menus);
  const noPermission = !menusAll && (dynamicMenus?.length ?? 0) <= 1;

  // 首页默认进「小马」：老用户存过 'dev' 的，一次性迁到小马（有标记位，之后尊重他自己的选择）
  const [view, setView] = useState<View>(() => {
    const migrated = localStorage.getItem('zb_home_view_default_xiaoma');
    if (!migrated) {
      localStorage.setItem('zb_home_view_default_xiaoma', '1');
      return 'xiaoma';
    }
    return (localStorage.getItem('zb_home_view') as View) || 'xiaoma';
  });

  // 小马是全局单实例，「小马」页签只提供一个挂载容器：对话状态在两边共享
  const xiaomaSlot = useRef<HTMLDivElement>(null);
  // 对话卡片的高度必须按「实际可用高度」算：写死 calc(100vh - 210px) 会留下几十像素的落差，
  // 滚轮到对话区底部时滚动链把事件传给外层，整页被推上去——这就是「一上一下在动」。
  const [cardBox, setCardBox] = useState<{ top: number; below: number } | null>(null);
  // 可视高度单独存一份：100vh 含滚动条，滚动条有无会让卡片高度跳，
  // 卡片一变高又挤出/缩回滚动条 → 自激抖动。clientHeight 是真实可用高度。
  const [viewH, setViewH] = useState<number>(() =>
    typeof document === 'undefined' ? 0 : document.documentElement.clientHeight
  );
  const setInlineEl = useXiaomaStore((s) => s.setInlineEl);
  useEffect(() => {
    setInlineEl(view === 'xiaoma' ? xiaomaSlot.current : null);
    return () => setInlineEl(null);
  }, [view, setInlineEl]);

  useEffect(() => {
    if (view !== 'xiaoma') {
      setCardBox(null);
      return;
    }
    // 只量「卡片上方占了多少」这一件稳定的事；量完就守值不变（避免量高度→高度变→再量的死循环）。
    // 用 ResizeObserver 盯 body：首屏数据到达后 Segmented 行可能换行、上方会变高。
    let raf = 0;
    const measure = () => {
      const el = xiaomaSlot.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const top = Math.round(rect.top + window.scrollY);
      // 卡片下方只剩内容区的 padding —— 不能拿 documentElement.scrollHeight 去量：
      // .zb-shell 有 min-margin 100vh，页面没溢出时 scrollHeight 也是 100vh，
      // 用它算「下方留白」会得到一个随卡片高度变化的假值，卡片会越算越矮。
      const shell = el.closest('.zb-shell__content') as HTMLElement | null;
      const below = shell ? Math.round(parseFloat(getComputedStyle(shell).paddingBottom) || 0) : 0;
      setCardBox((prev) => (prev && prev.top === top && prev.below === below ? prev : { top, below }));
    };
    const onViewport = () => setViewH(document.documentElement.clientHeight);
    onViewport();
    window.addEventListener('resize', onViewport);
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    ro.observe(document.body);
    measure();
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('resize', onViewport);
      cancelAnimationFrame(raf);
    };
  }, [view]);
  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<number | string>('—');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clusters, setClusters] = useState<ClusterHealth[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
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

      if (appRes.status === 'fulfilled') setApps((appRes.value as any)?.total ?? 0);
      // 应用名映射：取全量（最多 200），失败不影响页面
      try {
        const allApps = await appApi.fetchApplications({ page: 1, size: 200 });
        const map: Record<number, string> = {};
        for (const a of ((allApps as any)?.records ?? [])) {
          map[a.id] = a.c_name || a.e_name || `应用 ${a.id}`;
        }
        if (alive) setAppNames(map);
      } catch {
        /* 拿不到就显示项目 id */
      }
      const list: Task[] = taskRes.status === 'fulfilled' ? (((taskRes.value as any)?.records ?? []) as Task[]) : [];
      setTasks(list);

      // 集群健康：逐集群取节点与工作负载（最多 5 个，避免首页把接口打爆）
      const cl: any[] = clusterRes.status === 'fulfilled' ? (((clusterRes.value as any)?.records ?? []) as any[]) : [];
      const health: ClusterHealth[] = [];
      for (const c of cl.slice(0, 5)) {
        const [nodesRes, wlRes] = await Promise.allSettled([
          k8sApi.listClusterNodes(c.id),
          k8sApi.listWorkloads(c.id, c.namespace || 'default'),
        ]);
        const nodes = nodesRes.status === 'fulfilled' ? ((nodesRes.value as any[]) ?? []) : [];
        const wls = wlRes.status === 'fulfilled' ? ((wlRes.value as any[]) ?? []) : [];
        health.push({
          id: c.id,
          name: c.name,
          totalNodes: nodes.length,
          notReady: nodes.filter((n) => n.status !== 'Ready').length,
          totalWorkloads: wls.length,
          badWorkloads: wls.filter((w) => w.status && w.status !== 'Healthy').length,
        });
        if (health.length === 1) {
          try {
            const ev = await k8sApi.listClusterEvents(c.id, { type: 'Warning', limit: 20 });
            if (alive && (ev?.length ?? 0) > 0) setEvents(ev as any[]);
          } catch {
            /* 事件拿不到不影响其它块 */
          }
        }
      }
      if (alive) setClusters(health);

      // 服务端统计：7 天趋势 + 我的发布（失败不阻塞页面）
      try {
        const [all, mine] = await Promise.all([
          statsApi.fetchDeployStats(7),
          statsApi.fetchDeployStats(7, 'me'),
        ]);
        if (alive) {
          setServerWeek(all?.days ?? null);
          setMyWeekTotal(mine?.total ?? 0);
        }
      } catch {
        /* 统计接口不可用时退回前端聚合 */
      }

      try {
        const au = await auditApi.listAuditLogs({ page: 1, size: 10 });
        if (alive) setAudits(((au as any)?.records ?? []) as any[]);
      } catch {
        /* 审计无权限时静默 */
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
  const maxWeek = Math.max(...week.map((w) => w.total), 1);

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
  const auditToday = audits.filter((a) => a.created_at && dayjs(a.created_at).isSame(dayjs(), 'day')).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <Segmented
          value={view}
          onChange={(v) => setView(v as View)}
          options={[
            { label: '小马', value: 'xiaoma' },
            { label: '研发视角', value: 'dev' },
            { label: 'SRE 视角', value: 'sre' },
          ]}
        />
        <span style={{ fontSize: 12, color: 'var(--zb-text-3)' }}>
          {view === 'xiaoma'
            ? '直接问：读的是真实数据，涉及改动的只会提议、要你批'
            : view === 'dev'
            ? '关心「我发的东西成了没、为什么没成」'
            : '关心「平台整体是否健康、哪里在告警、谁动了什么」'}
        </span>
      </div>

      {view === 'xiaoma' ? (
        <div
          className="zb-home-xiaoma"
          ref={xiaomaSlot}
          // -8px：滚动高度里含亚像素与边框取整，量出来总是比真实值小几像素；留 4px 余量
          // 保证页面不会多出那条「刚好能滚 3 像素」的缝（实测 4px 还差 3px，取 8px）。
          style={cardBox && viewH ? { height: `${Math.max(420, viewH - cardBox.top - cardBox.below - 8)}px` } : undefined}
        />
      ) : view === 'dev' ? (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="我的发布" value={loading ? '—' : myTasks.length} hint={`近 100 条内 · ${userName || '-'}`} icon={<ThunderboltOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="今日发布" value={loading ? '—' : todayTasks.length} hint="按创建时间统计" icon={<AppstoreOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="今日失败" value={loading ? '—' : todayFailed.length} hint={todayFailed.length ? '下方有失败原因' : '今天还没失败过'} tone="danger" icon={<AlertOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="应用数量" value={loading ? '—' : apps} hint="来自应用管理" icon={<ClusterOutlined />} />
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={14}>
              <Section title="今日失败与原因" en="FAILED TODAY">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : todayFailed.length ? (
                  todayFailed.slice(0, 6).map((t) => (
                    <div key={t.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--zb-border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CloseCircleFilled style={{ color: '#ef4444', fontSize: 14 }} />
                        <span style={{ fontSize: 13, fontWeight: 500 }}>#{t.id}</span>
                        <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)' }}>
                          {t.git_ref || ''} {t.image_tag || ''}
                        </span>
                        <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--zb-text-3)' }}>
                          {t.created_at ? dayjs(t.created_at).format('MM-DD HH:mm') : ''}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 4 }}>
                        {t.message || '没有失败原因（早期任务未记录）'}
                      </div>
                    </div>
                  ))
                ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="今天没有失败任务" />}
              </Section>
            </Col>
            <Col xs={24} lg={10}>
              <Section title="最近 7 天发布" en="LAST 7 DAYS">
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 130 }}>
                  {week.map((d) => (
                    <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)' }}>{d.total || ''}</span>
                      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: 80 }}>
                        {d.failed > 0 && <div style={{ height: `${(d.failed / maxWeek) * 80}px`, background: '#ef4444' }} />}
                        <div style={{ height: `${((d.total - d.failed) / maxWeek) * 80}px`, background: 'var(--zb-accent)' }} />
                      </div>
                      <span style={{ fontSize: 10, color: 'var(--zb-text-3)' }}>{d.day}</span>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>青绿成功 / 红色失败</div>
              </Section>
            </Col>
          </Row>

          <Section title="我发布过的应用" en="MY APPLICATIONS">
            {loading ? <Skeleton active paragraph={{ rows: 2 }} /> : myApps.length ? (
              myApps.slice(0, 8).map((a) => (
                <div key={a.pid} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--zb-border)' }}>
                  {statusIcon(a.lastStatus)}
                  <span style={{ fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {appNames[a.pid] || `项目 ${a.pid}`}
                  </span>
                  {statusTag(a.lastStatus)}
                  <span style={{ fontSize: 12, color: a.failed ? '#ef4444' : 'var(--zb-text-3)' }}>
                    {a.total} 次 · 失败 {a.failed}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>
                    {a.lastAt ? dayjs(a.lastAt).format('MM-DD HH:mm') : ''}
                  </span>
                </div>
              ))
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有你发起过的发布" />}
            <div style={{ marginTop: 8, fontSize: 12, color: 'var(--zb-text-3)' }}>
              这里是「最近一次发布状态」，不是线上运行时状态（运行时请看集群工作负载）。
            </div>
          </Section>

          <Section title="我的最近发布" en="MY RECENT DEPLOYS">
            {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : myTasks.length ? (
              myTasks.slice(0, 8).map((t) => (
                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--zb-border)' }}>
                  {statusIcon(t.status)}
                  <span style={{ fontSize: 13, fontWeight: 500 }}>#{t.id}</span>
                  {statusTag(t.status)}
                  <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {t.git_ref} {t.image_tag}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>{t.created_at ? dayjs(t.created_at).format('MM-DD HH:mm') : ''}</span>
                </div>
              ))
            ) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={`最近 100 条发布里没有 ${userName || '当前账号'} 的记录`} />}
          </Section>
        </>
      ) : (
        <>
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="非 Ready 节点" value={loading ? '—' : notReadyTotal} hint={`共 ${clusters.reduce((a, c) => a + c.totalNodes, 0)} 个节点`} tone={notReadyTotal ? 'danger' : 'accent'} icon={<ClusterOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="异常工作负载" value={loading ? '—' : badWorkloadTotal} hint={`共 ${clusters.reduce((a, c) => a + c.totalWorkloads, 0)} 个负载`} tone={badWorkloadTotal ? 'danger' : 'accent'} icon={<AlertOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="今日失败发布" value={loading ? '—' : todayFailed.length} hint="点发布中心看详情" tone="danger" icon={<ThunderboltOutlined />} />
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Kpi label="今日高危操作" value={loading ? '—' : auditToday} hint="终端 / 批量命令 / 启停" icon={<SafetyOutlined />} />
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} lg={12}>
              <Section title="集群健康" en="CLUSTER HEALTH">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : clusters.length ? clusters.map((c) => (
                  <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--zb-border)' }}>
                    <span style={{ width: 8, height: 8, borderRadius: 999, background: c.notReady || c.badWorkloads ? '#ef4444' : '#10b981' }} />
                    <span style={{ fontSize: 13, fontWeight: 500, flex: 1 }}>{c.name}</span>
                    <span style={{ fontSize: 12, color: 'var(--zb-text-2)' }}>节点 {c.totalNodes - c.notReady}/{c.totalNodes}</span>
                    <span style={{ fontSize: 12, color: c.badWorkloads ? '#ef4444' : 'var(--zb-text-2)' }}>负载异常 {c.badWorkloads}/{c.totalWorkloads}</span>
                  </div>
                )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有接入集群" />}
              </Section>
            </Col>
            <Col xs={24} lg={12}>
              <Section title="最近集群告警事件" en="RECENT WARNINGS">
                {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : events.length ? events.slice(0, 6).map((e, i) => (
                  <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--zb-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Tag color="red">{e.type}</Tag>
                      <span style={{ fontSize: 12, fontWeight: 500 }}>{e.reason}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--zb-text-3)' }}>{e.age}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--zb-text-2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {e.object} · {e.message}
                    </div>
                  </div>
                )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="最近没有告警事件" />}
              </Section>
            </Col>
          </Row>

          <Section title="最近高危操作" en="RECENT AUDIT">
            {loading ? <Skeleton active paragraph={{ rows: 3 }} /> : audits.length ? audits.slice(0, 8).map((a) => (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--zb-border)' }}>
                <Tag color="orange">{a.action}</Tag>
                <span style={{ fontSize: 13 }}>{a.user}</span>
                <span style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {a.target}
                </span>
                <span style={{ fontSize: 11, color: 'var(--zb-text-3)' }}>{dayjs(a.created_at).format('MM-DD HH:mm')}</span>
              </div>
            )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有审计记录" />}
          </Section>
        </>
      )}
    </div>
  );
}
