import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Drawer, Empty, Space, Spin, Tabs, Transfer, message } from 'antd';
import * as userApi from '@/service/api/rbac/user';
import * as menuApi from '@/service/api/rbac/menu';
import * as functionApi from '@/service/api/rbac/function';
import * as componentApi from '@/service/api/rbac/component';
import { fetchRepos, type Repo } from '@/service/api/publish/repos';
import type { MenuItem } from '@/service/api/rbac/menu';
import type { FunctionItem } from '@/service/api/rbac/function';
import type { Component } from '@/service/api/rbac/component';
import type { GrantType, UserGrants } from '@/service/api/rbac/user';

/**
 * 用户级单独授权。
 *
 * 存在的理由：角色粒度往往比这个用户实际需要的宽——一个「基础设施只读」角色带进来
 * 十几个项目，而他只该多看一个项目、或多调一个只读接口。为此拆一个新角色太重，
 * 所以在用户上叠加一条授权。
 *
 * 语义固定为**并集**（只加不减）：用户最终权限 = 角色权限 ∪ 用户级授权。
 * 不支持「禁止」——两层互相抵消会让每个 403 都要排查两遍。
 */
interface Props {
  open: boolean;
  user: { user_id: number; username: string } | null;
  onClose: () => void;
}

interface Item {
  key: string;
  title: string;
  /** 菜单表里有「分组节点」：自己没有 path、库里也没有子节点指向它，选了也不会有页面出现 */
  disabled?: boolean;
}

const EMPTY: UserGrants = { repo: [], function: [], menu: [], component: [] };

function flattenMenus(list: MenuItem[], depth = 0, out: Item[] = []): Item[] {
  list.forEach((m) => {
    const hasPath = Boolean(m.path);
    out.push({
      key: String(m.menu_id),
      title: hasPath
        ? `${'　'.repeat(depth)}${m.menu_name}  ${m.path}`
        : `${'　'.repeat(depth)}${m.menu_name}（分组节点，无页面）`,
      // 分组节点没有 path，后端算不出任何路由，勾了只会让人以为没生效
      disabled: !hasPath,
    });
    const children = (m as MenuItem & { children?: MenuItem[] }).children;
    if (children?.length) flattenMenus(children, depth + 1, out);
  });
  return out;
}

export default function UserGrantDrawer({ open, user, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<GrantType>('repo');
  const [grants, setGrants] = useState<UserGrants>(EMPTY);
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [repos, setRepos] = useState<Item[]>([]);
  const [funcs, setFuncs] = useState<Item[]>([]);
  const [menus, setMenus] = useState<Item[]>([]);
  const [comps, setComps] = useState<Item[]>([]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [g, repoRes, funcRes, menuRes, compRes] = await Promise.all([
        userApi.fetchUserGrants(user.user_id),
        fetchRepos({ size: 500 }),
        functionApi.fetchFunctions({ size: 1000 }),
        menuApi.fetchMenuTree(),
        componentApi.fetchComponents({ size: 500 }),
      ]);
      setGrants({ ...EMPTY, ...(g ?? {}) });
      setDirty({});
      const repoList = ((repoRes as any)?.records ?? []) as Repo[];
      setRepos(repoList.map((r) => ({ key: String(r.id), title: `${r.c_name}（${r.e_name}）` })));
      const funcList = ((funcRes as any)?.records ?? []) as FunctionItem[];
      setFuncs(funcList.map((f) => ({
        key: String(f.func_id),
        title: `${f.method_type || ''} ${f.uri || ''}  ${f.func_name || ''}`.trim(),
      })));
      setMenus(flattenMenus((menuRes as unknown as MenuItem[]) ?? []));
      const compList = ((compRes as any)?.records ?? []) as Component[];
      setComps(compList.map((c) => ({ key: String(c.component_id), title: `${c.comp_desc || c.component_name}（${c.component_name}）` })));
    } catch {
      message.error('加载授权数据失败');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const dataSource = useMemo(() => {
    if (tab === 'repo') return repos;
    if (tab === 'function') return funcs;
    if (tab === 'menu') return menus;
    return comps;
  }, [tab, repos, funcs, menus, comps]);

  const change = (type: GrantType, keys: string[]) => {
    setGrants((prev) => ({ ...prev, [type]: keys.map(Number) }));
    setDirty((prev) => ({ ...prev, [type]: true }));
  };

  const save = async () => {
    if (!user) return;
    const types = (Object.keys(dirty) as GrantType[]).filter((t) => dirty[t]);
    if (!types.length) {
      message.info('没有改动');
      return;
    }
    setSaving(true);
    try {
      // 逐类整体覆盖：只提交改动过的类型，未动的 tab 保持原样
      for (const t of types) {
        await userApi.setUserGrants(user.user_id, t, grants[t]);
      }
      message.success('已保存用户单独授权');
      setDirty({});
      await load();
    } catch {
      message.error('保存失败');
    } finally {
      setSaving(false);
    }
  };

  const tabHint: Record<GrantType, string> = {
    repo: '追加可见的项目。角色已带的项目仍然有效，这里是并集。',
    function: '追加可调用的接口（method + uri）。用于「角色太大、只多这一个接口」的场景。',
    menu: '追加可见菜单（按页面）。带「分组节点，无页面」字样的条目不可选——它本身不是页面，选它不会有任何效果。',
    component: '追加按钮/组件权限。无权限的按钮是不渲染，不是置灰。',
  };

  return (
    <Drawer
      title={user ? `单独授权 —— ${user.username}` : '单独授权'}
      width={960}
      open={open}
      onClose={onClose}
      destroyOnClose
      extra={
        <Space>
          <Button onClick={onClose}>取消</Button>
          <Button type="primary" loading={saving} onClick={save}>保存</Button>
        </Space>
      }
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 12 }}
        message="这是在角色之外的追加授权（只加不减）"
        description="用户最终权限 = 所有角色的权限 ∪ 这里的授权。要收回权限请改角色或删掉这里的条目，没有「拒绝」语义。"
      />
      <Spin spinning={loading}>
        <Tabs
          activeKey={tab}
          onChange={(k) => setTab(k as GrantType)}
          items={([
            ['repo', '项目'],
            ['function', '功能点'],
            ['menu', '菜单'],
            ['component', '组件/按钮'],
          ] as [GrantType, string][]).map(([key, label]) => ({
            key,
            label: `${label}${grants[key]?.length ? `（${grants[key].length}）` : ''}`,
            children: dataSource.length === 0 && !loading ? (
              <Empty description="没有可选项" />
            ) : (
              <>
                <div style={{ fontSize: 12, color: 'var(--zb-text-3)', marginBottom: 8 }}>{tabHint[key]}</div>
                <Transfer
                  dataSource={dataSource}
                  targetKeys={(grants[key] ?? []).map(String)}
                  onChange={(keys) => change(key, keys as string[])}
                  render={(item) => item.title || ''}
                  titles={['可选', '已追加']}
                  listStyle={{ width: 400, height: 420 }}
                  showSearch
                />
              </>
            ),
          }))}
        />
      </Spin>
    </Drawer>
  );
}
