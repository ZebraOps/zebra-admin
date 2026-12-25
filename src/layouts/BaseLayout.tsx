import PageHead from '@/components/PageHead';
import { metaFor } from '@/router/pageMeta';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Layout, Drawer } from 'antd';
import { Outlet, useLocation } from 'react-router';
import { useAppStore } from '@/store/app';
import { recordRecent } from '@/utils/recent';
import { useXiaomaStore } from '@/store/xiaoma';
import GlobalHeader from './components/GlobalHeader';
import GlobalSider from './components/GlobalSider';
import GlobalTab from './components/GlobalTab';
import GlobalBreadcrumb from './components/GlobalBreadcrumb';

const { Sider, Header, Content } = Layout;
const ThemeDrawer = lazy(() => import('./components/ThemeDrawer'));
const Xiaoma = lazy(() => import('@/components/Xiaoma'));

export default function BaseLayout() {
  // 逐字段订阅：整对象订阅在 zustand v5 下不会因为 set 而产生新引用时可靠触发重渲染
  const siderCollapsed = useAppStore((s) => s.siderCollapsed);
  const setSiderCollapsed = useAppStore((s) => s.setSiderCollapsed);
  const reloadFlag = useAppStore((s) => s.reloadFlag);
  const isMobile = useAppStore((s) => s.isMobile);
  const setIsMobile = useAppStore((s) => s.setIsMobile);
  const mobileSiderOpen = useAppStore((s) => s.mobileSiderOpen);
  const setMobileSiderOpen = useAppStore((s) => s.setMobileSiderOpen);
  const { pathname } = useLocation();
  // 路由切换时给内容区一个轻量入场（6px 上浮 + 淡入）。
  // 用 WAAPI 而不是给容器加 key：加 key 会整棵子树重挂载，表单/滚动位置全丢。
  const panelRef = useRef<HTMLDivElement | null>(null);
  const meta = metaFor(pathname);
  const themeDrawerVisible = useAppStore((s) => s.themeDrawerVisible);

  // Ctrl/Cmd + Shift + Z：任何页面都能把小马叫出来（再按一次收起）。
  // 焦点在输入框/编辑区时不拦截 —— 那里 Ctrl+Shift+Z 是「重做」，抢了就毁了编辑体验。
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== 'z' && e.code !== 'KeyZ') return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el?.isContentEditable;
      if (editing) return;
      e.preventDefault();
      useXiaomaStore.getState().toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    // 记一条"最近访问"，给命令面板的「最近」分组用
    recordRecent(pathname);
    const el = panelRef.current;
    if (!el || !reloadFlag) return;
    // 只动 transform / opacity，且终点是"没有变换"，动画被打断也不会停在半路
    el.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' }
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)' }
    );
  }, [pathname, reloadFlag]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const syncMobileState = (mobile: boolean) => {
      if (mobile !== useAppStore.getState().isMobile) {
        setIsMobile(mobile);
      }
      if (!mobile && useAppStore.getState().mobileSiderOpen) {
        setMobileSiderOpen(false);
      }
    };

    const handleViewportChange = (event: MediaQueryListEvent) => syncMobileState(event.matches);

    syncMobileState(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleViewportChange);

    return () => mediaQuery.removeEventListener('change', handleViewportChange);
  }, [setIsMobile, setMobileSiderOpen]);

  return (
    <>
      <Layout className="zb-shell" style={{ minHeight: '100vh', background: 'var(--zb-bg)' }}>
        {!isMobile && (
          <Sider
            collapsed={siderCollapsed}
            onCollapse={setSiderCollapsed}
            // 与下面 viewport 的 marginLeft（220 / 56）保持一致：
            // 原来是 224/64 对 220/56，展开时内容被侧栏压住 4px，收起时多出 8px 空隙。
            width={220}
            collapsedWidth={56}
            style={{
              position: 'fixed',
              left: 0,
              top: 0,
              bottom: 0,
              zIndex: 100,
              overflow: 'hidden',
              background: 'var(--zb-sider-bg)',
              borderRight: '1px solid var(--zb-border)',
              boxShadow: 'var(--zb-shadow)',
            }}
          >
            <GlobalSider />
          </Sider>
        )}

        {isMobile && (
          <Drawer
            placement="left"
            open={mobileSiderOpen}
            onClose={() => setMobileSiderOpen(false)}
            width={220}
            styles={{
              body: { padding: 0 },
              content: { background: 'var(--zb-sider-bg)', boxShadow: 'var(--zb-shadow)' },
              header: { display: 'none' },
              mask: { backdropFilter: 'blur(6px)' },
            }}
            closable={false}
          >
            <GlobalSider />
          </Drawer>
        )}

        <Layout
          className="zb-shell__viewport"
          style={{
            marginLeft: isMobile ? 0 : (siderCollapsed ? 56 : 220),
            transition: 'margin-left 0.2s',
            background: 'transparent',
          }}
        >
          <Header
            style={{
              position: 'sticky',
              top: 0,
              zIndex: 99,
              padding: 0,
              height: 'auto',
              lineHeight: 'unset',
              background: 'var(--zb-header-bg)',
              borderBottom: '1px solid var(--zb-border)',
              backdropFilter: 'blur(14px)',
              boxShadow: 'var(--zb-shadow-sm)',
            }}
          >
            <div className="zb-shell__header-inner">
              <GlobalHeader />
              <GlobalTab />
            </div>
          </Header>

          <Content
            className="zb-shell__content"
            style={{ padding: isMobile ? 12 : 24, background: 'transparent' }}
          >
            <div className="zb-shell__content-inner">
              <div className="zb-shell__panel" ref={panelRef}>
                <GlobalBreadcrumb />
                {/* v3 统一页面头：窄屏隐藏长描述以节省首屏高度，保留页面主标题 */}
                {meta ? (
                  <PageHead
                    eyebrow={meta.eyebrow}
                    title={meta.title}
                    description={isMobile ? undefined : meta.description}
                  />
                ) : null}
                {reloadFlag && <Outlet />}
              </div>
            </div>
          </Content>
        </Layout>
      </Layout>
      {themeDrawerVisible && (
        <Suspense fallback={null}>
          <ThemeDrawer />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <Xiaoma />
      </Suspense>
    </>
  );
}

