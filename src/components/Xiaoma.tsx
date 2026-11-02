import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Drawer, Empty, Input, Spin, Tag, message } from 'antd';
import { CloseOutlined, SendOutlined } from '@ant-design/icons';

import { useXiaomaStore } from '@/store/xiaoma';

/**
 * 全局运维助手「小马」的对话抽屉。
 * 入口按钮在顶栏（GlobalHeader 的机器人图标），这里只负责抽屉与 SSE 消费。
 */

type Msg = { role: 'user' | 'assistant'; content: string };
type ToolActivity = { id: string; tool: string; status: 'running' | 'done' | 'error'; http?: number | null };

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
  const sessionRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [msgs, tools]);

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
          page_ctx: { path: window.location.pathname }
        })
      });
      if (!resp.ok || !resp.body) throw new Error(`HTTP ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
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
              if (evt === 'session') sessionRef.current = data.session_id;
              else if (evt === 'tool_start')
                setTools((t) => [...t, { id: `${data.tool}-${t.length}`, tool: data.tool, status: 'running' }]);
              else if (evt === 'tool_end')
                setTools((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, status: data.error ? 'error' : 'done', http: data.http_status } : x)));
              else if (evt === 'answer') answer = data.content || '';
              else if (evt === 'error') answer = `出错了：${data.detail}`;
            }
          }
        }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: answer || '（没有返回内容）' }]);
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
            <span className="text-xs font-normal text-slate-400">运维助手 · 读真实数据，写操作需审批</span>
          </div>
        }
        placement="right"
        width={440}
        onClose={() => setOpen(false)}
        closeIcon={<CloseOutlined />}
      >
        <div className="flex h-full flex-col">
          <div ref={listRef} className="flex-1 overflow-auto pr-1">
            {msgs.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="问我集群、事件、审批的实际情况" />
            ) : (
              <div className="flex flex-col gap-3">
                {msgs.map((m, i) => (
                  <div key={i} className={m.role === 'user' ? 'self-end max-w-[85%]' : 'self-start max-w-[92%]'}>
                    <div
                      className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                        m.role === 'user' ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {m.content}
                    </div>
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
          <div className="mt-3 flex items-end gap-2 border-t border-slate-200 pt-3">
            <Input.TextArea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="例如：这个集群现在有哪些 pod？"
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
          <div className="mt-2 text-[11px] text-slate-400">
            <Badge status="processing" /> 每次工具调用都会写入审计；写操作需要你在事件台审批
          </div>
        </div>
      </Drawer>
      )}
    </>
  );
}
