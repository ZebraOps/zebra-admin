import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Drawer, Empty, Spin, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';

/**
 * 系统架构 —— 把「谁连谁、走哪个端口、现在活没活」画成一张图。
 *
 * 为什么单独做一页而不是塞进首页：
 *   排障时第一个问题是"这条链路断在哪一段"，需要一张能点、能刷新、
 *   带实时健康色的图；首页那个位置留给指标，塞图只会两边都看不清。
 *
 * 数据来自控制面 /agent/api/topology（4125）：节点清单是设计事实（写在后端），
 * 健康状态是每 5 秒一轮的真实探测（HTTP 状态码 / TCP 建连）。
 */

const API = '/agent/api';

type NodeKind = 'ext' | 'cloud' | 'tunnel' | 'edge' | 'app' | 'svc' | 'data' | 'dev' | 'risk';
type TopoNode = {
  id: string; title: string; sub: string; col: number; row: number;
  kind: NodeKind; bind: string; state: 'ok' | 'down' | 'n/a'; detail: string; ms: number;
};
type TopoEdge = { from: string; to: string; label: string; style: 'flow' | 'tunnel' | 'dev' };
type Topology = { nodes: TopoNode[]; edges: TopoEdge[]; summary: { ok: number; down: number; risks: string[]; checked_at: string } };

function authHeader(): Record<string, string> {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    const token = raw ? (JSON.parse(raw) as string) : '';
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/* 配色与后端 kinds 对齐：类型定色相，健康状态定描边 */
const KIND: Record<NodeKind, { bg: string; line: string; text: string }> = {
  ext:    { bg: '#e7f6f4', line: '#14b8a6', text: '#0f766e' },
  cloud:  { bg: '#fff7ed', line: '#f59e0b', text: '#b45309' },
  tunnel: { bg: '#eef2ff', line: '#6366f1', text: '#4338ca' },
  edge:   { bg: '#ecfeff', line: '#0891b2', text: '#155e75' },
  app:    { bg: '#f8fafc', line: '#94a3b8', text: '#334155' },
  svc:    { bg: '#f0fdfa', line: '#14b8a6', text: '#0f766e' },
  data:   { bg: '#f5f3ff', line: '#8b5cf6', text: '#5b21b6' },
  dev:    { bg: '#fefce8', line: '#a16207', text: '#854d0e' },
  risk:   { bg: '#fef2f2', line: '#ef4444', text: '#b91c1c' }
};

const C = { nodeW: 128, nodeH: 54, colGap: 140, rowGap: 74, padX: 18, padY: 34 };

function layout(nodes: TopoNode[]) {
  const map = new Map<string, { x: number; y: number }>();
  nodes.forEach((n) => {
    map.set(n.id, { x: C.padX + n.col * C.colGap, y: C.padY + n.row * C.rowGap });
  });
  return map;
}

export default function TopologyPage() {
  const [data, setData] = useState<Topology | null>(null);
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
    // 15 秒轮询：后端自己还有 5 秒缓存，实际探测频率不会失控
    timer.current = window.setInterval(() => void load(), 15000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [load]);

  const pos = useMemo(() => layout(data?.nodes ?? []), [data]);
  const width = C.padX * 2 + 6 * C.colGap + C.nodeW;
  const height = C.padY * 2 + 4 * C.rowGap + C.nodeH;

  const byId = useMemo(() => new Map((data?.nodes ?? []).map((n) => [n.id, n])), [data]);

  return (
    <div className="zb-page">
      <div className="zb-page__head">
        <div>
          <div className="zb-page__eyebrow">TOPOLOGY</div>
          <h1 className="zb-page__title">系统架构</h1>
          <p className="zb-page__desc">
            当前入口只有一层：Cloudflare → 隧道 → edge(nginx) → 服务。图上的描边颜色是每 5 秒一轮的真实探测结果，
            点节点看端口与探测详情。
          </p>
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span className="zb-text-caption">
              {data.summary.checked_at} · 在线 {data.summary.ok} / 异常 {data.summary.down}
            </span>
          )}
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load(true)}>
            重新探测
          </Button>
        </div>
      </div>

      {error && <Alert type="error" showIcon message={`拓扑加载失败：${error}`} style={{ marginBottom: 16 }} />}

      <div className="flex gap-4 items-start flex-wrap">
        <Card style={{ flex: '1 1 720px', minWidth: 0 }} styles={{ body: { padding: 16 } }}>
          {!data ? (
            <div className="flex items-center justify-center" style={{ height: 300 }}>
              <Spin />
            </div>
          ) : data.nodes.length === 0 ? (
            <Empty />
          ) : (
            <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="系统架构拓扑图">
              <defs>
                <marker id="tp-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,0 L10,5 L0,10 z" fill="#14b8a6" />
                </marker>
                <marker id="tp-arrow-dev" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,0 L10,5 L0,10 z" fill="#a16207" />
                </marker>
              </defs>

              {data.edges.map((e) => {
                const a = pos.get(e.from);
                const b = pos.get(e.to);
                if (!a || !b) return null;
                const x1 = a.x + C.nodeW;
                const y1 = a.y + C.nodeH / 2;
                const x2 = b.x;
                const y2 = b.y + C.nodeH / 2;
                const mx = (x1 + x2) / 2;
                const cls = e.style === 'dev' ? 'zb-topo__edge zb-topo__edge--dev'
                  : e.style === 'tunnel' ? 'zb-topo__edge zb-topo__edge--tunnel' : 'zb-topo__edge';
                return (
                  <path
                    key={`${e.from}-${e.to}`}
                    d={`M ${x1} ${y1} C ${mx} ${y1} ${mx} ${y2} ${x2 - 4} ${y2}`}
                    className={cls}
                    opacity={hover && hover !== e.from && hover !== e.to ? 0.12 : 1}
                    markerEnd={e.style === 'dev' ? 'url(#tp-arrow-dev)' : 'url(#tp-arrow)'}
                  >
                    <title>{`${byId.get(e.from)?.title} → ${byId.get(e.to)?.title}：${e.label}`}</title>
                  </path>
                );
              })}

              {data.nodes.map((n) => {
                const p = pos.get(n.id)!;
                const k = KIND[n.kind];
                // 描边只表达健康：绿=在线、红=不可达、灰=未探测。填充才表达组件类型。
                const stroke = n.state === 'down' ? '#ef4444' : n.state === 'ok' ? '#10b981' : '#cbd5e1';
                return (
                  <g
                    key={n.id}
                    onClick={() => setPicked(n)}
                    onMouseEnter={() => setHover(n.id)}
                    onMouseLeave={() => setHover(null)}
                    style={{ cursor: 'pointer' }}
                    tabIndex={0}
                    role="button"
                    onKeyDown={(ev) => ev.key === 'Enter' && setPicked(n)}
                  >
                    <rect x={p.x} y={p.y} width={C.nodeW} height={C.nodeH} rx="9" fill={k.bg} stroke={stroke} strokeWidth="1.4" />
                    <rect x={p.x} y={p.y} width="3.5" height={C.nodeH} rx="2" fill={k.line} />
                    <text x={p.x + 12} y={p.y + 22} fontSize="12.5" fontWeight="700" fill={k.text}>{n.title}</text>
                    <text x={p.x + 12} y={p.y + 38} fontSize="10.5" fill="#64748b">{n.sub}</text>
                    <circle cx={p.x + C.nodeW - 11} cy={p.y + 12} r="3.4" fill={n.state === 'ok' ? '#10b981' : n.state === 'down' ? '#ef4444' : '#cbd5e1'} />
                  </g>
                );
              })}
            </svg>
          )}
          <div className="flex items-center gap-4" style={{ marginTop: 8 }}>
            <span className="zb-text-caption"><i className="zb-topo__dot zb-topo__dot--ok" /> 在线</span>
            <span className="zb-text-caption"><i className="zb-topo__dot zb-topo__dot--down" /> 不可达</span>
            <span className="zb-text-caption"><i className="zb-topo__dot zb-topo__dot--risk" /> 待收口风险</span>
            <span className="zb-text-caption">填充=组件类型，描边=健康状态；悬停节点只看它的链路</span>
          </div>
        </Card>

        <Card title="链路明细" style={{ flex: '0 0 320px' }} styles={{ body: { padding: 12 } }}>
          {!data ? null : (
            <>
              <div className="flex flex-wrap gap-2" style={{ marginBottom: 12 }}>
                {data.nodes.filter((n) => n.state === 'down').length === 0
                  ? <Tag color="green">全部在线</Tag>
                  : data.nodes.filter((n) => n.state === 'down').map((n) => <Tag color="red" key={n.id}>{n.title} 不可达</Tag>)}
                {data.nodes.filter((n) => n.kind === 'risk').map((n) => (
                  <Tooltip key={n.id} title={n.bind ? `当前绑定 ${n.bind}` : ''}>
                    <Tag color="orange">{n.title}</Tag>
                  </Tooltip>
                ))}
              </div>
              <div style={{ maxHeight: 380, overflowY: 'auto' }}>
                {data.edges.map((e) => (
                  <div key={`${e.from}-${e.to}`} className="flex items-center justify-between" style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}>
                    <span className="zb-text-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 190 }}>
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
