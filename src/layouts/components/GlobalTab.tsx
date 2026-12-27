import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Tooltip, Dropdown, type MenuProps } from 'antd';
import {
  ReloadOutlined,
  CloseOutlined,
  RobotOutlined,
  AuditOutlined,
  LeftOutlined,
  RightOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import { Icon } from '@iconify/react';
import { useTabStore } from '@/store/tab';
import { useAppStore } from '@/store/app';
import { useXiaomaStore } from '@/store/xiaoma';
import { useApprovalCountsStore } from '@/store/approvals';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouteStore, type MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';

/** Find icon for a path by scanning the menu tree */
function findIcon(nodes: MenuNode[], path: string): string | undefined {
  for (const node of nodes) {
    if (node.path === path && !node.children?.length) return node.icon;
    if (node.children) {
      const found = findIcon(node.children, path);
      if (found) return found;
    }
  }
  return undefined;
}

export default function GlobalTab() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    tabs,
    activeTabId,
    addTab,
    removeTab,
    setActiveTabId,
    clearTabs,
    clearLeftTabs,
    clearRightTabs,
    ensureHomeTab,
  } = useTabStore();
  const reloadPage = useAppStore((s) => s.reloadPage);
  const { menus: dynamicMenus } = useRouteStore();
  const xiaomaOpen = useXiaomaStore((s) => s.open);
  const { totalPending, agentPending, jobPending, deployPending, refreshCounts } = useApprovalCountsStore();

  useEffect(() => {
    void refreshCounts();
    const timer = window.setInterval(() => void refreshCounts(), 30_000);
    return () => window.clearInterval(timer);
  }, [refreshCounts]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const menus = dynamicMenus.length > 0 ? dynamicMenus : staticMenus;

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    ensureHomeTab(t('route.home', { defaultValue: '首页' }));
  }, [ensureHomeTab, i18n.language, t]);

  // Add tab on route change
  useEffect(() => {
    const path = location.pathname;
    if (['/login', '/403', '/404', '/500'].includes(path)) return;

    const DYNAMIC: Array<{ re: RegExp; key: string; fallback: string; iconPath: string }> = [
      { re: /^\/infra\/k8s\/\d+$/, key: 'infra_k8s_detail', fallback: '集群详情', iconPath: '/infra/k8s' },
      { re: /^\/publish\/projects\/\d+$/, key: 'publish_project_detail', fallback: '项目详情', iconPath: '/publish/projects' },
      { re: /^\/infra\/linux\/\d+$/, key: 'infra_linux_detail', fallback: '主机详情', iconPath: '/infra/linux' },
    ];
    const hit = DYNAMIC.find((d) => d.re.test(path));
    const routeKey = hit ? hit.key : path.replace(/^\//, '').replace(/[/-]/g, '_');
    const icon = findIcon(menus, hit ? hit.iconPath : path);

    addTab({
      id: path,
      label: t(`route.${routeKey}`, { defaultValue: hit ? hit.fallback : routeKey }),
      routeKey,
      fullPath: path,
      icon,
      fixed: path === '/home',
    });
    setActiveTabId(path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // Auto-scroll active tab into view & refresh overflow indicators
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeNode = el.querySelector<HTMLElement>('[data-active-tab="true"]');
    activeNode?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    const t0 = window.setTimeout(updateScrollState, 120);
    updateScrollState();
    return () => window.clearTimeout(t0);
  }, [activeTabId, tabs.length, updateScrollState]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState]);

  const scrollByOffset = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleTabClick = (id: string, fullPath: string) => {
    setActiveTabId(id);
    navigate(fullPath);
  };

  const handleTabClose = (e: React.MouseEvent, tabId: string) => {
    e.stopPropagation();
    const idx = tabs.findIndex((t) => t.id === tabId);
    removeTab(tabId);

    if (tabId === activeTabId) {
      const next = tabs[idx + 1] ?? tabs[idx - 1];
      if (next) navigate(next.fullPath);
    }
  };

  const buildContextMenu = (tabId: string): MenuProps['items'] => {
    const tab = tabs.find((t) => t.id === tabId);
    const idx = tabs.findIndex((t) => t.id === tabId);
    return [
      {
        key: 'close',
        label: t('dropdown.closeCurrent'),
        disabled: tab?.fixed,
        onClick: () => {
          if (tab?.fixed) return;
          removeTab(tabId);
          if (tabId === activeTabId) {
            const next = tabs[idx + 1] ?? tabs[idx - 1];
            if (next) navigate(next.fullPath);
          }
        },
      },
      {
        key: 'closeOther',
        label: t('dropdown.closeOther'),
        onClick: () => {
          clearTabs([tabId]);
          if (activeTabId !== tabId && tab) navigate(tab.fullPath);
        },
      },
      { key: 'closeLeft', label: t('dropdown.closeLeft'), disabled: idx <= 1, onClick: () => clearLeftTabs(tabId) },
      { key: 'closeRight', label: t('dropdown.closeRight'), disabled: idx === tabs.length - 1, onClick: () => clearRightTabs(tabId) },
      {
        key: 'closeAll',
        label: t('dropdown.closeAll'),
        onClick: () => {
          clearTabs([]);
          navigate('/home');
        },
      },
    ];
  };

  if (tabs.length === 0) return null;

  const btnStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 26,
    height: 26,
    borderRadius: 4,
    cursor: 'pointer',
    flexShrink: 0,
    border: 'none',
    background: 'transparent',
    color: 'var(--zb-text-2)',
    transition: 'background var(--zb-t), color var(--zb-t)',
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        height: 34,
        padding: '0 8px',
        background: 'var(--zb-sider-bg)',
        borderBottom: '1px solid var(--zb-border)',
        gap: 4,
      }}
    >
      {hasOverflow && (
        <button
          type="button"
          aria-label="向左滚动标签"
          disabled={!canScrollLeft}
          onClick={() => scrollByOffset(-180)}
          style={{
            ...btnStyle,
            width: 22,
            height: 24,
            opacity: canScrollLeft ? 1 : 0.3,
            cursor: canScrollLeft ? 'pointer' : 'default',
          }}
        >
          <LeftOutlined style={{ fontSize: 10 }} />
        </button>
      )}

      {/* Scrollable tab list */}
      <div
        ref={scrollRef}
        onScroll={updateScrollState}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          flex: 1,
          minWidth: 0,
          overflowX: 'auto',
          overflowY: 'hidden',
          scrollbarWidth: 'none',
        }}
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const displayLabel = tab.routeKey
            ? t(`route.${tab.routeKey}`, { defaultValue: tab.label })
            : tab.label;
          return (
            <Dropdown
              key={tab.id}
              menu={{ items: buildContextMenu(tab.id) }}
              trigger={['contextMenu']}
            >
              <div
                data-active-tab={isActive ? 'true' : undefined}
                onClick={() => handleTabClick(tab.id, tab.fullPath)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '0 9px',
                  height: 24,
                  cursor: 'pointer',
                  userSelect: 'none',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  borderRadius: 'var(--zb-r-sm)',
                  fontSize: 12,
                  fontWeight: isActive ? 500 : 400,
                  color: isActive ? 'var(--zb-accent)' : 'var(--zb-text-3)',
                  background: isActive ? 'var(--zb-sider-item-active)' : 'transparent',
                  outline: isActive ? '1px solid color-mix(in srgb, var(--zb-accent) 22%, transparent)' : '1px solid transparent',
                  transition: 'background var(--zb-t), color var(--zb-t)',
                }}
                onMouseEnter={(e) => {
                  if (!isActive) {
                    (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-1)';
                    (e.currentTarget as HTMLElement).style.background = 'var(--zb-surface2)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!isActive) {
                    (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-3)';
                    (e.currentTarget as HTMLElement).style.background = 'transparent';
                  }
                }}
              >
                {tab.icon && (
                  <Icon icon={tab.icon} width={12} height={12} style={{ flexShrink: 0, opacity: isActive ? 1 : 0.65 }} />
                )}
                {!tab.icon && isActive && (
                  <span style={{ width: 4, height: 4, borderRadius: '50%', background: 'var(--zb-accent)', flexShrink: 0 }} />
                )}
                <span>{displayLabel}</span>
                {!tab.fixed && (
                  <span
                    role="button"
                    aria-label={`关闭 ${displayLabel}`}
                    onClick={(e) => handleTabClose(e, tab.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: 14,
                      height: 14,
                      borderRadius: 3,
                      fontSize: 12,
                      flexShrink: 0,
                      color: isActive ? 'var(--zb-accent)' : 'var(--zb-text-3)',
                      transition: 'background var(--zb-t)',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--zb-border)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <CloseOutlined style={{ fontSize: 8 }} />
                  </span>
                )}
              </div>
            </Dropdown>
          );
        })}
      </div>

      {hasOverflow && (
        <button
          type="button"
          aria-label="向右滚动标签"
          disabled={!canScrollRight}
          onClick={() => scrollByOffset(180)}
          style={{
            ...btnStyle,
            width: 22,
            height: 24,
            opacity: canScrollRight ? 1 : 0.3,
            cursor: canScrollRight ? 'pointer' : 'default',
          }}
        >
          <RightOutlined style={{ fontSize: 10 }} />
        </button>
      )}

      {/* Right action buttons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          borderLeft: '1px solid var(--zb-border)',
          paddingLeft: 6,
          marginLeft: 2,
          flexShrink: 0,
        }}
      >
        <Tooltip title={t('icon.reload')}>
          <button
            type="button"
            aria-label={t('icon.reload')}
            style={btnStyle}
            onClick={reloadPage}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.background = 'var(--zb-sider-item-hover)';
              (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-1)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.background = 'transparent';
              (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-2)';
            }}
          >
            <ReloadOutlined style={{ fontSize: 12 }} />
          </button>
        </Tooltip>

        <Dropdown menu={{ items: buildContextMenu(activeTabId || '/home') }} trigger={['click']} placement="bottomRight">
          <Tooltip title={i18n.language === 'en-US' ? 'Tab options' : '标签页管理'}>
            <button
              type="button"
              aria-label="标签页管理"
              style={btnStyle}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background = 'var(--zb-sider-item-hover)';
                (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-1)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = 'transparent';
                (e.currentTarget as HTMLElement).style.color = 'var(--zb-text-2)';
              }}
            >
              <MoreOutlined style={{ fontSize: 13 }} />
            </button>
          </Tooltip>
        </Dropdown>

        <Tooltip
          title={
            totalPending > 0
              ? `待办审批 ${totalPending} 条（AI 写操作 ${agentPending} · 编排预案 ${jobPending} · 生产发布 ${deployPending}）`
              : '统一审批中心（当前无待办）'
          }
        >
          <button
            type="button"
            id="global-approvals-entry"
            aria-label="统一审批中心"
            style={{
              ...btnStyle,
              width: totalPending > 0 ? 'auto' : 26,
              paddingInline: totalPending > 0 ? 7 : 0,
              gap: 4,
              color: totalPending > 0 ? 'var(--zo-warning)' : 'var(--zb-text-2)',
              background:
                totalPending > 0
                  ? 'color-mix(in srgb, var(--zo-warning) 10%, var(--zo-surface))'
                  : 'transparent',
              border:
                totalPending > 0
                  ? '1px solid color-mix(in srgb, var(--zo-warning) 30%, var(--zo-border))'
                  : '1px solid transparent'
            }}
            onClick={() => navigate('/agent/approvals')}
          >
            <AuditOutlined style={{ fontSize: 12 }} />
            {totalPending > 0 ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  lineHeight: 1,
                  fontFamily: 'var(--zb-font-mono)'
                }}
              >
                {totalPending}
              </span>
            ) : null}
          </button>
        </Tooltip>

        <Tooltip title="召唤小马（Ctrl+Shift+Z）">
          <button
            type="button"
            id="xiaoma-entry"
            aria-label="召唤小马智能助手"
            className={`zb-xiaoma-entry${xiaomaOpen ? ' is-open' : ''}`}
            style={{ ...btnStyle, width: 28, height: 26, color: 'var(--zb-xiaoma)' }}
            onClick={() => useXiaomaStore.getState().setOpen(true)}
          >
            <span className="zb-xiaoma-pulse" aria-hidden />
            <span className="zb-xiaoma-glyph">
              <RobotOutlined style={{ fontSize: 13 }} />
            </span>
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
