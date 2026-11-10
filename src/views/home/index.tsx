import { lazy, startTransition, Suspense, useEffect, useState } from 'react';
import { Row, Col, Result, Typography } from 'antd';
import { useAuthStore } from '@/store/auth';
import { useRouteStore } from '@/store/route';
import { useTranslation } from 'react-i18next';
import {
  AppstoreOutlined,
  ThunderboltOutlined,
  CloudUploadOutlined,
  AlertOutlined,
  ClockCircleOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  SyncOutlined,
} from '@ant-design/icons';

const HomeCharts = lazy(() => import('./components/HomeCharts'));
import dayjs from 'dayjs';
import * as appApi from '@/service/api/publish/applications';
import * as taskApi from '@/service/api/publish/deploy-task';
import * as k8sApi from '@/service/api/publish/k8s-cluster';

type Stat = { title: string; value: number | string; suffix: string; hint: string; tone: string; icon: React.ReactNode };
type Act = { id: number; action: string; target: string; status: 'success' | 'error' | 'running'; time: string; env: string };

export default function HomePage() {
  const { t } = useTranslation();
  const [showCharts, setShowCharts] = useState(false);
  // 没有任何菜单权限的账号（如刚建、未分配角色）：不展示假数据面板，
  // 直接给一句能看懂的话——否则用户看到的是一屏看起来正常、实际全是占位数字的仪表盘，
  // 点任何模块又都被 403，很容易误判成系统坏了。
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;
  const dynamicMenus = useRouteStore((s) => s.menus);
  const noPermission = !menusAll && (dynamicMenus?.length ?? 0) <= 1;

  useEffect(() => {
    startTransition(() => {
      setShowCharts(true);
    });
  }, []);

  // 指标一律来自真实接口；拿不到就显示「—」，不编数字。
  const [stats, setStats] = useState<Stat[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [today, setToday] = useState({ success: 0, failed: 0, running: 0 });
  const [week, setWeek] = useState<{ day: string; total: number; failed: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [apps, clusters, tasks] = await Promise.allSettled([
        appApi.fetchApplications({ page: 1, size: 1 }),
        k8sApi.fetchK8sClusters({ page: 1, size: 1 }),
        taskApi.fetchDeployTasks({ page: 1, size: 100 } as never),
      ]);
      if (!alive) return;
      const appTotal = apps.status === 'fulfilled' ? (apps.value?.total ?? 0) : '—';
      const cluTotal = clusters.status === 'fulfilled' ? (clusters.value?.total ?? 0) : '—';
      const list: any[] = tasks.status === 'fulfilled' ? (tasks.value?.records ?? []) : [];

      const isToday = (t?: string) => !!t && dayjs(t).isSame(dayjs(), 'day');
      const todayList = list.filter((t) => isToday(t.created_at));
      const failed = todayList.filter((t) => t.status === 'FAILED').length;
      const ok = todayList.filter((t) => t.status === 'SUCCESS').length;
      const running = todayList.length - failed - ok;

      setToday({ success: ok, failed, running });
      // 最近 7 天：按天统计总数与失败数（数据来自当前这一页任务，非全量聚合）
      const days: { day: string; total: number; failed: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = dayjs().subtract(i, 'day');
        const rows = list.filter((t) => t.created_at && dayjs(t.created_at).isSame(d, 'day'));
        days.push({ day: d.format('MM-DD'), total: rows.length, failed: rows.filter((t) => t.status === 'FAILED').length });
      }
      setWeek(days);
      setStats([
        { title: '应用数量', value: appTotal, suffix: '个', hint: '来自应用管理', tone: 'accent', icon: <AppstoreOutlined /> },
        { title: '集群数量', value: cluTotal, suffix: '个', hint: '来自集群管理', tone: 'accent', icon: <CloudUploadOutlined /> },
        { title: '今日发布', value: todayList.length, suffix: '次', hint: '按任务创建时间统计', tone: 'accent', icon: <ThunderboltOutlined /> },
        { title: '今日失败', value: failed, suffix: '次', hint: failed > 0 ? '点发布中心看详情' : '今天还没失败过', tone: 'danger', icon: <AlertOutlined /> },
      ]);

      const mapStatus = (s?: string): Act['status'] =>
        s === 'SUCCESS' ? 'success' : s === 'FAILED' || s === 'CANCELLED' ? 'error' : 'running';
      setActs(
        list.slice(0, 8).map((t) => ({
          id: t.id,
          action: t.status === 'SUCCESS' ? '发布成功' : t.status === 'FAILED' ? '发布失败' : t.status === 'CANCELLED' ? '已取消' : '发布中',
          target: `#${t.id}${t.git_ref ? ' · ' + t.git_ref : ''}${t.image_tag ? ' · ' + t.image_tag : ''}`,
          status: mapStatus(t.status),
          time: t.created_at ? dayjs(t.created_at).format('MM-DD HH:mm') : '-',
          env: (t.env_name as string) || 'env',
        }))
      );
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  if (noPermission) {
    return (
      <Result
        status="info"
        title="当前账号尚未授权任何模块"
        subTitle="请联系管理员为你分配角色。授权后刷新页面即可看到对应菜单。"
        extra={
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            角色与功能点都在「菜单权限 → 角色 / 授权」里维护。
          </Typography.Text>
        }
      />
    );
  }

  const cardStyle: React.CSSProperties = {
    background: 'var(--zb-surface)',
    border: '1px solid var(--zb-border)',
    borderRadius: 'var(--zb-r)',
    padding: '20px 24px',
    position: 'relative',
    overflow: 'hidden',
  };

  const chartTooltipStyle = {
    background: 'var(--zb-surface)',
    border: '1px solid var(--zb-border)',
    borderRadius: 'var(--zb-r-sm)',
    color: 'var(--zb-text-1)',
    fontSize: 12,
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
  };

  const chartsFallback = (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={16}>
        <div className="zb-animate-in zb-delay-5" style={{ ...cardStyle, minHeight: 332 }}>
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>
              {t('page.home.buildTrend', { defaultValue: '构建 / 部署趋势' })}
            </div>
            <div className="zb-section-label" style={{ marginTop: 4 }}>LOADING CHARTS</div>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ height: 220, borderRadius: 'var(--zb-r)', background: 'var(--zb-surface2)' }} />
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ width: 72, height: 10, borderRadius: 999, background: 'var(--zb-surface2)' }} />
              <div style={{ width: 72, height: 10, borderRadius: 999, background: 'var(--zb-surface2)' }} />
            </div>
          </div>
        </div>
      </Col>
      <Col xs={24} lg={8}>
        <div className="zb-animate-in zb-delay-6" style={{ ...cardStyle, minHeight: 332 }}>
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>
              {t('page.home.deployStatus', { defaultValue: '部署状态分布' })}
            </div>
            <div className="zb-section-label" style={{ marginTop: 4 }}>LOADING CHARTS</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240 }}>
            <div style={{ width: 168, height: 168, borderRadius: '50%', background: 'var(--zb-surface2)' }} />
          </div>
        </div>
      </Col>
    </Row>
  );

  const statusIcon = (status: string) => {
    if (status === 'success') return <CheckCircleFilled style={{ color: '#10b981', fontSize: 14 }} />;
    if (status === 'error') return <CloseCircleFilled style={{ color: '#ef4444', fontSize: 14 }} />;
    return <SyncOutlined spin style={{ color: 'var(--zb-accent)', fontSize: 14 }} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* ── Stats Row ─────────────────────────────────────────── */}
      <Row gutter={[16, 16]}>
        {stats.map((stat, idx) => (
          <Col key={stat.title} xs={24} sm={12} lg={6}>
            <div
              className={`zb-card-lift zb-accent-top zb-animate-in zb-delay-${idx + 1}`}
              style={{
                ...cardStyle,
                cursor: 'default',
              }}
            >
              <div className="zb-kpi">
                <div className="zb-kpi__top">
                  <span className="zb-kpi__label">{stat.title}</span>
                  <span className={`zb-kpi__icon is-${stat.tone}`}>{stat.icon}</span>
                </div>
                <div className="zb-kpi__value">
                  {stat.value}
                  <small>{stat.suffix}</small>
                </div>
                <div className="zb-kpi__delta is-good">
                  <em>{stat.hint}</em>
                </div>
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* ── 最近 7 天发布（真实数据） ───────────────────────────── */}
      <Row gutter={[16, 16]}>
        <Col xs={24}>
          <div className="zb-animate-in zb-delay-5" style={cardStyle}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>最近 7 天发布</div>
              <div className="zb-section-label" style={{ marginTop: 4 }}>LAST 7 DAYS</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, height: 140 }}>
              {(week.length ? week : Array.from({ length: 7 }, () => ({ day: '-', total: 0, failed: 0 }))).map((d) => {
                const max = Math.max(...(week.map((x) => x.total)), 1);
                return (
                  <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, color: 'var(--zb-text-2)', fontFamily: 'var(--zb-font-mono)' }}>{d.total || ''}</span>
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: 90 }}>
                      {d.failed > 0 && (
                        <div style={{ height: `${(d.failed / max) * 90}px`, background: '#ef4444', borderRadius: '3px 3px 0 0' }} />
                      )}
                      <div style={{ height: `${((d.total - d.failed) / max) * 90}px`, background: 'var(--zb-accent)', borderRadius: d.failed ? 0 : '3px 3px 0 0' }} />
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)' }}>{d.day}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--zb-text-3)' }}>
              青绿=成功，红色=失败。数据取最近 100 条发布任务聚合，未做全量统计。
            </div>
          </div>
        </Col>
      </Row>

      {/* ── Activity + Services Row ───────────────────────────── */}
      <Row gutter={[16, 16]}>
        {/* Recent Activity */}
        <Col xs={24} lg={14}>
          <div className="zb-animate-in zb-delay-7" style={cardStyle}>
            <div style={{ marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>最近活动</div>
                <div className="zb-section-label" style={{ marginTop: 4 }}>RECENT ACTIVITY</div>
              </div>
              <ClockCircleOutlined style={{ color: 'var(--zb-text-3)', fontSize: 14 }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {acts.map((act, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '10px 0',
                    borderBottom: idx < acts.length - 1 ? '1px solid var(--zb-border)' : 'none',
                  }}
                >
                  {statusIcon(act.status)}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--zb-text-1)' }}>{act.action}</span>
                      <span className={`zb-env is-${act.env}`}>{act.env}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', marginTop: 2 }}>
                      {act.target}
                    </div>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--zb-text-3)', fontFamily: 'var(--zb-font-mono)', whiteSpace: 'nowrap' }}>
                    {act.time}
                  </span>
                </div>
              ))}
              {!loading && acts.length === 0 && (
                <div style={{ padding: '18px 0', fontSize: 12, color: 'var(--zb-text-3)' }}>
                  还没有发布记录。发布中心发起一次发布后，这里会显示最近 8 条。
                </div>
              )}
            </div>
          </div>
        </Col>

        {/* 今日状态：真实任务计数，替代原来的假「服务在线率」 */}
        <Col xs={24} lg={10}>
          <div className="zb-animate-in zb-delay-8" style={{ ...cardStyle, height: '100%' }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>今日发布状态</div>
              <div className="zb-section-label" style={{ marginTop: 4 }}>TODAY'S DEPLOYS</div>
            </div>
            {[
              { key: 'success', label: '成功', value: today.success, color: '#10b981' },
              { key: 'failed', label: '失败', value: today.failed, color: '#ef4444' },
              { key: 'running', label: '进行中', value: today.running, color: 'var(--zb-accent)' },
            ].map((row) => (
              <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', borderBottom: '1px solid var(--zb-border)' }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: row.color }} />
                <span style={{ flex: 1, fontSize: 13, color: 'var(--zb-text-1)' }}>{row.label}</span>
                <span style={{ fontSize: 20, fontWeight: 600, color: 'var(--zb-text-1)', fontFamily: 'var(--zb-font-mono)' }}>
                  {loading ? '—' : row.value}
                </span>
              </div>
            ))}
            <div style={{ marginTop: 12, fontSize: 12, color: 'var(--zb-text-3)' }}>
              统计口径：今天创建的全部发布任务。
            </div>
          </div>
        </Col>
      </Row>
    </div>
  );
}
