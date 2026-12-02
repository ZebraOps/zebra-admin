import { useCallback, useEffect, useRef, useState } from 'react';
import type { MenuNode } from '@/store/route';
import { getFavorites, saveFavorites as saveFavoritesApi } from '@/service/api/rbac/favorite';

/**
 * 收藏夹
 *
 * 数据在后端（user_favorites 表，按用户隔离）；本地只留一份**缓存**用于首屏不闪空态，
 * 且缓存按用户名分开 —— 换账号登录不会先看到别人的收藏，服务端一返回就覆盖。
 *
 * 为什么存 key 而不是整条菜单：标签/图标/路径每次从菜单树解析，菜单改名或改路由时
 * 收藏项自动跟着走，不会变成死链。
 */

const CACHE_PREFIX = 'zb-fav-cache-';

function cacheKey(userId?: string) {
  return `${CACHE_PREFIX}${userId || 'anon'}`;
}

function readCache(userId?: string): string[] {
  // 顺手清掉上一版（纯本地存储时代）的键：zb-fav-<user>，避免旧数据让人误以为还在用本地
  try {
    localStorage.removeItem(`zb-fav-${userId || 'anon'}`);
  } catch {
    /* 无所谓 */
  }
  try {
    const raw = localStorage.getItem(cacheKey(userId));
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeCache(userId: string | undefined, keys: string[]) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(keys));
  } catch {
    /* 无痕模式/配额满：缓存写不进去不影响主流程 */
  }
}

export function useFavorites(userId?: string) {
  // 先用缓存渲染，再让服务端的答案覆盖它
  const [keys, setKeys] = useState<string[]>(() => readCache(userId));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await getFavorites();
      const next = (rows || []).map((r) => r.menu_key);
      setKeys(next);
      setError(null);
      writeCache(userIdRef.current, next);
    } catch (e) {
      setError((e as { message?: string })?.message || '收藏加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // 换账号：先切到本账号的缓存视图，再拉服务端
    setKeys(readCache(userId));
    void reload();
  }, [userId, reload]);

  /** 整表保存：拖动顺序、增删都走这一条；先乐观更新，失败回滚 */
  const save = useCallback(
    async (next: string[]) => {
      const prev = keys;
      setKeys(next);
      writeCache(userIdRef.current, next);
      try {
        await saveFavoritesApi(next);
        setError(null);
      } catch (e) {
        setKeys(prev); // 回滚：不能"显示已存、实际没存"
        writeCache(userIdRef.current, prev);
        setError((e as { message?: string })?.message || '收藏没保存上，已恢复成上一次的顺序');
      }
    },
    [keys],
  );

  return { keys, loading, error, save, reload };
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
