import { Breadcrumb } from 'antd';
import { Link, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HomeOutlined } from '@ant-design/icons';
import { useRouteStore, type MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';

/** Recursively find the chain of MenuNodes matching the given path */
function findChain(nodes: MenuNode[], path: string): MenuNode[] | null {
  for (const node of nodes) {
    if (node.path === path && !node.children?.length) return [node];
    if (node.children) {
      const sub = findChain(node.children, path);
      if (sub) return [node, ...sub];
    }
  }
  return null;
}

/** Find first navigable leaf path inside a directory MenuNode */
function firstLeafPath(node: MenuNode): string | undefined {
  if (!node.children?.length) return node.path;
  for (const child of node.children) {
    const p = firstLeafPath(child);
    if (p) return p;
  }
  return undefined;
}

const DYNAMIC_TRAILS: Array<{ re: RegExp; parentPath: string; labelKey: string; fallback: string }> = [
  { re: /^\/infra\/k8s\/([^/]+)$/, parentPath: '/infra/k8s', labelKey: 'route.infra_k8s_detail', fallback: '集群详情' },
  { re: /^\/infra\/linux\/([^/]+)$/, parentPath: '/infra/linux', labelKey: 'route.infra_linux_detail', fallback: '主机详情' },
  { re: /^\/publish\/projects\/([^/]+)$/, parentPath: '/publish/projects', labelKey: 'route.publish_project_detail', fallback: '项目详情' },
];

export default function GlobalBreadcrumb() {
  const { t } = useTranslation();
  const location = useLocation();
  const { menus: dynamicMenus } = useRouteStore();

  const menus = dynamicMenus.length > 0 ? dynamicMenus : staticMenus;

  if (location.pathname === '/home') return null;

  const dynHit = DYNAMIC_TRAILS.find((d) => d.re.test(location.pathname));
  const baseChain = findChain(menus, dynHit ? dynHit.parentPath : location.pathname);

  const chain: MenuNode[] = baseChain
    ? dynHit
      ? [...baseChain, { key: dynHit.labelKey, label: dynHit.labelKey }]
      : baseChain
    : [];

  const items = [
    {
      key: 'home',
      title: <Link to="/home" aria-label={t('route.home', { defaultValue: '首页' })}><HomeOutlined /></Link>,
    },
    ...chain.map((node, idx, arr) => {
      const isLast = idx === arr.length - 1;
      const label = t(node.label, { defaultValue: dynHit && isLast ? dynHit.fallback : node.label });
      const targetPath = !isLast ? (node.children?.length ? firstLeafPath(node) : node.path) : undefined;
      return {
        key: node.key,
        title: targetPath ? <Link to={targetPath}>{label}</Link> : label,
      };
    }),
  ];

  return (
    <Breadcrumb
      items={items}
      style={{ marginBottom: 12, fontSize: 12 }}
    />
  );
}
