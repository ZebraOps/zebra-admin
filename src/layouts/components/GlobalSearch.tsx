import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Modal, Empty } from 'antd';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { useRouteStore, type MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';
import { useThemeStore } from '@/store/theme';
import { useAppStore } from '@/store/app';
import { useAuthStore } from '@/store/auth';
import { useXiaomaStore } from '@/store/xiaoma';
import { readRecent } from '@/utils/recent';

/**
 * 命令面板（⌘K / Ctrl K）
 *
 * 原来只是一个"搜菜单"的弹窗。运维值班时真正高频的动作不止跳页面：
 * 看未确认、看待审批、切主题、折叠侧栏、复制当前地址。这些都塞进了一个面板，
 * 用同一套键盘操作（↑↓ 选、Enter 执行、Esc 退出）。
 *
 * 边界：**只放不可逆操作之外的东西**。静默告警、执行编排这类会在别处发生，
 * 面板里只做"跳过去"，不在这里一键执行 —— 一个 3 秒能敲出来的面板不该成为危险入口。
 */

interface Cmd {
  id: string;
  label: string;
  /** 页面显示路径；动作显示类别标签 */
  hint?: string;
  tag?: '导航' | '外观' | '布局' | '工具';
  icon: string;
  group: 'recent' | 'page' | 'action';
  /** 需要访问的页面路径：用户菜单树里没有这个页面就不展示这条动作 */
  needs?: string;
  run: () => void;
}

function flattenMenus(nodes: MenuNode[], t: (k: string) => string, out: Array<{ key: string; label: string; path: string; icon?: string }> = []) {
  for (const node of nodes) {
    // 只把真正的叶子页面收进命令面板，目录分组（含占位 path）不进搜索列表
    if (node.path && !node.children?.length) {
      out.push({ key: node.key, label: t(node.label), path: node.path, icon: node.icon });
    }
    if (node.children) flattenMenus(node.children, t, out);
  }
  return out;
}

/** 子序列匹配：输入 "ggzx" 也能命中 "告警中心"（按 label 拼音首字母做不了，退化成路径/标签包含） */
function match(text: string, kw: string) {
  return text.toLowerCase().includes(kw);
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function GlobalSearch({ open, onClose }: Props) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const { menus: dynamicMenus } = useRouteStore();
  const toggleThemeScheme = useThemeStore((s) => s.toggleThemeScheme);
  const darkMode = useThemeStore((s) => s.darkMode);
  const setSiderCollapsed = useAppStore((s) => s.setSiderCollapsed);
  const siderCollapsed = useAppStore((s) => s.siderCollapsed);

  const [keyword, setKeyword] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 与 GlobalSider 完全一致：超管兜底静态树，普通用户只认后端下发的菜单。
  // 之前这里写的是「动态树为空就退回静态树」—— 一个没有任何角色的用户会在命令面板里
  // 看到全部页面，点进去却 403。权限展示不能靠"有没有数据"来决定。
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;
  const dynamicHasTree = dynamicMenus.some((m) => (m.children?.length ?? 0) > 0);
  const menus = menusAll || dynamicHasTree ? (menusAll ? staticMenus : dynamicMenus) : dynamicMenus;
  const allPages = useMemo(() => flattenMenus(menus, t), [menus, t]);

  const go = useCallback(
    (path: string) => {
      navigate(path);
      onClose();
      setKeyword('');
    },
    [navigate, onClose],
  );

  // 动作里的"导航"是硬编码的，但**是否展示**要看用户菜单里有没有那个页面 ——
  // 没有 /jobs 权限的人不该在命令面板里看到一个点进去就 403 的动作。
  const canSee = useCallback((path: string) => allPages.some((x) => x.path === path), [allPages]);

  const actions: Cmd[] = useMemo(
    () =>
      ([
      {
        id: 'a-xiaoma',
        label: '召唤小马',
        hint: 'Ctrl Shift Z',
        tag: '工具',
        icon: 'mdi:robot-outline',
        group: 'action',
        run: () => {
          useXiaomaStore.getState().setOpen(true);
          onClose();
        },
      },
      {
        id: 'a-unacked',
        label: '看未确认告警',
        needs: '/alerts',
        tag: '导航',
        icon: 'mdi:bell-alert-outline',
        group: 'action',
        run: () => go('/alerts'),
      },
      {
        id: 'a-approvals',
        label: '看待审批动作',
        needs: '/agent/approvals',
        tag: '导航',
        icon: 'mdi:clipboard-check-outline',
        group: 'action',
        run: () => go('/agent/approvals'),
      },
      {
        id: 'a-jobs',
        label: '看任务调度',
        needs: '/jobs',
        tag: '导航',
        icon: 'mdi:clock-time-eight-outline',
        group: 'action',
        run: () => go('/jobs'),
      },
      {
        id: 'a-favorites',
        label: '打开收藏夹',
        needs: '/favorites',
        tag: '导航',
        icon: 'mdi:star-outline',
        group: 'action',
        run: () => go('/favorites'),
      },
      {
        id: 'a-theme',
        label: darkMode ? '切到浅色' : '切到深色',
        tag: '外观',
        icon: darkMode ? 'mdi:white-balance-sunny' : 'mdi:weather-night',
        group: 'action',
        run: () => {
          toggleThemeScheme();
          onClose();
        },
      },
      {
        id: 'a-sider',
        label: siderCollapsed ? '展开侧边栏' : '折叠侧边栏',
        tag: '布局',
        icon: 'mdi:dock-left',
        group: 'action',
        run: () => {
          setSiderCollapsed(!siderCollapsed);
          onClose();
        },
      },
      {
        id: 'a-fullscreen',
        label: document.fullscreenElement ? '退出全屏' : '进入全屏',
        tag: '工具',
        icon: 'mdi:fullscreen',
        group: 'action',
        run: () => {
          if (document.fullscreenElement) void document.exitFullscreen();
          else void document.documentElement.requestFullscreen?.();
          onClose();
        },
      },
      {
        id: 'a-copy',
        label: '复制当前地址',
        tag: '工具',
        icon: 'mdi:link-variant',
        group: 'action',
        run: () => {
          void navigator.clipboard?.writeText(location.href);
          message.success('已复制当前页面地址');
          onClose();
        },
      },
      ] as Cmd[]).filter((a) => !a.needs || canSee(a.needs)),
    [darkMode, siderCollapsed, toggleThemeScheme, setSiderCollapsed, go, onClose, canSee, message],
  );

  const recents: Cmd[] = useMemo(() => {
    const out: Cmd[] = [];
    for (const p of readRecent()) {
      const hit = allPages.find((x) => x.path === p);
      if (!hit) continue;
      out.push({
        id: `r-${hit.path}`,
        label: hit.label,
        hint: hit.path,
        icon: hit.icon || 'mdi:history',
        group: 'recent',
        run: () => go(hit.path),
      });
      if (out.length >= 4) break;
    }
    return out;
  }, [allPages, go, open]);

  const items: Cmd[] = useMemo(() => {
    const pages: Cmd[] = allPages.map((p) => ({
      id: `p-${p.path}`,
      label: p.label,
      hint: p.path,
      icon: p.icon || 'mdi:chevron-right',
      group: 'page' as const,
      run: () => go(p.path),
    }));
    const kw = keyword.trim().toLowerCase();
    if (!kw) return [...recents, ...actions, ...pages];
    const hitPages = pages.filter((p) => match(p.label, kw) || match(p.hint || '', kw));
    const hitActions = actions.filter((a) => match(a.label, kw) || match(a.tag || '', kw));
    return [...hitActions, ...hitPages];
  }, [allPages, actions, recents, keyword, go]);

  // 打开时重置光标与输入焦点
  useEffect(() => {
    if (!open) return;
    setKeyword('');
    setActive(0);
    const t0 = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t0);
  }, [open]);

  useEffect(() => setActive(0), [keyword]);

  // 保证选中项在可视区内
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const runAt = (i: number) => {
    const cmd = items[i];
    if (!cmd) return;
    cmd.run();
    setKeyword('');
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => (items.length ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runAt(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      setKeyword('');
    }
  };

  const groupLabel: Record<Cmd['group'], string> = { recent: '最近', action: '动作', page: '页面' };
  let lastGroup: Cmd['group'] | null = null;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title={null}
      closeIcon={null}
      width={560}
      destroyOnHidden
      styles={{ body: { padding: 0 } }}
    >
      <div className="zb-cmdk">
        <div className="zb-cmdk__field">
          <Icon icon="mdi:magnify" width={18} className="zb-cmdk__icon" />
          <input
            ref={inputRef}
            className="zb-cmdk__input"
            placeholder="搜索页面，或执行一个动作…"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label="命令面板"
            aria-activedescendant={items[active] ? `zb-cmdk-${items[active].id}` : undefined}
          />
          <kbd className="zb-cmdk__kbd">Esc</kbd>
        </div>

        <div className="zb-cmdk__list" ref={listRef} role="listbox" key={keyword}>
          {items.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配的页面或动作" style={{ padding: '28px 0' }} />
          ) : (
            items.map((it, i) => {
              const header = it.group !== lastGroup ? groupLabel[it.group] : null;
              lastGroup = it.group;
              return (
                <div key={it.id}>
                  {header ? <div className="zb-cmdk__group">{header}</div> : null}
                  <div
                    id={`zb-cmdk-${it.id}`}
                    data-idx={i}
                    role="option"
                    aria-selected={i === active}
                    className={`zb-cmdk__item${i === active ? ' is-active' : ''}`}
                    onMouseMove={() => setActive(i)}
                    onClick={() => runAt(i)}
                  >
                    <Icon icon={it.icon} width={16} className="zb-cmdk__item-icon" />
                    <span className="zb-cmdk__item-label">{it.label}</span>
                    {it.tag ? <span className="zb-cmdk__item-tag">{it.tag}</span> : null}
                    {it.hint ? <span className="zb-cmdk__item-hint">{it.hint}</span> : null}
                    {i === active ? <kbd className="zb-cmdk__kbd">↵</kbd> : null}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="zb-cmdk__foot">
          <span><kbd className="zb-cmdk__kbd">↑</kbd><kbd className="zb-cmdk__kbd">↓</kbd> 选择</span>
          <span><kbd className="zb-cmdk__kbd">↵</kbd> 执行</span>
          <span><kbd className="zb-cmdk__kbd">Esc</kbd> 关闭</span>
        </div>
      </div>
    </Modal>
  );
}
