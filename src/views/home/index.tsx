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

const stats = [
  // good: 这项指标「涨」是好事还是坏事 —— 告警数下降才是好，不能按涨跌配红绿
  { title: '应用数量', value: 24, suffix: '个', trend: 12, good: 'up', tone: 'accent', icon: <AppstoreOutlined /> },
  { title: '今日构建', value: 8,  suffix: '次', trend: 5,  good: 'up', tone: 'accent', icon: <ThunderboltOutlined /> },
  { title: '今日部署', value: 5,  suffix: '次', trend: -2, good: 'up', tone: 'accent', icon: <CloudUploadOutlined /> },
  { title: '告警数量', value: 2,  suffix: '个', trend: -1, good: 'down', tone: 'danger', icon: <AlertOutlined /> }
] as const;

const activities = [
  { time: '2 分钟前', action: '部署成功', target: 'zebra-gateway', env: 'production', status: 'success' },
  { time: '18 分钟前', action: '构建失败', target: 'zebra-admin', env: 'staging', status: 'error' },
  { time: '45 分钟前', action: '构建中', target: 'zebra-rbac', env: 'dev', status: 'running' },
  { time: '1 小时前', action: '部署成功', target: 'zebra-cicd', env: 'production', status: 'success' },
  { time: '2 小时前', action: '部署成功', target: 'zebra-ui', env: 'staging', status: 'success' },
];

const services = [
  { name: 'API Gateway', status: 'online', uptime: '99.97%' },
  { name: 'RBAC Service', status: 'online', uptime: '99.99%' },
  { name: 'CI/CD Engine', status: 'online', uptime: '99.95%' },
  { name: 'Registry', status: 'degraded', uptime: '98.72%' },
];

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
                <div className={`zb-kpi__delta is-${(stat.trend > 0) === (stat.good === 'up') ? 'good' : 'bad'}`}>
                  <span>{stat.trend > 0 ? '▲' : '▼'} {Math.abs(stat.trend)}</span>
                  <em>较昨日</em>
                </div>
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* ── Charts Row ────────────────────────────────────────── */}
      {showCharts ? (
        <Suspense fallback={chartsFallback}>
          <HomeCharts cardStyle={cardStyle} chartTooltipStyle={chartTooltipStyle} />
        </Suspense>
      ) : chartsFallback}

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
              {activities.map((act, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '10px 0',
                    borderBottom: idx < activities.length - 1 ? '1px solid var(--zb-border)' : 'none',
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
            </div>
          </div>
        </Col>

        {/* Service Health */}
        <Col xs={24} lg={10}>
          <div className="zb-animate-in zb-delay-8" style={{ ...cardStyle, height: '100%' }}>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--zb-text-1)' }}>服务状态</div>
              <div className="zb-section-label" style={{ marginTop: 4 }}>SERVICE HEALTH</div>
            </div>
            <div className="zb-svc">
              {services.map((svc) => (
                <div key={svc.name} className={`zb-svc__row is-${svc.status}`}>
                  <span className={`zb-svc__dot is-${svc.status}`} />
                  <span className="zb-svc__name">{svc.name}</span>
                  <span className="zb-svc__bar"><i style={{ width: svc.uptime }} /></span>
                  <span className={`zb-svc__uptime${svc.status === 'online' ? '' : ' is-warn'}`}>{svc.uptime}</span>
                  <span className={`zb-svc__state is-${svc.status}`}>
                    {svc.status === 'online' ? '正常' : '降级'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Col>
      </Row>
    </div>
  );
}
