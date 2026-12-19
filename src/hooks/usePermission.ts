import { useAuthStore } from '@/store/auth';

/** 把路由模板里的 {id} / {batchID} 归一成 *，两侧都归一后才能对齐 */
const normUri = (uri: string) => uri.replace(/\{[^}]+\}/g, '*');

/**
 * usePermission hook
 *  - hasComp：组件级权限（按钮/区块，来自 rbac components）
 *  - canDo：接口级权限（与方法+路径对齐，来自 rbac functions）
 *
 * 为什么要有 canDo：只读角色不该看到「发布 / 重新发布 / 回滚 / 取消」这些按钮。
 * 后端已经会 403，但让人点了才弹「无权限」是坏体验；按同一份功能点把人挡在按钮前面。
 * 调用方传路由模板（/cicd/api/deploys/{id}/rollback），不要传拼好的真实 id。
 */
export function usePermission() {
  const perms = useAuthStore(s => s.userInfo?.permissions);

  const hasComp = (name: string): boolean => {
    if (!perms) return false;
    if (perms.all) return true;
    return perms.components?.[name] === true;
  };

  const canDo = (method: string, uri: string): boolean => {
    if (!perms) return false;
    if (perms.all) return true;
    const want = normUri(uri);
    const m = method.toUpperCase();
    return (perms.functions ?? []).some(f => {
      const fm = (f.method ?? '').toUpperCase();
      if (fm !== '*' && fm !== '' && fm !== m) return false;
      const pattern = normUri(f.uri ?? '');
      if (pattern === want) return true;
      if (pattern.endsWith('*') && !pattern.endsWith('/*')) {
        return want.startsWith(pattern.slice(0, -1));
      }
      return false;
    });
  };

  return { hasComp, canDo };
}
