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

type MenuItem = Required<MenuProps>['items'][number];

// 系统偏好只读一次（改系统设置后刷新页面即可生效）。
// 注意：Windows「调整为最佳性能」会让浏览器直接报 reduce —— 此时按用户意愿
// 在主题抽屉里把「界面动效」设成「开启」即可，不要以为是动画没做。
const SYSTEM_REDUCE = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  const uiMotion = useThemeStore((s) => s.uiMotion);
  // auto 跟随系统；on 强制（用户明确要动效时不受系统「最佳性能」影响）；off 关闭
  const allowMotion = uiMotion === 'on' || (uiMotion === 'auto' && !SYSTEM_REDUCE);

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

  // ── 滑动选中指示器 ──────────────────────────────────────────────
  // 路由（finesse · motion.md §2.9「状态过渡 / 标签页滑动」→ R3：WAAPI，0 依赖）：
  //   只动 transform，宽高与左边距直接写到选中项上不再过渡 —— 菜单项尺寸统一，
  //   写死看不出跳变；动画期间不碰 top/left/width/height，不产生布局，滚动时不抖。
  //   prefers-reduced-motion 时直接落到终止态（motion.md「still form = 终止态」）。
  const navRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const animRef = useRef<Animation | null>(null);
  const hideTimerRef = useRef<number | null>(null);

  const paint = useCallback(() => {
    const nav = navRef.current;
    const pill = indicatorRef.current;
    if (!nav || !pill) return;

    const scheduleHide = () => {
      if (hideTimerRef.current) return;
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        // 到点再查一次：加载过程中选中项会短暂缺席，140ms 后它可能已经回来了，
        // 不复查就会把刚画好的高亮熄掉（表现为「侧栏没有选中态」）。
        const again = nav.querySelector<HTMLElement>('.ant-menu-item-selected');
        if (again && again.getBoundingClientRect().height >= 4) return;
        pill.style.opacity = '0';
      }, 140);
    };

    const active = nav.querySelector<HTMLElement>('.ant-menu-item-selected');
    // 选中项藏在收起的分组里（antd 用 height:0 隐藏）或压根没有：延迟 140ms 再淡出。
    // 分组展开动画中途会有一两帧量到 0，立刻隐藏就会看见高亮闪一下。
    if (!active || active.getBoundingClientRect().height < 4) {
      scheduleHide();
      return;
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    const y = Math.round(box.top - navBox.top + nav.scrollTop);

    pill.style.opacity = '1';
    pill.style.left = `${Math.round(box.left - navBox.left)}px`;
    pill.style.width = `${Math.round(box.width)}px`;
    pill.style.height = `${Math.round(box.height)}px`;

    const target = `translate3d(0, ${y}px, 0)`;
    const current = getComputedStyle(pill).transform;
    const from = current && current !== 'none' ? new DOMMatrixReadOnly(current).m42 : y;
    // 终止态先写死：reduced-motion / 浏览器没有 WAAPI 时，这一行就是最终结果
    pill.style.transform = target;

    if (!allowMotion || typeof pill.animate !== 'function' || Math.abs(from - y) < 1) return;
    animRef.current?.cancel();
    // 时长随距离走：隔一行的短跳要利落，跨分组长跳要看得见在滑，上限 320ms
    const duration = Math.min(320, 170 + Math.abs(from - y) * 0.55);
    animRef.current = pill.animate(
      [{ transform: `translate3d(0, ${from}px, 0)` }, { transform: target }],
      { duration, easing: 'cubic-bezier(.22, 1, .36, 1)' },
    );
  }, [allowMotion]);

  useEffect(() => {
    paint();
  }, [activeKey, pendingKey, collapsed, allowMotion, paint]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const menu = nav.querySelector('.ant-menu');
    // 选中项换人（class 变化）与分组展开（高度变化）都要重新量，这两处都不经过 React state
    const onClassChange = menu ? new MutationObserver(() => paint()) : null;
    onClassChange?.observe(menu as Node, { attributes: true, attributeFilter: ['class'], subtree: true });
    const onResize = menu ? new ResizeObserver(() => paint()) : null;
    if (menu && onResize) onResize.observe(menu);
    const onViewport = () => paint();
    nav.addEventListener('scroll', onViewport, { passive: true });
    window.addEventListener('resize', onViewport);
    document.fonts?.ready.then(() => paint()).catch(() => undefined);
    return () => {
      onClassChange?.disconnect();
      onResize?.disconnect();
      nav.removeEventListener('scroll', onViewport);
      window.removeEventListener('resize', onViewport);
    };
  }, [paint]);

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
        {/* 版式保持原样，只把图标换成官网那份 Z 符号（深色底用反白版） */}
        <img
          src={darkMode ? '/brand/symbol-on-dark.png' : '/brand/symbol.png'}
          alt="ZEBRA·AIOPS"
          style={{ height: 26, width: 'auto', flexShrink: 0, display: 'block' }}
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
      <div ref={navRef} className="zb-nav flex-1 overflow-y-auto overflow-x-hidden" style={{ paddingTop: 8 }}>
        <span ref={indicatorRef} className="zb-nav__indicator" aria-hidden="true" />
        <Menu
          inlineCollapsed={collapsed}
          selectedKeys={[pendingKey ?? activeKey]}
          defaultOpenKeys={defaultOpenKeys}
          mode="inline"
          items={buildMenuItems(menus, t)}
          onOpenChange={() => {
            [0, 80, 180, 300, 420].forEach((delay) => window.setTimeout(paint, delay));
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
          fontFamily: 'var(--zb-font-mono)', fontSize: 10, color: 'var(--zb-text-3)',
          letterSpacing: '0.08em', display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span style={{ display: 'inline-block', width: 5, height: 5, borderRadius: '50%', background: 'var(--zb-text-3)', flexShrink: 0 }} />
          v1.0.0
        </div>
      )}
    </div>
  );
}
