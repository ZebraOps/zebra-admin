import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Drawer, Input, Popconfirm, Switch, Tag, message } from 'antd';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CloseOutlined, HistoryOutlined, PlusOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';

import { useXiaomaStore } from '@/store/xiaoma';
import { createPortal } from 'react-dom';

/**
 * 全局运维助手「小马」的对话抽屉。
 * 入口按钮在顶栏（GlobalHeader 的机器人图标），这里只负责抽屉与 SSE 消费。
 */

type Msg = { role: 'user' | 'assistant'; content: string };
type ToolActivity = {
  id: string; tool: string; status: 'running' | 'done' | 'error';
  http?: number | null; t0: number; t1?: number;
  approvalId?: number | null; approvalAction?: string | null;
  approvalState?: 'running' | 'done' | 'failed' | 'rejected';
};
type SessionRow = { id: number; title: string; created_at: string; message_count: number };

function token(): string {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    return raw ? (JSON.parse(raw) as string) : '';
  } catch {
    return '';
  }
}

export default function Xiaoma() {
  const open = useXiaomaStore((s) => s.open);
  const setOpen = useXiaomaStore((s) => s.setOpen);
  const [input, setInput] = useState('');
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
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const sessionRef = useRef<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ── 抽屉宽度：拖左边缘调整，下限 360px，上限 45% 视口宽 ─────────────
  const MIN_W = 360;
  const MAX_RATIO = 0.45;
  const capW = () => Math.round(window.innerWidth * MAX_RATIO);
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('zb-xiaoma-width'));
    return Math.min(Math.max(Number.isFinite(saved) && saved >= MIN_W ? saved : 460, MIN_W), capW());
  });

  useEffect(() => {
    const onWinResize = () => setWidth((w) => Math.min(w, capW()));
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    // 用 window 监听而不是 pointer capture：#root 有 isolation:isolate，
    // 把手要 portal 到 body 才能压住 antd 的 Drawer，跨 portal 的 capture 不可靠。
    const onMove = (ev: PointerEvent) => {
      setWidth(Math.min(Math.max(startW + (startX - ev.clientX), MIN_W), capW()));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.body.classList.remove('zb-resizing');
      setWidth((w) => {
        localStorage.setItem('zb-xiaoma-width', String(w));
        return w;
      });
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
    if (showHistory) void loadSessions();
  }, [showHistory, loadSessions]);

  const openSession = async (id: number) => {
    try {
      const r = await fetch(`/assistant/sessions/${id}/messages`, {
        headers: { Authorization: `Bearer ${token()}` }
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = await r.json();
      const items = (body.items || []).filter((m: any) => m.role === 'user' || m.role === 'assistant');
      setMsgs(items.map((m: any) => ({ role: m.role, content: m.content })));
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
      if (items.length) setMsgs(items.map((m: any) => ({ role: m.role, content: m.content })));
    } catch {
      /* 回填失败不影响主流程 */
    }
  }, []);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    setTools([]);
    setMsgs((m) => [...m, { role: 'user', content: text }]);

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
          allow_write: allowWrite
        })
      });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);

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
              else if (evt === 'error') answer = `出错了：${data.detail}`;
            }
          }
        }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: answer || '（没有返回内容）', skills: usedSkills } as any]);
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
  }, [input, busy, syncMessages]);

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
          body: JSON.stringify({ approve, by: 'xiaoma-panel' })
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

  // 「失败」要分两种：后面同名工具又成功了的＝自动重试成功（不影响结果），
  // 只有到最后都没补上的才算真失败。否则头部一直挂红，看着像每次都出问题。
  const fails = tools.filter((t) => t.status === 'error');
  const hardFails = fails.filter((t) => {
    const idx = tools.indexOf(t);
    return !tools.slice(idx + 1).some((x) => x.tool === t.tool && x.status === 'done');
  });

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
            <span className={`zb-xm-state${busy ? ' is-run' : hardFails.length ? ' is-warn' : ''}`}>
              <i /> {busy ? '正在干活' : hardFails.length ? '有失败' : '待命'}
            </span>
            <span className="zb-xm-head__sess">{sessionId ? `会话 #${sessionId}` : '新对话'}</span>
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
              onClick={() => setShowHistory((v) => !v)}
            >
              历史
            </Button>
            <Popconfirm title="开一段新对话？当前这轮上下文会清空" okText="新对话" cancelText="取消" onConfirm={newSession}>
              <Button size="small" type="text" icon={<PlusOutlined />}>新对话</Button>
            </Popconfirm>
          </div>
        }
      >
        <div className="flex h-full flex-col">
          {showHistory ? (
            <div className="flex-1 overflow-auto">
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
                  <div className="zb-text-caption text-slate-500">
                    点一条就接着聊：小马会带上那段对话的上下文（当前会话 #{sessionId ?? '—'}）
                  </div>
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => void openSession(s.id)}
                      className={`cursor-pointer rounded-lg border px-3 py-2 hover:zb-acc-border-soft hover:zb-acc-bg-softer ${
                        s.id === sessionId ? 'zb-acc-border-soft zb-acc-bg-softer' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate zb-text-ui text-slate-800">{s.title || '（未命名）'}</span>
                        <Tag className="!m-0 zb-text-micro">{s.message_count} 条</Tag>
                      </div>
                      <div className="mt-0.5 zb-text-micro text-slate-400">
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
                    {m.role === 'assistant' && Array.isArray((m as any).skills) && (m as any).skills.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(m as any).skills.map((s: string) => (
                          <Tag key={s} color="purple" className="zb-text-micro">用过技能 {s}</Tag>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {tools.length > 0 ? (
                  <div className="zb-xm-run">
                    <div className="zb-xm-run__head">
                      <span className={`zb-xm-dot ${tools.some((t) => t.status === 'running') ? 'is-run' : hardFails.length ? 'is-err' : 'is-ok'}`} />
                      <span className="zb-xm-run__title">
                        {tools.some((t) => t.status === 'running')
                          ? '正在调用工具'
                          : hardFails.length
                            ? `调用了 ${tools.length} 个工具，${hardFails.length} 个失败`
                            : fails.length
                              ? `调用了 ${tools.length} 个工具，${fails.length} 步重试后成功`
                              : `调用了 ${tools.length} 个工具`}
                      </span>
                      <span className="zb-xm-run__sum">
                        {(() => {
                          const done = tools.filter((t) => t.t1);
                          if (!done.length) return '计时中';
                          const ms = done.reduce((a, t) => a + (t.t1! - t.t0), 0);
                          return `${done.length} 步 · ${(ms / 1000).toFixed(1)}s`;
                        })()}
                      </span>
                    </div>
                    <ol className="zb-xm-steps">
                      {tools.map((t) => {
                        const retried = t.status === 'error'
                          && tools.slice(tools.indexOf(t) + 1).some((x) => x.tool === t.tool && x.status === 'done');
                        return (
                        <li key={t.id} className={`zb-xm-step ${retried ? 'is-retried' : `is-${t.status}`}`}>
                          <span className="zb-xm-dot" />
                          <code className="zb-xm-step__name">{t.tool}</code>
                          <span className="zb-xm-step__meta">
                            {retried ? '重试已成功' : t.http != null ? `HTTP ${t.http}` : t.status === 'running' ? '进行中' : ''}
                            {t.t1 ? ` · ${((t.t1 - t.t0) / 1000).toFixed(1)}s` : ''}
                          </span>
                        </li>
                        );
                      })}
                    </ol>
                  </div>
                ) : null}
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
                {busy ? (
                  <div className="zb-xm-thinking">
                    <span className="zb-xm-dot is-run" />
                    小马在想，读到哪说到哪
                  </div>
                ) : null}
              </div>
            )}
          </div>
          )}
          {!showHistory && (
            <div className="zb-xm-composer">
              <div className="zb-xm-composer__box">
                <Input.TextArea
                  className="zb-xm-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={sessionId ? `接着会话 #${sessionId} 说…` : '输入问题，Enter 发送，Shift+Enter 换行'}
                  autoSize={{ minRows: 1, maxRows: 5 }}
                  onPressEnter={(e) => {
                    if (!e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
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
      </Drawer>
      )}
      {open && createPortal(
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
            setWidth(w);
            localStorage.setItem('zb-xiaoma-width', String(w));
          }}
        />,
        document.body
      )}
    </>
  );
}
