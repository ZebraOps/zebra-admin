import { Menu, type MenuProps } from 'antd';
import { useNavigate, useLocation } from 'react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { useAppStore } from '@/store/app';
import { useRouteStore } from '@/store/route';
import type { MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { createNavSlider, watchPopupSliders, type NavSlider } from './navSlider';

type MenuItem = Required<MenuProps>['items'][number];

// 收起态里 antd 对「没有图标的菜单项」会渲染首字占位（.ant-menu-inline-collapsed-noicon），
// 结果侧栏里竖着一串汉字。父级分组没有图标时补一个，保证收起后每行都是图标。
const FALLBACK_ICON = 'mdi:folder-outline';

function buildMenuItems(menus: MenuNode[], t: (key: string) => string): MenuItem[] {
  return menus.map((menu) => {
    const rawIcon = typeof menu.icon === 'string' ? menu.icon.trim() : '';
    const name = rawIcon || (menu.children?.length ? FALLBACK_ICON : undefined);
    const icon = name ? <Icon icon={name} width={16} height={16} /> : undefined;
    if (menu.children?.length) {
      return { key: menu.key, label: t(menu.label), icon, children: buildMenuItems(menu.children, t) };
    }
    return { key: menu.key, label: t(menu.label), icon };
  });
}

function pathToMenuKey(pathname: string): string {
  return pathname.replace(/^\//, '').replace(/\//g, '_');
}
function menuKeyToPath(key: string): string {
  return '/' + key.replace(/_/g, '/');
}

export default function GlobalSider() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const siderCollapsed = useAppStore((s) => s.siderCollapsed);
  const isMobile = useAppStore((s) => s.isMobile);
  const setMobileSiderOpen = useAppStore((s) => s.setMobileSiderOpen);
  const collapsed = !isMobile && siderCollapsed;
  const { menus: dynamicMenus } = useRouteStore();
  const darkMode = useThemeStore((s) => s.darkMode);

  // 静态菜单只给「超级管理员」兜底：后端菜单表目前只有 4 条扁平记录，
  // 直接用它会把导航退化成 4 个没图标没路由的条目。
  // 但普通用户绝不能走这个兜底 —— 之前就是这里无条件 fallback，
  // 导致没有任何角色的新用户也能看到全部菜单，点进去才 403。
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;
  const dynamicHasTree = dynamicMenus.some((m) => (m.children?.length ?? 0) > 0);
  const menus = menusAll || dynamicHasTree ? (menusAll ? staticMenus : dynamicMenus) : dynamicMenus;
  // 选中项/跳转地址都从菜单树里按 path 反查。
  // 原来用 pathToMenuKey 把 /infra/git 拼成 'infra_git'，而菜单 key 是 publish_config_git，
  // 对不上 → 菜单不高亮；点击时再反拼成 /publish/config/git，靠重定向兜底。
  const pathByKey: Record<string, string> = {};
  const keyByPath: Record<string, string> = {};
  (function collect(nodes: typeof menus) {
    for (const n of nodes) {
      if (n.children?.length) collect(n.children);
      else if (n.path) {
        pathByKey[n.key] = n.path;
        keyByPath[n.path] = n.key;
      }
    }
  })(menus);
  const activeKey = keyByPath[location.pathname] ?? pathToMenuKey(location.pathname);
  // 点菜单后目标页面是 lazy 的，选中态要等 chunk 加载完才切过来（实测约 550ms）。
  // 这段时间里高亮会先熄灭再重亮，所以点下去立刻把选中态挂到被点的项上，
  // 等真实路由追上来再交还给它；1.2s 兜底清掉，避免路由失败时一直悬着。
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  useEffect(() => {
    if (pendingKey && pendingKey === activeKey) setPendingKey(null);
  }, [pendingKey, activeKey]);
  useEffect(() => {
    if (!pendingKey) return;
    const timer = window.setTimeout(() => setPendingKey(null), 1200);
    return () => window.clearTimeout(timer);
  }, [pendingKey]);
  // 默认展开：按菜单树算出当前页面的整条祖先链。
  // 原来只取路径前几段拼 key（如 publish_templates），一级分组「发布中心」不会被展开，
  // 直接刷新到三级页面时看起来像菜单丢了。
  const ancestorKeys = (() => {
    const walk = (nodes: typeof menus, trail: string[]): string[] | null => {
      for (const node of nodes) {
        if (node.children?.length) {
          const found = walk(node.children, [...trail, node.key]);
          if (found) return found;
        } else if (node.path === location.pathname) {
          return [...trail, node.key];
        }
      }
      return null;
    };
    const direct = walk(menus, []);
    if (direct) return direct.slice(0, -1);
    const pathParts = location.pathname.split('/').filter(Boolean);
    return pathParts.length > 1 ? [pathParts.slice(0, pathParts.length - 1).join('_')] : [];
  })();
  const defaultOpenKeys = ancestorKeys;

  // ── 高亮滑块（选中 + 悬停共用一个）──────────────────────────────
  // 实现抽到 navSlider.ts：主侧栏与「收起态弹出的二级菜单」共用同一份逻辑，
  // 否则弹层里没有同样的手感（弹层是 body 上的 portal，不在这个组件树里）。
  const navRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<NavSlider | null>(null);

  const repaint = useCallback(() => {
    sliderRef.current?.refresh();
  }, []);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    sliderRef.current = createNavSlider(nav);
    const stopPopups = watchPopupSliders();
    const menu = nav.querySelector('.ant-menu');
    // 选中项换人（class 变化）与分组展开（高度变化）都要重新量，这两处都不经过 React state
    const onClassChange = menu ? new MutationObserver(repaint) : null;
    onClassChange?.observe(menu as Node, { attributes: true, attributeFilter: ['class'], subtree: true });
    const onResize = menu ? new ResizeObserver(repaint) : null;
    if (menu && onResize) onResize.observe(menu);
    window.addEventListener('resize', repaint);
    document.fonts?.ready.then(repaint).catch(() => undefined);
    return () => {
      stopPopups();
      onClassChange?.disconnect();
      onResize?.disconnect();
      window.removeEventListener('resize', repaint);
      sliderRef.current?.destroy();
      sliderRef.current = null;
    };
  }, [repaint]);

  useEffect(() => {
    repaint();
  }, [activeKey, pendingKey, collapsed, repaint]);

  return (
    <div
      className="h-full flex flex-col"
      style={{ background: 'var(--zb-sider-bg)', borderRight: '1px solid var(--zb-border)' }}
    >
      {/* Logo bar */}
      <div
        style={{
          height: 56,
          display: 'flex', alignItems: 'center',
          padding: collapsed ? '0' : '0 16px',
          justifyContent: collapsed ? 'center' : 'flex-start',
          borderBottom: '1px solid var(--zb-border)',
          gap: 12, flexShrink: 0,
        }}
      >
        {/* 戴橙色安全帽的斑马头像。2026-12-01 大明提供矢量 SVG 版（avatar.svg，VTracer 描边 1024），
            侧栏 / 登录页 / favicon 全部改用它：一份文件，任意尺寸都不糊，不用再按 1x/2x 出多张 PNG。
            侧栏与登录页用 `zebra-avatar-flat.svg`（去掉白画布底的解析版，深色主题下不再贴白瓷砖）；
            favicon 仍用带白底的 `zebra-avatar.svg` —— 16px 下白底是辨识度的来源。 */}
        <img
          src="/brand/zebra-avatar-flat.svg?v=3"
          alt="ZEBRA·AIOPS"
          width={32}
          height={32}
          style={{ height: 32, width: 32, flexShrink: 0, display: 'block', borderRadius: 8, marginTop: 1 }}
        />
        {!collapsed && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, lineHeight: 1.2 }}>
            <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 13, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
              <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>ZEBRA</span>
              <span style={{ fontWeight: 700, color: 'var(--zb-accent)', margin: '0 1px' }}>·</span>
              <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>AIOPS</span>
            </span>
            <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--zb-text-2)', letterSpacing: '0.06em', lineHeight: 1.4 }}>
              斑马智能运维平台
            </span>
          </div>
        )}
      </div>

      {/* Nav menu */}
      <div ref={navRef} className="zb-nav flex-1 overflow-y-auto overflow-x-hidden" style={{ paddingTop: 8 }}>
        <Menu
          inlineCollapsed={collapsed}
          selectedKeys={[pendingKey ?? activeKey]}
          defaultOpenKeys={defaultOpenKeys}
          mode="inline"
          items={buildMenuItems(menus, t)}
          onOpenChange={() => {
            [0, 80, 180, 300, 420].forEach((delay) => window.setTimeout(repaint, delay));
          }}
          onClick={({ key }) => {
            setPendingKey(key);
            navigate(pathByKey[key] ?? menuKeyToPath(key));
            if (isMobile) setMobileSiderOpen(false);
          }}
          style={{ width: '100%', borderRight: 'none', background: 'transparent' }}
        />
      </div>

      {/* Bottom version strip */}
      {!collapsed && (
        <div style={{
          padding: '8px 16px', borderTop: '1px solid var(--zb-border)',
          fontFamily: 'var(--zb-font-mono)', fontSize: 12, color: 'var(--zb-text-3)',
          letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--zb-text-3)', flexShrink: 0 }} />
          v1.0.0
        </div>
      )}
    </div>
  );
}
