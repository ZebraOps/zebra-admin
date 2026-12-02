import { http } from '@/service/request';

/**
 * 我的收藏（RBAC 服务，路径经网关 /rbac 转发）
 *
 * 三个原则：
 *   1) 用户身份由后端从 token 取，前端不传 user_id —— 传了就等于给了「改别人收藏」的口子。
 *   2) 排序整体提交（PUT），不做「上移一位」这种增量接口：拖拽是原子的，
 *      增量接口在快速连拖时会把顺序写乱。
 *   3) 失败要让调用方知道，不要静默吞掉：收藏没存上但界面显示已存，是最坏的体验。
 */
export interface FavoriteRow {
  menu_key: string;
  sort_order: number;
}

export const getFavorites = () => http.get<FavoriteRow[]>('/rbac/favorites');

/** 整表替换：keys 的顺序即显示顺序 */
export const saveFavorites = (keys: string[]) => http.put<{ count: number; keys: string[] }>('/rbac/favorites', { keys });

export const addFavorite = (menuKey: string) => http.post<{ count: number; added: boolean }>(`/rbac/favorites/${encodeURIComponent(menuKey)}`);

export const removeFavorite = (menuKey: string) => http.delete<{ count: number }>(`/rbac/favorites/${encodeURIComponent(menuKey)}`);
