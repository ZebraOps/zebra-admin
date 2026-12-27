import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AuditOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router';
import StatTile from '@/components/dashboard/StatTile';
import EvidenceReceiptModal from '@/components/EvidenceReceiptModal';
import type { EvidenceReceiptInput } from '@/utils/evidenceReceipt';
import { PageHeadExtra } from '@/components/PageHead';
import { agentJsonFetch, buildAuthHeaders, currentActor } from '@/service/api/agent/client';
import * as jobApi from '@/service/api/job';
import type { ApprovalRow as JobApprovalRow } from '@/service/api/job';
import * as deployApi from '@/service/api/publish/deploy-task';
import type { DeployApproval } from '@/service/api/publish/deploy-task';
import { useApprovalCountsStore } from '@/store/approvals';
import Pager from '../../components/Pager';
import usePageSize from '../../hooks/usePageSize';

/**
 * 统一审批中心（第五条地基约束：审批必须人工，模型无任何批准工具）。
 *
 * 聚合全平台三类人工审批闸门（保留各服务权威存储与自批校验逻辑不变）：
 * 1. AI 写操作审批（ZebraAgent /agent/api/approvals）—— 批准后自动唤醒小马执行并回查 Verify
 * 2. 编排预案审批（ZebraJob /job/api/approvals）—— 支持风险定档多人会签、超时升级
 * 3. 生产发布审批（ZebraCICD /cicd/api/approvals）—— 禁止自批、超时自动落取消
 */

const API = '/agent/api';

async function agentApi<T = any>(path: string, init?: RequestInit): Promise<T> {
  return agentJsonFetch<T>(`${API}${path}`, init);
}

type AgentApproval = {
  id: number;
  created_at: string;
  tool: string;
  action: string;
  perm: string;
  risk: string;
  args: any;
  pre_state: any;
  status: string;
  requested_by: string;
  decided_by: string;
  decided_at?: string;
  origin: string;
  verify_status: string | null;
  executed_at: string;
  error: string;
  session_id: number | null;
};

type UnifiedItem = {
  uid: string;
  kind: 'agent' | 'job' | 'deploy';
  rawId: number;
  title: string;
  subtitle: string;
  requester: string;
  requestedAt: string;
  expiresAt?: string;
  badgeText: string;
  badgeColor: string;
  agentRow?: AgentApproval;
  jobRow?: JobApprovalRow;
  deployRow?: DeployApproval;
};

const AGENT_STATUS: Record<string, [string, string]> = {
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

function buildAgentApprovalReceipt(row: AgentApproval): EvidenceReceiptInput {
  return {
    kind: 'ai_approval',
    receiptId: `AI-APPROVAL-${row.id}`,
    title: `AI 受控写操作 · ${row.tool}.${row.action}`,
    initiator: row.requested_by || row.origin || 'agent',
    startedAt: row.created_at,
    finishedAt: row.executed_at || row.decided_at || row.created_at,
    finalStatus: (AGENT_STATUS[row.status]?.[0]) || row.status,
    verifyStatus: row.verify_status || '—',
    rollbackStatus:
      row.status === 'rolled_back'
        ? '已按执行前快照回滚'
        : row.pre_state
          ? '已保存执行前快照（pre_state），可回滚'
          : '无执行前快照',
    targetSummary: `工具 ${row.tool} · 动作 ${row.action}（权限点 ${row.perm}，风险 ${row.risk}）`,
    preStateOrDiff: JSON.stringify({ pre_state: row.pre_state ?? null, requested_args: row.args ?? null }, null, 2),
    approvalSummary: row.decided_by
      ? `审批人 ${row.decided_by}（状态：${AGENT_STATUS[row.status]?.[0] || row.status}）`
      : '等待人工审批',
    verificationSummary: row.error
      ? `执行异常：${row.error}`
      : row.verify_status === 'verified'
        ? '执行后自动按 verify_rules 回查业务接口通过（verified）'
        : `验证状态：${row.verify_status || '未记录'}`,
    steps: [
      {
        time: row.created_at,
        actor: row.requested_by || row.origin,
        stage: '提交写操作申请',
        status: 'pending',
        detail: `${row.tool}.${row.action} (${row.perm})`
      },
      ...(row.decided_by
        ? [
            {
              time: row.decided_at || row.executed_at || row.created_at,
              actor: row.decided_by,
              stage: '人工审批裁决',
              status: row.status === 'rejected' ? 'rejected' : 'approved',
              detail: row.status === 'rejected' ? '人工驳回写操作' : '人工批准执行'
            }
          ]
        : []),
      ...(row.executed_at
        ? [
            {
              time: row.executed_at,
              actor: 'xiaoma-runtime',
              stage: '执行与回查验证',
              status: row.verify_status || row.status,
              detail: row.error || `执行完成，验证结果 ${row.verify_status || 'n/a'}`
            }
          ]
        : [])
    ]
  };
}

export default function Approvals() {
  const navigate = useNavigate();
  const refreshGlobalCounts = useApprovalCountsStore(s => s.refreshCounts);

  const [domainTab, setDomainTab] = useState<'inbox' | 'agent' | 'job' | 'deploy'>('inbox');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // 1. AI 写操作审批状态
  const [agentRows, setAgentRows] = useState<AgentApproval[]>([]);
  const [agentPendingList, setAgentPendingList] = useState<AgentApproval[]>([]);
  const [agentTab, setAgentTab] = useState<string>('pending');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize();
  const [total, setTotal] = useState(0);
  const [detail, setDetail] = useState<AgentApproval | null>(null);
  const [pendingWrites, setPendingWrites] = useState<any[]>([]);

  // 2. 编排预案审批状态（ZebraJob）
  const [jobStatus, setJobStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [jobRows, setJobRows] = useState<JobApprovalRow[]>([]);
  const [jobPendingList, setJobPendingList] = useState<JobApprovalRow[]>([]);

  // 3. 生产发布审批状态（ZebraCICD）
  const [deployStatus, setDeployStatus] = useState<'pending' | 'all'>('pending');
  const [deployRows, setDeployRows] = useState<DeployApproval[]>([]);
  const [deployPendingList, setDeployPendingList] = useState<DeployApproval[]>([]);

  // 通用带理由驳回弹窗（用于 Job 与 Deploy 审批）
  const [rejectModal, setRejectModal] = useState<{
    kind: 'job' | 'deploy';
    id: number;
    taskId?: number;
    title: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // 证据单弹窗
  const [receipt, setReceipt] = useState<EvidenceReceiptInput | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [agCur, agPend, pw, jbCur, jbPend, dpCur, dpPend] = await Promise.allSettled([
        agentApi<{ items: AgentApproval[]; total: number }>(
          `/approvals?status=${agentTab}&limit=${pageSize}&offset=${(page - 1) * pageSize}`
        ),
        agentApi<{ items: AgentApproval[]; total: number }>(`/approvals?status=pending&limit=100&offset=0`),
        agentApi<{ items: any[] }>(`/writes/pending`),
        jobApi.listApprovals(jobStatus),
        jobApi.listApprovals('pending'),
        deployApi.fetchApprovals(deployStatus === 'all' ? undefined : 'pending'),
        deployApi.fetchApprovals('pending')
      ]);

      if (agCur.status === 'fulfilled') {
        setAgentRows(agCur.value.items || []);
        setTotal(agCur.value.total ?? (agCur.value.items || []).length);
      }
      if (agPend.status === 'fulfilled') {
        setAgentPendingList(agPend.value.items || []);
      }
      setPendingWrites(pw.status === 'fulfilled' ? pw.value.items || [] : []);

      if (jbCur.status === 'fulfilled') setJobRows(jbCur.value.items || []);
      if (jbPend.status === 'fulfilled') setJobPendingList(jbPend.value.items || []);

      if (dpCur.status === 'fulfilled') setDeployRows(dpCur.value.approvals || []);
      if (dpPend.status === 'fulfilled') setDeployPendingList(dpPend.value.approvals || []);

      void refreshGlobalCounts();
    } finally {
      setLoading(false);
    }
  }, [agentTab, page, pageSize, jobStatus, deployStatus, refreshGlobalCounts]);

  useEffect(() => {
    setPage(1);
  }, [agentTab]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resumeXiaoma = async (row: AgentApproval) => {
    if (!row.session_id) {
      message.warning({
        content: `审批单 #${row.id} 没有关联会话，请到小马对话框里输入：审批单 ${row.id} 已批准，请执行`,
        duration: 8
      });
      return;
    }
    const key = `resume-${row.id}`;
    message.loading({ content: '已批准，正在唤醒小马执行并回查验证…', key, duration: 0 });
    try {
      const res = await fetch('/assistant/resume', {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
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
        const chunks = buf.split('\n\n');
        buf = chunks.pop() || '';
        for (const chunk of chunks) {
          for (const line of chunk.split('\n')) {
            if (line.startsWith('event:')) evt = line.slice(6).trim();
            else if (line.startsWith('data:')) {
              const data = JSON.parse(line.slice(5).trim() || '{}');
              if (evt === 'answer') answer = data.content || '';
              if (evt === 'error') answer = `执行失败：${data.detail}`;
            }
          }
        }
      }
      message.success({ content: '小马已执行并完成验证，详情见记录', key, duration: 5 });
      if (answer) message.info({ content: answer.slice(0, 160).replace(/\s+/g, ' '), duration: 8 });
    } catch (e: any) {
      message.error({ content: `自动唤醒执行失败：${e.message}`, key, duration: 8 });
    }
  };

  const decideAgent = async (row: AgentApproval, approve: boolean) => {
    setBusyKey(`agent-${row.id}`);
    try {
      await agentApi(`/approvals/${row.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ approve, by: currentActor() })
      });
      message.success(approve ? '已批准 AI 写操作' : '已驳回 AI 写操作');
      if (approve) {
        await resumeXiaoma(row);
      }
      await loadAll();
    } catch (e: any) {
      message.error(e.message || '操作失败');
    } finally {
      setBusyKey(null);
    }
  };

  const decideJob = async (id: number, jobName: string, approve: boolean, reason = '') => {
    setBusyKey(`job-${id}`);
    try {
      const r = await jobApi.decideApproval(id, approve, currentActor(), reason);
      const resumed = String((r.resume?.status as string) ?? '');
      if (!approve) message.warning(`已拒绝编排审批：${jobName}`);
      else if (resumed === 'success') message.success(`已批准并执行完成：${jobName}`);
      else if (resumed === 'blocked') message.info(`已记录批准票，等待其余审批人或下一步确认：${jobName}`);
      else message.success(`已提交批准：${jobName}`);
      setRejectModal(null);
      setRejectReason('');
      await loadAll();
    } catch (e: any) {
      message.error(e?.message || '编排审批失败');
    } finally {
      setBusyKey(null);
    }
  };

  const decideDeploy = async (taskId: number, approve: boolean, reason = '') => {
    setBusyKey(`deploy-${taskId}`);
    try {
      if (approve) {
        await deployApi.approveTask(taskId);
        message.success(`已批准生产发布任务 #${taskId}`);
      } else {
        await deployApi.rejectTask(taskId, reason || '统一审批中心驳回');
        message.warning(`已驳回生产发布任务 #${taskId}`);
      }
      setRejectModal(null);
      setRejectReason('');
      await loadAll();
    } catch (e: any) {
      message.error(e?.message || '发布审批操作失败');
    } finally {
      setBusyKey(null);
    }
  };

  const resolveWrite = async (id: number, exec_state: string) => {
    try {
      await agentApi(`/writes/${id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ exec_state, note: '人工核对' })
      });
      message.success('已核对');
      await loadAll();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const rollbackAgent = async (row: AgentApproval) => {
    try {
      const r = await agentApi(`/approvals/${row.id}/rollback`, { method: 'POST' });
      message.success(`已回滚，验证：${r?.verify?.status || 'n/a'}`);
      await loadAll();
    } catch (e: any) {
      message.error(e.message);
    }
  };

  const unifiedInbox = useMemo<UnifiedItem[]>(() => {
    const items: UnifiedItem[] = [];
    for (const a of agentPendingList) {
      items.push({
        uid: `agent-${a.id}`,
        kind: 'agent',
        rawId: a.id,
        title: `${a.tool} · ${a.action}`,
        subtitle: `权限点 ${a.perm} · ${a.origin === 'agent' ? '小马提议' : '人工发起'}`,
        requester: a.requested_by || a.origin || '—',
        requestedAt: a.created_at,
        badgeText: `风险 ${a.risk}`,
        badgeColor: a.risk === 'destructive' ? 'red' : 'orange',
        agentRow: a
      });
    }
    for (const j of jobPendingList) {
      const need = Number(j.min_approvals ?? 1);
      const got = Number(j.vote_count ?? 0);
      items.push({
        uid: `job-${j.id}`,
        kind: 'job',
        rawId: j.id,
        title: `${j.job_name} · ${j.step_name || `步骤 #${j.step_index}`}`,
        subtitle: j.prompt || `运行记录 #${j.run_id}`,
        requester: j.approver_group?.length ? `审批组: ${j.approver_group.join(',')}` : '编排触发',
        requestedAt: j.requested_at,
        expiresAt: j.expires_at,
        badgeText: need > 1 ? `会签 ${got}/${need}` : '单人审批',
        badgeColor: (j as any).is_escalated ? 'red' : 'blue',
        jobRow: j
      });
    }
    for (const d of deployPendingList) {
      items.push({
        uid: `deploy-${d.id}`,
        kind: 'deploy',
        rawId: d.id,
        title: `生产环境发布任务 #${d.task_id}`,
        subtitle: '生产发布双人闸门（禁止发起人自批）',
        requester: d.requested_by || '—',
        requestedAt: d.requested_at,
        expiresAt: d.expires_at,
        badgeText: '生产闸门',
        badgeColor: 'gold',
        deployRow: d
      });
    }
    return items.sort((a, b) => dayjs(b.requestedAt).valueOf() - dayjs(a.requestedAt).valueOf());
  }, [agentPendingList, jobPendingList, deployPendingList]);

  const inboxColumns: ColumnsType<UnifiedItem> = [
    {
      title: '来源域',
      width: 112,
      render: (_, r) => {
        if (r.kind === 'agent') return <Tag color="orange">AI 写操作</Tag>;
        if (r.kind === 'job') return <Tag color="blue">编排预案</Tag>;
        return <Tag color="gold">生产发布</Tag>;
      }
    },
    {
      title: '待批事项 / 说明',
      render: (_, r) => (
        <div style={{ minWidth: 220, overflow: 'hidden' }}>
          <div style={{ fontWeight: 600, color: 'var(--zo-text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {r.title}
          </div>
          <Tooltip title={r.subtitle}>
            <div style={{ fontSize: 12, color: 'var(--zo-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.subtitle}
            </div>
          </Tooltip>
        </div>
      )
    },
    {
      title: '闸门要求',
      width: 116,
      render: (_, r) => <Tag color={r.badgeColor}>{r.badgeText}</Tag>
    },
    {
      title: '发起 / 候选审批方',
      width: 160,
      ellipsis: true,
      render: (_, r) => <span style={{ fontSize: 12, fontFamily: 'var(--zb-font-mono)' }}>{r.requester}</span>
    },
    {
      title: '发起与时效',
      width: 164,
      render: (_, r) => {
        const minsLeft = r.expiresAt ? dayjs(r.expiresAt).diff(dayjs(), 'minute') : null;
        return (
          <div style={{ fontSize: 12, fontFamily: 'var(--zb-font-mono)', whiteSpace: 'nowrap' }}>
            <div>{dayjs(r.requestedAt).isValid() ? dayjs(r.requestedAt).format('MM-DD HH:mm:ss') : r.requestedAt}</div>
            {minsLeft !== null ? (
              <div style={{ color: minsLeft <= 5 ? 'var(--zo-danger)' : 'var(--zo-text-3)', fontSize: 11 }}>
                {minsLeft > 0 ? `剩余 ${minsLeft} 分钟` : '已达升级/超时阈值'}
              </div>
            ) : null}
          </div>
        );
      }
    },
    {
      title: '操作',
      width: 184,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4} style={{ whiteSpace: 'nowrap' }}>
          {r.kind === 'agent' && r.agentRow ? (
            <>
              <Button size="small" onClick={() => setDetail(r.agentRow!)}>
                详情
              </Button>
              <Button
                size="small"
                type="primary"
                loading={busyKey === r.uid}
                onClick={() => void decideAgent(r.agentRow!, true)}
              >
                批准
              </Button>
              <Popconfirm
                title="确认驳回这条 AI 写操作申请？"
                okText="驳回"
                cancelText="取消"
                onConfirm={() => void decideAgent(r.agentRow!, false)}
              >
                <Button size="small" danger loading={busyKey === r.uid}>
                  驳回
                </Button>
              </Popconfirm>
            </>
          ) : null}
          {r.kind === 'job' && r.jobRow ? (
            <>
              <Button size="small" onClick={() => navigate('/jobs')}>
                查看任务
              </Button>
              <Button
                size="small"
                type="primary"
                loading={busyKey === r.uid}
                onClick={() => void decideJob(r.jobRow!.id, r.jobRow!.job_name, true)}
              >
                批准
              </Button>
              <Button
                size="small"
                danger
                onClick={() =>
                  setRejectModal({
                    kind: 'job',
                    id: r.jobRow!.id,
                    title: `${r.jobRow!.job_name} · ${r.jobRow!.step_name}`
                  })
                }
              >
                拒绝
              </Button>
            </>
          ) : null}
          {r.kind === 'deploy' && r.deployRow ? (
            <>
              <Button size="small" onClick={() => navigate('/publish/tasks')}>
                查看发布
              </Button>
              <Button
                size="small"
                type="primary"
                loading={busyKey === `deploy-${r.deployRow.task_id}`}
                onClick={() => void decideDeploy(r.deployRow!.task_id, true)}
              >
                批准
              </Button>
              <Button
                size="small"
                danger
                onClick={() =>
                  setRejectModal({
                    kind: 'deploy',
                    id: r.deployRow!.id,
                    taskId: r.deployRow!.task_id,
                    title: `生产发布任务 #${r.deployRow!.task_id}`
                  })
                }
              >
                驳回
              </Button>
            </>
          ) : null}
        </Space>
      )
    }
  ];

  const agentColumns: ColumnsType<AgentApproval> = [
    { title: '#', dataIndex: 'id', width: 64 },
    {
      title: '动作 / 权限点',
      width: 260,
      render: (_, r) => (
        <div style={{ minWidth: 0, overflow: 'hidden' }}>
          <div style={{ fontWeight: 600, color: 'var(--zo-text-1)' }}>
            {r.tool}
            <span style={{ color: 'var(--zo-text-3)' }}> · </span>
            {r.action}
          </div>
          <div style={{ fontSize: 12, color: 'var(--zo-text-3)', fontFamily: 'var(--zb-font-mono)' }}>{r.perm}</div>
        </div>
      )
    },
    {
      title: '风险',
      dataIndex: 'risk',
      width: 88,
      render: (v: string) => <Tag color={v === 'write' ? 'orange' : 'red'}>{v}</Tag>
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 96,
      render: (v: string) => {
        const [label, color] = AGENT_STATUS[v] || [v, 'default'];
        return <Tag color={color}>{label}</Tag>;
      }
    },
    {
      title: '执行后验证',
      dataIndex: 'verify_status',
      width: 108,
      render: (v: string | null) =>
        v ? <Tag color={v === 'verified' ? 'green' : v === 'failed' ? 'red' : 'default'}>{v}</Tag> : '—'
    },
    {
      title: '来源',
      dataIndex: 'origin',
      width: 92,
      render: (v: string) => <Tag color={v === 'agent' ? 'blue' : 'default'}>{v === 'agent' ? '小马提议' : '人工'}</Tag>
    },
    {
      title: '申请 / 裁决',
      width: 180,
      render: (_, r) => (
        <div style={{ fontSize: 12, color: 'var(--zo-text-2)', fontFamily: 'var(--zb-font-mono)' }}>
          <div>{r.requested_by || '—'}</div>
          {r.decided_by ? <div style={{ color: 'var(--zo-text-3)' }}>裁决: {r.decided_by}</div> : null}
          <div style={{ color: 'var(--zo-text-3)', fontSize: 11 }}>
            {String(r.created_at || '').slice(0, 19).replace('T', ' ')}
          </div>
        </div>
      )
    },
    {
      title: '操作',
      width: 228,
      fixed: 'right',
      render: (_, r) => (
        <Space size={4} style={{ whiteSpace: 'nowrap' }}>
          <Button size="small" onClick={() => setDetail(r)}>
            详情
          </Button>
          {r.status !== 'pending' ? (
            <Button size="small" icon={<SafetyCertificateOutlined />} onClick={() => setReceipt(buildAgentApprovalReceipt(r))}>
              证据单
            </Button>
          ) : null}
          {r.status === 'pending' && (
            <>
              <Button size="small" type="primary" loading={busyKey === `agent-${r.id}`} onClick={() => void decideAgent(r, true)}>
                批准
              </Button>
              <Popconfirm title="驳回这条？" okText="驳回" cancelText="取消" onConfirm={() => void decideAgent(r, false)}>
                <Button size="small" danger loading={busyKey === `agent-${r.id}`}>
                  驳回
                </Button>
              </Popconfirm>
            </>
          )}
          {r.status === 'executed' && r.verify_status === 'verified' && (
            <Popconfirm title="按执行前状态回滚？" okText="回滚" cancelText="取消" onConfirm={() => void rollbackAgent(r)}>
              <Button size="small">回滚</Button>
            </Popconfirm>
          )}
        </Space>
      )
    }
  ];

  const totalPendingCount = unifiedInbox.length;

  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <PageHeadExtra>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void loadAll()}>
          刷新全部队列
        </Button>
      </PageHeadExtra>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <StatTile
            label="全部待办审批"
            value={totalPendingCount}
            tone={totalPendingCount > 0 ? 'warn' : undefined}
            hint="三类人工审批闸门总待办"
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="AI 写操作待批"
            value={agentPendingList.length}
            hint="批准后自动唤醒小马执行并验证"
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="编排预案待批"
            value={jobPendingList.length}
            hint="ZebraJob 风险定档 / 多人会签"
          />
        </Col>
        <Col xs={12} md={6}>
          <StatTile
            label="生产发布待批"
            value={deployPendingList.length}
            hint="ZebraCICD 生产双人闸门"
          />
        </Col>
      </Row>

      {pendingWrites.length > 0 && (
        <Alert
          type="warning"
          showIcon
          message={`有 ${pendingWrites.length} 条写入停在「已发出、未记账」状态——请人工核对实际状态`}
          description={
            <Space direction="vertical" size={6} style={{ width: '100%', marginTop: 4 }}>
              {pendingWrites.map(w => (
                <Space key={w.id} size={8} wrap>
                  <span style={{ fontFamily: 'var(--zb-font-mono)' }}>#{w.id}</span>
                  <span>
                    {w.tool} · {w.action}
                  </span>
                  <span style={{ color: 'var(--zo-text-3)', fontSize: 12 }}>
                    {String(w.created_at).slice(0, 19).replace('T', ' ')}
                  </span>
                  <Button size="small" onClick={() => void resolveWrite(w.id, 'done')}>
                    确认已生效
                  </Button>
                  <Button size="small" danger onClick={() => void resolveWrite(w.id, 'failed')}>
                    确认未生效
                  </Button>
                </Space>
              ))}
            </Space>
          }
        />
      )}

      <Card size="small">
        <Tabs
          activeKey={domainTab}
          onChange={k => setDomainTab(k as 'inbox' | 'agent' | 'job' | 'deploy')}
          items={[
            {
              key: 'inbox',
              label: (
                <Space size={6}>
                  <AuditOutlined />
                  <span>全部待办</span>
                  {totalPendingCount > 0 ? <Badge count={totalPendingCount} size="small" /> : null}
                </Space>
              ),
              children: (
                <Table<UnifiedItem>
                  className="zo-table"
                  size="small"
                  tableLayout="fixed"
                  rowKey="uid"
                  loading={loading}
                  columns={inboxColumns}
                  dataSource={unifiedInbox}
                  scroll={{ x: 920 }}
                  pagination={{ pageSize: 15, showSizeChanger: false }}
                  locale={{
                    emptyText: (
                      <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description="当前没有任何待办审批（AI 写操作、编排预案、生产发布均已清零）"
                      />
                    )
                  }}
                />
              )
            },
            {
              key: 'agent',
              label: (
                <Space size={6}>
                  <span>AI 写操作</span>
                  {agentPendingList.length > 0 ? <Badge count={agentPendingList.length} size="small" /> : null}
                </Space>
              ),
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <Segmented
                      size="small"
                      value={agentTab}
                      onChange={v => setAgentTab(String(v))}
                      options={[
                        { label: '待审批', value: 'pending' },
                        { label: '已批准', value: 'approved' },
                        { label: '已执行', value: 'executed' },
                        { label: '已回滚', value: 'rolled_back' },
                        { label: '全部', value: 'all' }
                      ]}
                    />
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      小马没有批准工具（无 approval_decide）；已验证的更新类写操作支持按 pre_state 回滚并导出证据单
                    </Typography.Text>
                  </div>
                  <Table<AgentApproval>
                    className="zo-table"
                    rowKey="id"
                    size="small"
                    loading={loading}
                    dataSource={agentRows}
                    columns={agentColumns}
                    pagination={false}
                    scroll={{ x: 'max-content' }}
                  />
                  {total > 0 && (
                    <Pager
                      total={total}
                      page={page}
                      pageSize={pageSize}
                      onChange={(p, ps) => {
                        setPage(p);
                        setPageSize(ps);
                      }}
                    />
                  )}
                </Space>
              )
            },
            {
              key: 'job',
              label: (
                <Space size={6}>
                  <span>编排预案</span>
                  {jobPendingList.length > 0 ? <Badge count={jobPendingList.length} size="small" /> : null}
                </Space>
              ),
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Segmented
                    size="small"
                    value={jobStatus}
                    onChange={v => setJobStatus(v as 'pending' | 'approved' | 'rejected')}
                    options={[
                      { label: '待审批', value: 'pending' },
                      { label: '已通过', value: 'approved' },
                      { label: '已拒绝', value: 'rejected' }
                    ]}
                  />
                  <Table<JobApprovalRow>
                    className="zo-table"
                    size="small"
                    rowKey="id"
                    loading={loading}
                    dataSource={jobRows}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 15, showSizeChanger: false }}
                    columns={[
                      { title: '#', dataIndex: 'id', width: 64 },
                      { title: '编排任务', dataIndex: 'job_name', width: 190, ellipsis: true },
                      { title: '挂起步骤', dataIndex: 'step_name', width: 150, ellipsis: true },
                      { title: '确认事项', dataIndex: 'prompt', width: 280, ellipsis: true },
                      {
                        title: '会签进度',
                        width: 120,
                        render: (_, r) => {
                          const need = Number(r.min_approvals ?? 1);
                          const got = Number(r.vote_count ?? 0);
                          return need <= 1 ? <Tag>单人</Tag> : <Tag color="blue">{got}/{need} 已签</Tag>;
                        }
                      },
                      {
                        title: '请求时间',
                        dataIndex: 'requested_at',
                        width: 148,
                        render: v => (
                          <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>
                            {dayjs(v).format('MM-DD HH:mm:ss')}
                          </span>
                        )
                      },
                      {
                        title: '操作',
                        width: 168,
                        fixed: 'right',
                        render: (_, r) =>
                          jobStatus === 'pending' ? (
                            <Space size={4}>
                              <Button
                                size="small"
                                type="primary"
                                loading={busyKey === `job-${r.id}`}
                                onClick={() => void decideJob(r.id, r.job_name, true)}
                              >
                                批准
                              </Button>
                              <Button
                                size="small"
                                danger
                                onClick={() =>
                                  setRejectModal({ kind: 'job', id: r.id, title: `${r.job_name} · ${r.step_name}` })
                                }
                              >
                                拒绝
                              </Button>
                            </Space>
                          ) : (
                            <Button size="small" type="link" onClick={() => navigate('/jobs')}>
                              查看记录
                            </Button>
                          )
                      }
                    ]}
                  />
                </Space>
              )
            },
            {
              key: 'deploy',
              label: (
                <Space size={6}>
                  <span>生产发布</span>
                  {deployPendingList.length > 0 ? <Badge count={deployPendingList.length} size="small" /> : null}
                </Space>
              ),
              children: (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  <Segmented
                    size="small"
                    value={deployStatus}
                    onChange={v => setDeployStatus(v as 'pending' | 'all')}
                    options={[
                      { label: '待审批', value: 'pending' },
                      { label: '全部记录', value: 'all' }
                    ]}
                  />
                  <Table<DeployApproval>
                    className="zo-table"
                    size="small"
                    rowKey="id"
                    loading={loading}
                    dataSource={deployRows}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 15, showSizeChanger: false }}
                    columns={[
                      { title: '#', dataIndex: 'id', width: 64 },
                      {
                        title: '发布任务',
                        dataIndex: 'task_id',
                        width: 130,
                        render: v => (
                          <a onClick={() => navigate('/publish/tasks')} style={{ fontFamily: 'var(--zb-font-mono)' }}>
                            #{v}
                          </a>
                        )
                      },
                      { title: '发起人', dataIndex: 'requested_by', width: 130 },
                      {
                        title: '状态',
                        dataIndex: 'decision',
                        width: 100,
                        render: v => (
                          <Tag color={v === 'approved' ? 'green' : v === 'rejected' ? 'red' : v === 'pending' ? 'orange' : 'default'}>
                            {v}
                          </Tag>
                        )
                      },
                      { title: '审批人', dataIndex: 'decided_by', width: 130, render: v => v || '—' },
                      { title: '说明 / 理由', dataIndex: 'reason', width: 220, ellipsis: true, render: v => v || '—' },
                      {
                        title: '请求时间',
                        dataIndex: 'requested_at',
                        width: 150,
                        render: v => (
                          <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>
                            {dayjs(v).format('MM-DD HH:mm:ss')}
                          </span>
                        )
                      },
                      {
                        title: '操作',
                        width: 168,
                        fixed: 'right',
                        render: (_, r) =>
                          r.decision === 'pending' ? (
                            <Space size={4}>
                              <Button
                                size="small"
                                type="primary"
                                loading={busyKey === `deploy-${r.task_id}`}
                                onClick={() => void decideDeploy(r.task_id, true)}
                              >
                                批准
                              </Button>
                              <Button
                                size="small"
                                danger
                                onClick={() =>
                                  setRejectModal({
                                    kind: 'deploy',
                                    id: r.id,
                                    taskId: r.task_id,
                                    title: `生产发布任务 #${r.task_id}`
                                  })
                                }
                              >
                                驳回
                              </Button>
                            </Space>
                          ) : (
                            <Button size="small" type="link" onClick={() => navigate('/publish/tasks')}>
                              查看任务
                            </Button>
                          )
                      }
                    ]}
                  />
                </Space>
              )
            }
          ]}
        />
      </Card>

      {detail && (
        <Modal
          open
          width={860}
          title={`AI 审批单 #${detail.id} · ${detail.tool}.${detail.action}`}
          onCancel={() => setDetail(null)}
          footer={
            <Space>
              {detail.status !== 'pending' ? (
                <Button
                  icon={<SafetyCertificateOutlined />}
                  onClick={() => {
                    const r = buildAgentApprovalReceipt(detail);
                    setDetail(null);
                    setReceipt(r);
                  }}
                >
                  导出证据单
                </Button>
              ) : null}
              <Button onClick={() => setDetail(null)}>关闭</Button>
            </Space>
          }
        >
          <Space direction="vertical" size={12} style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="状态">{detail.status}</Descriptions.Item>
              <Descriptions.Item label="验证">{detail.verify_status || '—'}</Descriptions.Item>
              <Descriptions.Item label="风险">{detail.risk}</Descriptions.Item>
              <Descriptions.Item label="权限点">{detail.perm}</Descriptions.Item>
              <Descriptions.Item label="申请方">{detail.requested_by}</Descriptions.Item>
              <Descriptions.Item label="来源">{detail.origin}</Descriptions.Item>
            </Descriptions>
            <Row gutter={12}>
              <Col span={12}>
                <div style={{ marginBottom: 4, fontSize: 12, color: 'var(--zo-text-2)' }}>执行前状态（回滚依据）</div>
                {pretty(detail.pre_state)}
              </Col>
              <Col span={12}>
                <div style={{ marginBottom: 4, fontSize: 12, color: 'var(--zo-text-2)' }}>申请内容（目标参数）</div>
                {pretty(detail.args)}
              </Col>
            </Row>
          </Space>
        </Modal>
      )}

      <Modal
        open={Boolean(rejectModal)}
        title={rejectModal ? `驳回审批 · ${rejectModal.title}` : ''}
        okText="确认驳回"
        okButtonProps={{ danger: true, loading: Boolean(busyKey) }}
        onCancel={() => {
          setRejectModal(null);
          setRejectReason('');
        }}
        onOk={() => {
          if (!rejectModal) return;
          if (rejectModal.kind === 'job') {
            void decideJob(rejectModal.id, rejectModal.title, false, rejectReason);
          } else if (rejectModal.taskId) {
            void decideDeploy(rejectModal.taskId, false, rejectReason);
          }
        }}
      >
        <Input.TextArea
          rows={3}
          placeholder="填写驳回理由（将写入审计与任务记录）"
          value={rejectReason}
          onChange={e => setRejectReason(e.target.value)}
        />
      </Modal>

      <EvidenceReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </Space>
  );
}
