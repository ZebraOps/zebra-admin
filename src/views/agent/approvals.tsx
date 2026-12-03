import { useEffect, useState } from 'react';
import { Alert, Button, Card, Descriptions, Modal, Popconfirm, Segmented, Space, Table, Tag, message } from 'antd';
import Pager from '../../components/Pager';
import usePageSize from '../../hooks/usePageSize';

/**
 * 审批台：agent 提议的写操作在这里由**人**决定。
 * 关键约束：批准/驳回/回滚都走控制面接口，权限点 agent:approval:decide；模型没有这条路。
 */

const API = '/agent/api';

function token(): string {
  try {
    const raw = localStorage.getItem('zebra_admin_token');
    return raw ? (JSON.parse(raw) as string) : '';
  } catch {
    return '';
  }
}

async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...(init?.headers || {}) }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = (body as any)?.detail;
    throw new Error(typeof d === 'string' ? d : `HTTP ${res.status}`);
  }
  return (body?.data ?? body) as T;
}

type Approval = {
  id: number; created_at: string; tool: string; action: string; perm: string; risk: string;
  args: any; pre_state: any; status: string; requested_by: string; decided_by: string;
  origin: string; verify_status: string | null; executed_at: string; error: string;
  session_id: number | null;
};

const STATUS: Record<string, [string, string]> = {
  pending: ['待审批', 'orange'],
  approved: ['已批准', 'blue'],
  rejected: ['已驳回', 'red'],
  executed: ['已执行', 'green'],
  failed: ['执行失败', 'red'],
  rolled_back: ['已回滚', 'purple']
};

function pretty(v: any) {
  if (v == null) return '—';
  return <pre className="zb-pre">{JSON.stringify(v, null, 2)}</pre>;
}

export default function Approvals() {
  const [rows, setRows] = useState<Approval[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();   // 全局每页条数
  const [total, setTotal] = useState(0);
  const [tab, setTab] = useState<string>('pending');
  const [detail, setDetail] = useState<Approval | null>(null);
  const [pendingWrites, setPendingWrites] = useState<any[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const r = await api<{ items: Approval[]; total: number }>(
        `/approvals?status=${tab}&limit=${pageSize}&offset=${(page - 1) * pageSize}`,
      );
      setRows(r.items || []);
      setTotal(r.total ?? (r.items || []).length);
      const pw = await api<{ items: any[] }>(`/writes/pending`).catch(() => ({ items: [] }));
      setPendingWrites(pw.items || []);
    } catch (e: any) {
      message.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  // 切 Tab 回到第一页，否则会停在「已关闭」的页码上看到空表
  useEffect(() => { setPage(1); }, [tab]);
  useEffect(() => { void load(); }, [tab, page, pageSize]);

  const decide = async (row: Approval, approve: boolean) => {
    try {
      await api(`/approvals/${row.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ approve, by: 'admin' })
      });
      message.success(approve ? '已批准' : '已驳回');
      if (approve) {
        await resume(row);
      }
      setTab(approve ? 'executed' : 'pending');   // 批准后不要停在待审批（用户会以为丢了）
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  // 批准后自动把小马叫回来执行；否则写入会永远停在 approved
  const resume = async (row: Approval) => {
    if (!row.session_id) {
      message.warning({ content: '这张审批单没有关联会话（旧数据），请到小马对话框里说：审批单 ' + row.id + ' 已批准，请执行', duration: 8 });
      return;
    }
    const key = `resume-${row.id}`;
    message.loading({ content: '已批准，正在让小马执行…', key, duration: 0 });
    try {
      const res = await fetch('/assistant/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
        body: JSON.stringify({ session_id: row.session_id, approval_id: row.id })
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let answer = '';
      let evt = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const chunks = buf.split(String.fromCharCode(10) + String.fromCharCode(10));
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split(String.fromCharCode(10))) {
            if (line.startsWith('event:')) evt = line.slice(6).trim();
            else if (line.startsWith('data:')) {
              const data = JSON.parse(line.slice(5).trim() || '{}');
              if (evt === 'answer') answer = data.content || '';
              if (evt === 'error') answer = `执行失败：${data.detail}`;
            }
          }
        }
      }
      message.success({ content: '小马已执行，详情见下方表格与对话记录', key, duration: 5 });
      if (answer) message.info({ content: answer.slice(0, 160).split(String.fromCharCode(10)).join(' '), duration: 8 });
    } catch (e: any) {
      message.error({ content: `自动执行失败：${e.message}（可到小马对话框里手动让它继续）`, key, duration: 8 });
    }
  };

  const resolveWrite = async (id: number, exec_state: string) => {
    try {
      await api(`/writes/${id}/resolve`, { method: 'POST', body: JSON.stringify({ exec_state, note: '人工核对' }) });
      message.success('已核对');
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const rollback = async (row: Approval) => {
    try {
      const r = await api(`/approvals/${row.id}/rollback`, { method: 'POST' });
      message.success(`已回滚，验证：${r?.verify?.status || 'n/a'}`);
      await load();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const columns = [
    { title: '#', dataIndex: 'id', width: 60 },
    { title: '动作', width: 240,
      render: (_: unknown, r: Approval) => (
        <div>
          <div className="zb-text-table text-[var(--zb-text-1)]">{r.tool}<span className="text-[var(--zb-text-3)]"> · </span>{r.action}</div>
          <div className="zb-text-micro text-[var(--zb-text-3)]">{r.perm}</div>
        </div>
      ) },
    { title: '风险', dataIndex: 'risk', width: 90,
      render: (v: string) => <Tag color={v === 'write' ? 'orange' : 'red'}>{v}</Tag> },
    { title: '状态', dataIndex: 'status', width: 100,
      render: (v: string) => {
        const [label, color] = STATUS[v] || [v, 'default'];
        return <Tag color={color}>{label}</Tag>;
      } },
    { title: '验证', dataIndex: 'verify_status', width: 100,
      render: (v: string | null) => (v ? <Tag color={v === 'verified' ? 'green' : v === 'failed' ? 'red' : 'default'}>{v}</Tag> : '—') },
    { title: '来源', dataIndex: 'origin', width: 90,
      render: (v: string) => <Tag color={v === 'agent' ? 'geekblue' : 'default'}>{v === 'agent' ? '模型提议' : '人'}</Tag> },
    { title: '申请 / 决定', width: 190,
      render: (_: unknown, r: Approval) => (
        <div className="zb-text-micro text-[var(--zb-text-3)]">
          <div>{r.requested_by || '—'}</div>
          <div>{r.decided_by ? `决定：${r.decided_by}` : ''}</div>
          <div>{String(r.created_at || '').slice(0, 19).replace('T', ' ')}</div>
        </div>
      ) },
    { title: '操作', width: 230,
      render: (_: unknown, r: Approval) => (
        <Space size={4} wrap>
          <Button size="small" onClick={() => setDetail(r)}>详情</Button>
          {r.status === 'pending' && (
            <>
              <Button size="small" type="primary" onClick={() => void decide(r, true)}>批准</Button>
              <Popconfirm title="驳回这条？" okText="驳回" cancelText="取消" onConfirm={() => void decide(r, false)}>
                <Button size="small" danger>驳回</Button>
              </Popconfirm>
            </>
          )}
          {r.status === 'executed' && r.verify_status === 'verified' && (
            <Popconfirm title="按执行前状态回滚？" okText="回滚" cancelText="取消" onConfirm={() => void rollback(r)}>
              <Button size="small">回滚</Button>
            </Popconfirm>
          )}
        </Space>
      ) }
  ];

  return (
    <div className="p-4">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="zb-page__eyebrow">Approval Queue</div>
          <h2 className="zb-page__title">审批中心</h2>
          <p className="zb-page__desc">
            写操作只能由人批准 —— 小马能提议、能说明影响，但没有批准权。
          </p>
        </div>
        <Segmented
          value={tab}
          onChange={(v) => setTab(String(v))}
          options={[
            { label: '待审批', value: 'pending' },
            { label: '已批准', value: 'approved' },
            { label: '已执行', value: 'executed' },
            { label: '已回滚', value: 'rolled_back' },
            { label: '全部', value: 'all' }
          ]}
        />
      </div>
      <Card>
        <Alert
          type="info"
          showIcon
          message="写操作只能由人批准。小马能提议、能说明影响，但没有批准权——它的身份里没有 agent:approval:decide。"
          description="批准后回到小马那里说「审批单 N 已批准，继续执行」，它才会带着 approval_id 真正调用。执行完自动回查验证；验证通过且是「改」类动作时，可以一键回滚。"
        />
        {pendingWrites.length > 0 && (
          <Alert
            type="warning"
            showIcon
              message={`有 ${pendingWrites.length} 条写入停在「已发出、未记账」状态——它们可能已经生效，需要人工核对`}
            description={
              <div className="space-y-1">
                {pendingWrites.map((w) => (
                  <div key={w.id} className="flex items-center gap-2 zb-text-table">
                    <span className="font-mono">#{w.id}</span>
                    <span>{w.tool} · {w.action}</span>
                    <span className="text-[var(--zb-text-3)]">{String(w.created_at).slice(0, 19).replace('T', ' ')}</span>
                    <Button size="small" onClick={() => void resolveWrite(w.id, 'done')}>确认已生效</Button>
                    <Button size="small" danger onClick={() => void resolveWrite(w.id, 'failed')}>确认未生效</Button>
                  </div>
                ))}
              </div>
            }
          />
        )}
        <Table rowKey="id" size="small" loading={loading} dataSource={rows} columns={columns} pagination={false} 
          scroll={{ x: 'max-content' }}/>
        {total > 0 && (
          <Pager
            total={total}
            page={page}
            pageSize={pageSize}
            onChange={(p, ps) => { setPage(p); setPageSize(ps); }}
          />
        )}
      </Card>

      {detail && (
        <Modal open width={860} title={`审批单 #${detail.id} · ${detail.tool}.${detail.action}`}
               onCancel={() => setDetail(null)} footer={<Button onClick={() => setDetail(null)}>关闭</Button>}>
          <Descriptions size="small" column={2} bordered>
            <Descriptions.Item label="状态">{detail.status}</Descriptions.Item>
            <Descriptions.Item label="验证">{detail.verify_status || '—'}</Descriptions.Item>
            <Descriptions.Item label="风险">{detail.risk}</Descriptions.Item>
            <Descriptions.Item label="权限点">{detail.perm}</Descriptions.Item>
            <Descriptions.Item label="申请方">{detail.requested_by}</Descriptions.Item>
            <Descriptions.Item label="来源">{detail.origin}</Descriptions.Item>
          </Descriptions>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="mb-1 zb-text-micro text-[var(--zb-text-2)]">执行前状态（回滚依据）</div>
              {pretty(detail.pre_state)}
            </div>
            <div>
              <div className="mb-1 zb-text-micro text-[var(--zb-text-2)]">申请内容（要改成什么）</div>
              {pretty(detail.args)}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
