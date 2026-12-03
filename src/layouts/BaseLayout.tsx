import PageHead from '@/components/PageHead';
import { metaFor } from '@/router/pageMeta';
import { lazy, Suspense, useEffect, useRef } from 'react';
import { Layout, Drawer } from 'antd';
import { Outlet, useLocation } from 'react-router';
import { useAppStore } from '@/store/app';
import { recordRecent } from '@/utils/recent';
import { useXiaomaStore } from '@/store/xiaoma';

const { Sider, Header, Content } = Layout;
const GlobalHeader = lazy(() => import('./components/GlobalHeader'));
const GlobalSider = lazy(() => import('./components/GlobalSider'));
const GlobalTab = lazy(() => import('./components/GlobalTab'));
const GlobalBreadcrumb = lazy(() => import('./components/GlobalBreadcrumb'));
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
    };

    const handleViewportChange = (event: MediaQueryListEvent) => syncMobileState(event.matches);

    syncMobileState(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleViewportChange);

    return () => mediaQuery.removeEventListener('change', handleViewportChange);
  }, [setIsMobile]);

  const siderFallback = <div style={{ height: '100%', background: 'var(--zb-sider-bg)' }} />;
  const headerFallback = <div style={{ height: 56, background: 'transparent' }} />;
  const tabFallback = <div style={{ height: 34, borderTop: '1px solid var(--zb-border)' }} />;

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
            <Suspense fallback={siderFallback}>
              <GlobalSider />
            </Suspense>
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
            <Suspense fallback={siderFallback}>
              <GlobalSider />
            </Suspense>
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
              <Suspense fallback={headerFallback}>
                <GlobalHeader />
              </Suspense>
              <Suspense fallback={tabFallback}>
                <GlobalTab />
              </Suspense>
            </div>
          </Header>

          <Content
            className="zb-shell__content"
            // 这里原来还有 minHeight: calc(100vh - 56px)。它和 .zb-shell__viewport 的
            // min-height:100vh 重复占了一层：header(56) + (100vh-56) + padding(36) > 100vh，
            // 于是每个页面都多出约 38px 的可滚高度——首页小马对话里滚到底，滚动链把事件
            // 传给外层，整页就被推上去又弹回来（「一上一下在动」）。背景由 viewport 的
            // min-height 撑住，这里不再重复保留高度。
            // 页面外框：桌面 24 / 窄屏 12。原来是 18，审计与视觉复核都指出"左右贴边"，
            // 而 18 又不在 4 的网格上 —— 直接归到 24。
            style={{ padding: isMobile ? 12 : 24, background: 'transparent' }}
          >
            <div className="zb-shell__content-inner">
              <div className="zb-shell__panel" ref={panelRef}>
                <Suspense fallback={null}>
                  <GlobalBreadcrumb />
                </Suspense>
                {/* v3 统一页面头：极窄屏不显示，避免和内容抢空间 */}
                {!isMobile && meta ? <PageHead {...meta} /> : null}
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

