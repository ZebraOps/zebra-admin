import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Drawer, Empty, Input, Popconfirm, Spin, Switch, Tag, message } from 'antd';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CloseOutlined, HistoryOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';

import { useXiaomaStore } from '@/store/xiaoma';

/**
 * 全局运维助手「小马」的对话抽屉。
 * 入口按钮在顶栏（GlobalHeader 的机器人图标），这里只负责抽屉与 SSE 消费。
 */

type Msg = { role: 'user' | 'assistant'; content: string };
type ToolActivity = { id: string; tool: string; status: 'running' | 'done' | 'error'; http?: number | null };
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
  const [allowWrite, setAllowWrite] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const sessionRef = useRef<number | null>(null);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // ── 抽屉宽度：拖左边缘调整，下限 360px，上限 45% 视口宽 ─────────────
  const MIN_W = 360;
  const MAX_RATIO = 0.45;
  const capW = () => Math.round(window.innerWidth * MAX_RATIO);
  const [width, setWidth] = useState<number>(() => {
    const saved = Number(localStorage.getItem('zb-xiaoma-width'));
    return Math.min(Math.max(Number.isFinite(saved) && saved >= MIN_W ? saved : 460, MIN_W), capW());
  });
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);

  useEffect(() => {
    const onWinResize = () => setWidth((w) => Math.min(w, capW()));
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  const onResizeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { startX: e.clientX, startW: width };
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.classList.add('zb-resizing');
  };
  const onResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setWidth(Math.min(Math.max(d.startW + (d.startX - e.clientX), MIN_W), capW()));
  };
  const onResizeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    document.body.classList.remove('zb-resizing');
    setWidth((w) => {
      localStorage.setItem('zb-xiaoma-width', String(w));
      return w;
    });
  };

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

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setBusy(true);
    setTools([]);
    setMsgs((m) => [...m, { role: 'user', content: text }]);

    let answer = '';
    try {
      const resp = await fetch('/assistant/chat', {
        method: 'POST',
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
                setTools((t) => [...t, { id: `${data.tool}-${t.length}`, tool: data.tool, status: 'running' }]);
              else if (evt === 'tool_end')
                setTools((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, status: data.error ? 'error' : 'done', http: data.http_status } : x)));
              else if (evt === 'skill') usedSkills = (data.preloaded || []) as string[];
              else if (evt === 'answer') answer = data.content || '';
              else if (evt === 'error') answer = `出错了：${data.detail}`;
            }
          }
        }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: answer || '（没有返回内容）', skills: usedSkills } as any]);
    } catch (e: any) {
      message.error(`小马不可用：${e.message}`);
      setMsgs((m) => [...m, { role: 'assistant', content: `连接失败：${e.message}` }]);
    } finally {
      setBusy(false);
    }
  }, [input, busy]);

  return (
    <>
      {open && (
      <Drawer
        open
        title={
          <div className="flex items-center gap-2">
            <span className="text-base font-semibold">小马</span>
            <span className="zb-text-micro font-normal text-slate-400">
              {sessionId ? `会话 #${sessionId}` : '运维助手 · 读真实数据，写操作需审批'}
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
                <div className="py-8 text-center"><Spin size="small" /></div>
              ) : sessions.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有历史对话" />
              ) : (
                <div className="flex flex-col gap-2">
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
          <div ref={listRef} className="flex-1 overflow-auto pr-1">
            {msgs.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="问我集群、事件、审批的实际情况" />
            ) : (
              <div className="flex flex-col gap-3">
                {msgs.map((m, i) => (
                  <div key={i} className={m.role === 'user' ? 'self-end max-w-[85%]' : 'self-start max-w-[92%]'}>
                    <div
                      className={`rounded-lg px-3 py-2 zb-text-ui ${
                        m.role === 'user' ? 'whitespace-pre-wrap zb-acc-bg text-white' : 'zb-markdown bg-slate-100 text-slate-800'
                      }`}
                    >
                      {m.role === 'user' ? m.content : (
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          components={{
                            table: (props) => (
                              <div className="my-2 overflow-x-auto">
                                <table className="w-full border-collapse zb-text-table" {...props} />
                              </div>
                            ),
                            th: (props) => <th className="border border-slate-300 bg-slate-200 px-2 py-1 text-left" {...props} />,
                            td: (props) => <td className="border border-slate-300 px-2 py-1 align-top" {...props} />,
                            code: (props) => <code className="rounded bg-slate-200 px-1 py-0.5 zb-text-code font-mono" {...props} />,
                            p: (props) => <p className="my-1" {...props} />,
                            ul: (props) => <ul className="my-1 list-disc pl-5" {...props} />,
                            ol: (props) => <ol className="my-1 list-decimal pl-5" {...props} />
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
                  <div className="flex flex-wrap gap-1">
                    {tools.map((t) => (
                      <Tag key={t.id} color={t.status === 'running' ? 'processing' : t.status === 'error' ? 'red' : 'green'}>
                        {t.status === 'running' ? `正在调用 ${t.tool}…` : `${t.tool} ${t.http ?? ''}`}
                      </Tag>
                    ))}
                  </div>
                ) : null}
                {busy ? <Spin size="small" /> : null}
              </div>
            )}
          </div>
          )}
          {!showHistory && (
            <>
          <div className="mb-2 flex items-center gap-2 zb-text-micro text-slate-500">
            <Switch size="small" checked={allowWrite} onChange={setAllowWrite} />
            允许写（仅提议，执行仍需人工审批）
            {allowWrite ? <Tag color="orange">写模式</Tag> : null}
          </div>
          <div className="mt-3 flex items-end gap-2 border-t border-slate-200 pt-3">
            <Input.TextArea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={sessionId ? `接着会话 #${sessionId} 说…` : '例如：这个集群现在有哪些 pod？'}
              autoSize={{ minRows: 1, maxRows: 4 }}
              onPressEnter={(e) => {
                if (!e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <Button type="primary" icon={<SendOutlined />} loading={busy} onClick={() => void send()} />
          </div>
          <div className="mt-2 zb-text-micro text-slate-400">
            <Badge status="processing" /> 每次工具调用都会写入审计；写操作需要你在审批中心批准
          </div>
            </>
          )}
        </div>
      </Drawer>
      )}
      {open && (
        <div
          className="zb-xiaoma-resizer"
          style={{ right: width - 5 }}
          role="separator"
          aria-orientation="vertical"
          aria-label="拖拽调整小马对话宽度"
          title="拖拽调整宽度，双击恢复 460"
          onPointerDown={onResizeStart}
          onPointerMove={onResizeMove}
          onPointerUp={onResizeEnd}
          onPointerCancel={onResizeEnd}
          onDoubleClick={() => {
            const w = Math.min(460, capW());
            setWidth(w);
            localStorage.setItem('zb-xiaoma-width', String(w));
          }}
        />
      )}
    </>
  );
}
