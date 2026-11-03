import { Menu, type MenuProps } from 'antd';
import { useNavigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { useAppStore } from '@/store/app';
import { useRouteStore } from '@/store/route';
import type { MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';

type MenuItem = Required<MenuProps>['items'][number];

// 收起态里 antd 对「没有图标的菜单项」会渲染首字占位（.ant-menu-inline-collapsed-noicon），
// 结果侧栏里竖着一串汉字。父级分组没有图标时补一个，保证收起后每行都是图标。
const FALLBACK_ICON = 'mdi:folder-outline';

function buildMenuItems(menus: MenuNode[], t: (key: string) => string): MenuItem[] {
  return menus.map((menu) => {
    const rawIcon = typeof menu.icon === 'string' ? menu.icon.trim() : '';
    const name = rawIcon || (menu.children?.length ? FALLBACK_ICON : undefined);
    const icon = name ? <Icon icon={name} width={14} height={14} /> : undefined;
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

  // 后端菜单表目前只有 4 条扁平记录（用户/角色/权限管理，无子级、无图标），
  // 直接用它会把导航退化成 4 个没有图标也没路由的条目。
  // 判定标准：动态菜单必须至少有一个分组带子级，否则用本地静态菜单树。
  const dynamicHasTree = dynamicMenus.some((m) => (m.children?.length ?? 0) > 0);
  const menus = dynamicHasTree ? dynamicMenus : staticMenus;
  const activeKey = pathToMenuKey(location.pathname);
  const pathParts = location.pathname.split('/').filter(Boolean);
  const defaultOpenKeys = pathParts.length > 1
    ? [pathParts.slice(0, pathParts.length - 1).join('_')]
    : [];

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
          gap: 10, flexShrink: 0,
        }}
      >
        <img
          src="/public/brand/zebra-s2-tile-128.png"
          srcSet="/public/brand/zebra-s2-tile-128.png 1x, /public/brand/zebra-s2-tile-256.png 2x"
          alt="ZEBRA·AIOPS"
          width={28}
          height={28}
          style={{ borderRadius: 4, flexShrink: 0, display: 'block' }}
        />
        {!collapsed && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, lineHeight: 1.2 }}>
            <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 13, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
              <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>ZEBRA</span>
              <span style={{ fontWeight: 700, color: 'var(--zb-accent)', margin: '0 1px' }}>·</span>
              <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>AIOPS</span>
            </span>
            <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--zb-text-2)', letterSpacing: '0.06em', lineHeight: 1.4 }}>
              斑马智能运维平台
            </span>
          </div>
        )}
      </div>

      {/* Nav menu */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden" style={{ paddingTop: 8 }}>
        <Menu
          inlineCollapsed={collapsed}
          selectedKeys={[activeKey]}
          defaultOpenKeys={defaultOpenKeys}
          mode="inline"
          items={buildMenuItems(menus, t)}
          onClick={({ key }) => {
            navigate(menuKeyToPath(key));
            if (isMobile) setMobileSiderOpen(false);
          }}
          style={{ width: '100%', borderRight: 'none', background: 'transparent' }}
        />
      </div>

      {/* Bottom version strip */}
      {!collapsed && (
        <div style={{
          padding: '8px 16px', borderTop: '1px solid var(--zb-border)',
          fontFamily: 'var(--zb-font-mono)', fontSize: 10, color: 'var(--zb-text-3)',
          letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--zb-success)', flexShrink: 0 }} />
          v1.0.0
        </div>
      )}
    </div>
  );
}
