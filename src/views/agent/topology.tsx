import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Drawer, Segmented, Spin, Tag, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch } from '@/service/api/agent/client';

/**
 * 系统架构 —— 图的语言按 SeeCode 的三条规矩来，数据是本机实时探测。
 *   1. 一张图 ≤ 9 节点 / 12 边 —— 18 个节点拆成「网络架构 / 发布链路」两个视图
 *   2. 只允许 1 个焦点节点 + 一条主路径，其余一律退到背景
 *   3. 节点 1–3 个词，技术细节进 sub；边上只写 1–2 个词，并用浅底胶囊避免跨列时撞上中间节点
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

// 拉大列间距（216 - 140 = 76px 净通道），确保边标签胶囊放进列间通道时不压节点与箭头
const C = { nodeW: 140, nodeH: 60, colGap: 216, rowGap: 98, padX: 20, padY: 32 };

function surface(kind: NodeKind, focal: boolean) {
  if (focal) return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-accent)', width: 2 };
  if (kind === 'data' || kind === 'risk') return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
  if (kind === 'ext' || kind === 'cloud' || kind === 'tunnel') return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
  return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
}

/** 计算三次贝塞尔曲线上参数 t 处的坐标，用于跨列连线的标签避让中间列节点 */
function cubicPoint(
  x1: number, y1: number,
  cx1: number, cy1: number,
  cx2: number, cy2: number,
  x2: number, y2: number,
  t: number
) {
  const u = 1 - t;
  const x = u * u * u * x1 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x2;
  const y = u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y2;
  return { x, y };
}

export default function TopologyPage() {
  const [data, setData] = useState<Topology | null>(null);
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
      const res = await agentJsonFetch<Topology>(`${API}/topology${force ? '?force=true' : ''}`);
      setData(res);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    timer.current = window.setInterval(() => void load(), 15000);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [load]);

  const byId = useMemo(() => new Map((data?.nodes ?? []).map((n) => [n.id, n])), [data]);
  const view = data?.views?.[viewKey];
  const focalId = data?.focal?.[viewKey];

  const gridMap = useMemo(() => {
    const m = new Map<string, { col: number; row: number; x: number; y: number }>();
    (view?.nodes ?? []).forEach((n) =>
      m.set(n.id, { col: n.col, row: n.row, x: C.padX + n.col * C.colGap, y: C.padY + n.row * C.rowGap })
    );
    return m;
  }, [view]);

  const cols = Math.max(0, ...(view?.nodes ?? []).map((n) => n.col));
  const rows = Math.max(0, ...(view?.nodes ?? []).map((n) => n.row));
  const W = C.padX * 2 + cols * C.colGap + C.nodeW;
  const H = C.padY * 2 + rows * C.rowGap + C.nodeH;

  return (
    <div className="zb-page">
      <PageHeadExtra>
        {data && (
          <span className="zb-text-caption" style={{ color: 'var(--zb-text-2)' }}>
            全站探测 <b className="zo-num">{data.summary.ok + data.summary.down}</b> 项 ·{' '}
            <span style={{ color: data.summary.down > 0 ? 'var(--zb-danger)' : 'var(--zb-success)' }}>
              异常 <b className="zo-num">{data.summary.down}</b>
            </span>{' '}
            · 更新于 <span className="zo-text-code">{data.summary.checked_at.slice(11)}</span>
          </span>
        )}
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load(true)}>重新探测</Button>
      </PageHeadExtra>

      {error && <Alert type="error" showIcon message={`拓扑加载失败：${error}`} />}

      <div className="flex gap-4 items-start flex-wrap">
        <Card style={{ flex: '1 1 760px', minWidth: 0 }} styles={{ body: { padding: 20 } }}>
          <div className="flex items-center justify-between flex-wrap gap-2" style={{ marginBottom: 14 }}>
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
                  {fromId ? ` · 来自事件 #${fromId}` : ''}
                  <Button type="link" size="small" onClick={() => { setSp({}); navigate('/agent/topology', { replace: true }); }}>
                    清除
                  </Button>
                </span>
              )}
              <span className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>
                {view ? `${view.nodes.length} 节点 · ${view.edges.length} 条链路（点击节点查看探测详情）` : ''}
              </span>
            </div>
          </div>

          {!data || !view ? (
            <div className="flex items-center justify-center" style={{ height: 320 }}><Spin /></div>
          ) : (
            <div style={{ width: '100%', overflowX: 'auto' }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width="100%"
                style={{ minWidth: Math.min(W, 680), display: 'block' }}
                role="img"
                aria-label={`${view.title}拓扑图`}
              >
                <defs>
                  {(['primary', 'link', 'call', 'async'] as EdgeKind[]).map((k) => (
                    <marker key={k} id={`tp-arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                      <path d="M0,0 L10,5 L0,10 z" fill={k === 'primary' ? 'var(--zb-accent)' : k === 'link' ? 'var(--zb-warning)' : 'var(--zb-text-3)'} />
                    </marker>
                  ))}
                </defs>

                {/* 1. 连线层 */}
                {view.edges.map((e, idx) => {
                  const a = gridMap.get(e.from);
                  const b = gridMap.get(e.to);
                  if (!a || !b) return null;
                  const x1 = a.x + C.nodeW;
                  const y1 = a.y + C.nodeH / 2;
                  const x2 = b.x - 5;
                  const y2 = b.y + C.nodeH / 2;
                  const mx = (x1 + x2) / 2;
                  // 跨多列且同行时向上轻弧绕开中间列节点
                  const spanCols = Math.abs(b.col - a.col);
                  const arcOffset = spanCols > 1 && a.row === b.row ? -42 : 0;
                  const dim = hover && hover !== e.from && hover !== e.to;
                  return (
                    <path
                      key={`edge-${idx}-${e.from}-${e.to}`}
                      d={`M ${x1} ${y1} C ${mx} ${y1 + arcOffset} ${mx} ${y2 + arcOffset} ${x2} ${y2}`}
                      className={`zb-topo__edge zb-topo__edge--${e.kind}`}
                      opacity={dim ? 0.12 : 1}
                      markerEnd={`url(#tp-arrow-${e.kind})`}
                    >
                      <title>{`${byId.get(e.from)?.title} → ${byId.get(e.to)?.title}：${e.label}`}</title>
                    </path>
                  );
                })}

                {/* 2. 节点层 */}
                {view.nodes.map((vn) => {
                  const n = byId.get(vn.id);
                  const p = gridMap.get(vn.id);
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
                      <rect
                        x={p.x}
                        y={p.y}
                        width={C.nodeW}
                        height={C.nodeH}
                        rx="10"
                        fill={s.bg}
                        stroke={stroke}
                        strokeWidth={s.width}
                      />
                      {focusParam === vn.id && (
                        <rect
                          x={p.x - 5}
                          y={p.y - 5}
                          width={C.nodeW + 10}
                          height={C.nodeH + 10}
                          rx="13"
                          fill="none"
                          stroke="var(--zb-accent)"
                          strokeWidth="1.4"
                          strokeDasharray="4 4"
                          opacity="0.85"
                        />
                      )}
                      <circle
                        cx={p.x + 12}
                        cy={p.y + 14}
                        r="3.4"
                        fill={n.state === 'ok' ? 'var(--zb-success)' : n.state === 'down' ? 'var(--zb-danger)' : 'var(--zb-text-3)'}
                      />
                      <text x={p.x + 22} y={p.y + 18} fontSize="12.5" fontWeight="600" fill="var(--zb-text-1)">{n.title}</text>
                      <text x={p.x + 12} y={p.y + 36.5} fontSize="10.5" fill="var(--zb-text-2)">{n.sub}</text>
                      <text x={p.x + 12} y={p.y + 51.5} fontSize="10" fontFamily="var(--zb-font-mono)" fill="var(--zb-text-3)">{n.bind}</text>
                    </g>
                  );
                })}

                {/* 3. 边标签层（置顶 + 实底胶囊衬垫 + 跨列落入通道 t=0.28，彻底消除与节点框/箭头重叠） */}
                {view.edges.map((e, idx) => {
                  if (!e.label) return null;
                  const a = gridMap.get(e.from);
                  const b = gridMap.get(e.to);
                  if (!a || !b) return null;
                  const x1 = a.x + C.nodeW;
                  const y1 = a.y + C.nodeH / 2;
                  const x2 = b.x - 5;
                  const y2 = b.y + C.nodeH / 2;
                  const mx = (x1 + x2) / 2;
                  const spanCols = Math.abs(b.col - a.col);
                  const arcOffset = spanCols > 1 && a.row === b.row ? -42 : 0;
                  // 跨多列时将标签落在首列右侧净通道（t=0.26），单列直接居中（t=0.5）
                  const t = spanCols > 1 && a.row !== b.row ? 0.26 : 0.5;
                  const pt = cubicPoint(x1, y1, mx, y1 + arcOffset, mx, y2 + arcOffset, x2, y2, t);
                  const dim = hover && hover !== e.from && hover !== e.to;
                  const approxCharW = /[\u4e00-\u9fff]/.test(e.label) ? 10.5 : 6.4;
                  const pillW = Math.max(28, Math.round(e.label.length * approxCharW + 10));
                  const pillH = 16;
                  return (
                    <g key={`lbl-${idx}-${e.from}-${e.to}`} opacity={dim ? 0.12 : 1} style={{ pointerEvents: 'none' }}>
                      <rect
                        x={pt.x - pillW / 2}
                        y={pt.y - pillH / 2}
                        width={pillW}
                        height={pillH}
                        rx="4"
                        fill="var(--zb-surface)"
                        stroke="var(--zb-border)"
                        strokeWidth="0.75"
                      />
                      <text
                        x={pt.x}
                        y={pt.y + 3.5}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="var(--zb-font-mono)"
                        fill={e.kind === 'primary' ? 'var(--zb-accent)' : 'var(--zb-text-2)'}
                        fontWeight={e.kind === 'primary' ? 600 : 500}
                      >
                        {e.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <div className="flex items-center flex-wrap gap-4" style={{ marginTop: 12 }}>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--primary" /> 主路径</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--link" /> 接口</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--call" /> 调用</span>
            <span className="zb-text-micro"><i className="zb-topo__line zb-topo__line--async" /> 异步</span>
            <span className="zb-text-micro"><i className="zb-topo__dot zb-topo__dot--ok" /> 在线</span>
            <span className="zb-text-micro"><i className="zb-topo__dot zb-topo__dot--down" /> 不可达</span>
            <span className="zb-text-micro"><i className="zb-topo__swatch zb-topo__swatch--focal" /> 焦点</span>
            <span className="zb-text-micro"><i className="zb-topo__swatch zb-topo__swatch--store" /> 存储</span>
          </div>
          {view && <div className="zb-text-caption" style={{ marginTop: 8, color: 'var(--zb-text-3)' }}>{view.caption}</div>}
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
                <div className="zb-text-micro" style={{ marginBottom: 8, color: 'var(--zb-text-3)' }}>
                  另有 {data.nodes.filter((n) => n.kind === 'risk' && !view.nodes.some((vn) => vn.id === n.id)).length} 个待收口风险项不在本视图：
                  {data.nodes.filter((n) => n.kind === 'risk' && !view.nodes.some((vn) => vn.id === n.id)).map((n) => n.title).join(' / ')}
                </div>
              )}
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {view.edges.map((e) => (
                  <div
                    key={`${e.from}-${e.to}-${e.label}`}
                    className="flex items-center justify-between"
                    style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}
                  >
                    <span className="zb-text-caption" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
                      {byId.get(e.from)?.title} → {byId.get(e.to)?.title}
                    </span>
                    <span className="zb-text-micro" style={{ fontFamily: 'var(--zb-font-mono)', color: 'var(--zb-text-3)' }}>{e.label}</span>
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
              <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>说明</div>
              <div>{picked.sub}</div>
            </div>
            <div>
              <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>监听 / 绑定</div>
              <div className="zo-text-code">{picked.bind || '—'}</div>
            </div>
            <div>
              <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>探测结果</div>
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
