import Pager from '../../components/Pager';
import StatTile from '@/components/dashboard/StatTile';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch, currentActor } from '@/service/api/agent/client';
import { fmtCount } from '@/utils';
import usePageSize from '../../hooks/usePageSize';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, DatePicker, Empty, Input, InputNumber, Popover, Segmented, Select, Spin, Table, Tag, Tooltip, message } from 'antd';
import { CommandButton } from '@/components/ui';
import { ReloadOutlined, CheckOutlined, CloseOutlined, ThunderboltOutlined, FilterOutlined, PartitionOutlined, SearchOutlined, AlertOutlined, AuditOutlined, ApiOutlined, BookOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router';

/**
 * 智能运维事件台 —— 数据全部来自控制面 API（/agent/api/*，本机 4125）。
 * 三块：KPI / 事件（含时间线回放）/ 审批收件箱 + 审计流。
 */

const API = '/agent/api';

/**
 * 从事件文本推测「在架构图的哪一段」。
 *
 * 这是 heuristic，不是事实：事件里没有结构化的服务归属，只有标题和症状。
 * 猜不准就回落到 Gateway —— 所有请求都过它，至少不会跳到一个无关的图。
 */
function topologyHint(i: { title?: string; symptom?: string | null }): { view: 'business' | 'local' | 'architecture' | 'delivery'; focus: string } {
  const t = `${i.title ?? ''} ${i.symptom ?? ''}`;
  if (/demo|应用|业务/i.test(t)) return { view: 'business', focus: 'kind' };
  if (/告警|alert|静默|探针|值班/i.test(t)) return { view: 'local', focus: 'alert' };
  if (/调度|编排|预案|job/i.test(t)) return { view: 'local', focus: 'job' };
  if (/kind|pod|集群|重启|滚动/i.test(t)) return { view: 'delivery', focus: 'kind' };
  if (/发布|部署|deploy|jenkins|镜像|registry|流水线/i.test(t)) return { view: 'delivery', focus: 'cicd' };
  if (/权限|角色|岗位|用户|rbac/i.test(t)) return { view: 'architecture', focus: 'rbac' };
  if (/检索|知识库|rag|向量/i.test(t)) return { view: 'architecture', focus: 'rag' };
  if (/助手|小马|会话/i.test(t)) return { view: 'architecture', focus: 'xiaoma' };
  return { view: 'local', focus: 'gw' };
}

type Stats = { pending_approvals: number; open_incidents: number; unverified_writes: number; tool_calls: number };
type Incident = {
  id: number; created_at: string; title: string; severity: string; state: string;
  actor: string; symptom?: string; hypothesis?: string; plan?: any; approval_id?: number;
  alert_incident_id?: number | null; source_alert_id?: number | null; postmortem_doc_id?: number | null;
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

async function get<T>(path: string): Promise<T> {
  return agentJsonFetch<T>(`${API}${path}`);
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

/** 状态的中文名：界面显示中文，英文通过 tooltip 保留（和审计日志、后端一致） */
const STATE_LABEL: Record<string, string> = {
  observe: '观测',
  hypothesize: '假设',
  plan: '方案',
  awaiting_approval: '待审批',
  acting: '执行中',
  verifying: '验证中',
  closed: '已关闭',
  aborted: '已中止'
};
const stateText = (s: string) => STATE_LABEL[s] || s;

const RISK_COLOR: Record<string, string> = { read: 'default', write: 'orange', destructive: 'red' };

/** 推进状态时动态字段的中文名 / 提示 / 示例——顺序和文案都只在这一处维护 */
const FIELD_LABEL: Record<string, string> = {
  symptom: '症状',
  hypothesis: '假设',
  plan: '方案',
  approval_id: '审批单 ID',
  tool_call_ids: '工具调用 ID',
  verify_result: '验证结果'
};
const FIELD_HINT: Record<string, string> = {
  symptom: '客观描述，不下结论',
  hypothesis: '为什么会出现这个症状',
  plan: '一行一步',
  approval_id: '必须绑定一张真实审批单',
  tool_call_ids: '逗号分隔，必须是真实执行记录',
  verify_result: 'JSON，含 before / after'
};
const FIELD_EXAMPLE: Record<string, string> = {
  symptom: '例如：网关 5xx 从 0.2% 升到 12%，持续 8 分钟',
  hypothesis: '例如：配置重载后 upstream 连接未复用，导致超时',
  plan: 'reload 网关配置\n回查 /admin/routes 确认 200',
  verify_result: '{"before":"5xx 12%","after":"5xx 0%"}'
};

export default function AgentConsole() {
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const urlIncidentId = Number(sp.get('incident') || 0) || null;
  const [stats, setStats] = useState<Stats | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [calls, setCalls] = useState<ToolCall[]>([]);
  const [activeId, setActiveId] = useState<number | null>(urlIncidentId);
  const [detail, setDetail] = useState<{ incident: Incident; timeline: TimelineEvent[]; tool_calls: ToolCall[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [pmBusy, setPmBusy] = useState(false);
  const [scope, setScope] = useState<'open' | 'all'>(urlIncidentId ? 'all' : 'open');
  const [q, setQ] = useState('');                       // 关键字：标题 / 症状 / 编号（已提交的）
  const [range, setRange] = useState<[string, string] | null>(null);  // 创建时间范围（YYYY-MM-DD）
  const [statesSel, setStatesSel] = useState<string[]>([]);          // 多状态筛选
  const [actor, setActor] = useState('');                            // 操作人筛选
  const [sortAsc, setSortAsc] = useState(false);                     // false=最新在前
  const [incTotal, setIncTotal] = useState(0);
  const [page, setPage] = useState(1);                               // 服务端分页
  const [pageSize, setPageSize] = usePageSize();   // 全局每页条数
  const [facets, setFacets] = useState<{ actors: { value: string; count: number }[]; states: Record<string, number> }>({ actors: [], states: {} });
  const [meta, setMeta] = useState<Meta | null>(null);
  const [target, setTarget] = useState<string>('');
  const [form, setForm] = useState<Record<string, string>>({});

  // 事件列表的查询条件：关键字 / 时间范围 / 多状态 / 操作人 / 排序 / 分页
  const incidentQuery = useCallback(() => {
    const p = new URLSearchParams({
      state: scope,
      limit: String(pageSize),
      offset: String((page - 1) * pageSize),
      sort: sortAsc ? 'asc' : 'desc',
    });
    if (q.trim()) p.set('q', q.trim());
    if (range) { p.set('since', range[0]); p.set('until', range[1]); }
    if (statesSel.length) p.set('states', statesSel.join(','));
    if (actor) p.set('actor', actor);
    return p.toString();
  }, [scope, q, range, statesSel, actor, sortAsc, page, pageSize]);

  // 筛选条件一变就回第一页，避免停在越界页看到空列表
  useEffect(() => { setPage(1); }, [scope, q, range, statesSel, actor, sortAsc]);

  const load = useCallback(async () => {
    try {
      const [s, inc, apr, tc, mt] = await Promise.all([
        get<Stats>('/stats'),
        get<{ items: Incident[]; total: number }>(`/incidents?${incidentQuery()}`),
        get<{ items: Approval[] }>('/approvals?status=pending'),
        get<{ items: ToolCall[] }>('/tool-calls?limit=8'),
        get<Meta>('/meta')
      ]);
      setMeta(mt);
      setStats(s);
      setIncidents(inc.items || []);
      setIncTotal(inc.total ?? (inc.items || []).length);
      setApprovals(apr.items || []);
      setCalls(tc.items || []);
      if (inc.items?.length && !activeId) setActiveId(inc.items[0].id);
    } catch (e: any) {
      message.error(`控制面 API 不可用：${e.message}`);
    } finally {
      setLoading(false);
    }
  }, [scope, activeId, incidentQuery]);

  // 操作人下拉的真实选项（谁开过事件）
  useEffect(() => {
    void (async () => {
      try {
        const f = await get<{ actors: { value: string; count: number }[]; states: Record<string, number> }>('/incidents/facets');
        setFacets(f);
      } catch { /* facets 失败不影响主流程 */ }
    })();
  }, []);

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

  useEffect(() => {
    if (urlIncidentId && urlIncidentId !== activeId) {
      setScope('all');
      setActiveId(urlIncidentId);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlIncidentId]);

  const generatePostmortem = async (incidentId: number) => {
    setPmBusy(true);
    try {
      const res = await agentJsonFetch<{ doc_id: number; reused?: boolean; title: string }>(
        `${API}/incidents/${incidentId}/postmortem`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      message.success(
        res.reused
          ? `已关联知识库复盘草稿 #${res.doc_id}`
          : `已在知识库生成 draft 复盘草稿 #${res.doc_id}（审阅发布后才会进入线上检索）`
      );
      await loadDetail(incidentId);
      await load();
    } catch (e: any) {
      message.error(String(e.message || '生成复盘草稿失败'));
    } finally {
      setPmBusy(false);
    }
  };

  const decide = async (id: number, approve: boolean) => {
    setBusy(id);
    try {
      await agentJsonFetch(`${API}/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ approve, by: currentActor() })
      });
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
      const body: Record<string, any> = { to_state: target, actor: currentActor(), note: form.note || '' };
      if (form.symptom) body.symptom = form.symptom;
      if (form.hypothesis) body.hypothesis = form.hypothesis;
      if (form.plan) body.plan = { steps: form.plan.split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean) };
      if (form.approval_id) body.approval_id = Number(form.approval_id);
      if (form.tool_call_ids) body.tool_call_ids = form.tool_call_ids.split(',').map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x));
      if (form.verify_result) {
        try { body.verify_result = JSON.parse(form.verify_result); }
        catch { throw new Error('验证结果必须是 JSON'); }
      }
      await agentJsonFetch(`${API}/incidents/${activeId}/advance`, {
        method: 'POST',
        body: JSON.stringify(body)
      });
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

  // 目标状态决定的必填字段：空着就不让点「推进」，省一次后端往返
  const requiredNow = target ? (meta?.required?.[target] || []) : [];
  const missing = requiredNow.filter((k: string) => !String(form[k] || '').trim());

  if (loading) {
    return <div className="flex h-64 items-center justify-center"><Spin /></div>;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeadExtra>
        <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
      </PageHeadExtra>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="待审批写操作"
          value={stats?.pending_approvals ?? 0}
          tone={(stats?.pending_approvals ?? 0) > 0 ? 'warn' : undefined}
          hint="需人工批准才能执行"
          icon={<AuditOutlined />}
        />
        <StatTile
          label="未关闭事件"
          value={stats?.open_incidents ?? 0}
          tone={(stats?.open_incidents ?? 0) > 0 ? 'warn' : 'ok'}
          hint="观测至已关闭之间"
          icon={<AlertOutlined />}
        />
        <StatTile
          label="未验证写操作"
          value={stats?.unverified_writes ?? 0}
          tone={(stats?.unverified_writes ?? 0) > 0 ? 'danger' : 'ok'}
          hint="期望为 0，异常需人工核对"
          icon={<ThunderboltOutlined />}
        />
        <StatTile
          label="工具调用总数"
          value={stats?.tool_calls ?? 0}
          hint="控制面累计审计记录"
          icon={<ApiOutlined />}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* 事件列表 */}
        <Card
          size="small"
          title={
            <span>
              事件
              <span className="zb-text-micro text-[var(--zb-text-3)]">
                {' '}共 {fmtCount(incTotal)} 条{incidents.length !== incTotal ? ` · 筛出 ${fmtCount(incidents.length)}` : ''}
              </span>
            </span>
          }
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
          {/* 复盘要能定位：搜索常驻，时间与状态收进筛选弹层，避免挤压列表高度 */}
          <div className="mb-3 flex items-center gap-2">
            {/* 统一搜索组件（常驻展开态）：圆角/焦点/占位语言与全站一致，
               回车提交，清空即复位。原来是 Input + 独立搜索按钮，两套视觉各写各的。 */}
            <CommandButton
              defaultOpen
              shortcut={null}
              width="100%"
              className="flex-1"
              placeholder="搜标题 / 症状 / 编号"
              onSearch={(v) => setQ(v)}
              onChange={(v) => {
                if (!v) setQ('');
              }}
            />
            <Popover
              trigger="click"
              placement="bottomRight"
              title="筛选"
              styles={{ body: { padding: 16 } }}
              content={
                <div className="zb-filter-pop flex w-72 flex-col gap-4">
                  {/* 每组自带 6px 标签间距，组与组之间 16px —— 靠间距对比分层，不用分割线 */}
                  <label className="flex flex-col gap-1.5">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">创建时间</span>
                    <DatePicker.RangePicker
                      placeholder={['起', '止']}
                      onChange={(dates) => setRange(dates && dates[0] && dates[1]
                        ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
                        : null)}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">状态</span>
                    <Select
                      mode="multiple"
                      allowClear
                      maxTagCount="responsive"
                      placeholder="不限"
                      value={statesSel}
                      onChange={(v) => setStatesSel(v as string[])}
                      options={Object.keys(STATE_LABEL).map((st) => ({
                        value: st,
                        label: `${STATE_LABEL[st]}${facets.states?.[st] ? ` (${facets.states[st]})` : ''}`,
                      }))}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">操作人</span>
                    <Select
                      allowClear
                      showSearch
                      placeholder="不限"
                      value={actor || undefined}
                      onChange={(v) => setActor(v || '')}
                      options={facets.actors.map((a) => ({ value: a.value, label: `${a.value} (${a.count})` }))}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">排序</span>
                    <Segmented
                      block
                      value={sortAsc ? 'asc' : 'desc'}
                      onChange={(v) => setSortAsc(v === 'asc')}
                      options={[{ label: '最新在前', value: 'desc' }, { label: '时间正序', value: 'asc' }]}
                    />
                  </label>
                  {/* 操作区和筛选条件分开：加一条极淡分割线 + 16px 间距 */}
                  <div className="pt-1" style={{ borderTop: '1px solid var(--zb-border)', marginTop: 4 }}>
                    <Button
                      block
                      style={{ height: 34 }}
                      onClick={() => { setRange(null); setStatesSel([]); setActor(''); setQ(''); setSortAsc(false); }}
                    >
                      清空筛选
                    </Button>
                  </div>
                </div>
              }
            >
              <Button
                type={range || statesSel.length || actor || sortAsc ? 'primary' : 'default'}
                icon={<FilterOutlined />}
              >
                筛选
              </Button>
            </Popover>
          </div>
          {incidents.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有事件" />
          ) : (
            <div className="flex max-h-[360px] flex-col gap-2 overflow-auto pr-1">
              {incidents.map((i) => (
                <button
                  key={i.id}
                  onClick={() => setActiveId(i.id)}
                  className={`rounded-md border px-3 py-2 text-left transition ${
                    activeId === i.id
                      ? 'zb-acc-border zb-acc-bg-softer'
                      : 'border-[var(--zb-border)] bg-[var(--zb-surface)] hover:border-[var(--zb-border)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-[var(--zb-text-1)]">
                      #{i.id} {i.title}
                    </span>
                    <Tag color={SEVERITY[i.severity]?.color}>{SEVERITY[i.severity]?.text || i.severity}</Tag>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[var(--zb-text-3)]">
                    <Tooltip title={i.state}><Tag color={STATE_COLOR[i.state]}>{stateText(i.state)}</Tag></Tooltip>
                    <span>{i.actor}</span>
                    <span>{new Date(i.created_at).toLocaleTimeString('zh-CN')}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
          {incTotal > 0 && (
            <Pager
              compact
              total={incTotal}
              page={page}
              pageSize={pageSize}
              onChange={(p, ps) => { setPage(p); setPageSize(ps); }}
            />
          )}
        </Card>

        {/* 时间线回放 */}
        <Card
          size="small"
          title="事件回放"
          className="xl:col-span-2"
          extra={detail ? (
            <div className="flex items-center gap-2 flex-wrap">
              {detail.incident.alert_incident_id ? (
                <Tag color="volcano">告警簇 #{detail.incident.alert_incident_id}</Tag>
              ) : detail.incident.source_alert_id ? (
                <Tag color="volcano">源告警 #{detail.incident.source_alert_id}</Tag>
              ) : null}
              {detail.incident.postmortem_doc_id ? (
                <Button
                  size="small"
                  icon={<BookOutlined />}
                  onClick={() => navigate(`/knowledge/documents?q=${encodeURIComponent(`#${detail.incident.id}`)}`)}
                >
                  复盘草稿 #{detail.incident.postmortem_doc_id}
                </Button>
              ) : (detail.incident.state === 'closed' || detail.incident.state === 'verifying') ? (
                <Tooltip title="基于真实处置时间线、审批快照与 Verify 证据生成知识库 draft 草稿（不会污染线上检索，审阅发布后生效）">
                  <Button
                    size="small"
                    icon={<BookOutlined />}
                    loading={pmBusy}
                    onClick={() => void generatePostmortem(detail.incident.id)}
                  >
                    沉淀复盘草稿
                  </Button>
                </Tooltip>
              ) : null}
              <Button
                size="small"
                type="text"
                icon={<PartitionOutlined />}
                title="按事件关键词跳到架构图对应位置（推测，可能不准）"
                onClick={() => {
                  const h = topologyHint(detail.incident);
                  navigate(`/agent/topology?view=${h.view}&focus=${h.focus}&from=${detail.incident.id}`);
                }}
              >
                看架构图
              </Button>
              <Tooltip title={detail.incident.state}><Tag color={STATE_COLOR[detail.incident.state]}>{stateText(detail.incident.state)}</Tag></Tooltip>
            </div>
          ) : null}
        >
          {!detail ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="选择左侧事件查看时间线" />
          ) : (
            <div className="flex flex-col gap-3">
              <div className="rounded-md bg-[var(--zb-surface2)] px-3 py-2 text-xs text-[var(--zb-text-2)]">
                <div><span className="text-[var(--zb-text-3)]">症状：</span>{detail.incident.symptom || '—'}</div>
                <div className="mt-1"><span className="text-[var(--zb-text-3)]">判断：</span>{detail.incident.hypothesis || '—'}</div>
                {detail.incident.plan ? (
                  <div className="mt-1">
                    <span className="text-[var(--zb-text-3)]">方案：</span>
                    {(detail.incident.plan as any).steps?.join(' → ') || JSON.stringify(detail.incident.plan)}
                  </div>
                ) : null}
              </div>

              <div className="relative border-l border-[var(--zb-border)] pl-4">
                {timeline.map((e, idx) => (
                  <div key={idx} className="relative mb-3 last:mb-0">
                    <span
                      className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full"
                      style={{ background: idx === timeline.length - 1 ? 'var(--zb-accent)' : 'var(--zb-text-3)' }}
                    />
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono text-[var(--zb-text-3)]">{new Date(e.ts).toLocaleTimeString('zh-CN')}</span>
                      <span className="text-[var(--zb-text-3)]" title={e.from_state || 'start'}>{e.from_state ? stateText(e.from_state) : '开始'}</span>
                      <span className="text-[var(--zb-text-3)]">→</span>
                      <Tag color={STATE_COLOR[e.to_state]} title={e.to_state}>{stateText(e.to_state)}</Tag>
                      <span className="text-[var(--zb-text-3)]">{e.actor}</span>
                    </div>
                    {e.note ? (
                      <div className="mt-1.5 flex gap-1.5 text-xs text-[var(--zb-text-2)]">
                        <span className="text-[var(--zb-text-3)]">└</span>
                        <span>{e.note}</span>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {/* 推进状态：目标状态与必填字段都由 /api/meta 决定，前端不硬编码状态机 */}
              {meta && detail.incident.state !== 'closed' && detail.incident.state !== 'aborted' ? (
                <div className="rounded-lg border border-dashed border-[var(--zb-border)] bg-[var(--zb-surface2)]/60 p-3">
                  <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="zb-text-caption font-medium text-[var(--zb-text-2)]">推进状态</span>
                    <span className="zb-text-caption text-[var(--zb-text-3)]">
                      当前 <span className="font-medium text-[var(--zb-text-2)]" title={detail.incident.state}>{stateText(detail.incident.state)}</span>
                      {' · '}可去往 {(meta.transitions[detail.incident.state] || []).map(stateText).join(' / ') || '无'}
                    </span>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">
                      目标状态<span className="ml-1 text-red-500">*</span>
                      <span className="text-[var(--zb-text-3)]">（决定下面要填哪些字段）</span>
                    </span>
                    <Select
                      size="small"
                      placeholder="选择要推进到的状态"
                      value={target || undefined}
                      onChange={(v) => { setTarget(v); setForm({}); }}
                      options={(meta.transitions[detail.incident.state] || []).map((st) => ({ value: st, label: stateText(st) }))}
                    />
                  </label>

                  {/* 必填字段：按目标状态动态渲染，每项都有 label 和示例 */}
                  {target && (meta.required[target] || []).length > 0 ? (
                    <div className="mt-3 flex flex-col gap-2">
                      {(meta.required[target] || []).map((key: string) => (
                        <label key={key} className="flex flex-col gap-1">
                          <span className="zb-text-caption text-[var(--zb-text-3)]">
                            {FIELD_LABEL[key] || key}<span className="ml-1 text-red-500">*</span>
                            {FIELD_HINT[key] ? <span className="text-[var(--zb-text-3)]">（{FIELD_HINT[key]}）</span> : null}
                          </span>
                          {key === 'plan' || key === 'verify_result' ? (
                            <Input.TextArea
                              size="small"
                              rows={3}
                              placeholder={FIELD_EXAMPLE[key] || ''}
                              value={form[key] || ''}
                              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                            />
                          ) : key === 'approval_id' ? (
                            <InputNumber
                              size="small"
                              style={{ width: 180 }}
                              placeholder="审批单 ID"
                              value={form[key] ? Number(form[key]) : undefined}
                              onChange={(v) => setForm({ ...form, [key]: v == null ? '' : String(v) })}
                            />
                          ) : (
                            <Input
                              size="small"
                              placeholder={FIELD_EXAMPLE[key] || ''}
                              value={form[key] || ''}
                              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                            />
                          )}
                        </label>
                      ))}
                    </div>
                  ) : null}


                  {/* 备注放最后：可选字段，单独一行，不参与必填校验 */}
                  <label className="mt-4 flex flex-col gap-1.5">
                    <span className="zb-text-caption text-[var(--zb-text-3)]">
                      备注 <span className="text-[var(--zb-text-3)]">（可选，写入时间线）</span>
                    </span>
                    <Input.TextArea
                      size="small"
                      rows={2}
                      placeholder="一句话说明这次推进的依据，例如：网关配置已重载，5xx 归零"
                      value={form.note || ''}
                      onChange={(e) => setForm({ ...form, note: e.target.value })}
                    />
                  </label>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className={`zb-text-micro ${missing.length > 0 ? 'text-red-500' : 'text-[var(--zb-text-3)]'}`}>
                      {!target
                        ? '先选目标状态，再填该状态要求的字段'
                        : missing.length > 0
                          ? `还差：${missing.map((k: string) => FIELD_LABEL[k] || k).join('、')}`
                          : '必填项已齐，可以推进'}
                    </span>
                    <Button
                      type="primary"
                      size="small"
                      icon={<ThunderboltOutlined />}
                      loading={busy === -1}
                      disabled={!target || missing.length > 0}
                      onClick={() => void advance()}
                    >
                      推进
                    </Button>
                  </div>
                </div>
              ) : null}

              {detail.tool_calls.length > 0 ? (
                <div>
                  <div className="mb-1 text-xs font-medium text-[var(--zb-text-3)]">关联工具调用</div>
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="id"
                    dataSource={detail.tool_calls}
                    columns={[
                      { title: 'ID', dataIndex: 'id', width: 60 },
                      { title: '工具', dataIndex: 'tool', ellipsis: true },
                      { title: '风险', dataIndex: 'risk', width: 90, render: (v: string) => <Tag color={RISK_COLOR[v]}>{v}</Tag> },
                      { title: '审批人', dataIndex: 'approved_by', width: 100, render: (v: string) => v || '—' },
                      { title: '验证', dataIndex: 'verify_status', width: 100, render: (v: string) => (v === 'verified' ? <Badge status="success" text="已验" /> : v === 'n/a' ? <span className="text-[var(--zb-text-3)]">只读</span> : <Badge status="warning" text="未验" />) }
                    ]}
                  
                    scroll={{ x: 'max-content' }}/>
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
                <div key={a.id} className="rounded-md border border-[var(--zb-border)] bg-[var(--zb-surface2)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm text-[var(--zb-text-1)]">
                      <span className="font-mono text-xs text-[var(--zb-text-3)]">#{a.id}</span>{' '}
                      <span className="font-medium">{a.tool}</span>
                      <span className="text-[var(--zb-text-3)]"> / </span>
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
                  <div className="mt-1 truncate font-mono text-xs text-[var(--zb-text-3)]">
                    {JSON.stringify(a.args)}
                  </div>
                  {a.pre_state ? (
                    <div className="mt-0.5 text-xs text-[var(--zb-text-3)]">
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
              { title: '工具', dataIndex: 'tool', ellipsis: true },
              { title: '风险', dataIndex: 'risk', width: 92, render: (v: string) => <Tag color={RISK_COLOR[v]}>{v}</Tag> },
              { title: '审批人', dataIndex: 'approved_by', width: 92, render: (v: string) => v || '—' },
              {
                title: '验证', dataIndex: 'verify_status', width: 88,
                render: (v: string, row: ToolCall) =>
                  row.risk === 'read' ? <span className="text-[var(--zb-text-3)]">只读</span>
                    : v === 'verified' ? <Badge status="success" text="已验" />
                      : <Badge status="warning" text="未验" />
              },
              {
                title: '回滚', dataIndex: 'rollback_of', width: 74,
                render: (v: number | null) => (v ? <Tag color="purple">回滚 #{v}</Tag> : '—')
              }
            ]}
          
            scroll={{ x: 'max-content' }}/>
        </Card>
      </div>
    </div>
  );
}
