import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Empty, Input, InputNumber, Segmented, Select, Spin, Table, Tag, Tooltip, message } from 'antd';
import { ReloadOutlined, CheckOutlined, CloseOutlined, ThunderboltOutlined } from '@ant-design/icons';

/**
 * AI 运维事件台 —— 数据全部来自控制面 API（/agent/api/*，本机 4125）。
 * 三块：KPI / 事件（含时间线回放）/ 审批收件箱 + 审计流。
 */

const API = '/agent/api';

type Stats = { pending_approvals: number; open_incidents: number; unverified_writes: number; tool_calls: number };
type Incident = {
  id: number; created_at: string; title: string; severity: string; state: string;
  actor: string; symptom?: string; hypothesis?: string; plan?: any; approval_id?: number;
};
type TimelineEvent = { ts: string; from_state: string | null; to_state: string; actor: string; note: string };
type Approval = {
  id: number; created_at: string; tool: string; action: string; perm: string; risk: string;
  args: any; pre_state: any; status: string; requested_by: string;
};
type Meta = { states: string[]; transitions: Record<string, string[]>; required: Record<string, string[]> };
type ToolCall = {
  id: number; created_at: string; tool: string; risk: string; approved_by: string | null;
  verify_status: string | null; approval_id: number | null; rollback_of: number | null;
};

// 控制面 API 复用 RBAC 的 JWT：从本地存储取 token 带上 Authorization
function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    const token = raw ? (JSON.parse(raw) as string) : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API}${path}`, { headers: authHeader() });
  if (!r.ok) throw new Error(`${path} → ${r.status}`);
  return r.json() as Promise<T>;
}

const SEVERITY: Record<string, { color: string; text: string }> = {
  low: { color: 'default', text: '低' },
  medium: { color: 'blue', text: '中' },
  high: { color: 'orange', text: '高' },
  critical: { color: 'red', text: '严重' }
};

const STATE_COLOR: Record<string, string> = {
  observe: 'default', hypothesize: 'blue', plan: 'geekblue', awaiting_approval: 'orange',
  acting: 'gold', verifying: 'cyan', closed: 'green', aborted: 'default'
};

const RISK_COLOR: Record<string, string> = { read: 'default', write: 'orange', destructive: 'red' };

function Kpi({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div> : null}
    </div>
  );
}

export default function AgentConsole() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [calls, setCalls] = useState<ToolCall[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{ incident: Incident; timeline: TimelineEvent[]; tool_calls: ToolCall[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [scope, setScope] = useState<'open' | 'all'>('open');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [target, setTarget] = useState<string>('');
  const [form, setForm] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [s, inc, apr, tc, mt] = await Promise.all([
        get<Stats>('/stats'),
        get<{ items: Incident[] }>(`/incidents?state=${scope}`),
        get<{ items: Approval[] }>('/approvals?status=pending'),
        get<{ items: ToolCall[] }>('/tool-calls?limit=8'),
        get<Meta>('/meta')
      ]);
      setMeta(mt);
      setStats(s);
      setIncidents(inc.items || []);
      setApprovals(apr.items || []);
      setCalls(tc.items || []);
      if (inc.items?.length && !activeId) setActiveId(inc.items[0].id);
    } catch (e: any) {
      message.error(`控制面 API 不可用：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [scope, activeId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { void load(); }, 10000);
    return () => clearInterval(t);
  }, [load]);

  const loadDetail = useCallback(async (id: number) => {
    try {
      setDetail(await get(`/incidents/${id}`));
    } catch (e: any) {
      message.error(`加载事件详情失败：${e.message}`);
    }
  }, []);

  useEffect(() => { if (activeId) void loadDetail(activeId); }, [activeId, loadDetail]);

  const decide = async (id: number, approve: boolean) => {
    setBusy(id);
    try {
      const r = await fetch(`${API}/approvals/${id}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...authHeader() },
        body: JSON.stringify({ approve, by: 'page' })
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.detail || r.status);
      message.success(`审批 #${id} 已${approve ? '批准' : '驳回'}`);
      await load();
    } catch (e: any) {
      message.error(String(e.message));
    } finally {
      setBusy(null);
    }
  };

  const advance = async () => {
    if (!activeId || !target) return;
    setBusy(-1);
    try {
      const body: Record<string, any> = { to_state: target, actor: 'page', note: form.note || '' };
      if (form.symptom) body.symptom = form.symptom;
      if (form.hypothesis) body.hypothesis = form.hypothesis;
      if (form.plan) body.plan = { steps: form.plan.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean) };
      if (form.approval_id) body.approval_id = Number(form.approval_id);
      if (form.tool_call_ids) body.tool_call_ids = form.tool_call_ids.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x));
      if (form.verify_result) {
        try { body.verify_result = JSON.parse(form.verify_result); }
        catch { throw new Error('验证结果必须是 JSON'); }
      }
      const r = await fetch(`${API}/incidents/${activeId}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...authHeader() },
        body: JSON.stringify(body)
      });
      const res = await r.json();
      if (!r.ok) throw new Error(res.detail || r.status);
      message.success(`事件 #${activeId} → ${target}`);
      setTarget('');
      setForm({});
      await load();
      await loadDetail(activeId);
    } catch (e: any) {
      message.error(String(e.message));
    } finally {
      setBusy(null);
    }
  };

  const timeline = useMemo(() => detail?.timeline || [], [detail]);

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><Spin /></div>;
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <ThunderboltOutlined style={{ color: 'var(--zb-accent)' }} /> AI 运维事件台
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            事件为状态机对象（observe → … → closed）；写操作必须经审批，执行后自动 Verify
          </div>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="待审批写操作" value={stats?.pending_approvals ?? 0} hint="需人工批准才能执行" />
        <Kpi label="未关闭事件" value={stats?.open_incidents ?? 0} hint="observe → closed 之间" />
        <Kpi label="未验证写操作" value={stats?.unverified_writes ?? 0} hint="v_unverified_writes，应为 0" />
        <Kpi label="工具调用总数" value={stats?.tool_calls ?? 0} hint="agent_tool_call 累计" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* 事件列表 */}
        <Card
          size="small"
          title="事件"
          extra={
            <Segmented
              size="small"
              value={scope}
              onChange={(v) => setScope(v as 'open' | 'all')}
              options={[{ label: '进行中', value: 'open' }, { label: '全部', value: 'all' }]}
            />
          }
          className="xl:col-span-1"
        >
          {incidents.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有事件" />
          ) : (
            <div className="flex max-h-[420px] flex-col gap-2 overflow-auto pr-1">
              {incidents.map((i) => (
                <button
                  key={i.id}
                  onClick={() => setActiveId(i.id)}
                  className={`rounded-md border px-3 py-2 text-left transition ${
                    activeId === i.id
                      ? 'border-teal-500 bg-teal-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-slate-800">
                      #{i.id} {i.title}
                    </span>
                    <Tag color={SEVERITY[i.severity]?.color}>{SEVERITY[i.severity]?.text || i.severity}</Tag>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                    <Tag color={STATE_COLOR[i.state]}>{i.state}</Tag>
                    <span>{i.actor}</span>
                    <span>{new Date(i.created_at).toLocaleTimeString('zh-CN')}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>

        {/* 时间线回放 */}
        <Card
          size="small"
          title="事件回放"
          className="xl:col-span-2"
          extra={detail ? <Tag color={STATE_COLOR[detail.incident.state]}>{detail.incident.state}</Tag> : null}
        >
          {!detail ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择左侧事件查看时间线" />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <div><span className="text-slate-400">症状：</span>{detail.incident.symptom || '—'}</div>
                <div className="mt-1"><span className="text-slate-400">判断：</span>{detail.incident.hypothesis || '—'}</div>
                {detail.incident.plan ? (
                  <div className="mt-1">
                    <span className="text-slate-400">方案：</span>
                    {(detail.incident.plan as any).steps?.join(' → ') || JSON.stringify(detail.incident.plan)}
                  </div>
                ) : null}
              </div>

              <div className="relative border-l border-slate-200 pl-4">
                {timeline.map((e, idx) => (
                  <div key={idx} className="relative mb-3 last:mb-0">
                    <span
                      className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full"
                      style={{ background: idx === timeline.length - 1 ? 'var(--zb-accent)' : '#cbd5e1' }}
                    />
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-slate-400">{new Date(e.ts).toLocaleTimeString('zh-CN')}</span>
                      <span className="text-slate-400">{e.from_state || 'start'}</span>
                      <span className="text-slate-300">→</span>
                      <Tag color={STATE_COLOR[e.to_state]}>{e.to_state}</Tag>
                      <span className="text-slate-500">{e.actor}</span>
                    </div>
                    {e.note ? <div className="mt-0.5 text-xs text-slate-600">{e.note}</div> : null}
                  </div>
                ))}
              </div>

              {/* 推进状态：目标状态与必填字段都由 /api/meta 决定，前端不硬编码状态机 */}
              {meta && detail.incident.state !== 'closed' && detail.incident.state !== 'aborted' ? (
                <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/60 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600">
                    推进状态
                    <span className="font-normal text-slate-400">
                      当前 {detail.incident.state}，可去往 {(meta.transitions[detail.incident.state] || []).join(' / ') || '无'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      size="small"
                      style={{ width: 190 }}
                      placeholder="选择目标状态"
                      value={target || undefined}
                      onChange={(v) => { setTarget(v); setForm({}); }}
                      options={(meta.transitions[detail.incident.state] || []).map((st) => ({ value: st, label: st }))}
                    />
                    <Button
                      type="primary"
                      size="small"
                      icon={<ThunderboltOutlined />}
                      loading={busy === -1}
                      disabled={!target}
                      onClick={() => void advance()}
                    >
                      推进
                    </Button>
                    {target && (meta.required[target] || []).length > 0 ? (
                      <span className="text-[11px] text-orange-600">
                        必填：{(meta.required[target] || []).join(' / ')}
                      </span>
                    ) : null}
                  </div>

                  {target === 'observe' || target === 'hypothesize' ? (
                    <Input
                      style={{ marginTop: 'var(--zb-sp-2)' }}
                      size="small"
                      placeholder="症状（客观描述，不下结论）"
                      value={form.symptom || ''}
                      onChange={(e) => setForm({ ...form, symptom: e.target.value })}
                    />
                  ) : null}
                  {target === 'hypothesize' || target === 'plan' ? (
                    <Input
                      style={{ marginTop: 'var(--zb-sp-2)' }}
                      size="small"
                      placeholder="假设（为什么会出现这个症状）"
                      value={form.hypothesis || ''}
                      onChange={(e) => setForm({ ...form, hypothesis: e.target.value })}
                    />
                  ) : null}
                  {target === 'plan' || target === 'awaiting_approval' ? (
                    <Input.TextArea
                      style={{ marginTop: 'var(--zb-sp-2)' }}
                      rows={3}
                      placeholder="方案：一行一步，例如&#10;reload 网关配置&#10;回查 /admin/routes 确认 200"
                      value={form.plan || ''}
                      onChange={(e) => setForm({ ...form, plan: e.target.value })}
                    />
                  ) : null}
                  {target === 'awaiting_approval' ? (
                    <div className="mt-2 flex items-center gap-2">
                      <InputNumber
                        size="small"
                        placeholder="审批单 ID"
                        value={form.approval_id ? Number(form.approval_id) : undefined}
                        onChange={(v) => setForm({ ...form, approval_id: v == null ? '' : String(v) })}
                      />
                      <span className="text-[11px] text-slate-400">进 awaiting_approval 必须绑定一张真实审批单</span>
                    </div>
                  ) : null}
                  {target === 'acting' ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Input
                        size="small"
                        placeholder="工具调用 ID（逗号分隔）"
                        value={form.tool_call_ids || ''}
                        onChange={(e) => setForm({ ...form, tool_call_ids: e.target.value })}
                      />
                      <span className="text-[11px] text-slate-400">进 acting 必须有真实执行记录</span>
                    </div>
                  ) : null}
                  {target === 'verifying' ? (
                    <Input.TextArea
                      style={{ marginTop: 'var(--zb-sp-2)' }}
                      rows={3}
                      placeholder='验证结果 JSON，例如 {"before":"5xx 12%","after":"5xx 0%"}'
                      value={form.verify_result || ''}
                      onChange={(e) => setForm({ ...form, verify_result: e.target.value })}
                    />
                  ) : null}
                  <Input
                    style={{ marginTop: 'var(--zb-sp-2)' }}
                    size="small"
                    placeholder="备注（写入时间线，会留痕）"
                    value={form.note || ''}
                    onChange={(e) => setForm({ ...form, note: e.target.value })}
                  />
                </div>
              ) : null}

              {detail.tool_calls.length > 0 ? (
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">关联工具调用</div>
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="id"
                    dataSource={detail.tool_calls}
                    columns={[
                      { title: 'ID', dataIndex: 'id', width: 60 },
                      { title: '工具', dataIndex: 'tool' },
                      { title: '风险', dataIndex: 'risk', width: 90, render: (v: string) => <Tag color={RISK_COLOR[v]}>{v}</Tag> },
                      { title: '审批人', dataIndex: 'approved_by', width: 100, render: (v: string) => v || '—' },
                      { title: '验证', dataIndex: 'verify_status', width: 100, render: (v: string) => (v === 'verified' ? <Badge status="success" text="已验" /> : v === 'n/a' ? <span className="text-slate-400">只读</span> : <Badge status="warning" text="未验" />) }
                    ]}
                  />
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* 审批收件箱 */}
        <Card size="small" title={`审批收件箱${approvals.length ? `（${approvals.length}）` : ''}`}>
          {approvals.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有待审批的写操作" />
          ) : (
            <div className="flex flex-col gap-2">
              {approvals.map((a) => (
                <div key={a.id} className="rounded-md border border-amber-200 bg-amber-50/60 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm text-slate-800">
                      <span className="font-mono text-xs text-slate-500">#{a.id}</span>{' '}
                      <span className="font-medium">{a.tool}</span>
                      <span className="text-slate-400"> / </span>
                      <span className="font-mono text-xs">{a.action}</span>
                      <Tag style={{ marginLeft: 'var(--zb-sp-2)' }} color={RISK_COLOR[a.risk]}>{a.risk}</Tag>
                    </div>
                    <div className="flex gap-1">
                      <Tooltip title="批准后 agent 才能带 approval_id 执行">
                        <Button size="small" type="primary" icon={<CheckOutlined />} loading={busy === a.id}
                          onClick={() => void decide(a.id, true)}>批准</Button>
                      </Tooltip>
                      <Button size="small" danger icon={<CloseOutlined />} loading={busy === a.id}
                        onClick={() => void decide(a.id, false)}>驳回</Button>
                    </div>
                  </div>
                  <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
                    {JSON.stringify(a.args)}
                  </div>
                  {a.pre_state ? (
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      改前：{JSON.stringify(a.pre_state).slice(0, 120)}…
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* 审计流 */}
        <Card size="small" title="审计流（最近 8 条）">
          <Table
            size="small"
            pagination={false}
            rowKey="id"
            dataSource={calls}
            columns={[
              { title: 'ID', dataIndex: 'id', width: 56 },
              { title: '工具', dataIndex: 'tool' },
              { title: '风险', dataIndex: 'risk', width: 92, render: (v: string) => <Tag color={RISK_COLOR[v]}>{v}</Tag> },
              { title: '审批人', dataIndex: 'approved_by', width: 92, render: (v: string) => v || '—' },
              {
                title: '验证', dataIndex: 'verify_status', width: 88,
                render: (v: string, row: ToolCall) =>
                  row.risk === 'read' ? <span className="text-slate-400">只读</span>
                    : v === 'verified' ? <Badge status="success" text="已验" />
                      : <Badge status="warning" text="未验" />
              },
              {
                title: '回滚', dataIndex: 'rollback_of', width: 74,
                render: (v: number | null) => (v ? <Tag color="purple">回滚 #{v}</Tag> : '—')
              }
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
