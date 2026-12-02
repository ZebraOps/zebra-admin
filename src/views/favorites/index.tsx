import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Checkbox, Empty, Input, Modal, Skeleton, Space, Tooltip, Typography, message } from 'antd';
import { HolderOutlined, PlusOutlined, StarFilled, StarOutlined, DeleteOutlined, ArrowRightOutlined, SearchOutlined } from '@ant-design/icons';
import { Icon } from '@iconify/react';
import { useRouteStore } from '@/store/route';
import type { MenuNode } from '@/store/route';
import { staticMenus } from '@/router/menus';
import { useAuthStore } from '@/store/auth';
import { useFavorites, flattenLeaves } from '@/store/favorites';

/**
 * 收藏夹
 *
 * 定位：每个人自己的快捷入口。菜单是"平台有什么"，收藏夹是"我每天点哪几个"——
 * 七组菜单铺开后有二十多个叶子项，值班时反复点的其实就三五个。
 *
 * 数据：只存菜单 key（localStorage，按用户隔离），标签/图标/路径每次从菜单树解析，
 * 菜单改名或改路由时收藏项自动跟着走。顺序即用户拖出来的顺序。
 */
export default function Favorites() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { menus: dynamicMenus } = useRouteStore();
  const rawUserId = useAuthStore((s) => s.userInfo?.userId ?? s.userInfo?.userName);
  const userId = rawUserId === undefined || rawUserId === null ? undefined : String(rawUserId);
  const menusAll = useAuthStore((s) => s.userInfo?.menus?.all) ?? false;

  // 和侧栏同一套取菜单逻辑：超管走静态树兜底，普通用户走后端下发的树
  const menus: MenuNode[] = useMemo(() => {
    const dynamicHasTree = dynamicMenus.some((m) => (m.children?.length ?? 0) > 0);
    return menusAll || dynamicHasTree ? (menusAll ? staticMenus : dynamicMenus) : dynamicMenus;
  }, [dynamicMenus, menusAll]);

  const leaves = useMemo(() => flattenLeaves(menus), [menus]);
  const leafByKey = useMemo(() => new Map(leaves.map((l) => [l.key, l])), [leaves]);

  // 收藏存在服务端（按用户隔离），本地只做首屏缓存
  const { keys: rawKeys, loading, error, save } = useFavorites(userId);
  const [addOpen, setAddOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // 搜索：默认收起成图标，点开才出输入框；敲回车才真正过滤（qDraft 是草稿，q 是生效值）
  const [searchOpen, setSearchOpen] = useState(false);
  const [qDraft, setQDraft] = useState('');
  const [q, setQ] = useState('');
  // 拖拽源/落点同时存 ref 和 state：ref 给事件处理用（不受 React 批处理影响，
  // 快速拖拽时 drop 读到的不会是上一次渲染的旧值），state 只负责画提示线。
  const dragFromRef = useRef<number | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  // 服务端可能存着「菜单已被删/当前账号看不到」的 key，渲染前剔掉，避免出现点不动的空行
  const keys = useMemo(() => rawKeys.filter((k) => leafByKey.has(k)), [rawKeys, leafByKey]);

  // 保存 = 整表提交（拖动排序、增删都走这里）；hook 内部负责乐观更新与失败回滚
  const persist = useCallback((next: string[]) => void save(next), [save]);

  const available = useMemo(
    () => leaves.filter((l) => !keys.includes(l.key) && (!q || t(l.label).toLowerCase().includes(q.toLowerCase()) || l.path.includes(q))),
    [leaves, keys, q, t],
  );

  const resetSearch = () => {
    setSearchOpen(false);
    setQDraft('');
    setQ('');
  };

  const submitSearch = () => {
    setQ(qDraft.trim());
  };

  const move = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || to >= keys.length) return;
    const next = keys.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    persist(next);
  };

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card
        size="small"
        title={
          <Space size={8}>
            <StarFilled style={{ color: '#F97316' }} />
            <span>收藏夹</span>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {keys.length} 项 · 拖动手柄可调整顺序
            </Typography.Text>
          </Space>
        }
        extra={
          <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => { setPicked([]); resetSearch(); setAddOpen(true); }}>
            添加收藏
          </Button>
        }
      >
        {/* 保存失败要说出来：收藏"看着存上了其实没存"是最坏的体验 */}
        {error ? (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />
        ) : null}

        {loading && keys.length === 0 ? (
          <Skeleton active title={false} paragraph={{ rows: 3 }} />
        ) : keys.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              <Space direction="vertical" size={4}>
                <span>还没有收藏</span>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  把每天要点的菜单收进来，拖一拖就能按自己的习惯排序。
                </Typography.Text>
              </Space>
            }
          >
            <Button icon={<StarOutlined />} onClick={() => { setPicked([]); resetSearch(); setAddOpen(true); }}>
              从菜单里挑几个
            </Button>
          </Empty>
        ) : (
          <div className="zb-fav" role="list">
            {keys.map((key, index) => {
              const leaf = leafByKey.get(key);
              if (!leaf) return null;
              const isOver = dragOver === index && dragFrom !== null && dragFrom !== index;
              return (
                <div
                  role="listitem"
                  key={key}
                  className={`zb-fav__row${isOver ? ' is-over' : ''}${dragFrom === index ? ' is-dragging' : ''}`}
                  draggable
                  onDragStart={(e) => {
                    dragFromRef.current = index;
                    setDragFrom(index);
                    e.dataTransfer.effectAllowed = 'move';
                    // Firefox 需要一个 setData 才会真正开始拖拽
                    e.dataTransfer.setData('text/plain', key);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOver !== index) setDragOver(index);
                  }}
                  onDragLeave={() => { if (dragOver === index) setDragOver(null); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragFromRef.current;
                    if (from !== null) move(from, index);
                    dragFromRef.current = null;
                    setDragFrom(null);
                    setDragOver(null);
                  }}
                  onDragEnd={() => { dragFromRef.current = null; setDragFrom(null); setDragOver(null); }}
                  onDoubleClick={() => navigate(leaf.path)}
                >
                  <span className="zb-fav__handle" title="拖动排序">
                    <HolderOutlined />
                  </span>
                  <span className="zb-fav__icon">
                    <Icon icon={leaf.icon || 'mdi:chevron-right'} width={14} height={14} />
                  </span>
                  <span className="zb-fav__label">{t(leaf.label)}</span>
                  <span className="zb-fav__path">{leaf.path}</span>
                  <span className="zb-fav__ops">
                    <Tooltip title="打开">
                      <Button size="small" type="text" icon={<ArrowRightOutlined />} onClick={() => navigate(leaf.path)} />
                    </Tooltip>
                    <Tooltip title="移出收藏">
                      <Button size="small" type="text" icon={<DeleteOutlined />} onClick={() => persist(keys.filter((k) => k !== key))} />
                    </Tooltip>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Modal
        open={addOpen}
        title="添加到收藏夹"
        okText={`加入 ${picked.length} 项`}
        okButtonProps={{ disabled: picked.length === 0 }}
        onCancel={() => setAddOpen(false)}
        onOk={() => {
          persist([...keys, ...picked]);
          message.success(`已收藏 ${picked.length} 项`);
          setAddOpen(false);
        }}
        destroyOnClose
      >
        <div
          className="zb-fav__searchbar"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              resetSearch();
            }
          }}
        >
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {q ? `搜索「${q}」：${available.length} 项` : `共 ${available.length} 项`}
          </Typography.Text>
          {searchOpen ? (
            <Input
              autoFocus
              className="zb-fav__search-input"
              size="small"
              allowClear
              placeholder="名称或路径，回车搜索"
              value={qDraft}
              onChange={(e) => {
                setQDraft(e.target.value);
                // 点清除时立刻回到全量，不用再敲一次回车
                if (e.target.value === '') setQ('');
              }}
              onPressEnter={submitSearch}
              prefix={<SearchOutlined style={{ color: 'var(--zb-text-3)' }} />}
              style={{ width: 220 }}
            />
          ) : (
            <Tooltip title="搜索">
              <Button size="small" type="text" icon={<SearchOutlined />} onClick={() => setSearchOpen(true)} />
            </Tooltip>
          )}
        </div>
        <div style={{ maxHeight: '52vh', overflowY: 'auto' }}>
          {available.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有可添加的菜单（都收藏过了）" />
          ) : (
            <Checkbox.Group
              value={picked}
              onChange={(v) => setPicked(v as string[])}
              style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              {available.map((leaf) => (
                <Checkbox key={leaf.key} value={leaf.key}>
                  <Space size={6}>
                    <Icon icon={leaf.icon || 'mdi:chevron-right'} width={13} height={13} />
                    <span>{t(leaf.label)}</span>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{leaf.path}</Typography.Text>
                  </Space>
                </Checkbox>
              ))}
            </Checkbox.Group>
          )}
        </div>
      </Modal>
    </Space>
  );
}
