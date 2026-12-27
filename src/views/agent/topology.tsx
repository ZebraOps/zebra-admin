import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Badge, Button, Card, Drawer, Segmented, Space, Spin, Tag, Tooltip } from 'antd';
import {
  CompressOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  RobotOutlined,
  UndoOutlined,
  ZoomInOutlined,
  ZoomOutOutlined
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch } from '@/service/api/agent/client';
import { useXiaomaStore } from '@/store/xiaoma';

const API = '/agent/api';
const POS_STORAGE_KEY = 'zb_topo_node_positions_v1';
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.6;

type ViewKey = 'business' | 'local' | 'architecture' | 'delivery';
type NodeKind = 'ext' | 'cloud' | 'tunnel' | 'edge' | 'app' | 'svc' | 'data' | 'dev' | 'risk';
type EdgeKind = 'primary' | 'link' | 'call' | 'async';

type TopoNode = {
  id: string;
  title: string;
  sub: string;
  kind: NodeKind;
  bind: string;
  state: 'ok' | 'down' | 'n/a';
  detail: string;
  ms: number;
  service_name?: string;
  cluster_id?: number | null;
  namespace?: string;
  alerts_firing?: number;
  recent_changes?: number;
};

type ViewNode = { id: string; col: number; row: number };
type ViewEdge = { from: string; to: string; label: string; kind: EdgeKind };
type View = { title: string; desc: string; caption: string; nodes: ViewNode[]; edges: ViewEdge[] };
type Topology = {
  nodes: TopoNode[];
  views: Record<string, View>;
  focal: Record<string, string>;
  summary: { ok: number; down: number; business_count?: number; risks: string[]; checked_at: string };
};

type XY = { x: number; y: number };
type SavedPositions = Partial<Record<ViewKey, Record<string, XY>>>;

const C = { nodeW: 156, nodeH: 64, colGap: 232, rowGap: 100, padX: 32, padY: 36 };
const VALID_VIEWS: ViewKey[] = ['business', 'local', 'architecture', 'delivery'];

const PACKET_DURATION: Record<EdgeKind, string> = {
  primary: '2.2s',
  link: '2.8s',
  call: '3.4s',
  async: '4.1s'
};

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function loadSavedPositions(): SavedPositions {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as SavedPositions) : {};
  } catch {
    return {};
  }
}

function surface(kind: NodeKind, focal: boolean) {
  if (focal) return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-accent)', width: 2 };
  if (kind === 'data' || kind === 'risk') return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
  return { bg: 'var(--zb-surface2)', stroke: 'var(--zb-border)', width: 1 };
}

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

/** 根据两端节点实时坐标计算平滑三次贝塞尔连线（支持节点任意方向拖拽排布） */
function computeEdgeGeometry(
  a: { x: number; y: number; col: number; row: number },
  b: { x: number; y: number; col: number; row: number }
) {
  const acx = a.x + C.nodeW / 2;
  const bcx = b.x + C.nodeW / 2;
  const dxCenter = bcx - acx;

  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;
  let cx1: number;
  let cy1: number;
  let cx2: number;
  let cy2: number;

  if (Math.abs(dxCenter) >= C.nodeW * 0.65) {
    // 左右水平连接为主
    const forward = dxCenter >= 0;
    x1 = forward ? a.x + C.nodeW : a.x;
    y1 = a.y + C.nodeH / 2;
    x2 = forward ? b.x - 5 : b.x + C.nodeW + 5;
    y2 = b.y + C.nodeH / 2;
    const span = Math.max(48, Math.abs(x2 - x1) * 0.48);
    const spanCols = Math.abs(b.col - a.col);
    const sameBand = Math.abs(y2 - y1) < 14 && spanCols > 1;
    const arcOffset = sameBand ? -44 : 0;
    cx1 = x1 + (forward ? span : -span);
    cy1 = y1 + arcOffset;
    cx2 = x2 - (forward ? span : -span);
    cy2 = y2 + arcOffset;
  } else {
    // 上下垂直连接（用户把两个节点拖到同一列时自动走上下锚点，避免连线打结）
    const downward = b.y >= a.y;
    x1 = acx;
    y1 = downward ? a.y + C.nodeH : a.y;
    x2 = bcx;
    y2 = downward ? b.y - 5 : b.y + C.nodeH + 5;
    const vspan = Math.max(36, Math.abs(y2 - y1) * 0.48);
    cx1 = x1;
    cy1 = y1 + (downward ? vspan : -vspan);
    cx2 = x2;
    cy2 = y2 - (downward ? vspan : -vspan);
  }

  const d = `M ${x1} ${y1} C ${cx1} ${cy1} ${cx2} ${cy2} ${x2} ${y2}`;
  const spanCols = Math.abs(b.col - a.col);
  const t = spanCols > 1 && Math.abs(b.y - a.y) > 20 ? 0.28 : 0.5;
  const labelPt = cubicPoint(x1, y1, cx1, cy1, cx2, cy2, x2, y2, t);
  return { d, labelPt };
}

export default function TopologyPage() {
  const [data, setData] = useState<Topology | null>(null);
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const setPendingDiagnosis = useXiaomaStore(s => s.setPendingDiagnosis);
  const focusParam = sp.get('focus');
  const fromId = sp.get('from');
  const [viewKey, setViewKey] = useState<ViewKey>(() => {
    const raw = sp.get('view') as ViewKey | null;
    return raw && VALID_VIEWS.includes(raw) ? raw : 'business';
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<TopoNode | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  // 画布交互状态：动态流向、缩放、平移、节点自由拖拽坐标、全屏
  const [flowing, setFlowing] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<XY>({ x: 16, y: 12 });
  const [customPos, setCustomPos] = useState<SavedPositions>(() => loadSavedPositions());
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cardWrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const timer = useRef<number | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  // 指针拖拽会话：区分画布平移 vs 节点拖拽，以及 <5px 点击 vs >=5px 拖拽
  const dragSessionRef = useRef<{
    kind: 'pan' | 'node';
    pointerId: number;
    nodeId?: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const persistPositions = useCallback((next: SavedPositions) => {
    setCustomPos(next);
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* localStorage 不可写时仅保留内存态 */
    }
  }, []);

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

  // URL 指定 focus 节点不在当前视图时自动切页签
  useEffect(() => {
    if (!data || !focusParam) return;
    const curNodes = data.views?.[viewKey]?.nodes ?? [];
    if (curNodes.some(n => n.id === focusParam)) return;
    for (const vk of VALID_VIEWS) {
      if ((data.views?.[vk]?.nodes ?? []).some(n => n.id === focusParam)) {
        setViewKey(vk);
        break;
      }
    }
  }, [data, focusParam, viewKey]);

  const byId = useMemo(() => new Map((data?.nodes ?? []).map(n => [n.id, n])), [data]);
  const view = data?.views?.[viewKey] ?? data?.views?.architecture;
  const focalId = data?.focal?.[viewKey];
  const viewCustom = customPos[viewKey] ?? {};
  const hasCustomLayout = Object.keys(viewCustom).length > 0;

  // 合并默认网格位置与用户拖拽保存的位置
  const posMap = useMemo(() => {
    const m = new Map<string, { col: number; row: number; x: number; y: number }>();
    const overrides = customPos[viewKey] ?? {};
    (view?.nodes ?? []).forEach(n => {
      const ov = overrides[n.id];
      m.set(n.id, {
        col: n.col,
        row: n.row,
        x: ov ? ov.x : C.padX + n.col * C.colGap,
        y: ov ? ov.y : C.padY + n.row * C.rowGap
      });
    });
    return m;
  }, [view, customPos, viewKey]);

  const bounds = useMemo(() => {
    const pts = Array.from(posMap.values());
    if (!pts.length) return { minX: 0, minY: 0, maxX: 800, maxY: 420, w: 800, h: 420 };
    const minX = Math.min(...pts.map(p => p.x)) - C.padX;
    const minY = Math.min(...pts.map(p => p.y)) - C.padY;
    const maxX = Math.max(...pts.map(p => p.x + C.nodeW)) + C.padX;
    const maxY = Math.max(...pts.map(p => p.y + C.nodeH)) + C.padY;
    return { minX, minY, maxX, maxY, w: Math.max(320, maxX - minX), h: Math.max(240, maxY - minY) };
  }, [posMap]);

  // 自适应居中到当前画布容器
  const fitToStage = useCallback(() => {
    const el = stageRef.current;
    if (!el || !posMap.size) return;
    const cw = el.clientWidth || 860;
    const ch = el.clientHeight || 480;
    const fitScale = clamp(Math.min((cw - 24) / bounds.w, (ch - 24) / bounds.h), MIN_ZOOM, 1.15);
    const nx = (cw - bounds.w * fitScale) / 2 - bounds.minX * fitScale;
    const rawCenterY = (ch - bounds.h * fitScale) / 2;
    const topPad = isFullscreen ? Math.max(16, rawCenterY) : Math.max(16, Math.min(36, rawCenterY));
    const ny = topPad - bounds.minY * fitScale;
    setZoom(Number(fitScale.toFixed(3)));
    setPan({ x: Math.round(nx), y: Math.round(ny) });
  }, [bounds, posMap.size, isFullscreen]);

  // 首次拿到数据、切换视图页签、切换全屏时自动适配画布尺寸
  const fittedKeyRef = useRef<string>('');
  useEffect(() => {
    if (!data || !view) return;
    const sig = `${viewKey}-${isFullscreen ? 'fs' : 'norm'}`;
    if (fittedKeyRef.current === sig) return;
    fittedKeyRef.current = sig;
    const raf = window.requestAnimationFrame(() => fitToStage());
    return () => window.cancelAnimationFrame(raf);
  }, [data, view, viewKey, isFullscreen, fitToStage]);

  // 鼠标滚轮以光标为中心平滑缩放（阻止外层页面滚动）
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      const my = ev.clientY - rect.top;
      const curZ = zoomRef.current;
      const curP = panRef.current;
      const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZ = Number(clamp(curZ * factor, MIN_ZOOM, MAX_ZOOM).toFixed(3));
      if (nextZ === curZ) return;
      const ratio = nextZ / curZ;
      setZoom(nextZ);
      setPan({
        x: mx - (mx - curP.x) * ratio,
        y: my - (my - curP.y) * ratio
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [data, viewKey]);

  // 监听原生全屏退出与 Esc 键退出回退全屏态
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && isFullscreen && !picked) {
        setIsFullscreen(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, picked]);

  const toggleFullscreen = async () => {
    const wrap = cardWrapRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (wrap && typeof wrap.requestFullscreen === 'function') {
        try {
          await wrap.requestFullscreen();
        } catch {
          // Webview 或 iframe 禁用原生全屏时自动使用 .zb-topo-fullscreen 固定视口全屏
        }
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          /* ignore */
        }
      }
    }
  };

  const stepZoom = (factor: number) => {
    const el = stageRef.current;
    const cx = (el?.clientWidth || 800) / 2;
    const cy = (el?.clientHeight || 480) / 2;
    const nextZ = Number(clamp(zoom * factor, MIN_ZOOM, MAX_ZOOM).toFixed(3));
    const ratio = nextZ / zoom;
    setZoom(nextZ);
    setPan({
      x: cx - (cx - pan.x) * ratio,
      y: cy - (cy - pan.y) * ratio
    });
  };

  const resetLayoutAndFit = () => {
    const next = { ...customPos };
    delete next[viewKey];
    persistPositions(next);
    window.requestAnimationFrame(() => fitToStage());
  };

  // 画布空白处按下 → 拖拽平移画布
  const handleStagePointerDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.button !== 0 && ev.button !== 1) return;
    ev.currentTarget.setPointerCapture(ev.pointerId);
    setIsPanning(true);
    dragSessionRef.current = {
      kind: 'pan',
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false
    };
  };

  // 节点按下 → 拖拽摆放该节点（未移动超过阈值时视为点击打开详情）
  const handleNodePointerDown = (ev: React.PointerEvent<SVGGElement>, nodeId: string) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const p = posMap.get(nodeId);
    if (!p) return;
    const svg = ev.currentTarget.ownerSVGElement;
    svg?.setPointerCapture(ev.pointerId);
    setDraggingNodeId(nodeId);
    dragSessionRef.current = {
      kind: 'node',
      pointerId: ev.pointerId,
      nodeId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      originX: p.x,
      originY: p.y,
      moved: false
    };
  };

  const handleStagePointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== ev.pointerId) return;
    const dx = ev.clientX - sess.startClientX;
    const dy = ev.clientY - sess.startClientY;
    if (!sess.moved && Math.hypot(dx, dy) >= 5) {
      sess.moved = true;
    }
    if (!sess.moved) return;

    if (sess.kind === 'pan') {
      setPan({ x: sess.originX + dx, y: sess.originY + dy });
    } else if (sess.kind === 'node' && sess.nodeId) {
      const nx = Math.round(sess.originX + dx / zoomRef.current);
      const ny = Math.round(sess.originY + dy / zoomRef.current);
      setCustomPos(prev => ({
        ...prev,
        [viewKey]: {
          ...(prev[viewKey] ?? {}),
          [sess.nodeId!]: { x: nx, y: ny }
        }
      }));
    }
  };

  const handleStagePointerUp = (ev: React.PointerEvent<SVGSVGElement>) => {
    const sess = dragSessionRef.current;
    if (!sess || sess.pointerId !== ev.pointerId) return;
    try {
      ev.currentTarget.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
    dragSessionRef.current = null;
    setIsPanning(false);
    setDraggingNodeId(null);

    if (sess.kind === 'node' && sess.nodeId) {
      if (!sess.moved) {
        const targetNode = byId.get(sess.nodeId);
        if (targetNode) setPicked(targetNode);
      } else {
        // 持久化最终拖拽后的节点位置
        try {
          localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(customPos));
        } catch {
          /* ignore */
        }
      }
    }
  };

  const viewNodeIds = useMemo(() => new Set((view?.nodes ?? []).map(vn => vn.id)), [view]);
  const viewDownNodes = useMemo(
    () => (data?.nodes ?? []).filter(n => viewNodeIds.has(n.id) && n.state === 'down'),
    [data, viewNodeIds]
  );

  const stageHeight = isFullscreen ? 'calc(100vh - 156px)' : Math.max(440, Math.min(620, bounds.h + 24));

  return (
    <div className="zb-page">
      <PageHeadExtra>
        {data && (
          <span className="zb-text-caption" style={{ color: 'var(--zb-text-2)' }}>
            在线探测 <b className="zo-num">{data.summary.ok}</b> ·{' '}
            <span style={{ color: data.summary.down > 0 ? 'var(--zb-danger)' : 'var(--zb-success)' }}>
              异常 <b className="zo-num">{data.summary.down}</b>
            </span>
            {typeof data.summary.business_count === 'number' && (
              <>
                {' '}· 业务服务 <b className="zo-num">{data.summary.business_count}</b>
              </>
            )}{' '}
            · 更新于 <span className="zo-text-code">{data.summary.checked_at.slice(11)}</span>
          </span>
        )}
        <Tooltip title="本地新启动的业务服务挂载到网关路由或告警探针后将自动出现在「业务服务」拓扑">
          <Button icon={<PlusOutlined />} onClick={() => navigate('/gateway/routes')}>
            挂载本地服务
          </Button>
        </Tooltip>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load(true)}>
          重新探测
        </Button>
      </PageHeadExtra>

      {error && <Alert type="error" showIcon message={`拓扑加载失败：${error}`} />}

      <div className="flex gap-4 items-start flex-wrap">
        <div
          ref={cardWrapRef}
          className={isFullscreen ? 'zb-topo-fullscreen' : undefined}
          style={isFullscreen ? { padding: 16 } : { flex: '1 1 760px', minWidth: 0 }}
        >
          <Card
            style={{ width: '100%', height: isFullscreen ? '100%' : undefined }}
            styles={{
              body: {
                padding: 18,
                height: isFullscreen ? '100%' : undefined,
                display: 'flex',
                flexDirection: 'column'
              }
            }}
          >
            {/* 顶部视图切换与画布操控工具条 */}
            <div className="flex items-center justify-between flex-wrap gap-2" style={{ marginBottom: 12 }}>
              <Space size={10} wrap>
                <Segmented
                  value={viewKey}
                  onChange={v => setViewKey(v as ViewKey)}
                  options={[
                    ...(data?.views?.business
                      ? [{ label: data.views.business.title, value: 'business' }]
                      : [{ label: '业务服务', value: 'business' }]),
                    ...(data?.views?.local
                      ? [{ label: data.views.local.title, value: 'local' }]
                      : [{ label: '本地全栈', value: 'local' }]),
                    { label: data?.views?.architecture?.title ?? '网络架构', value: 'architecture' },
                    { label: data?.views?.delivery?.title ?? '发布链路', value: 'delivery' }
                  ]}
                />
                {focusParam && (
                  <span className="zb-text-caption">
                    聚焦 {byId.get(focusParam)?.title ?? focusParam}
                    {fromId ? ` · 来自事件 #${fromId}` : ''}
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        setSp({});
                        navigate('/agent/topology', { replace: true });
                      }}
                    >
                      清除
                    </Button>
                  </span>
                )}
              </Space>

              <Space size={6} wrap>
                <Tooltip title={flowing ? '暂停动态流量连线' : '开启实时动态流量连线'}>
                  <Button
                    size="small"
                    type={flowing ? 'default' : 'dashed'}
                    icon={flowing ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                    onClick={() => setFlowing(f => !f)}
                  >
                    {flowing ? '动态流向' : '已暂停'}
                  </Button>
                </Tooltip>
                <Space.Compact size="small">
                  <Tooltip title="缩小（支持鼠标滚轮缩放）">
                    <Button
                      icon={<ZoomOutOutlined />}
                      disabled={zoom <= MIN_ZOOM}
                      onClick={() => stepZoom(1 / 1.18)}
                      aria-label="缩小"
                    />
                  </Tooltip>
                  <Tooltip title="点击适应画布窗口">
                    <Button onClick={fitToStage} style={{ minWidth: 58, fontFamily: 'var(--zb-font-mono)' }}>
                      {Math.round(zoom * 100)}%
                    </Button>
                  </Tooltip>
                  <Tooltip title="放大（支持鼠标滚轮缩放）">
                    <Button
                      icon={<ZoomInOutlined />}
                      disabled={zoom >= MAX_ZOOM}
                      onClick={() => stepZoom(1.18)}
                      aria-label="放大"
                    />
                  </Tooltip>
                </Space.Compact>
                <Tooltip title="居中并适应当前窗口大小">
                  <Button size="small" icon={<CompressOutlined />} onClick={fitToStage} aria-label="适应窗口" />
                </Tooltip>
                {hasCustomLayout && (
                  <Tooltip title="恢复当前视图的默认节点排布">
                    <Button size="small" icon={<UndoOutlined />} onClick={resetLayoutAndFit}>
                      重置排布
                    </Button>
                  </Tooltip>
                )}
                <Tooltip title={isFullscreen ? '退出全屏 (Esc)' : '全屏查看与拖拽拓扑'}>
                  <Button
                    size="small"
                    type={isFullscreen ? 'primary' : 'default'}
                    icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                    onClick={() => void toggleFullscreen()}
                  >
                    {isFullscreen ? '退出全屏' : '全屏'}
                  </Button>
                </Tooltip>
              </Space>
            </div>

            {/* 交互式可拖拽、可缩放拓扑画布 */}
            {!data || !view ? (
              <div className="flex items-center justify-center" style={{ height: 360 }}>
                <Spin />
              </div>
            ) : (
              <div
                ref={stageRef}
                className={`zb-topo-stage${flowing ? '' : ' zb-topo--paused'}`}
                style={{
                  height: stageHeight,
                  flex: isFullscreen ? '1 1 auto' : undefined,
                  cursor: draggingNodeId ? 'grabbing' : isPanning ? 'grabbing' : 'grab'
                }}
              >
                <svg
                  width="100%"
                  height="100%"
                  style={{ display: 'block' }}
                  role="img"
                  aria-label={`${view.title}动态架构拓扑图`}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={handleStagePointerUp}
                >
                  <defs>
                    {(['primary', 'link', 'call', 'async'] as EdgeKind[]).map(k => (
                      <marker
                        key={k}
                        id={`tp-arrow-${k}`}
                        viewBox="0 0 10 10"
                        refX="8.5"
                        refY="5"
                        markerWidth="6"
                        markerHeight="6"
                        orient="auto"
                      >
                        <path
                          d="M0,0 L10,5 L0,10 z"
                          fill={
                            k === 'primary'
                              ? 'var(--zb-accent)'
                              : k === 'link'
                                ? 'var(--zb-warning)'
                                : 'var(--zb-text-2)'
                          }
                        />
                      </marker>
                    ))}
                    <marker
                      id="tp-arrow-danger"
                      viewBox="0 0 10 10"
                      refX="8.5"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M0,0 L10,5 L0,10 z" fill="var(--zb-danger)" />
                    </marker>
                  </defs>

                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {/* 1. 动态流向连线层（底轨 + 流动虚线 + 沿线信号粒子） */}
                    {view.edges.map((e, idx) => {
                      const a = posMap.get(e.from);
                      const b = posMap.get(e.to);
                      if (!a || !b) return null;
                      const targetNode = byId.get(e.to);
                      const isAlertEdge =
                        targetNode?.state === 'down' || (targetNode?.alerts_firing ?? 0) > 0;
                      const { d } = computeEdgeGeometry(a, b);
                      const dim = hover && hover !== e.from && hover !== e.to;
                      const edgeVariant = isAlertEdge ? 'danger' : e.kind;
                      const packetColor = isAlertEdge
                        ? 'var(--zb-danger)'
                        : e.kind === 'primary'
                          ? 'var(--zb-accent)'
                          : e.kind === 'link'
                            ? 'var(--zb-warning)'
                            : 'var(--zb-text-2)';
                      const dur = isAlertEdge ? '1.35s' : PACKET_DURATION[e.kind];

                      return (
                        <g key={`edge-${idx}-${e.from}-${e.to}`} opacity={dim ? 0.14 : 1}>
                          <path d={d} className={`zb-topo__track zb-topo__track--${edgeVariant}`} />
                          <path
                            d={d}
                            className={`zb-topo__edge zb-topo__edge--${edgeVariant}`}
                            markerEnd={`url(#tp-arrow-${edgeVariant})`}
                          >
                            <title>{`${byId.get(e.from)?.title} → ${byId.get(e.to)?.title}：${e.label}`}</title>
                          </path>
                          {flowing && (
                            <circle
                              r={isAlertEdge || e.kind === 'primary' ? 2.8 : 2.2}
                              fill={packetColor}
                              opacity={isAlertEdge ? 0.95 : 0.78}
                              style={{ pointerEvents: 'none' }}
                            >
                              <animateMotion
                                dur={dur}
                                begin={`${(idx % 5) * 0.32}s`}
                                repeatCount="indefinite"
                                path={d}
                              />
                            </circle>
                          )}
                        </g>
                      );
                    })}

                    {/* 2. 可自由拖放节点层 */}
                    {view.nodes.map(vn => {
                      const n = byId.get(vn.id);
                      const p = posMap.get(vn.id);
                      if (!n || !p) return null;
                      const s = surface(n.kind, vn.id === focalId);
                      const firing = n.alerts_firing ?? 0;
                      const changed = (n.recent_changes ?? 0) > 0;
                      const stroke = n.state === 'down' || firing > 0 ? 'var(--zb-danger)' : s.stroke;
                      const dimmed = !!focusParam && vn.id !== focusParam;
                      const isDraggingThis = draggingNodeId === vn.id;

                      return (
                        <g
                          key={vn.id}
                          className={`zb-topo__node${isDraggingThis ? ' zb-topo__node--dragging' : ''}`}
                          onPointerDown={ev => handleNodePointerDown(ev, vn.id)}
                          onMouseEnter={() => !draggingNodeId && setHover(vn.id)}
                          onMouseLeave={() => setHover(null)}
                          style={{ cursor: isDraggingThis ? 'grabbing' : 'grab' }}
                          opacity={dimmed ? 0.4 : 1}
                          role="button"
                          tabIndex={0}
                          onKeyDown={ev => ev.key === 'Enter' && setPicked(n)}
                        >
                          <rect
                            x={p.x}
                            y={p.y}
                            width={C.nodeW}
                            height={C.nodeH}
                            rx="10"
                            fill={s.bg}
                            stroke={isDraggingThis ? 'var(--zb-accent)' : stroke}
                            strokeWidth={isDraggingThis ? 2.2 : firing > 0 ? 1.8 : s.width}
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
                            cy={p.y + 15}
                            r="3.5"
                            fill={
                              n.state === 'ok'
                                ? 'var(--zb-success)'
                                : n.state === 'down'
                                  ? 'var(--zb-danger)'
                                  : 'var(--zb-text-3)'
                            }
                          />
                          <text x={p.x + 21} y={p.y + 19} fontSize="12.5" fontWeight="600" fill="var(--zb-text-1)">
                            {n.title.length > 13 ? `${n.title.slice(0, 12)}…` : n.title}
                          </text>
                          {firing > 0 && (
                            <g>
                              <rect
                                x={p.x + C.nodeW - 36}
                                y={p.y + 6}
                                width={30}
                                height={15}
                                rx="7.5"
                                fill="var(--zb-danger)"
                              />
                              <text
                                x={p.x + C.nodeW - 21}
                                y={p.y + 17}
                                textAnchor="middle"
                                fontSize="9.5"
                                fontWeight="600"
                                fill="#fff"
                              >
                                ! {firing}
                              </text>
                            </g>
                          )}
                          {firing === 0 && changed && (
                            <g>
                              <rect
                                x={p.x + C.nodeW - 40}
                                y={p.y + 6}
                                width={34}
                                height={15}
                                rx="4"
                                fill="var(--zb-surface)"
                                stroke="var(--zb-warning)"
                                strokeWidth="0.9"
                              />
                              <text
                                x={p.x + C.nodeW - 23}
                                y={p.y + 16.5}
                                textAnchor="middle"
                                fontSize="9"
                                fill="var(--zb-warning)"
                              >
                                6h变更
                              </text>
                            </g>
                          )}
                          <text x={p.x + 12} y={p.y + 38} fontSize="10.5" fill="var(--zb-text-2)">
                            {n.sub.length > 18 ? `${n.sub.slice(0, 17)}…` : n.sub}
                          </text>
                          <text
                            x={p.x + 12}
                            y={p.y + 53}
                            fontSize="10"
                            fontFamily="var(--zb-font-mono)"
                            fill="var(--zb-text-3)"
                          >
                            {n.bind.length > 21 ? `${n.bind.slice(0, 20)}…` : n.bind}
                          </text>
                        </g>
                      );
                    })}

                    {/* 3. 边标签胶囊层 */}
                    {view.edges.map((e, idx) => {
                      if (!e.label) return null;
                      const a = posMap.get(e.from);
                      const b = posMap.get(e.to);
                      if (!a || !b) return null;
                      const { labelPt: pt } = computeEdgeGeometry(a, b);
                      const targetNode = byId.get(e.to);
                      const isAlertEdge =
                        targetNode?.state === 'down' || (targetNode?.alerts_firing ?? 0) > 0;
                      const dim = hover && hover !== e.from && hover !== e.to;
                      const approxCharW = /[\u4e00-\u9fff]/.test(e.label) ? 10.5 : 6.4;
                      const pillW = Math.max(28, Math.round(e.label.length * approxCharW + 10));
                      const pillH = 16;
                      return (
                        <g
                          key={`lbl-${idx}-${e.from}-${e.to}`}
                          opacity={dim ? 0.14 : 1}
                          style={{ pointerEvents: 'none' }}
                        >
                          <rect
                            x={pt.x - pillW / 2}
                            y={pt.y - pillH / 2}
                            width={pillW}
                            height={pillH}
                            rx="4"
                            fill="var(--zb-surface)"
                            stroke={isAlertEdge ? 'var(--zb-danger)' : 'var(--zb-border)'}
                            strokeWidth="0.8"
                          />
                          <text
                            x={pt.x}
                            y={pt.y + 3.5}
                            textAnchor="middle"
                            fontSize="10"
                            fontFamily="var(--zb-font-mono)"
                            fill={
                              isAlertEdge
                                ? 'var(--zb-danger)'
                                : e.kind === 'primary'
                                  ? 'var(--zb-accent)'
                                  : 'var(--zb-text-2)'
                            }
                            fontWeight={e.kind === 'primary' || isAlertEdge ? 600 : 500}
                          >
                            {e.label}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>

                {/* 画布左下角轻量交互指引 */}
                <div
                  style={{
                    position: 'absolute',
                    left: 12,
                    bottom: 8,
                    padding: '2px 8px',
                    borderRadius: 6,
                    fontSize: 11,
                    color: 'var(--zb-text-3)',
                    background: 'color-mix(in srgb, var(--zb-surface) 86%, transparent)',
                    border: '1px solid var(--zb-border)',
                    pointerEvents: 'none'
                  }}
                >
                  拖拽空白平移 · 拖拽节点自由排布 · 滚轮缩放 · 点击节点看详情
                </div>
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-3" style={{ marginTop: 10 }}>
              <div className="flex items-center flex-wrap gap-4">
                <span className="zb-text-micro">
                  <i className="zb-topo__line zb-topo__line--primary" /> 主路径流量
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__line zb-topo__line--link" /> 接口/探针
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__line zb-topo__line--call" /> 服务调用
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__line zb-topo__line--async" /> 异步联动
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__dot zb-topo__dot--ok" /> 在线
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__dot zb-topo__dot--down" /> 不可达/告警脉冲
                </span>
                <span className="zb-text-micro">
                  <i className="zb-topo__swatch zb-topo__swatch--focal" /> 焦点
                </span>
              </div>
              <span className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>
                {view ? `${view.nodes.length} 节点 · ${view.edges.length} 条动态链路` : ''}
              </span>
            </div>
            {view && !isFullscreen && (
              <div className="zb-text-caption" style={{ marginTop: 6, color: 'var(--zb-text-3)' }}>
                {view.caption}
              </div>
            )}
          </Card>

          {/* Drawer 挂载在 cardWrapRef 内：全屏状态下点击节点依然在全屏层之上丝滑滑出 */}
          <Drawer
            open={!!picked}
            onClose={() => setPicked(null)}
            width={400}
            title={picked?.title}
            getContainer={() => (isFullscreen && cardWrapRef.current ? cardWrapRef.current : document.body)}
          >
            {picked && (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>角色与状态说明</div>
                  <div>{picked.sub}</div>
                </div>
                <div>
                  <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>监听 / 部署位置</div>
                  <div className="zo-text-code">{picked.bind || '—'}</div>
                </div>
                <div>
                  <div className="zb-text-caption" style={{ color: 'var(--zb-text-3)' }}>实时探测结果</div>
                  <Badge
                    status={picked.state === 'ok' ? 'success' : picked.state === 'down' ? 'error' : 'default'}
                    text={
                      picked.state === 'ok'
                        ? `在线 · ${picked.ms ? `${picked.ms}ms` : picked.detail || 'Ready'}`
                        : picked.state === 'down'
                          ? `异常 / 不可达 · ${picked.detail}`
                          : picked.detail || '未探测（展示节点）'
                    }
                  />
                </div>
                {((picked.alerts_firing ?? 0) > 0 || (picked.recent_changes ?? 0) > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {(picked.alerts_firing ?? 0) > 0 && (
                      <Tag color="red">未恢复告警 {picked.alerts_firing} 条</Tag>
                    )}
                    {(picked.recent_changes ?? 0) > 0 && (
                      <Tag color="orange">近 6h 发布变更 {picked.recent_changes} 次</Tag>
                    )}
                  </div>
                )}
                <Space wrap style={{ marginTop: 4 }}>
                  {picked.service_name && (
                    <Button
                      size="small"
                      onClick={() => {
                        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                        setIsFullscreen(false);
                        navigate(`/alerts?service=${encodeURIComponent(picked.service_name || '')}`);
                      }}
                    >
                      查看服务告警
                    </Button>
                  )}
                  {picked.cluster_id && (
                    <Button
                      size="small"
                      onClick={() => {
                        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                        setIsFullscreen(false);
                        navigate(`/infra/k8s/${picked.cluster_id}`);
                      }}
                    >
                      查看集群工作负载
                    </Button>
                  )}
                  {(picked.state === 'down' || (picked.alerts_firing ?? 0) > 0) && (
                    <Button
                      size="small"
                      type="primary"
                      icon={<RobotOutlined />}
                      onClick={() => {
                        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
                        setIsFullscreen(false);
                        setPendingDiagnosis({
                          source: 'alert',
                          service: picked.service_name || picked.id,
                          question: `请排查拓扑节点「${picked.title}」当前的异常或告警原因，并给出恢复建议`,
                          evidence: [
                            `- 节点：${picked.title} (${picked.id})`,
                            `- 绑定位置：${picked.bind}`,
                            `- 探测状态：${picked.state} (${picked.detail || '无明细'})`,
                            `- 未恢复告警数：${picked.alerts_firing ?? 0}`,
                            `- 近 6h 发布变更：${picked.recent_changes ?? 0}`
                          ].join('\n')
                        });
                        setPicked(null);
                      }}
                    >
                      小马协同排障
                    </Button>
                  )}
                </Space>
                {picked.kind === 'risk' && (
                  <Alert type="warning" showIcon message="待收口边界项" description="公网部署前请确认绑定范围与访问凭据策略。" />
                )}
              </div>
            )}
          </Drawer>
        </div>

        <Card title="本视图状态与链路" style={{ flex: '0 0 300px' }} styles={{ body: { padding: 12 } }}>
          {!data || !view ? null : (
            <>
              <div className="flex flex-wrap gap-2" style={{ marginBottom: 10 }}>
                {viewDownNodes.length === 0 ? (
                  <Tag color="green">当前视图：全部正常</Tag>
                ) : (
                  viewDownNodes.map(n => (
                    <Tag
                      color="red"
                      key={n.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setPicked(n)}
                    >
                      {n.title} 异常
                    </Tag>
                  ))
                )}
                {data.nodes
                  .filter(n => (n.alerts_firing ?? 0) > 0 && viewNodeIds.has(n.id))
                  .map(n => (
                    <Tag
                      color="volcano"
                      key={`al-${n.id}`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setPicked(n)}
                    >
                      {n.title} 告警×{n.alerts_firing}
                    </Tag>
                  ))}
              </div>
              <div style={{ maxHeight: 400, overflowY: 'auto' }}>
                {view.edges.map((e, idx) => (
                  <div
                    key={`${idx}-${e.from}-${e.to}-${e.label}`}
                    className="flex items-center justify-between"
                    style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}
                  >
                    <span
                      className="zb-text-caption"
                      style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 185 }}
                    >
                      {byId.get(e.from)?.title} → {byId.get(e.to)?.title}
                    </span>
                    <span
                      className="zb-text-micro"
                      style={{ fontFamily: 'var(--zb-font-mono)', color: 'var(--zb-text-3)' }}
                    >
                      {e.label}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
