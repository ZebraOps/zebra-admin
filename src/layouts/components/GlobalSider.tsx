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

  // ── 共享高亮滑块（选中态与悬停态共用一个）──────────────────────────
  // 交互：鼠标在菜单上移动时，这块高亮以临界阻尼的方式连续游走到鼠标所在行；
  //       离开侧栏后滑回当前选中项；点击切页时从旧位置滑过去。
  // 性能：逐帧只改 transform；left/width/height 只在「目标行换了」时写一次。
  //       弹簧是自己每帧积分的，目标可以随时改写 —— 天然不会排队、不会积压。
  const navRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const targetRef = useRef<number | null>(null);
  const posRef = useRef({ y: 0, v: 0, ready: false });
  const rafRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  // 鼠标当前停在哪一行；只有它断开（离开侧栏/被卸载）时才回落到选中项
  const hoverRowRef = useRef<HTMLElement | null>(null);

  const startSpring = useCallback(() => {
    if (rafRef.current !== null) return;
    let last = performance.now();
    const step = (now: number) => {
      const pill = indicatorRef.current;
      const target = targetRef.current;
      if (!pill || target === null) {
        rafRef.current = null;
        return;
      }
      // 用固定小步长积分，把「这一帧过了多久」拆成 1/120s 的子步：
      // 这样 60fps、120fps、以及标签页被节流到 2fps 时，弹簧的收敛时间都一样，
      // 不会出现「后台切回来动画在慢放」。总时长仍夹 0.25s，避免长时间不可见后猛冲。
      let remaining = Math.min((now - last) / 1000, 0.25);
      last = now;
      const pos = posRef.current;
      // 临界阻尼：damping ≈ 2·√stiffness。k=260 → 约 0.25s 收敛（98%），
      // 肉眼是「水流一样滑过去」，不会回弹（product register 不做 overshoot）。
      const stiffness = 260;
      const damping = 2 * Math.sqrt(stiffness) * 1.02;
      const h = 1 / 120;
      while (remaining > 0) {
        const dt = Math.min(h, remaining);
        remaining -= dt;
        pos.v += (target - pos.y) * stiffness * dt;
        pos.v -= pos.v * damping * dt;
        pos.y += pos.v * dt;
      }
      if (Math.abs(target - pos.y) < 0.6 && Math.abs(pos.v) < 6) {
        pos.y = target;
        pos.v = 0;
        pill.style.transform = `translate3d(0, ${pos.y.toFixed(2)}px, 0)`;
        rafRef.current = null;
        return;
      }
      pill.style.transform = `translate3d(0, ${pos.y.toFixed(2)}px, 0)`;
      rafRef.current = window.requestAnimationFrame(step);
    };
    rafRef.current = window.requestAnimationFrame(step);
  }, []);

  /** 把滑块的目标指向某一行：几何立即改，纵向位置交给弹簧追 */
  const aimAt = useCallback((row: HTMLElement | null) => {
    const nav = navRef.current;
    const pill = indicatorRef.current;
    if (!nav || !pill || !row || !row.isConnected) return;
    const navBox = nav.getBoundingClientRect();
    const box = row.getBoundingClientRect();
    if (box.height < 4) return; // 藏在收起的分组里，量不到有效高度
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    pill.style.opacity = '1';
    pill.style.left = `${Math.round(box.left - navBox.left)}px`;
    pill.style.width = `${Math.round(box.width)}px`;
    pill.style.height = `${Math.round(box.height)}px`;
    const y = box.top - navBox.top + nav.scrollTop;
    targetRef.current = y;
    if (!posRef.current.ready) {
      // 首次出现直接落位，不要从 0 滑下来
      posRef.current = { y, v: 0, ready: true };
      pill.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      return;
    }
    startSpring();
  }, [startSpring]);

  /** 回到当前选中项；没有选中项就淡出 */
  const paint = useCallback(() => {
    const nav = navRef.current;
    const pill = indicatorRef.current;
    if (!nav || !pill) return;
    const focused = hoverRowRef.current;
    if (focused && focused.isConnected) {
      aimAt(focused);
      return;
    }
    hoverRowRef.current = null;
    const active = nav.querySelector<HTMLElement>('.ant-menu-item-selected');
    // 选中项藏在收起的分组里（antd 用 height:0 隐藏）或压根没有：延迟 140ms 再淡出。
    // 分组展开动画中途会有一两帧量到 0，立刻隐藏就会看见高亮闪一下。
    if (!active || active.getBoundingClientRect().height < 4) {
      if (hideTimerRef.current) return;
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        const again = nav.querySelector<HTMLElement>('.ant-menu-item-selected');
        if (again && again.getBoundingClientRect().height >= 4) return;
        if (hoverRowRef.current) return;
        pill.style.opacity = '0';
      }, 140);
      return;
    }
    aimAt(active);
  }, [aimAt]);

  useEffect(() => {
    paint();
  }, [activeKey, pendingKey, collapsed, paint]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const menu = nav.querySelector('.ant-menu');
    // 选中项换人（class 变化）与分组展开（高度变化）都要重新量，这两处都不经过 React state
    const onClassChange = menu ? new MutationObserver(() => paint()) : null;
    onClassChange?.observe(menu as Node, { attributes: true, attributeFilter: ['class'], subtree: true });
    const onResize = menu ? new ResizeObserver(() => paint()) : null;
    if (menu && onResize) onResize.observe(menu);

    // 指针跟随：只认菜单行，pointermove 本身不做任何动画，只改写目标
    // 同时挂 mousemove：某些合成鼠标事件（自动化、旧浏览器）不会生成 pointermove，
    // 只挂 pointermove 会出现「真的动鼠标才有反应」这种半死状态。同一行重复命中会被下面的
    // hoverRowRef 判重挡掉，不会多做工作。
    const onPointerMove = (event: MouseEvent) => {
      const row = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        '.ant-menu-item, .ant-menu-submenu-title',
      );
      if (!row || !nav.contains(row)) return;
      if (hoverRowRef.current === row) return;
      hoverRowRef.current = row;
      aimAt(row);
    };
    const onPointerLeave = () => {
      hoverRowRef.current = null;
      paint();
    };

    const onViewport = () => paint();
    nav.addEventListener('pointermove', onPointerMove, { passive: true });
    nav.addEventListener('mousemove', onPointerMove, { passive: true });
    nav.addEventListener('pointerleave', onPointerLeave);
    nav.addEventListener('mouseleave', onPointerLeave);
    nav.addEventListener('scroll', onViewport, { passive: true });
    window.addEventListener('resize', onViewport);
    document.fonts?.ready.then(() => paint()).catch(() => undefined);
    return () => {
      onClassChange?.disconnect();
      onResize?.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      nav.removeEventListener('pointermove', onPointerMove);
      nav.removeEventListener('mousemove', onPointerMove);
      nav.removeEventListener('pointerleave', onPointerLeave);
      nav.removeEventListener('mouseleave', onPointerLeave);
      nav.removeEventListener('scroll', onViewport);
      window.removeEventListener('resize', onViewport);
    };
  }, [aimAt, paint]);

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
