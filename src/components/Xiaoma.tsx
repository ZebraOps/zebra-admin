import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Dropdown, Input, Popconfirm, Switch, Tag, Tooltip, message } from 'antd';
import type { MenuProps } from 'antd';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AudioMutedOutlined, AudioOutlined, CloseOutlined, DownOutlined, FileTextOutlined,
  ArrowLeftOutlined, HistoryOutlined, LoadingOutlined, PaperClipOutlined, PlusOutlined, RobotOutlined,
  SendOutlined, StopOutlined,
} from '@ant-design/icons';
import XiaomaMascot from './XiaomaMascot';
import ZbAvatar from './ZbAvatar';
import { useAuthStore } from '@/store/auth';
import { readAuthToken } from '@/utils/storage';

import { useXiaomaStore } from '@/store/xiaoma';
import { fetchDiagnosisContext } from '@/service/api/publish/k8s-cluster';
import { createPortal } from 'react-dom';

/**
 * 全局运维助手「小马」的对话抽屉。
 * 入口按钮在顶栏（GlobalHeader 的机器人图标），这里只负责抽屉与 SSE 消费。
 */

type Usage = {
  prompt_tokens: number;
  completion_tokens: number;
  cost: number;
  calls: number;
  latency_ms: number;
};
type Msg = {
  role: 'user' | 'assistant';
  content: string;
  /** 本轮的模型用量（后端 usage 事件；历史会话里只有总数） */
  usage?: Usage;
  /** 从会话历史恢复时，后端只存了「这一条回答的总 token」 */
  totalTokens?: number;
};
type ToolActivity = {
  id: string; tool: string; status: 'running' | 'done' | 'error';
  http?: number | null; t0: number; t1?: number;
  approvalId?: number | null; approvalAction?: string | null;
  approvalState?: 'running' | 'done' | 'failed' | 'rejected';
};
type SessionRow = { id: number; title: string; created_at: string; message_count: number };

/** 模型下拉用：/assistant/models 返回的结构（只取要用的字段） */
type ModelRow = { id: number; provider: string; model: string; enabled: boolean; is_default?: boolean };
/** 已上传的附件（后端只保留 1 小时，重启失效） */
type Attachment = { id: string; name: string; size: number; chars: number };

/** 回答长度档位：落到后端的 max_tokens（不是装饰——字少了答案真的会短） */
type Effort = 'low' | 'mid' | 'high';
const EFFORT_TOKENS: Record<Effort, number> = { low: 1024, mid: 2048, high: 4096 };
const EFFORT_LABEL: Record<Effort, string> = { low: '低', mid: '中', high: '高' };

/** 浏览器语音识别（Chrome/Edge 有，Firefox 没有）；只取用得到的字段 */
type SpeechRec = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void;
};

function token(): string {
  return readAuthToken();
}

export default function Xiaoma() {
  const open = useXiaomaStore((s) => s.open);
  const setOpen = useXiaomaStore((s) => s.setOpen);
  const pendingDiagnosis = useXiaomaStore((s) => s.pendingDiagnosis);
  const setPendingDiagnosis = useXiaomaStore((s) => s.setPendingDiagnosis);
  // 首页「小马」页签登记的容器：有它就内嵌渲染，没有就走抽屉
  const inlineEl = useXiaomaStore((s) => s.inlineEl);
  const userInfo = useAuthStore((s) => s.userInfo);
  const [input, setInput] = useState('');
  // 机器人只在「对话框被激活」时出现：指针落进输入框、正在输入、正在听、正在回。
  // 一直杵在那儿反而抢注意力，也显得页面是空的还在说话。
  const [inputFocused, setInputFocused] = useState(false);
  const blurTimer = useRef<number | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [tools, setTools] = useState<ToolActivity[]>([]);
  const [busy, setBusy] = useState(false);
  // 写模式默认开：能不能真改由 RBAC（谁有这个权限点）+ 审批卡（你按一下）决定，
  // 这个开关只决定「模型能不能看到写动作」，所以默认开着更省事；关掉的用途是排障时排除写干扰。
  const [allowWrite, setAllowWrite] = useState<boolean>(() => {
    const saved = localStorage.getItem('zb-xiaoma-allow-write');
    return saved === null ? true : saved === '1';
  });
  const [showHistory, setShowHistory] = useState(false);
  // 首页内嵌时没有抽屉标题栏，历史入口得放在输入框上；默认收起
  const [recentOpen, setRecentOpen] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const sessionRef = useRef<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ── 模型切换 + 附件 ────────────────────────────────────────────────
  // 模型：id 存 localStorage，重开面板还是上次选的；不存在该 id 时回落到默认模型
  const [models, setModels] = useState<ModelRow[]>([]);
  const [modelId, setModelId] = useState<number | null>(() => {
    const saved = localStorage.getItem('zb-xiaoma-model');
    return saved ? Number(saved) : null;
  });
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const isStubModel = (m: ModelRow) => m.provider === 'stub' || /^stub/i.test(m.model);
  const currentModel = models.find((m) => m.id === modelId);
  const defaultModel = models.find((m) => m.is_default && !isStubModel(m)) ?? models.find((m) => m.is_default);
  // 胶囊内保持紧凑不截断：默认态用圆点表达，不再加「（默认）」长尾巴把工具条顶挤
  const modelLabel = currentModel ? currentModel.model
    : defaultModel ? defaultModel.model : '默认模型';

  useEffect(() => {
    // inline（首页内嵌）没有 open 这个状态，别用 open 当加载条件，否则模型列表永远不拉
    if ((!open && !inlineEl) || models.length) return;
    void (async () => {
      try {
        const r = await fetch('/assistant/models', { headers: { Authorization: `Bearer ${token()}` } });
        if (!r.ok) return;
        const body = await r.json();
        const rows: ModelRow[] = (body.items || []).filter((m: ModelRow) => m.enabled);
        setModels(rows);
        // 上次选的模型被删/被停用 → 回到默认
        if (modelId && !rows.some((m) => m.id === modelId)) {
          setModelId(null);
          localStorage.removeItem('zb-xiaoma-model');
        }
      } catch { /* 拿不到模型列表就按默认模型走，不打扰用户 */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inlineEl]);

  const modelMenu: MenuProps['items'] = (() => {
    const prodByProvider = new Map<string, ModelRow[]>();
    const stubRows: ModelRow[] = [];
    for (const m of models) {
      if (isStubModel(m)) {
        stubRows.push(m);
        continue;
      }
      const arr = prodByProvider.get(m.provider) || [];
      arr.push(m);
      prodByProvider.set(m.provider, arr);
    }
    const items: NonNullable<MenuProps['items']> = [];
    prodByProvider.forEach((rows, provider) => {
      items.push({ key: `p-${provider}`, type: 'group', label: provider, children: rows.map((m) => ({
        key: String(m.id),
        label: (
          <span className="flex items-center justify-between gap-6">
            <span>{m.model}{m.is_default ? ' · 默认' : ''}</span>
            {(m.id === modelId || (!modelId && m.is_default)) ? <span className="zb-text-micro zb-text-accent">当前</span> : null}
          </span>
        ),
      })) });
    });
    if (stubRows.length > 0) {
      items.push({
        key: 'p-stub',
        type: 'group',
        label: '本地测试桩（仅联调用）',
        children: stubRows.map((m) => ({
          key: String(m.id),
          label: (
            <span className="flex items-center justify-between gap-6" style={{ opacity: 0.72 }}>
              <span>{m.model}</span>
              {m.id === modelId ? <span className="zb-text-micro zb-text-accent">当前</span> : null}
            </span>
          ),
        })),
      });
    }
    items.push({ type: 'divider' });
    items.push({
      key: 'effort-group',
      type: 'group',
      label: '回答长度（max_tokens）',
      children: (['low', 'mid', 'high'] as Effort[]).map((v) => ({
        key: `effort:${v}`,
        label: (
          <span className="flex items-center justify-between gap-6">
            <span>{EFFORT_LABEL[v]}　{v === 'low' ? '简短' : v === 'mid' ? '适中' : '详细'}</span>
            <span className="zb-text-micro" style={{ opacity: 0.6 }}>{EFFORT_TOKENS[v]}</span>
          </span>
        ),
      })),
    });
    items.push({ type: 'divider' });
    items.push({ key: 'default', label: '跟随默认模型' });
    return items;
  })();

  const onPickModel: MenuProps['onClick'] = ({ key }) => {
    if (String(key).startsWith('effort:')) {
      pickEffort(String(key).slice(7) as Effort);
      return;
    }
    if (key === 'default') {
      setModelId(null);
      localStorage.removeItem('zb-xiaoma-model');
      return;
    }
    const id = Number(key);
    setModelId(id);
    localStorage.setItem('zb-xiaoma-model', String(id));
  };

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append('file', f, f.name);
        const r = await fetch('/assistant/files', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token()}` },
          body: fd,
        });
        const body = await r.json().catch(() => ({}));
        if (!r.ok) {
          message.error(body.detail || body.message || `上传失败（HTTP ${r.status}）`);
          continue;
        }
        setAttachments((prev) => [...prev.filter((x) => x.id !== body.id), body as Attachment]);
      }
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // ── 回答长度 + 语音输入 ───────────────────────────────────────────
  const [effort, setEffort] = useState<Effort>(() => {
    const saved = localStorage.getItem('zb-xiaoma-effort');
    return saved === 'low' || saved === 'high' ? saved : 'mid';
  });
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRec | null>(null);
  const baseInputRef = useRef('');

  const mascotState: 'idle' | 'thinking' | 'listening' = busy ? 'thinking' : listening ? 'listening' : 'idle';
  const botVisible = inputFocused || input.trim() !== '' || listening || busy;

  /**
   * 机器人旁边的两行字。
   *
   * 原则：只在「用户能感知到的状态」上变，不按秒乱跳——文案频繁闪会让人以为页面在抽风。
   * 内容尽量说实话（读的是真实数据、写操作要批），别写成营销语。
   */
  const botCopy = (() => {
    if (busy) {
      return { title: '正在读现场…', hint: '查到什么说什么，没查到的会直说' };
    }
    if (listening) {
      return { title: '在听', hint: '说完点一下麦克风；识别错字可以直接改' };
    }
    const text = input.trim();
    if (!text) {
      return sessionId
        ? { title: `接着 #${sessionId} 聊`, hint: '上下文还在，不用重复背景' }
        : { title: '我是小马，平台里的事问我', hint: '读的是真实数据；要改动只会提议，批准在你手上' };
    }
    if (/^(hi|hello|你好|在吗|在不在)/i.test(text)) {
      return { title: '在。说事吧', hint: '集群、发布、审计、日志，都能直接问' };
    }
    if (/为什么|为啥|怎么|咋|failed|失败|报错|error/i.test(text)) {
      return { title: '要查原因？', hint: '我会先看现场证据，再给结论——不给猜测' };
    }
    if (/删|重启|回滚|改|更新|执行/.test(text)) {
      return { title: '这是写操作', hint: `会先出 dry-run 预览，你点确认才动（当前${allowWrite ? '允许写' : '只读'}）` };
    }
    if (text.length > 80) {
      return { title: '信息够了', hint: 'Enter 发送，Shift+Enter 换行' };
    }
    return { title: '继续说，我在听', hint: '带上集群名或服务名，查得更准' };
  })();

  const pickEffort = (v: Effort) => {
    setEffort(v);
    localStorage.setItem('zb-xiaoma-effort', v);
  };

  // 语音输入：浏览器自带识别，不做后端录音（省一个上传链路；识别不准的锅也让浏览器背）
  const toggleVoice = () => {
    if (listening) {
      recRef.current?.stop();
      recRef.current = null;
      setListening(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      message.info('当前浏览器不支持语音输入（Chrome / Edge 可用）');
      return;
    }
    const rec = new Ctor();
    rec.lang = navigator.language || 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    baseInputRef.current = input ? `${input.trim()} ` : '';
    rec.onresult = (e) => {
      let text = '';
      for (let i = 0; i < e.results.length; i += 1) {
        const item = e.results[i];
        if (item && item[0]) text += item[0].transcript;
      }
      if (text) setInput(baseInputRef.current + text);
    };
    rec.onerror = (e) => {
      if (e.error !== 'no-speech') message.warning(`语音识别出错：${e.error}`);
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
      recRef.current = null;
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  };

  // ── 抽屉宽度：桌面下限 380px / 上限 48% 视口宽；窄屏（<768px）自动铺满视口宽且不覆盖桌面偏好 ──
  const MIN_W = 380;
  const MAX_RATIO = 0.48;
  const [viewportW, setViewportW] = useState<number>(() => window.innerWidth);
  const [preferredW, setPreferredW] = useState<number>(() => {
    const saved = Number(localStorage.getItem('zb-xiaoma-width'));
    // 兼容清理：旧版窄屏曾误把 162px 写进 localStorage，小于 MIN_W 一律回退 460
    if (!Number.isFinite(saved) || saved < MIN_W) {
      localStorage.removeItem('zb-xiaoma-width');
      return 460;
    }
    return saved;
  });

  const isNarrowViewport = viewportW < 768;
  const capW = useCallback(
    (vw = window.innerWidth) => Math.max(MIN_W, Math.round(vw * MAX_RATIO)),
    []
  );
  const width = isNarrowViewport
    ? viewportW
    : Math.min(Math.max(preferredW, MIN_W), capW(viewportW));

  useEffect(() => {
    const onWinResize = () => setViewportW(window.innerWidth);
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isNarrowViewport) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    let latestW = startW;
    const onMove = (ev: PointerEvent) => {
      latestW = Math.min(Math.max(startW + (startX - ev.clientX), MIN_W), capW());
      setPreferredW(latestW);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('zb-resizing');
      localStorage.setItem('zb-xiaoma-width', String(latestW));
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    document.body.classList.add('zb-resizing');
  };

  // 打开抽屉时用服务端记录回填一次：上次如果流断了，这里能把答案捞回来
  useEffect(() => {
    if (open && sessionId) void syncMessages(sessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, tools]);

  const loadSessions = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const r = await fetch('/assistant/sessions', { headers: { Authorization: `Bearer ${token()}` } });
      const body = await r.json();
      setSessions(body.items || []);
    } catch (e: any) {
      message.error(`历史加载失败：${e.message}`);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // 打开历史面板时才拉列表，避免每次开抽屉都发请求
  useEffect(() => {
    if (showHistory || recentOpen) void loadSessions();
  }, [showHistory, recentOpen, loadSessions]);

  const openSession = async (id: number) => {
    try {
      const r = await fetch(`/assistant/sessions/${id}/messages`, {
        headers: { Authorization: `Bearer ${token()}` }
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      const items = (body.items || []).filter((m: any) => m.role === 'user' || m.role === 'assistant');
      setMsgs(items.map((m: any) => ({ role: m.role, content: m.content,
        usage: m.role === 'assistant' && m.usage ? m.usage as Usage : undefined,
        totalTokens: m.role === 'assistant' && m.tokens > 0 ? m.tokens : undefined })));
      sessionRef.current = id;
      setSessionId(id);
      setTools([]);
      setShowHistory(false);
      message.success(`已接上会话 #${id}，接下来会带着这段上下文`);
    } catch (e: any) {
      message.error(`打开会话失败：${e.message}`);
    }
  };

  const newSession = () => {
    sessionRef.current = null;
    setSessionId(null);
    setMsgs([]);
    setTools([]);
    setInput('');
    setAttachments([]);
    setShowHistory(false);
  };

  /** 以服务端为准回填对话：流式偶发丢事件时，界面不会停在「我发了一句、没有回音」。 */
  const syncMessages = useCallback(async (sid: number) => {
    try {
      const r = await fetch(`/assistant/sessions/${sid}/messages`, {
        headers: { Authorization: `Bearer ${token()}` }
      });
      if (!r.ok) return;
      const body = await r.json();
      const items = (body.items || []).filter((m: any) => m.role === 'user' || m.role === 'assistant');
      if (items.length) setMsgs(items.map((m: any) => ({
        role: m.role,
        content: m.role === 'assistant' && !String(m.content || '').trim()
          ? '（未返回正文结论，可追问「请汇总上述工具排查结论」）'
          : m.content,
        usage: m.role === 'assistant' && m.usage ? m.usage as Usage : undefined,
        totalTokens: m.role === 'assistant' && m.tokens > 0 ? m.tokens : undefined
      })));
    } catch {
      /* 回填失败不影响主流程 */
    }
  }, []);

  // 任意页面调用 setPendingDiagnosis 后，这里自动把小马叫起来并把问题发出去
  useEffect(() => {
    const req = pendingDiagnosis;
    if (!req || busy) return;
    const rawLoc: Record<string, unknown> = {
      source: req.source,
      cluster_id: req.cluster_id,
      namespace: req.namespace,
      workload: req.workload,
      workload_kind: req.workload_kind,
      pod: req.pod,
      task_id: req.task_id,
      alert_id: req.alert_id,
      job_id: req.job_id,
      run_id: req.run_id,
      trace_id: req.trace_id,
      service: req.service
    };
    const cleanLoc = Object.fromEntries(Object.entries(rawLoc).filter(([, v]) => v !== undefined && v !== ''));
    const ctx = JSON.stringify(cleanLoc);
    const base = req.question || '帮我看看这个问题';
    const evidenceBlock = req.evidence ? `\n\n[现场证据]\n${req.evidence}` : '';
    setPendingDiagnosis(null);
    // k8s 类问题先取服务端组装的现场（工作负载/Pod/事件/日志尾），小马不用再自己拼
    if (req.cluster_id && (req.source === 'k8s_pod' || req.source === 'k8s_workload')) {
      void (async () => {
        try {
          const c = await fetchDiagnosisContext(req.cluster_id as number, {
            namespace: req.namespace,
            workload: req.workload,
            kind: req.workload_kind,
            pod: req.pod
          });
          void send(`${base}${evidenceBlock}

${c?.summary || ''}

[定位] ${ctx}`);
        } catch {
          void send(`${base}${evidenceBlock}

[定位] ${ctx}`);
        }
      })();
      return;
    }
    void send(`${base}${evidenceBlock}

[定位] ${ctx}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingDiagnosis, busy]);

  const send = useCallback(async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || busy) return;
    const fileIds = attachments.map((a) => a.id);
    const fileNames = attachments.map((a) => a.name);
    setInput('');
    window.requestAnimationFrame(() => setInput(''));
    setAttachments([]);
    setBusy(true);
    setTools([]);
    setMsgs((m) => [...m, {
      role: 'user',
      content: fileNames.length ? `${text}\n\n📎 ${fileNames.join('、')}` : text,
    }]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let answer = '';
    try {
      const resp = await fetch('/assistant/chat', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({
          message: text,
          session_id: sessionRef.current,
          page_ctx: { path: window.location.pathname },
          allow_write: allowWrite,
          model_id: modelId ?? undefined,
          max_tokens: EFFORT_TOKENS[effort],
          attachments: fileIds.length ? fileIds : undefined
        })
      });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);

      let usage: Usage | undefined;
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let usedSkills: string[] = [];
      let evt = 'message';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) evt = line.slice(6).trim();
            else if (line.startsWith('data:')) {
              const data = JSON.parse(line.slice(5).trim() || '{}');
              if (evt === 'session') {
                sessionRef.current = data.session_id;
                setSessionId(data.session_id);
              }
              else if (evt === 'tool_start')
                setTools((t) => [...t, { id: `${data.tool}-${t.length}`, tool: data.tool, status: 'running', t0: Date.now() }]);
              else if (evt === 'tool_end')
                setTools((t) => t.map((x, i) => (i === t.length - 1 ? {
                  ...x,
                  status: data.error ? 'error' : 'done',
                  http: data.http_status,
                  t1: Date.now(),
                  approvalId: data.pending_approval ? data.approval_id : null,
                  approvalAction: data.pending_approval ? data.action : null
                } : x)));
              else if (evt === 'skill') usedSkills = (data.preloaded || []) as string[];
              else if (evt === 'answer') answer = data.content || '';
              else if (evt === 'usage') usage = data as Usage;
              else if (evt === 'error') answer = `出错了：${data.detail}`;
            }
          }
        }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: answer || '（没有返回内容）', skills: usedSkills, usage } as any]);
    } catch (e: any) {
      // 用户点了「停止」：这是主动断流，不是故障，不要弹红色 toast
      if (e?.name === 'AbortError') {
        setMsgs((m) => [...m, {
          role: 'assistant',
          content: '已停止本轮接收。小马那边可能还在跑已经批准的动作，结果会写进审计。'
        }]);
      } else {
        message.error(`小马不可用：${e.message}`);
        setMsgs((m) => [...m, { role: 'assistant', content: `连接失败：${e.message}` }]);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      if (sessionRef.current) void syncMessages(sessionRef.current);
    }
  }, [input, busy, syncMessages, attachments, modelId, allowWrite, effort]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  /** 对话框里的审批卡：一轮里所有待批的写单只出现一张卡，点一次全部处理。
   *  控制面接口挂在 /agent/api 下（vite 把 /agent 前缀剥掉转 4125）。 */
  const decideApprovals = useCallback(async (ids: number[], approve: boolean) => {
    if (!ids.length) return;
    let poll: number | undefined;
    let failed = false;
    try {
      for (const id of ids) {
        const r = await fetch(`/agent/api/approvals/${id}/decide`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
          body: JSON.stringify({ approve, by: userInfo?.userName || 'xiaoma-panel' })
        });
        if (!r.ok) throw new Error(`审批单 ${id}：HTTP ${r.status}`);
      }
      setTools((t) => t.map((x) => (x.approvalId && ids.includes(x.approvalId)
        ? { ...x, approvalState: approve ? 'running' : 'rejected' } : x)));
      if (!approve) {
        message.info(ids.length > 1 ? `已驳回 ${ids.length} 张，都不执行` : '已驳回，这次不执行');
        return;
      }
      message.success(ids.length > 1 ? `已批准 ${ids.length} 张，正在逐个执行` : '已批准，正在执行');
      const sid = sessionRef.current;
      if (!sid) return;
      setBusy(true);
      // 边执行边用服务端记录回填：SSE 万一断在半路，答案也不会丢，卡片状态也能落地
      poll = window.setInterval(() => { void syncMessages(sid); }, 4000);
      const res = await fetch('/assistant/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ session_id: sid, approval_ids: ids,
          page_ctx: { path: window.location.pathname } })
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let evt = '';
      let answer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const chunks = buf.split('\n\n');
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) evt = line.slice(6).trim();
            else if (line.startsWith('data:')) {
              const data = JSON.parse(line.slice(5).trim() || '{}');
              if (evt === 'tool_start') setTools((t) => [...t, { id: `${data.tool}-${t.length}`, tool: data.tool, status: 'running', t0: Date.now() }]);
              else if (evt === 'tool_end') setTools((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, status: data.error ? 'error' : 'done', http: data.http_status, t1: Date.now() } : x)));
              else if (evt === 'answer') answer = data.content || '';
              else if (evt === 'error') answer = `执行失败：${data.detail}`;
            }
          }
        }
      }
      if (answer) setMsgs((m) => [...m, { role: 'assistant', content: answer }]);
    } catch (e: any) {
      failed = true;
      message.error(`审批失败：${e.message}`);
    } finally {
      if (poll) window.clearInterval(poll);
      // 「已批准」不等于「已执行完」：这里按执行结果收口，否则用户只能干等
      setTools((t) => t.map((x) => (x.approvalId && ids.includes(x.approvalId) && x.approvalState === 'running'
        ? { ...x, approvalState: failed ? 'failed' : 'done' } : x)));
      setBusy(false);
      if (sessionRef.current) void syncMessages(sessionRef.current);
    }
  }, [syncMessages]);

  // 抽屉和首页内嵌用的是同一份对话主体：抽成变量，两边都渲染它，逻辑只有一处
  const content = (
    <>
        <div className="flex h-full flex-col">
          {showHistory ? (
            <div className="flex-1 overflow-auto zb-xm-hist">
              {/* 内嵌模式没有抽屉标题栏，这一条是唯一的返回路径 */}
              <div className="zb-xm-hist__bar">
                <Button
                  size="small"
                  type="text"
                  icon={<ArrowLeftOutlined />}
                  onClick={() => setShowHistory(false)}
                >
                  返回对话
                </Button>
              </div>
              {loadingHistory ? (
                <div className="zb-xm-skel">
                  <div className="zb-xm-skel__row" />
                  <div className="zb-xm-skel__row" />
                  <div className="zb-xm-skel__row" />
                </div>
              ) : sessions.length === 0 ? (
                <div className="zb-xm-blank">
                  <div className="zb-xm-blank__t">还没有历史对话</div>
                  <div className="zb-xm-blank__d">发出第一句之后，这里会按时间列出来，点一条就带着上下文接着聊。</div>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="zb-xm-hist__title">历史会话</div>
                  <div className="zb-text-caption text-[var(--zb-text-3)]">
                    点一条就接着聊：小马会带上那段对话的上下文（当前会话 #{sessionId ?? '—'}）
                  </div>
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => void openSession(s.id)}
                      className={`cursor-pointer rounded-lg border px-3 py-2 transition-colors ${
                        s.id === sessionId
                          ? 'border-[var(--zb-accent)] bg-[var(--zb-surface2)]'
                          : 'border-[var(--zb-border)] bg-[var(--zb-surface)] hover:bg-[var(--zb-surface2)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate zb-text-ui text-[var(--zb-text-1)]">{s.title || '（未命名）'}</span>
                        <Tag className="!m-0 zb-text-micro">{s.message_count} 条</Tag>
                      </div>
                      <div className="mt-0.5 zb-text-micro text-[var(--zb-text-3)]">
                        #{s.id} · {String(s.created_at).slice(0, 19).replace('T', ' ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <div ref={listRef} className="zb-xm-thread">
            {msgs.length === 0 ? (
              <div className="zb-xm-starter">
                <div className="zb-xm-starter__t">问它现场的情况，不用先想好句式</div>
                <div className="zb-xm-starter__d">读的是真实数据；涉及改动的，它只能提议，批准在你手上。</div>
                <div className="zb-xm-starter__list">
                  {[
                    '现在集群里有哪些 pod 没就绪？',
                    '最近一次发布失败，卡在哪一步？',
                    '今天有多少条写操作在等审批？',
                    '哪个服务最近 5xx 最多？'
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="zb-xm-chip"
                      onClick={() => setInput(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {msgs.map((m, i) => (
                  <div key={i} className={`zb-xm-turn ${m.role === 'user' ? 'is-me' : 'is-bot'}`}>
                    {m.role === 'assistant' && (
                      <span className="zb-xm-face" aria-hidden="true">
                        <XiaomaMascot size="xs" state="idle" />
                      </span>
                    )}
                    <div className="zb-xm-turn__body">
                    <div className={m.role === 'user' ? 'zb-xm-bubble' : 'zb-xm-answer zb-markdown'}>
                      {m.role === 'user' ? m.content : (
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            table: (props) => (
                              <div className="zb-xm-tablewrap">
                                <table {...props} />
                              </div>
                            ),
                            th: (props) => <th {...props} />,
                            td: (props) => <td {...props} />,
                            code: (props) => <code className="zb-xm-code" {...props} />,
                            p: (props) => <p {...props} />,
                            ul: (props) => <ul {...props} />,
                            ol: (props) => <ol {...props} />
                          }}
                        >
                          {m.content}
                        </ReactMarkdown>
                      )}
                    </div>
                    {m.role === 'assistant' && ((m as any).usage || (m as any).totalTokens) && (
                      <div className="zb-xm-usage" title="本轮的模型用量（含工具往返的每一次调用）">
                        {(() => {
                          const u = (m as any).usage as Usage | undefined;
                          if (!u) return `本次回答 ${Number((m as any).totalTokens).toLocaleString()} tokens`;
                          const total = u.prompt_tokens + u.completion_tokens;
                          const secs = u.latency_ms ? (u.latency_ms / 1000).toFixed(1) : null;
                          return [
                            `↑ ${u.prompt_tokens.toLocaleString()}`,
                            `↓ ${u.completion_tokens.toLocaleString()}`,
                            `合计 ${total.toLocaleString()} tokens`,
                            u.cost > 0 ? `¥${u.cost.toFixed(4)}` : null,
                            u.calls > 1 ? `${u.calls} 次模型调用` : null,
                            secs ? `${secs}s` : null
                          ].filter(Boolean).join(' · ');
                        })()}
                      </div>
                    )}
                    {m.role === 'assistant' && Array.isArray((m as any).skills) && (m as any).skills.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(m as any).skills.map((s: string) => (
                          <Tag key={s} color="purple" className="zb-text-micro">用过技能 {s}</Tag>
                        ))}
                      </div>
                    )}
                    </div>
                    {m.role === 'user' && (
                      <ZbAvatar size="xs" name={userInfo?.userName || 'Admin'} seed={userInfo?.avatar} />
                    )}
                  </div>
                ))}
                {tools.some((t) => !t.approvalId) && (
                  <div className="zb-xm-stream" aria-live="polite">
                    {tools.filter((t) => !t.approvalId).slice(-6).map((t) => {
                      const ms = (t.t1 ?? Date.now()) - t.t0;
                      const dur = ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.max(1, ms)}ms`;
                      return (
                        <div key={t.id} className="zb-xm-stream__row">
                          <span className={`zb-xm-stream__dot is-${t.status}`} />
                          <span className="zb-xm-stream__name">{t.tool}</span>
                          <span className="zb-xm-stream__dur">
                            {t.status === 'running' ? '执行中…' : dur}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                {busy && !tools.some((t) => !t.approvalId && t.status === 'running') && (
                  <div className="zb-xm-working" aria-live="polite">
                    <i /><i /><i />
                    <span>小马正在思考并汇总现场证据…</span>
                  </div>
                )}
                {(() => {
                  const pend = tools.filter((t) => t.approvalId && !t.approvalState);
                  const rest = tools.filter((t) => t.approvalId && t.approvalState);
                  const ids = pend.map((t) => t.approvalId!).filter(Boolean);
                  if (!pend.length && !rest.length) return null;
                  const running = rest.some((t) => t.approvalState === 'running');
                  const failedCount = rest.filter((t) => t.approvalState === 'failed').length;
                  const label: Record<string, string> = {
                    running: '执行中…', done: '已完成', failed: '失败', rejected: '已驳回'
                  };
                  return (
                    <div className="zb-xm-approve">
                      <div className="zb-xm-approve__head">
                        <span className={`zb-xm-approve__tag${pend.length ? '' : ' is-done'}`}>
                          {pend.length ? '需要你点一次' : running ? '正在执行' : failedCount ? '有失败' : '已完成'}
                        </span>
                        <span className="zb-xm-approve__count">
                          {pend.length ? `${pend.length} 项待确认` : `${rest.length} 项`}
                        </span>
                      </div>
                      <ul className="zb-xm-approve__list">
                        {[...pend, ...rest].map((t) => (
                          <li key={`ap-${t.approvalId}`} className="zb-xm-approve__row">
                            <code>{t.tool}{t.approvalAction ? ` · ${t.approvalAction}` : ''}</code>
                            {t.approvalState && (
                              <em className={`is-${t.approvalState}`}>{label[t.approvalState]}</em>
                            )}
                          </li>
                        ))}
                      </ul>
                      <div className="zb-xm-approve__body">
                        {pend.length
                          ? '这些都是写操作，一次确认全部处理；批准后按原参数逐个执行并回查结果。'
                          : running
                            ? '正在按顺序执行，每完成一项这里会变状态。'
                            : failedCount
                              ? '有执行失败的单，失败原因见下面的回复。'
                              : '已全部执行完成，结果见下面的回复。'}
                      </div>
                      {pend.length > 0 && (
                        <div className="zb-xm-approve__acts">
                          <Button size="small" type="primary" disabled={busy} onClick={() => void decideApprovals(ids, true)}>
                            {ids.length > 1 ? `全部批准（${ids.length}）` : '批准并执行'}
                          </Button>
                          <Button size="small" disabled={busy} onClick={() => void decideApprovals(ids, false)}>
                            全部驳回
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
          )}
          {!showHistory && (
            <div className="zb-xm-composer">
              {attachments.length > 0 && (
                <div className="zb-xm-files">
                  {attachments.map((a) => (
                    <span key={a.id} className="zb-xm-file" title={`${a.name}（${a.chars} 字符，1 小时后失效）`}>
                      <FileTextOutlined />
                      <span className="zb-xm-file__name">{a.name}</span>
                      <span className="zb-xm-file__size">{Math.max(1, Math.round(a.size / 1024))}KB</span>
                      <CloseOutlined
                        className="zb-xm-file__x"
                        aria-label={`移除 ${a.name}`}
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                      />
                    </span>
                  ))}
                </div>
              )}
              <div className="relative">
                {recentOpen && (
                  <div className="zb-xm-recent">
                    <div className="zb-xm-recent__head">
                      <span>最近 {Math.min(10, sessions.length)} 条对话</span>
                      <span
                        className="zb-xm-recent__more"
                        onClick={() => { setRecentOpen(false); setShowHistory(true); }}
                      >
                        全部历史
                      </span>
                    </div>
                    {loadingHistory && <div className="zb-xm-recent__empty">加载中…</div>}
                    {!loadingHistory && sessions.length === 0 && (
                      <div className="zb-xm-recent__empty">还没有历史对话，发出第一句之后这里会按时间列出来</div>
                    )}
                    {!loadingHistory && sessions.slice(0, 10).map((s) => (
                      <div
                        key={s.id}
                        className={`zb-xm-recent__item${s.id === sessionId ? ' is-cur' : ''}`}
                        onClick={() => { setRecentOpen(false); void openSession(s.id); }}
                      >
                        <span className="zb-xm-recent__t">{s.title || '（未命名）'}</span>
                        <span className="zb-xm-recent__m">
                          #{s.id} · {s.message_count} 条 · {String(s.created_at).slice(5, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="zb-xm-card">
                  {/* 机器人固定在卡片左上角，右边一行随状态变化的文案（不是随机乱跳，见 botCopy）。
                      只有对话框被激活才出现：聚焦 / 有输入 / 正在听 / 正在回。 */}
                  {botVisible && (
                    <div className="zb-xm-botrow">
                      <XiaomaMascot state={mascotState} textLength={input.length} size="sm" />
                      <div className="zb-xm-botcopy">
                        <div className="zb-xm-botcopy__t">{botCopy.title}</div>
                        <div className="zb-xm-botcopy__d">{botCopy.hint}</div>
                      </div>
                    </div>
                  )}
                  <Input.TextArea
                    className="zb-xm-input"
                    value={input}
                    onChange={(e) => {
                      const v = e.target.value;
                      setInput(v === '\n' ? '' : v);
                    }}
                    placeholder={listening
                      ? "正在听…（说完再点一次麦克风）"
                      : sessionId ? `接着会话 #${sessionId} 说…` : "输入问题，Enter 发送，Shift+Enter 换行"}
                    autoSize={{ minRows: 1, maxRows: 5 }}
                    onFocus={() => {
                      // 取消挂起的失焦动作，否则「点回来」之后又被那一次定时器关掉
                      if (blurTimer.current) window.clearTimeout(blurTimer.current);
                      setInputFocused(true);
                    }}
                    // 点「发送」会先 blur 再 click，立刻置 false 会让机器人闪一下再回来
                    onBlur={() => {
                      if (blurTimer.current) window.clearTimeout(blurTimer.current);
                      blurTimer.current = window.setTimeout(() => setInputFocused(false), 150);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  <div className="zb-xm-card__bar">
                    <div className="zb-xm-card__left">
                      <Dropdown
                        menu={{ items: modelMenu, onClick: onPickModel, selectedKeys: modelId ? [String(modelId)] : [] }}
                        trigger={["click"]}
                        placement="topLeft"
                      >
                        <button type="button" className="zb-xm-modelchip" aria-label="切换模型与回答长度" title={`模型：${modelLabel}（回答长度：${EFFORT_LABEL[effort]}）`}>
                          <RobotOutlined style={{ fontSize: 12, color: "var(--zb-accent)", flexShrink: 0 }} />
                          <span className="truncate" style={{ maxWidth: width < 400 ? 74 : width < 440 ? 92 : 116 }}>{modelLabel}</span>
                          <span className="zb-xm-modelchip__tag">{EFFORT_LABEL[effort]}</span>
                          <DownOutlined style={{ fontSize: 10, flexShrink: 0 }} />
                        </button>
                      </Dropdown>
                      <Tooltip title="最近 10 条对话（默认收起）">
                        <Button
                          type="text"
                          className={`zb-xm-tool${width >= 430 ? ' zb-xm-tool--text' : ''}${recentOpen ? ' is-on' : ''}`}
                          icon={<HistoryOutlined />}
                          onClick={() => setRecentOpen((v) => !v)}
                          aria-label="最近对话"
                        >
                          {width >= 430 ? '最近' : null}
                        </Button>
                      </Tooltip>
                      <Tooltip title="上传文件（日志 / YAML / JSON / 代码等文本，≤5MB；PDF、Word、图片暂不支持）">
                        <Button
                          type="text"
                          className="zb-xm-tool"
                          aria-label="上传文件"
                          icon={uploading ? <LoadingOutlined /> : <PaperClipOutlined />}
                          disabled={uploading || busy}
                          onClick={() => fileRef.current?.click()}
                        />
                      </Tooltip>
                      <input
                        ref={fileRef}
                        type="file"
                        multiple
                        hidden
                        accept=".txt,.log,.md,.json,.yaml,.yml,.csv,.tsv,.conf,.cfg,.ini,.properties,.env,.sql,.xml,.html,.sh,.ps1,.py,.go,.js,.ts,.tsx,.java,.toml,.diff,.patch"
                        onChange={(e) => void uploadFiles(e.target.files)}
                      />
                      <Tooltip title={listening ? "停止语音输入" : "语音输入（Chrome / Edge）"}>
                        <Button
                          type="text"
                          className={`zb-xm-tool${listening ? " is-on" : ""}`}
                          aria-label={listening ? "停止语音输入" : "语音输入"}
                          icon={listening ? <AudioMutedOutlined /> : <AudioOutlined />}
                          onClick={toggleVoice}
                        />
                      </Tooltip>
                    </div>
                    <div className="zb-xm-card__right">
                      {busy ? (
                        <Button className="zb-xm-send is-stop" icon={<StopOutlined />} onClick={stop}>
                          停止
                        </Button>
                      ) : (
                        <Button
                          type="primary"
                          className="zb-xm-send"
                          icon={<SendOutlined />}
                          disabled={!input.trim()}
                          onClick={() => void send()}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="zb-xm-composer__foot">
                <label className="zb-xm-write">
                  <Switch
                    size="small"
                    checked={allowWrite}
                    onChange={(v) => {
                      setAllowWrite(v);
                      localStorage.setItem('zb-xiaoma-allow-write', v ? '1' : '0');
                    }}
                  />
                  <span>允许写</span>
                  <em className={allowWrite ? 'is-on' : ''}>{allowWrite ? '开' : '关'}</em>
                </label>
                <span className="zb-xm-note">
                  {allowWrite ? '写操作会先给你一张确认卡，点了才执行' : '关掉后模型看不到写动作，只能查'}
                </span>
              </div>
            </div>
          )}
        </div>
    </>
  );

  return (
    <>
      {open && (
      <Drawer
        open
        className="zb-xiaoma-drawer"
        styles={{ body: { padding: 0 } }}
        title={
          <div className="zb-xm-head">
            <span className="zb-xm-head__name">小马</span>
            <span className={`zb-xm-state${busy ? ' is-run' : ''}`}>
              <i /> {busy ? '正在处理' : '待命'}
            </span>
          </div>
        }
        placement="right"
        width={width}
        onClose={() => setOpen(false)}
        closeIcon={<CloseOutlined />}
        extra={
          <div className="flex items-center gap-1">
            <Button
              size="small"
              type={showHistory ? 'primary' : 'text'}
              icon={<HistoryOutlined />}
              aria-label="历史对话"
              onClick={() => setShowHistory((v) => !v)}
            >
              {width >= 390 ? '历史' : null}
            </Button>
            <Popconfirm title="开一段新对话？当前这轮上下文会清空" okText="新对话" cancelText="取消" onConfirm={newSession}>
              <Button size="small" type="text" icon={<PlusOutlined />} title="新对话" aria-label="新对话" />
            </Popconfirm>
          </div>
        }
      >
        {content}
      </Drawer>
      )}
      {!open && inlineEl && createPortal(<div className="zb-xm-inline">{content}</div>, inlineEl)}
      {open && !isNarrowViewport && createPortal(
        <div
          className="zb-xiaoma-resizer"
          style={{ right: width - 6 }}
          role="separator"
          aria-orientation="vertical"
          aria-label="拖拽调整小马对话宽度"
          title="拖拽调整宽度，双击恢复 460"
          onPointerDown={onResizeStart}
          onDoubleClick={() => {
            const w = Math.min(460, capW());
            setPreferredW(w);
            localStorage.setItem('zb-xiaoma-width', String(w));
          }}
        />,
        document.body
      )}
    </>
  );
}
