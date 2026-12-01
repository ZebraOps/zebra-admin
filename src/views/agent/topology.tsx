import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Drawer, Segmented, Spin, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router';

/**
 * 系统架构 —— 图的语言按 SeeCode 的三条规矩来，数据是本机实时探测。
 *
 * 规矩（SeeCode 技能，解决"信息全但读不动"）：
 *   1. 一张图 ≤ 9 节点 / 12 边 —— 18 个节点拆成「网络架构 / 发布链路」两个视图
 *   2. 只允许 1 个焦点节点 + 一条主路径，其余一律退到背景
 *   3. 节点 1–3 个词，技术细节进 sub；边上只写 1–2 个词
 *
 * 与 SeeCode 导出图的分工：那边是快照（写作/评审），这里是活的（排障）。
 */

const API = '/agent/api';

type NodeKind = 'ext' | 'cloud' | 'tunnel' | 'edge' | 'app' | 'svc' | 'data' | 'dev' | 'risk';
type EdgeKind = 'primary' | 'link' | 'call' | 'async';
type TopoNode = {
  id: string; title: string; sub: string; kind: NodeKind; bind: string;
  state: 'ok' | 'down' | 'n/a'; detail: string; ms: number;
};
type ViewNode = { id: string; col: number; row: number };
type ViewEdge = { from: string; to: string; label: string; kind: EdgeKind };
type View = { title: string; desc: string; caption: string; nodes: ViewNode[]; edges: ViewEdge[] };
type Topology = {
  nodes: TopoNode[];
  views: Record<string, View>;
  focal: Record<string, string>;
  summary: { ok: number; down: number; risks: string[]; checked_at: string };
};

const C = { nodeW: 136, nodeH: 58, colGap: 172, rowGap: 88, padX: 16, padY: 30 };

function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    const token = raw ? (JSON.parse(raw) as string) : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/* 只给存储留一点色调，其余一律中性 —— 让焦点节点真的成为焦点 */
function surface(kind: NodeKind, focal: boolean) {
  if (focal) return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-accent)', width: 2 };
  if (kind === 'data' || kind === 'risk') return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
  if (kind === 'ext' || kind === 'cloud' || kind === 'tunnel') return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
  return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
}

export default function TopologyPage() {
  const [data, setData] = useState<Topology | null>(null);
  // 支持从事件中心跳过来：/agent/topology?view=delivery&focus=cicd&from=12
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const focusParam = sp.get('focus');
  const fromId = sp.get('from');
  const [viewKey, setViewKey] = useState<'architecture' | 'delivery'>(
    () => (sp.get('view') === 'delivery' ? 'delivery' : 'architecture')
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<TopoNode | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/topology${force ? '?force=true' : ''}`, { headers: authHeader() });
      if (!r.ok) throw new Error(`topology → ${r.status}`);
      setData((await r.json()) as Topology);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    // 15 秒轮询：后端还有 5 秒缓存，实际探测频率不会失控
    timer.current = window.setInterval(() => void load(), 15000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [load]);

  const byId = useMemo(() => new Map((data?.nodes ?? []).map((n) => [n.id, n])), [data]);
  const view = data?.views?.[viewKey];
  const focalId = data?.focal?.[viewKey];

  const pos = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    (view?.nodes ?? []).forEach((n) => m.set(n.id, { x: C.padX + n.col * C.colGap, y: C.padY + n.row * C.rowGap }));
    return m;
  }, [view]);

  const cols = Math.max(0, ...(view?.nodes ?? []).map((n) => n.col));
  const rows = Math.max(0, ...(view?.nodes ?? []).map((n) => n.row));
  const W = C.padX * 2 + cols * C.colGap + C.nodeW;
  const H = C.padY * 2 + rows * C.rowGap + C.nodeH;

  return (
    <div className="zb-page">
      <div className="zb-page__head">
        <div>
          <div className="zb-page__eyebrow">TOPOLOGY</div>
          <h2 className="zb-page__title">系统架构</h2>
          <p className="zb-page__desc">
            {view?.desc ?? '一张图一个主题：先看请求怎么进来，再看发布怎么出去。'}。
            <span style={{ marginLeft: 4 }}>节点状态点是每 5 秒一轮的真实探测。</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span className="zb-text-caption">
              全站探测 {data.summary.ok + data.summary.down} 项 · 异常 {data.summary.down} · 更新于 {data.summary.checked_at.slice(11)}
            </span>
          )}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load(true)}>重新探测</Button>
        </div>
      </div>

      {error && <Alert type="error" showIcon message={`拓扑加载失败：${error}`} style={{ marginBottom: 16 }} />}

      <div className="flex gap-4 items-start flex-wrap">
        <Card style={{ flex: '1 1 760px', minWidth: 0 }} styles={{ body: { padding: 20 } }}>
          <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
            <Segmented
              value={viewKey}
              onChange={(v) => setViewKey(v as 'architecture' | 'delivery')}
              options={[
                { label: data?.views?.architecture?.title ?? '网络架构', value: 'architecture' },
                { label: data?.views?.delivery?.title ?? '发布链路', value: 'delivery' }
              ]}
            />
            <div className="flex items-center gap-3">
              {focusParam && (
                <span className="zb-text-caption">
                  聚焦 {byId.get(focusParam)?.title ?? focusParam}
                  {fromId ? ` · 来自事件 #${fromId}` : ''}（按关键词推测）
                  <Button type="link" size="small" onClick={() => { setSp({}); navigate('/agent/topology', { replace: true }); }}>
                    清除
                  </Button>
                </span>
              )}
              <span className="zb-text-caption">{view ? `${view.nodes.length} 节点 · ${view.edges.length} 条链路` : ''}</span>
            </div>
          </div>

          {!data || !view ? (
            <div className="flex items-center justify-center" style={{ height: 320 }}><Spin /></div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${view.title}拓扑图`}>
              <defs>
                {(['primary', 'link', 'call', 'async'] as EdgeKind[]).map((k) => (
                  <marker key={k} id={`tp-arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M0,0 L10,5 L0,10 z" fill={k === 'primary' ? 'var(--zb-accent)' : k === 'link' ? 'var(--zb-warning)' : 'var(--zb-text-3)'} />
                  </marker>
                ))}
              </defs>

              {view.edges.map((e) => {
                const a = pos.get(e.from);
                const b = pos.get(e.to);
                if (!a || !b) return null;
                const x1 = a.x + C.nodeW;
                const y1 = a.y + C.nodeH / 2;
                const x2 = b.x;
                const y2 = b.y + C.nodeH / 2;
                const mx = (x1 + x2) / 2;
                const dim = hover && hover !== e.from && hover !== e.to;
                return (
                  <path
                    key={`${e.from}-${e.to}-${e.label}`}
                    d={`M ${x1} ${y1} C ${mx} ${y1} ${mx} ${y2} ${x2 - 5} ${y2}`}
                    className={`zb-topo__edge zb-topo__edge--${e.kind}`}
                    opacity={dim ? 0.1 : 1}
                    markerEnd={`url(#tp-arrow-${e.kind})`}
                  >
                    <title>{`${byId.get(e.from)?.title} → ${byId.get(e.to)?.title}：${e.label}`}</title>
                  </path>
                );
              })}

              {/* 标签单独一层，避免压在线条上 */}
              {view.edges.map((e) => {
                const a = pos.get(e.from);
                const b = pos.get(e.to);
                if (!a || !b) return null;
                const mx = a.x + C.nodeW + (b.x - a.x - C.nodeW) / 2;
                const my = (a.y + b.y) / 2 + C.nodeH / 2;
                const dim = hover && hover !== e.from && hover !== e.to;
                return (
                  <text key={`lbl-${e.from}-${e.to}-${e.label}`} x={mx} y={my - 5} textAnchor="middle"
                        fontSize="10.5" fill={e.kind === 'primary' ? 'var(--zb-accent)' : 'var(--zb-text-3)'}
                        opacity={dim ? 0.1 : 1} fontWeight={e.kind === 'primary' ? 600 : 400}>
                    {e.label}
                  </text>
                );
              })}

              {view.nodes.map((vn) => {
                const n = byId.get(vn.id);
                const p = pos.get(vn.id);
                if (!n || !p) return null;
                const s = surface(n.kind, vn.id === focalId);
                const stroke = n.state === 'down' ? 'var(--zb-danger)' : s.stroke;
                const dimmed = !!focusParam && vn.id !== focusParam;
                return (
                  <g
                    key={vn.id}
                    onClick={() => setPicked(n)}
                    onMouseEnter={() => setHover(n.id)}
                    onMouseLeave={() => setHover(null)}
                    style={{ cursor: 'pointer' }}
                    opacity={dimmed ? 0.4 : 1}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(ev) => ev.key === 'Enter' && setPicked(n)}
                  >
                    <rect x={p.x} y={p.y} width={C.nodeW} height={C.nodeH} rx="10"
                          fill={s.bg} stroke={stroke} strokeWidth={s.width} />
                    {focusParam === vn.id && (
                      <rect x={p.x - 5} y={p.y - 5} width={C.nodeW + 10} height={C.nodeH + 10} rx="13"
                            fill="none" stroke="var(--zb-accent)" strokeWidth="1.4" strokeDasharray="4 4" opacity="0.85" />
                    )}
                    <circle cx={p.x + 12} cy={p.y + 13} r="3.2"
                            fill={n.state === 'ok' ? 'var(--zb-success)' : n.state === 'down' ? 'var(--zb-danger)' : 'var(--zb-text-3)'} />
                    <text x={p.x + 22} y={p.y + 17.5} fontSize="12.5" fontWeight="600" fill="var(--zb-text-1)">{n.title}</text>
                    <text x={p.x + 12} y={p.y + 36} fontSize="10.5" fill="var(--zb-text-2)">{n.sub}</text>
                    <text x={p.x + 12} y={p.y + 51} fontSize="10" fill="var(--zb-text-3)">{n.bind}</text>
                  </g>
                );
              })}
            </svg>
          )}

          <div className="flex items-center flex-wrap gap-4" style={{ marginTop: 10 }}>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--primary" /> 主路径</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--link" /> 接口</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--call" /> 调用</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--async" /> 异步</span>
            <span className="zb-text-micro"><i className="zb-topo__dot zb-topo__dot--ok" /> 在线</span>
            <span className="zb-text-micro"><i className="zb-topo__dot zb-topo__dot--down" /> 不可达</span>
            <span className="zb-text-micro"><i className="zb-topo__swatch zb-topo__swatch--focal" /> 焦点</span>
            <span className="zb-text-micro"><i className="zb-topo__swatch zb-topo__swatch--store" /> 存储</span>
          </div>
          {view && <div className="zb-text-caption" style={{ marginTop: 8 }}>{view.caption}</div>}
        </Card>

        <Card title="链路明细" style={{ flex: '0 0 300px' }} styles={{ body: { padding: 12 } }}>
          {!data || !view ? null : (
            <>
              <div className="flex flex-wrap gap-2" style={{ marginBottom: 10 }}>
                {data.summary.down === 0
                  ? <Tag color="green">运行状态：全部在线</Tag>
                  : data.nodes.filter((n) => n.state === 'down').map((n) => <Tag color="red" key={n.id}>{n.title} 不可达</Tag>)}
                {data.nodes
                  .filter((n) => n.kind === 'risk' && view.nodes.some((vn) => vn.id === n.id))
                  .map((n) => (
                    <Tooltip key={n.id} title={n.bind ? `当前绑定 ${n.bind}` : ''}><Tag color="orange">安全风险 · {n.title}</Tag></Tooltip>
                  ))}
              </div>
              {data.nodes.some((n) => n.kind === 'risk' && !view.nodes.some((vn) => vn.id === n.id)) && (
                <div className="zb-text-micro" style={{ marginBottom: 8 }}>
                  另有 {data.nodes.filter((n) => n.kind === 'risk' && !view.nodes.some((vn) => vn.id === n.id)).length} 个待收口风险项不在本视图：
                  {data.nodes.filter((n) => n.kind === 'risk' && !view.nodes.some((vn) => vn.id === n.id)).map((n) => n.title).join(' / ')}
                </div>
              )}
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {view.edges.map((e) => (
                  <div key={`${e.from}-${e.to}-${e.label}`} className="flex items-center justify-between"
                       style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}>
                    <span className="zb-text-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
                      {byId.get(e.from)?.title} → {byId.get(e.to)?.title}
                    </span>
                    <span className="zb-text-micro">{e.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>

      <Drawer open={!!picked} onClose={() => setPicked(null)} width={380} title={picked?.title}>
        {picked && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="zb-text-caption">说明</div>
              <div>{picked.sub}</div>
            </div>
            <div>
              <div className="zb-text-caption">监听 / 绑定</div>
              <div className="zb-text-code">{picked.bind || '—'}</div>
            </div>
            <div>
              <div className="zb-text-caption">探测结果</div>
              <Badge
                status={picked.state === 'ok' ? 'success' : picked.state === 'down' ? 'error' : 'default'}
                text={picked.state === 'ok' ? `在线 · ${picked.ms}ms` : picked.state === 'down' ? `不可达 · ${picked.detail}` : '未探测（展示节点）'}
              />
            </div>
            {picked.kind === 'risk' && (
              <Alert type="warning" showIcon message="这是待收口的风险项" description="改动需要管理员权限，见 docs/OPERATIONS.md" />
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
}
