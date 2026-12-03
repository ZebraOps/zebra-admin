import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmtCount } from '@/utils';
import { Button, Card, Drawer, Empty, Form, Input, Modal, Popconfirm, Select, Space, Table, Tabs, Tag, message } from 'antd';
import Pager from '../../components/Pager';
import usePageSize from '../../hooks/usePageSize';

/**
 * 记忆：小马跨会话记住的东西 + 过去的对话记录。
 * 这里能看见、能加、能删 —— 记忆不该是黑盒。
 */

const API = '/assistant/memory';

function token(): string {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    return raw ? (JSON.parse(raw) as string) : '';
  } catch {
    return '';
  }
}

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...(init?.headers || {}) }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = (body as any)?.detail;
    throw new Error(typeof d === 'string' ? d : `HTTP ${res.status}`);
  }
  return (body?.data ?? body) as T;
}

type Memory = { id: number; kind: string; content: string; source: string; hits: number; updated_at: string; deleted_at?: string };
type Session = { id: number; title: string; created_at: string; message_count?: number };

const KIND: Record<string, [string, string]> = {
  fact: ['事实', 'blue'],
  preference: ['偏好', 'purple'],
  decision: ['决定', 'orange'],
  habit: ['习惯', 'green']
};

export default function MemoryPage() {
  const [items, setItems] = useState<Memory[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [archived, setArchived] = useState<Memory[]>([]);
  const [msgs, setMsgs] = useState<{ id?: number; role: string; content: string; created_at: string }[] | null>(null);
  const [msgSession, setMsgSession] = useState<number | null>(null);
  const [msgTotal, setMsgTotal] = useState(0);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const msgsRef = useRef<HTMLDivElement>(null);
  // 滚动锚点：prepend 会让内容变高，用户的位置会跳到别处；
  // 记下加载前的高度和滚动位置，加载后把差值补回去（聊天界面通用做法）
  const anchorRef = useRef<{ h: number; top: number } | null>(null);
  const jumpBottomRef = useRef(false);

  const drawerBody = () => (msgsRef.current?.closest('.ant-drawer-body') as HTMLElement | null);

  // 滚到接近顶部就自动加载更早的消息：不必先滚到顶再找按钮
  const loadingRef = useRef(false);
  loadingRef.current = loadingEarlier;

  const lastLoadRef = useRef(0);
  useEffect(() => {
    if (!hasEarlier) return;
    let el: HTMLElement | null = null;
    let cancelled = false;
    const onScroll = () => {
      // 加载后锚点会把 scrollTop 设成几十像素，会再触发一次 scroll；
      // 用 400ms 冷却挡住这种「自己触发自己」的连锁加载
      if (Date.now() - lastLoadRef.current < 400) return;
      if (el && el.scrollTop < 160 && !loadingRef.current) void loadEarlier();
    };
    // Drawer 走 portal，effect 执行时 .ant-drawer-body 可能还没挂上，
    // 直接取会拿到 null 且依赖不变导致永不重试 —— 这里按帧重试到拿到为止
    const attach = () => {
      if (cancelled) return;
      el = drawerBody();
      if (!el) {
        requestAnimationFrame(attach);
        return;
      }
      el.addEventListener('scroll', onScroll, { passive: true });
    };
    attach();
    return () => {
      cancelled = true;
      el?.removeEventListener('scroll', onScroll);
    };
  }, [hasEarlier, msgs?.length]);

  useLayoutEffect(() => {
    // 放到下一帧：Drawer 挂载动画期间 body 还没拿到最终高度，
    // 同步改 scrollTop 会被随后的一次布局覆盖掉（实测打开时滚不到底）
    const raf = requestAnimationFrame(() => {
      const body = drawerBody();
      if (!body) return;
      if (jumpBottomRef.current) {
        // 首次打开：滚到最新一条（用户关心的是刚聊的内容）
        body.scrollTop = body.scrollHeight;
        jumpBottomRef.current = false;
        anchorRef.current = null;
        return;
      }
      const a = anchorRef.current;
      if (a) {
        // 内容变高了 h2-h1，把滚动位置补上同样的差值，视觉上停在原处
        body.scrollTop = body.scrollHeight - a.h + a.top;
        anchorRef.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [msgs]);
  const [adding, setAdding] = useState(false);
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [pageSize] = usePageSize();      // 跟随全局每页条数
  const [pg, setPg] = useState({ mem: 1, arch: 1, sess: 1 });
  // 页码收敛：条数变化后不落在空白页
  const [memTotal, setMemTotal] = useState(0);
  const [archTotal, setArchTotal] = useState(0);

  // 三个列表都走服务端分页：limit/offset + total
  const loadMem = async () => {
    setLoading(true);
    try {
      const r = await api<{ items: Memory[]; total: number }>(
        `?limit=${pageSize}&offset=${(pg.mem - 1) * pageSize}`,
      );
      setItems(r.items || []);
      setMemTotal(r.total ?? (r.items || []).length);
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  const loadArch = async () => {
    setLoading(true);
    try {
      const r = await api<{ items: Memory[]; total: number }>(
        `/archived?limit=${pageSize}&offset=${(pg.arch - 1) * pageSize}`,
      );
      setArchived(r.items || []);
      setArchTotal(r.total ?? (r.items || []).length);
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadMem(); }, [pg.mem, pageSize]);
  useEffect(() => { void loadArch(); }, [pg.arch, pageSize]);

  // 对话记录会无限增长，必须服务端分页（以前后端写死 50 条，第 51 条起看不到）
  const [sessTotal, setSessTotal] = useState(0);
  const [sessLoading, setSessLoading] = useState(false);
  const loadSessions = async () => {
    setSessLoading(true);
    try {
      const r = await api<{ items: Session[]; total: number }>(
        `/sessions?limit=${pageSize}&offset=${(pg.sess - 1) * pageSize}`,
      );
      setSessions(r.items || []);
      setSessTotal(r.total ?? (r.items || []).length);
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setSessLoading(false);
    }
  };
  useEffect(() => { void loadSessions(); }, [pg.sess, pageSize]);

  const MSG_PAGE = 30;

  // 打开会话：只拉最新 MSG_PAGE 条（几百条消息全拉会把抽屉卡住）
  const openSession = async (id: number) => {
    try {
      const r = await api<{ items: any[]; total: number; has_more: boolean }>(
        `/sessions/${id}?limit=${MSG_PAGE}`,
      );
      setMsgs(r.items || []);
      jumpBottomRef.current = true;
      setMsgSession(id);
      setMsgTotal(r.total ?? 0);
      setHasEarlier(Boolean(r.has_more));
    } catch (e: any) {
      message.error(e.message);
    }
  };

  // 往前翻：用当前最早一条的 id 作为游标
  const loadEarlier = async () => {
    if (!msgSession || !msgs?.length || loadingEarlier) return;
    setLoadingEarlier(true);
    const body = drawerBody();
    if (body) anchorRef.current = { h: body.scrollHeight, top: body.scrollTop };
    try {
      const r = await api<{ items: any[]; total: number; has_more: boolean }>(
        `/sessions/${msgSession}?limit=${MSG_PAGE}&before_id=${msgs[0].id}`,
      );
      setMsgs((prev) => [...(r.items || []), ...(prev || [])]);
      setHasEarlier(Boolean(r.has_more));
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setLoadingEarlier(false);
      lastLoadRef.current = Date.now();
    }
  };

  const add = async () => {
    const v = await form.validateFields();
    try {
      await api('', { method: 'POST', body: JSON.stringify(v) });
      message.success('已记住');
      setAdding(false);
      form.resetFields();
      await loadMem();
      await loadArch();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const restore = async (id: number) => {
    try {
      await api(`/${id}/restore`, { method: 'POST' });
      message.success('已恢复');
      await loadArch();
      await loadMem();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const prune = async () => {
    try {
      const r = await api<{ deleted: number }>('/prune', { method: 'POST' });
      message.success(`已清理 ${r.deleted} 条`);
      await loadMem();
      await loadArch();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/${id}`, { method: 'DELETE' });
      await loadMem();
      await loadArch();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  return (
    <div className="p-4">
      <div className="mb-4">
        <div className="zb-page__eyebrow">Memory</div>
        <h2 className="zb-page__title">记忆管理</h2>
        <p className="zb-page__desc">
          记住的事会在每次对话时注入给小马；归档后不再注入，但可以随时恢复。
        </p>
      </div>
      <Card loading={loading}>
        <Tabs
          items={[
            {
              key: 'memory',
              label: `记住的事 (${memTotal})`,
              children: (
                <>
                  <div className="mb-3 flex items-center justify-between">
                    <div className="zb-text-caption text-[var(--zb-text-3)]">
                      这些内容会在每次对话时注入给小马。模型可以自己记（调用 remember），你也可以在这里增删。
                    </div>
                    <Space>
                      <Popconfirm
                        title="按「命中次数 / 是否手写 / 新旧」淘汰最没用的记忆？"
                        description="手写的记忆权重更高，不容易被删；手动删的不会回来。"
                        okText="清理" cancelText="取消"
                        onConfirm={() => void prune()}
                      >
                        <Button>清理过期记忆</Button>
                      </Popconfirm>
                      <Button type="primary" onClick={() => { form.resetFields(); setAdding(true); }}>新增记忆</Button>
                    </Space>
                  </div>
                  <Table
                    rowKey="id" size="small" dataSource={items} pagination={false}
                    scroll={{ x: 'max-content' }}
                    columns={[
                      { title: '类型', dataIndex: 'kind', width: 90,
                        render: (v: string) => {
                          const [label, color] = KIND[v] || [v, 'default'];
                          return <Tag color={color}>{label}</Tag>;
                        } },
                      { title: '内容', dataIndex: 'content' },
                      { title: '来源', dataIndex: 'source', width: 80,
                        render: (v: string) => <Tag>{v === 'page' ? '手动' : '模型'}</Tag> },
                      { title: '命中', dataIndex: 'hits', width: 70 },
                      { title: '更新时间', dataIndex: 'updated_at', width: 160,
                        render: (v: string) => <span className="zb-text-caption text-[var(--zb-text-3)]">{String(v).slice(0, 19).replace('T', ' ')}</span> },
                      { title: '操作', width: 80, fixed: 'right' as const,
                        render: (_: unknown, r: Memory) => (
                          <Popconfirm title="归档这条记忆？" description="归档后不再注入，但可以随时恢复。" okText="归档" cancelText="取消" onConfirm={() => void remove(r.id)}>
                            <Button size="small">归档</Button>
                          </Popconfirm>
                        ) }
                    ]}
                  />
                  {memTotal > 0 && (
                    <Pager
                      total={memTotal}
                      page={pg.mem}
                      pageSize={pageSize}
                      onChange={(p2) => setPg((v) => ({ ...v, mem: p2 }))}
                    />
                  )}
                </>
              )
            },
            {
              key: 'archived',
              label: `已归档 (${archTotal})`,
              children: archTotal === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有归档的记忆" />
              ) : (
                <>
                <Table
                  rowKey="id" size="small" dataSource={archived} pagination={false}
                  scroll={{ x: 'max-content' }}
                  columns={[
                    { title: '类型', dataIndex: 'kind', width: 90,
                      render: (v: string) => {
                        const [label, color] = KIND[v] || [v, 'default'];
                        return <Tag color={color}>{label}</Tag>;
                      } },
                    { title: '内容', dataIndex: 'content' },
                    { title: '归档时间', dataIndex: 'deleted_at', width: 160,
                      render: (v: string) => <span className="zb-text-caption text-[var(--zb-text-3)]">{String(v).slice(0, 19).replace('T', ' ')}</span> },
                    { title: '操作', width: 130, fixed: 'right' as const,
                      render: (_: unknown, r: Memory) => (
                        <Button size="small" type="primary" onClick={() => void restore(r.id)}>恢复</Button>
                      ) }
                  ]}
                />
                  {archTotal > 0 && (
                    <Pager
                      total={archTotal}
                      page={pg.arch}
                      pageSize={pageSize}
                      onChange={(p2) => setPg((v) => ({ ...v, arch: p2 }))}
                    />
                  )}
                </>
              )
            },
            {
              key: 'sessions',
              label: `对话记录 (${sessTotal})`,
              children: (
                <>
                <Table
                  rowKey="id" size="small" dataSource={sessions} loading={sessLoading} pagination={false}
                  columns={[
                    { title: '#', dataIndex: 'id', width: 70 },
                    { title: '标题', dataIndex: 'title', render: (v: string) => v || '（未命名）' },
                    { title: '时间', dataIndex: 'created_at', width: 170,
                      render: (v: string) => <span className="zb-text-caption text-[var(--zb-text-3)]">{String(v).slice(0, 19).replace('T', ' ')}</span> },
                    { title: '操作', width: 90,
                      render: (_: unknown, r: Session) => <Button size="small" onClick={() => void openSession(r.id)}>查看</Button> }
                  ]}
                
                  scroll={{ x: 'max-content' }}/>
                  {sessTotal > 0 && (
                    <Pager
                      total={sessTotal}
                      page={pg.sess}
                      pageSize={pageSize}
                      onChange={(p2) => setPg((v) => ({ ...v, sess: p2 }))}
                    />
                  )}
                </>
              )
            }
          ]}
        />
      </Card>

      {adding && (
        <Modal title="新增记忆" open onCancel={() => setAdding(false)} onOk={() => void add()} okText="保存">
          <Form form={form} layout="vertical">
            <Form.Item name="kind" label="类型" initialValue="fact">
              <Select options={[
                { value: 'fact', label: '事实（环境、id、名称）' },
                { value: 'preference', label: '偏好（怎么回答、什么不做）' },
                { value: 'decision', label: '决定（定过的方案）' },
                { value: 'habit', label: '习惯（常做的事）' }
              ]} />
            </Form.Item>
            <Form.Item name="content" label="内容（一句话，具体到能直接用）" rules={[{ required: true }]}>
              <Input.TextArea rows={3} maxLength={500} showCount />
            </Form.Item>
          </Form>
        </Modal>
      )}

      {msgs && (
        <Drawer
          open
          width={640}
          title={`对话记录${msgTotal ? `（共 ${fmtCount(msgTotal)} 条，已显示 ${fmtCount(msgs.length)}）` : ''}`}
          onClose={() => { setMsgs(null); setMsgSession(null); setHasEarlier(false); }}
        >
          {hasEarlier && (
            <div className="mb-3 flex justify-center">
              <Button size="small" loading={loadingEarlier} onClick={() => void loadEarlier()}>
                加载更早的 {MSG_PAGE} 条
              </Button>
            </div>
          )}
          {msgs.length === 0 ? <Empty /> : (
            <div className="space-y-3" ref={msgsRef}>
              {msgs.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
                  <div className={`inline-block max-w-[92%] whitespace-pre-wrap rounded-lg px-3 py-2 zb-text-ui ${
                    m.role === 'user' ? 'zb-acc-bg text-white' : 'bg-[var(--zb-surface2)] text-[var(--zb-text-1)]'}`}>
                    {m.content}
                  </div>
                  <div className="mt-1 zb-text-micro text-[var(--zb-text-3)]">{String(m.created_at).slice(0, 19).replace('T', ' ')}</div>
                </div>
              ))}
            </div>
          )}
        </Drawer>
      )}
    </div>
  );
}
