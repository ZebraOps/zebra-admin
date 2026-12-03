import usePageSize from '../../hooks/usePageSize';
import Pager from '../../components/Pager';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Form, Input, Modal, Popconfirm, Popover, Select, Space, Switch,
  Table, Tabs, Tag, Tooltip, message
} from 'antd';
import { DeleteOutlined, PlusOutlined, ReloadOutlined, SyncOutlined, EditOutlined } from '@ant-design/icons';
import MarkdownEditor from '@/components/MarkdownEditor';

/**
 * 能力管理：MCP 工具 / Skill 的启停与绑定。
 * 这里控制「模型能看到什么」；真正的授权仍在网关 + RBAC，两道都要过。
 */

const API = '/assistant/capabilities';

type Tool = {
  name: string; service: string; resource: string; risk_max: string;
  action_count: number;
  actions: { id: string; risk: string; method: string; path: string; verify?: string }[];
  enabled: boolean; desc: string; title_zh: string; descr_zh: string; source: string;
};
type Skill = { name: string; version: string; desc: string; path: string; hash: string; enabled: boolean; updated_at: string; body_chars: number };
type Binding = { id: number; subject: string; kind: string; target: string; allowed: boolean; note: string };

const RISK_COLOR: Record<string, string> = { read: 'default', write: 'orange', destructive: 'red' };
const RISK_LABEL: Record<string, string> = { read: '只读', write: '可写', destructive: '高危' };

// 验证强度：能不能证明「这个写操作真的生效了」
const VERIFY_COLOR: Record<string, string> = {
  strong: 'green', medium: 'cyan', weak: 'gold', unverifiable: 'default', none: 'red'
};
const VERIFY_LABEL: Record<string, string> = {
  strong: '强', medium: '中', weak: '弱', unverifiable: '不可验', none: '无规则'
};
const VERIFY_HINT: Record<string, string> = {
  strong: '回查具体值/404，能证明生效',
  medium: '用创建返回的 id 回查对象',
  weak: '只确认接口 200，没证明结果对',
  unverifiable: '接口没有可回查的状态（如容器内执行命令）',
  none: '这个写操作没有验证规则'
};

function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    const token = raw ? (JSON.parse(raw) as string) : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function jsonFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...authHeader(), ...(init.headers || {}) }
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as any)?.detail || `HTTP ${r.status}`);
  return body as T;
}

export default function Capabilities() {
  const [pageSize, setPageSize] = usePageSize();
  const [page, setPage] = useState(1);
  const [tools, setTools] = useState<Tool[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [bindings, setBindings] = useState<Binding[]>([]);
  const [loading, setLoading] = useState(true);
  // 页码收敛：全局条数变小或数据变化时不落在空白页
  const curPage = Math.min(page, Math.max(1, Math.ceil(tools.length / pageSize)));
  const [syncing, setSyncing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addingTool, setAddingTool] = useState(false);
  // 正在编辑的工具（null = 新增）
  const [editingTool, setEditingTool] = useState<Tool | null>(null);
  const [addingSkill, setAddingSkill] = useState(false);
  const [form] = Form.useForm();
  const [toolForm] = Form.useForm();
  const [skillForm] = Form.useForm();
  const [users, setUsers] = useState<{ value: string; label: string }[]>([]);
  const [roles, setRoles] = useState<{ value: string; label: string }[]>([]);
  const [subjectKind, setSubjectKind] = useState<'user' | 'role'>('user');
  const [manualSubject, setManualSubject] = useState(false);
  const [editingSkill, setEditingSkill] = useState<(Skill & { body: string }) | null>(null);
  const [history, setHistory] = useState<{ id: number; version: string; desc: string; chars: number; saved_at: string; action: string; note: string }[] | null>(null);
  const [skillEditForm] = Form.useForm();
  const subjectValue = Form.useWatch('subjectValue', form);
  const subjectRaw = Form.useWatch('subjectRaw', form);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, s, b] = await Promise.all([
        jsonFetch<{ items: Tool[] }>('/tools'),
        jsonFetch<{ items: Skill[] }>('/skills'),
        jsonFetch<{ items: Binding[] }>('/bindings')
      ]);
      setTools(t.items || []);
      setSkills(s.items || []);
      setBindings(b.items || []);
    } catch (e: any) {
      message.error(`加载失败：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // 主体下拉的候选：用户来自 RBAC /rbac/users，角色来自 /rbac/roles
  useEffect(() => {
    const h = authHeader();
    void (async () => {
      try {
        const u = await fetch('/rbac/users?page=1&page_size=200', { headers: h }).then((r) => r.json());
        setUsers(((u?.data?.records) || []).map((x: any) => ({
          value: String(x.user_id),
          label: `${x.nickname || x.username}（${x.username} · #${x.user_id}）`
        })));
      } catch { /* 拉不到就退回手动输入 */ }
      try {
        const r = await fetch('/rbac/roles?page=1&page_size=200', { headers: h }).then((x) => x.json());
        setRoles(((r?.data?.records) || []).map((x: any) => ({
          value: String(x.role_name),
          label: String(x.role_name),
          title: x.role_desc || ''
        })));
      } catch { /* 同上 */ }
    })();
  }, []);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await jsonFetch<{ tools: number; skills: number }>('/sync', { method: 'POST' });
      message.success(`已同步：${r.tools} 个工具、${r.skills} 个 skill`);
      await load();
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setSyncing(false);
    }
  };

  const toggleTool = async (row: Tool, enabled: boolean) => {
    try {
      await jsonFetch(`/tools/${row.name}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
      setTools((list) => list.map((x) => (x.name === row.name ? { ...x, enabled } : x)));
      message.success(`${row.name} 已${enabled ? '启用' : '停用'}，小马下一次提问就生效`);
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const toggleSkill = async (row: Skill, enabled: boolean) => {
    try {
      await jsonFetch(`/skills/${row.name}`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
      setSkills((list) => list.map((x) => (x.name === row.name ? { ...x, enabled } : x)));
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const addBinding = async () => {
    const v = await form.validateFields();
    const subject = manualSubject ? v.subjectRaw : `${subjectKind}:${v.subjectValue}`;
    if (!subject || subject.endsWith(':')) {
      message.error('请选择主体');
      return;
    }
    try {
      await jsonFetch('/bindings', { method: 'POST', body: JSON.stringify({ ...v, subject, subjectValue: undefined, subjectRaw: undefined }) });
      message.success('绑定已保存');
      setAdding(false);
      form.resetFields();
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const openSkill = async (row: Skill) => {
    try {
      const detail = await jsonFetch<Skill & { body: string }>(`/skills/${row.name}`);
      setEditingSkill(detail);
      skillEditForm.setFieldsValue({ desc: detail.desc, version: detail.version, body: detail.body });
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const openHistory = async (name: string) => {
    try {
      const r = await jsonFetch<{ items: any[] }>(`/skills/${name}/history`);
      setHistory(r.items || []);
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const rollback = async (name: string, id: number) => {
    try {
      await jsonFetch(`/skills/${name}/history/${id}/rollback`, { method: 'POST' });
      message.success(`已回退到 #${id}`);
      const detail = await jsonFetch<Skill & { body: string }>(`/skills/${name}`);
      setEditingSkill(detail);
      skillEditForm.setFieldsValue({ desc: detail.desc, version: detail.version, body: detail.body });
      await openHistory(name);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const saveSkill = async () => {
    if (!editingSkill) return;
    const v = await skillEditForm.validateFields();
    try {
      await jsonFetch(`/skills/${editingSkill.name}`, { method: 'PATCH', body: JSON.stringify(v) });
      message.success('已保存到数据库');
      setEditingSkill(null);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const openToolEditor = (row: Tool | null) => {
    setEditingTool(row);
    toolForm.resetFields();
    if (row) {
      const a = (row.actions || [])[0] as any;
      toolForm.setFieldsValue({
        name: row.name, title_zh: row.title_zh || '', descr_zh: row.descr_zh || row.desc || '',
        service: row.service, method: a?.method || 'GET', risk: row.risk_max || 'read',
        path: a?.gw_path || a?.path || '', perm: a?.perm || ''
      });
    }
    setAddingTool(true);
  };
  const addTool = async () => {
    const v = await toolForm.validateFields();
    try {
      if (editingTool) {
        // 只有手工工具能改连接信息；catalog 工具改中文名/说明也走这里
        await jsonFetch(`/tools/${encodeURIComponent(editingTool.name)}`,
          { method: 'PUT', body: JSON.stringify(v) });
        message.success('已保存；下一轮提问生效');
      } else {
        await jsonFetch('/tools', { method: 'POST', body: JSON.stringify(v) });
        message.success('工具已登记，小马下一次提问就能用');
      }
      setAddingTool(false);
      setEditingTool(null);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const addSkill = async () => {
    const v = await skillForm.validateFields();
    try {
      await jsonFetch('/skills', { method: 'POST', body: JSON.stringify(v) });
      message.success('技能已写入 skills/ 并登记');
      setAddingSkill(false);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const removeBinding = async (id: number) => {
    try {
      await jsonFetch(`/bindings/${id}`, { method: 'DELETE' });
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const subjectLabel = useCallback((subject: string) => {
    const [kind, ...rest] = subject.split(':');
    const key = rest.join(':');
    if (kind === 'user') {
      const hit = users.find((u) => u.value === key);
      return hit ? hit.label : `用户 #${key}`;
    }
    if (kind === 'role') {
      const hit = roles.find((r) => r.value === key);
      return `${hit ? hit.label : key}（角色）`;
    }
    return subject;
  }, [users, roles]);

  const bindable = useMemo(
    () => [...tools.map((t) => ({ value: t.name, label: `工具 · ${t.name}` })),
          ...skills.map((s) => ({ value: s.name, label: `技能 · ${s.name}` }))],
    [tools, skills]
  );

  const toolColumns = [
    {
      title: '工具', dataIndex: 'name', width: 240,
      render: (v: string, row: Tool) => (
        <div>
          <div className="zb-text-table-strong text-[var(--zb-text-1)]">
            {row.title_zh || v}
            {row.source === 'manual' ? <Tag color="cyan" style={{ marginLeft: 'var(--zb-sp-1)' }}>手工</Tag> : null}
          </div>
          <div className="font-mono text-xs text-[var(--zb-text-3)]">{v}</div>
        </div>
      )
    },
    {
      title: '能做什么', dataIndex: 'descr_zh', width: 300,
      render: (v: string, row: Tool) => (
        <Tooltip title={v}>
          <div className="zb-text-caption text-[var(--zb-text-2)] line-clamp-2">{v || row.desc || '—'}</div>
        </Tooltip>
      )
    },
    {
      title: '风险上限', dataIndex: 'risk_max', width: 110,
      render: (v: string) => (
        <Tooltip title={v}>
          <div>
            <Tag color={RISK_COLOR[v]} className="!m-0">{RISK_LABEL[v] || v}</Tag>
            <div className="mt-0.5 font-mono text-[10px] text-[var(--zb-text-3)]">{v}</div>
          </div>
        </Tooltip>
      )
    },
    { title: '动作数', dataIndex: 'action_count', width: 90 },
    {
      title: (
        <Tooltip title="标签底色是风险等级，方括号里是验证强度（强/中/弱/不可验）">
          <span>动作</span>
        </Tooltip>
      ),
      dataIndex: 'actions',
      render: (acts: Tool['actions']) => (
        <div className="flex flex-nowrap items-center gap-1 overflow-hidden">
          {acts.slice(0, 3).map((a) => (
            <Tooltip key={a.id} title={a.risk === 'read' ? '只读动作，不需要验证' : VERIFY_HINT[a.verify || 'none']}>
              <Tag color={RISK_COLOR[a.risk]} className="zb-tag-md !m-0 shrink-0">
                {a.id}
                {a.risk !== 'read' && a.verify ? (
                  <span className="ml-1 opacity-80">[{VERIFY_LABEL[a.verify] || a.verify}]</span>
                ) : null}
              </Tag>
            </Tooltip>
          ))}
          {acts.length > 3 ? (
            <Popover
              trigger="click"
              placement="bottomLeft"
              title={`全部 ${acts.length} 个动作`}
              content={
                <div className="max-w-[420px]">
                  <Space size={4} wrap>
                    {acts.map((a) => (
                      <Tag key={a.id} color={RISK_COLOR[a.risk]} className="zb-tag-md !m-0">
                        {a.id}
                        {a.risk !== 'read' && a.verify ? <span className="ml-1 opacity-80">[{VERIFY_LABEL[a.verify] || a.verify}]</span> : null}
                      </Tag>
                    ))}
                  </Space>
                </div>
              }
            >
              <span className="shrink-0 cursor-pointer text-xs zb-acc-text hover:underline">+{acts.length - 3}</span>
            </Popover>
          ) : null}
        </div>
      )
    },
    {
      title: '验证覆盖', dataIndex: 'actions', width: 210,
      render: (acts: Tool['actions']) => {
        const writes = acts.filter((a) => a.risk !== 'read');
        if (!writes.length) return <span className="text-xs text-[var(--zb-text-3)]">只读工具</span>;
        const count: Record<string, number> = {};
        writes.forEach((a) => { const k = a.verify || 'none'; count[k] = (count[k] || 0) + 1; });
        const order = (['strong', 'medium', 'weak', 'unverifiable', 'none'] as const).filter((k) => count[k]);
        return (
          <Tooltip title={`写操作共 ${writes.length} 个：` + order.map((k) => `${VERIFY_LABEL[k]} ${count[k]}（${VERIFY_HINT[k]}）`).join(' ｜ ')}>
            <div className="flex flex-nowrap items-center gap-1 overflow-hidden">
              {order.map((k) => (
                <span
                  key={k}
                  className={`zb-chip ${
                    k === 'strong' ? 'zb-chip--ok'
                    : k === 'medium' ? 'zb-chip--info'
                    : k === 'weak' ? 'zb-chip--warn'
                    : k === 'none' ? 'zb-chip--danger'
                    : 'zb-chip--muted'
                  }`}
                >
                  {VERIFY_LABEL[k]}<b className="font-semibold">{count[k]}</b>
                </span>
              ))}

            </div>
          </Tooltip>
        );
      }
    },
    {
      title: '启用', dataIndex: 'enabled', width: 80,
      render: (v: boolean, row: Tool) => <Switch size="small" checked={v} onChange={(c) => void toggleTool(row, c)} />
    },
    {
      title: '操作', width: 90, fixed: 'right' as const,
      render: (_: unknown, row: Tool) => (
        <Button size="small" type="link" icon={<EditOutlined />} onClick={() => openToolEditor(row)}>
          编辑
        </Button>
      )
    }
  ];

  const skillColumns = [
    { title: '技能', dataIndex: 'name', width: 200, render: (v: string, row: Skill) => (
      <div>
        <div className="zb-text-table-strong text-[var(--zb-text-1)]">{v}</div>
        <div className="text-xs text-[var(--zb-text-3)]">{row.version || '未标注版本'} · hash {row.hash}</div>
      </div>
    ) },
    { title: '用途（中文）', dataIndex: 'desc', ellipsis: true,
      render: (v: string) => <span className="zb-text-caption text-[var(--zb-text-2)]">{v || '—'}</span> },
    { title: '正文', dataIndex: 'body_chars', width: 110,
      render: (v: number) => <span className="zb-text-caption text-[var(--zb-text-3)]">{v} 字符</span> },
    { title: '启用', dataIndex: 'enabled', width: 80,
      render: (v: boolean, row: Skill) => <Switch size="small" checked={v} onChange={(c) => void toggleSkill(row, c)} /> },
    { title: '操作', width: 90,
      render: (_: unknown, row: Skill) => (
        <Button size="small" onClick={() => void openSkill(row)}>查看/编辑</Button>
      ) }
  ];

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="zb-page__eyebrow">Agent Capabilities</div>
          <h2 className="zb-page__title">能力管理</h2>
          <p className="zb-page__desc">
            小马能用哪些工具 / 技能，由这里决定。停用立刻生效；RBAC 仍是最后一道闸。
          </p>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
          <Button icon={<SyncOutlined />} loading={syncing} onClick={() => void sync()}>重新扫描</Button>
          <Button icon={<PlusOutlined />} onClick={() => openToolEditor(null)}>新增工具</Button>
          <Button icon={<PlusOutlined />} onClick={() => { skillForm.resetFields(); setAddingSkill(true); }}>新增技能</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding(true)}>新增绑定</Button>
        </Space>
      </div>

      <Alert
        type="warning"
        showIcon
        message="停用工具 = 模型看不到它，不是拒绝调用"
        description="真正的权限校验在网关（RBAC 权限点）。这两层是「能不能看见」和「能不能做成」，都过了才行。"
      />

      <Card>
        <Tabs
          items={[
            {
              key: 'tools', label: `工具（${tools.length}）`,
              children: (
                <>
                  <Table size="small" rowKey="name" loading={loading}
                         dataSource={tools.slice((curPage - 1) * pageSize, curPage * pageSize)}
                         columns={toolColumns as any} pagination={false} 
                    scroll={{ x: 'max-content' }}/>
                  {tools.length > 0 && (
                    <Pager
                      total={tools.length}
                      page={curPage}
                      pageSize={pageSize}
                      onChange={(p2, ps) => { setPage(p2); setPageSize(ps); }}
                    />
                  )}
                </>
              )
            },
            {
              key: 'skills', label: `技能（${skills.length}）`,
              children: (
                <Table size="small" rowKey="name" loading={loading} dataSource={skills}
                       columns={skillColumns as any} pagination={false} 
                  scroll={{ x: 'max-content' }}/>
              )
            },
            {
              key: 'bindings', label: `绑定（${bindings.length}）`,
              children: (
                <>
                  <div className="mb-2 zb-text-caption text-[var(--zb-text-3)]">
                    没有任何绑定时，小马默认能用全部<b>只读</b>工具；一旦给某个用户/角色配了绑定，
                    该主体就<b>只能用被允许的那些</b>（白名单）。
                  </div>
                  <Table
                    size="small" rowKey="id" dataSource={bindings} pagination={false}
                    columns={[
                      { title: '主体', dataIndex: 'subject', width: 260,
                        render: (v: string) => (
                          <div>
                            <div className="zb-text-caption text-[var(--zb-text-1)]">{subjectLabel(v)}</div>
                            <div className="font-mono text-xs text-[var(--zb-text-3)]">{v}</div>
                          </div>
                        ) },
                      { title: '类型', dataIndex: 'kind', width: 90,
                        render: (v: string) => <Tag color={v === 'tool' ? 'blue' : 'purple'}>{v}</Tag> },
                      { title: '目标', dataIndex: 'target', render: (v: string) => <span className="zb-text-code font-mono">{v}</span> },
                      { title: '允许', dataIndex: 'allowed', width: 80,
                        render: (v: boolean) => (v ? <Tag color="green">允许</Tag> : <Tag color="red">禁止</Tag>) },
                      { title: '备注', dataIndex: 'note', ellipsis: true },
                      { title: '', width: 60, render: (_: unknown, row: Binding) => (
                        <Popconfirm title="删除这条绑定？" onConfirm={() => void removeBinding(row.id)}>
                          <Button size="small" danger icon={<DeleteOutlined />} />
                        </Popconfirm>
                      ) }
                    ] as any}
                  
                    scroll={{ x: 'max-content' }}/>
                </>
              )
            }
          ]}
        />
      </Card>

      {editingSkill && (
        <Modal title={`编辑技能 · ${editingSkill.name}`} open width={900}
               onCancel={() => { setEditingSkill(null); setHistory(null); }}
               onOk={() => void saveSkill()} okText="保存到数据库"
               footer={(_, { OkBtn, CancelBtn }) => (
                 <>
                   <Button onClick={() => void openHistory(editingSkill.name)}>历史版本</Button>
                   <CancelBtn />
                   <OkBtn />
                 </>
               )}>
          <Form form={skillEditForm} layout="vertical">
            <div className="grid grid-cols-2 gap-3">
              <Form.Item name="desc" label="一句话说明（模型靠它判断何时使用）" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="version" label="版本">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="body" label="正文（Markdown，存在数据库里）">
              <MarkdownEditor rows={14} />
            </Form.Item>
          </Form>
        </Modal>
      )}

      {history !== null && editingSkill && (
        <Modal title={`历史版本 · ${editingSkill.name}`} open width={720} footer={null}
               onCancel={() => setHistory(null)}>
          {history.length === 0 ? (
            <div className="py-6 text-center zb-text-ui text-[var(--zb-text-3)]">这个技能还没有历史版本</div>
          ) : (
            <Table
              rowKey="id" size="small" pagination={false} dataSource={history}
              columns={[
                { title: '#', dataIndex: 'id', width: 60 },
                { title: '动作', dataIndex: 'action', width: 90,
                  render: (v: string) => {
                    const map: Record<string, [string, string]> = {
                      create: ['新建', 'blue'], save: ['保存', 'green'], rollback: ['回退', 'orange'],
                    };
                    const [label, color] = map[v] || [v, 'default'];
                    return <Tag color={color}>{label}</Tag>;
                  } },
                { title: '版本', dataIndex: 'version', width: 80 },
                { title: '正文', dataIndex: 'chars', width: 90, render: (v: number) => `${v} 字符` },
                { title: '时间', dataIndex: 'saved_at', width: 160,
                  render: (v: string) => <span className="zb-text-caption text-[var(--zb-text-3)]">{v.slice(0, 19).replace('T', ' ')}</span> },
                { title: '备注', dataIndex: 'note', ellipsis: true },
                { title: '操作', width: 90,
                  render: (_: unknown, row: any) => (
                    <Popconfirm title={`回退到 #${row.id}？`} okText="回退" cancelText="取消"
                                onConfirm={() => void rollback(editingSkill.name, row.id)}>
                      <Button size="small">回退</Button>
                    </Popconfirm>
                  ) },
              ]}
            
              scroll={{ x: 'max-content' }}/>
          )}
        </Modal>
      )}

      {addingTool && (
        <Modal title={editingTool ? `编辑工具 · ${editingTool.name}` : "新增工具（映射到网关接口）"} open width={620}
               onCancel={() => { setAddingTool(false); setEditingTool(null); }} onOk={() => void addTool()} okText="保存">
          <Alert type="info" showIcon
                 message="手工工具 = 把一个网关接口包成工具"
                 description="填网关路径（例如 /rbac/users）。权限仍然由 RBAC 决定：这个用户没有对应权限点，调用就是 403。" />
          <Form form={toolForm} layout="vertical">
            <div className="grid grid-cols-2 gap-3">
              <Form.Item name="name" label="工具名（英文，小写）" rules={[{ required: true }]}>
                <Input placeholder="rbac_users_count" />
              </Form.Item>
              <Form.Item name="title_zh" label="中文名" rules={[{ required: true }]}>
                <Input placeholder="演示：用户数" />
              </Form.Item>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Form.Item name="service" label="所属服务" rules={[{ required: true }]} initialValue="rbac">
                <Select options={[{ value: 'rbac' }, { value: 'cicd' }, { value: 'gateway' }, { value: 'custom' }]} />
              </Form.Item>
              <Form.Item name="method" label="方法" initialValue="GET">
                <Select options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => ({ value: m, label: m }))} />
              </Form.Item>
              <Form.Item name="risk" label="风险" initialValue="read">
                <Select options={[{ value: 'read', label: 'read（只读）' }, { value: 'write', label: 'write（写）' }]} />
              </Form.Item>
            </div>
            <Form.Item name="path" label="网关路径" rules={[{ required: true }]}
                       tooltip="以 / 开头，例如 /rbac/users">
              <Input placeholder="/rbac/users" />
            </Form.Item>
            <Form.Item name="perm" label="权限点（可留空）">
              <Input placeholder="rbac:users:list" />
            </Form.Item>
            <Form.Item name="descr_zh" label="做什么用（中文，给人和模型看）" rules={[{ required: true }]}>
              <Input.TextArea rows={2} placeholder="查询平台用户的数量，用于确认数据是否同步" />
            </Form.Item>
          </Form>
        </Modal>
      )}

      {addingSkill && (
        <Modal title="新增技能（写到 skills/ 目录）" open width={860}
               onCancel={() => setAddingSkill(false)} onOk={() => void addSkill()} okText="保存">
          <Alert type="warning" showIcon
                 message="技能 = 一段可复用的作业指导"
                 description="目前技能只登记、不注入 prompt（N2-2 才会生效）。用中文写清楚步骤，将来直接给模型读。" />
          <Form form={skillForm} layout="vertical">
            <div className="grid grid-cols-2 gap-3">
              <Form.Item name="name" label="技能名（英文，连字符）" rules={[{ required: true }]}>
                <Input placeholder="pod-restart-check" />
              </Form.Item>
              <Form.Item name="version" label="版本" initialValue="1.0.0">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="desc" label="一句话说明（必填，模型靠它判断何时使用）" rules={[{ required: true }]}>
              <Input placeholder="用户问 Pod 反复重启时使用：按顺序查状态、事件、上次退出原因" />
            </Form.Item>
            <Form.Item name="body" label="正文（Markdown，可预览 / 可上传 .md）">
              <MarkdownEditor rows={10} placeholder={'## 步骤' + String.fromCharCode(10) + '1. 先查 pod 状态' + String.fromCharCode(10) + '2. 再看上次退出原因' + String.fromCharCode(10) + '3. 结论按「现象→原因→建议」写'} />
            </Form.Item>
          </Form>
        </Modal>
      )}

      {adding && (
        <Modal title="新增绑定" open onCancel={() => setAdding(false)} onOk={() => void addBinding()} okText="保存">
          <Alert
            type="warning"
            showIcon
                        message="给某个主体加第一条绑定后，它进入「白名单模式」：只有绑定的对象能用，其余全部不可见。"
            description="想全局限制用左上角「启用」开关；只想放行一两个工具给某个人时，才用绑定。"
          />
          <Form form={form} layout="vertical">
            <Form.Item label="主体类型" required>
              <Select
                value={subjectKind}
                onChange={(k) => { setSubjectKind(k); form.setFieldsValue({ subjectValue: undefined }); }}
                options={[{ value: 'user', label: '用户（按人授权）' }, { value: 'role', label: '角色（按角色授权）' }]}
              />
            </Form.Item>

            {manualSubject ? (
              <Form.Item name="subjectRaw" label="主体（手动输入）" rules={[{ required: true }]}
                         tooltip="格式：user:<用户ID> 或 role:<角色名>">
                <Input placeholder="user:2 或 role:agent-mcp" />
              </Form.Item>
            ) : (
              <Form.Item name="subjectValue" label={subjectKind === 'user' ? '选择用户' : '选择角色'}
                         rules={[{ required: true, message: '请选择' }]}>
                <Select
                  showSearch
                  allowClear
                  placeholder={subjectKind === 'user' ? '按昵称/用户名搜索' : '选择角色'}
                  optionFilterProp="label"
                  options={subjectKind === 'user' ? users : roles}
                  notFoundContent={subjectKind === 'user' ? '没拉到用户列表' : '没拉到角色列表'}
                />
              </Form.Item>
            )}
            <div className="-mt-2 mb-3 text-xs text-[var(--zb-text-3)]">
              选不到？<a onClick={() => setManualSubject(!manualSubject)}>{manualSubject ? '用下拉选择' : '手动输入'}</a>
              ｜ 生成的绑定主体：<code>{manualSubject ? (subjectRaw || '…') : `${subjectKind}:${subjectValue || '…'}`}</code>
            </div>
            <Form.Item name="kind" label="类型" rules={[{ required: true }]} initialValue="tool">
              <Select options={[{ value: 'tool', label: '工具' }, { value: 'skill', label: '技能' }]} />
            </Form.Item>
            <Form.Item name="target" label="目标" rules={[{ required: true }]}>
              <Select showSearch options={bindable} placeholder="选择工具或技能" />
            </Form.Item>
            <Form.Item name="allowed" label="允许" valuePropName="checked" initialValue>
              <Switch />
            </Form.Item>
            <Form.Item name="note" label="备注">
              <Input placeholder="为什么给这个权限" />
            </Form.Item>
          </Form>
        </Modal>
      )}
    </div>
  );
}
