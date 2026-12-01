import type { MenuNode } from '@/store/route';

/**
 * 收藏夹的本地存储
 *
 * 为什么放本地而不是后端：这是"每个人自己的快捷方式"，不属于平台配置；
 * 存 key 而不是整条菜单，标签/图标/路径每次从菜单树解析 —— 菜单改名或改路由时
 * 收藏项自动跟着变，不会变成死链。
 *
 * 按用户隔离（zb-fav-<userId>）：同一台机器换账号登录，各自看到自己的收藏。
 */
const KEY_PREFIX = 'zb-fav-';

export interface FavoriteItem {
  /** 菜单 key，唯一标识一项 */
  key: string;
}

function storageKey(userId?: string) {
  return `${KEY_PREFIX}${userId || 'anon'}`;
}

export function loadFavorites(userId?: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveFavorites(userId: string | undefined, keys: string[]) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(keys));
  } catch {
    // 存储写不进去（无痕/配额满）不该让页面崩：收藏退化成当次会话有效
  }
}

/** 把菜单树摊平成叶子项（只有叶子有 path，能跳转） */
export function flattenLeaves(menus: MenuNode[]): Array<{ key: string; path: string; label: string; icon?: string }> {
  const out: Array<{ key: string; path: string; label: string; icon?: string }> = [];
  const walk = (nodes: MenuNode[]) => {
    for (const n of nodes) {
      if (n.children?.length) walk(n.children);
      else if (n.path) out.push({ key: n.key, path: n.path, label: n.label, icon: n.icon });
    }
  };
  walk(menus);
  return out;
}
