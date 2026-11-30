import { Menu, type MenuProps } from 'antd';
import { useNavigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/store/app';
import { useRouteStore } from '@/store/route';
import type { MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';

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
  const { pathByKey, keyByPath } = useMemo(() => {
    const paths: Record<string, string> = {};
    const keys: Record<string, string> = {};
    (function collect(nodes: MenuNode[]) {
      for (const n of nodes) {
        if (n.children?.length) collect(n.children);
        else if (n.path) {
          paths[n.key] = n.path;
          keys[n.path] = n.key;
        }
      }
    })(menus);
    return { pathByKey: paths, keyByPath: keys };
  }, [menus]);

  const activeKey = keyByPath[location.pathname] ?? pathToMenuKey(location.pathname);
  // 点菜单后目标页面是 lazy 的，选中态要等 chunk 加载完才切过来（实测 ~550ms）。
  // 那段时间里高亮会先消失再出现，所以点下去立刻把选中态挂到被点的项上，
  // 等真实路由追上再交还给它；1.2s 兜底清掉，避免路由失败时一直悬着。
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
  const ancestorKeys = useMemo(() => {
    const walk = (nodes: MenuNode[], trail: string[]): string[] | null => {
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
  }, [menus, location.pathname]);
  // 用字符串做依赖：数组每次渲染都是新引用，直接依赖会无限重渲染
  const ancestorKeyStr = ancestorKeys.join('|');

  // 手风琴：同时只展开一个一级分组。跳转页面时自动展开当前页所在分组，
  // 其余收起 —— 否则一路点下来，七八个分组全开着，选中项要滚很久才看得到。
  const [openKeys, setOpenKeys] = useState<string[]>(ancestorKeys);
  useEffect(() => {
    setOpenKeys(ancestorKeyStr ? ancestorKeyStr.split('|') : []);
  }, [ancestorKeyStr]);

  // ── 滑动选中指示器 ──────────────────────────────────────────────
  // 高亮不再由 .ant-menu-item-selected 的背景绘制（那样切换是「消失再出现」），
  // 改成一条绝对定位的滑块：量出选中项的位置，用 transform + height 过渡滑过去。
  const wrapRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  // 隐藏要延迟 140ms：分组展开动画途中会有一两帧量到「选中项高度为 0」，
  // 立刻隐藏就会看见高亮闪一下。真的收起了分组，才让它淡出。
  const hideTimerRef = useRef<number | null>(null);

  const measure = useCallback(() => {
    const wrap = wrapRef.current;
    const indicator = indicatorRef.current;
    if (!wrap || !indicator) return;
    const scheduleHide = () => {
      if (hideTimerRef.current) return;
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        indicator.style.opacity = '0';
      }, 140);
    };
    // 收起成图标条时，一级菜单全是分组，当前页藏在弹出层里 → 没有 .ant-menu-item-selected，
    // 退一步高亮「当前页所在的分组」，否则收起后侧栏完全没有「我在哪」的指示。
    const active =
      wrap.querySelector<HTMLElement>('.ant-menu-item-selected') ??
      (collapsed ? wrap.querySelector<HTMLElement>('.ant-menu-submenu-selected > .ant-menu-submenu-title') : null);
    if (!active) {
      scheduleHide();
      return;
    }
    const wrapRect = wrap.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    // height 为 0 = 选中项在已收起的分组里（antd 用 height:0 隐藏），此时不画滑块
    if (activeRect.height < 4) {
      scheduleHide();
      return;
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    indicator.style.opacity = '1';
    indicator.style.left = `${Math.round(activeRect.left - wrapRect.left)}px`;
    indicator.style.width = `${Math.round(activeRect.width)}px`;
    indicator.style.height = `${Math.round(activeRect.height)}px`;
    indicator.style.transform = `translate3d(0, ${Math.round(activeRect.top - wrapRect.top + wrap.scrollTop)}px, 0)`;
  }, [collapsed]);

  // 路由切换 / 分组展开收起 / 侧栏折叠 / 字体加载完成，都会改变选中项的位置。
  // 分组展开是 260ms 的高度动画，中途量到的位置是错的，所以在动画尾段补量几次。
  useEffect(() => {
    measure();
    const timers = [40, 140, 280, 420].map((delay) => window.setTimeout(measure, delay));
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [activeKey, pendingKey, ancestorKeyStr, collapsed, openKeys, measure]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const menuEl = wrap.querySelector('.ant-menu');
    const observer = menuEl ? new ResizeObserver(() => measure()) : null;
    if (menuEl && observer) observer.observe(menuEl);
    // 点击菜单后，antd 的选中态要等目标页面（lazy）加载完才会切过来，
    // 用 MutationObserver 盯着 class 变化：一换选中项就立刻量，滑块才不会晚半秒才动。
    const classWatcher = menuEl
      ? new MutationObserver(() => measure())
      : null;
    classWatcher?.observe(menuEl as Node, { attributes: true, attributeFilter: ['class'], subtree: true });
    const onScroll = () => measure();
    const onResize = () => measure();
    wrap.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    document.fonts?.ready.then(() => measure()).catch(() => undefined);
    return () => {
      observer?.disconnect();
      classWatcher?.disconnect();
      wrap.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [measure]);

  const handleOpenChange = (keys: string[]) => {
    if (collapsed) return;
    const justOpened = keys.find((key) => !openKeys.includes(key));
    setOpenKeys(justOpened ? [justOpened] : keys);
  };

  return (
    <div
      className={`h-full flex flex-col zb-sider${collapsed ? ' is-collapsed' : ''}`}
      style={{ background: 'var(--zb-sider-bg)', borderRight: '1px solid var(--zb-border)' }}
    >
      {/* Logo bar */}
      <div
        className="zb-sider__logo"
        style={{
          height: 56,
          display: 'flex', alignItems: 'center',
          padding: collapsed ? '0 0' : '0 16px',
          justifyContent: collapsed ? 'center' : 'flex-start',
          borderBottom: '1px solid var(--zb-border)',
          gap: collapsed ? 0 : 10, flexShrink: 0,
          transition: 'gap 0.26s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* 版式保持原样，只把图标换成官网那份 Z 符号（深色底用反白版） */}
        <img
          src={darkMode ? '/brand/symbol-on-dark.png' : '/brand/symbol.png'}
          alt="ZEBRA·AIOPS"
          className="zb-sider__logo-mark"
          style={{ height: 26, width: 'auto', flexShrink: 0, display: 'block' }}
        />
        <div className="zb-sider__brand" style={{ display: 'flex', flexDirection: 'column', gap: 2, lineHeight: 1.2 }}>
          <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 13, letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>
            <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>ZEBRA</span>
            <span style={{ fontWeight: 700, color: 'var(--zb-accent)', margin: '0 1px' }}>·</span>
            <span style={{ fontWeight: 700, color: 'var(--zb-text-1)' }}>AIOPS</span>
          </span>
          <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--zb-text-2)', letterSpacing: '0.06em', lineHeight: 1.4, whiteSpace: 'nowrap' }}>
            斑马智能运维平台
          </span>
        </div>
      </div>

      {/* Nav menu */}
      <div
        ref={wrapRef}
        className="zb-nav flex-1 overflow-y-auto overflow-x-hidden"
        style={{ paddingTop: 8 }}
      >
        <span ref={indicatorRef} className="zb-nav__indicator" aria-hidden="true" />
        <Menu
          inlineCollapsed={collapsed}
          selectedKeys={[pendingKey ?? activeKey]}
          mode="inline"
          items={buildMenuItems(menus, t)}
          {...(collapsed ? {} : { openKeys, onOpenChange: handleOpenChange })}
          onClick={({ key }) => {
            setPendingKey(key);
            navigate(pathByKey[key] ?? menuKeyToPath(key));
            if (isMobile) setMobileSiderOpen(false);
          }}
          style={{ width: '100%', borderRight: 'none', background: 'transparent' }}
        />
      </div>

      {/* Bottom version strip */}
      <div
        className="zb-sider__version"
        style={{
          padding: collapsed ? '8px 0' : '8px 16px',
          justifyContent: collapsed ? 'center' : 'flex-start',
          borderTop: '1px solid var(--zb-border)',
          fontFamily: 'var(--zb-font-mono)', fontSize: 10, color: 'var(--zb-text-3)',
          letterSpacing: '0.08em', display: 'flex', alignItems: 'center',
          gap: collapsed ? 0 : 6,
          transition: 'gap 0.26s cubic-bezier(0.22, 1, 0.36, 1)',
          whiteSpace: 'nowrap', overflow: 'hidden',
        }}
      >
        <span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--zb-text-3)', flexShrink: 0 }} />
        <span className="zb-sider__version-text">v1.0.0</span>
      </div>
    </div>
  );
}
