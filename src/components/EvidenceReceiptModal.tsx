import { useEffect, useMemo, useState } from 'react';
import { Button, Descriptions, Modal, Space, Table, Tag, Typography, message } from 'antd';
import { CopyOutlined, DownloadOutlined, PrinterOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import {
  buildEvidenceMarkdown,
  openPrintableReceipt,
  sha256Hex,
  type EvidenceReceiptInput,
  type EvidenceStep
} from '@/utils/evidenceReceipt';

interface Props {
  receipt: EvidenceReceiptInput | null;
  onClose: () => void;
}

export default function EvidenceReceiptModal({ receipt, onClose }: Props) {
  const [digest, setDigest] = useState<string>('');

  const baseMd = useMemo(() => (receipt ? buildEvidenceMarkdown(receipt) : ''), [receipt]);

  useEffect(() => {
    let alive = true;
    if (!baseMd) {
      setDigest('');
      return;
    }
    sha256Hex(baseMd).then(h => {
      if (alive) setDigest(h);
    });
    return () => {
      alive = false;
    };
  }, [baseMd]);

  const fullMd = useMemo(
    () => (receipt ? buildEvidenceMarkdown(receipt, digest || undefined) : ''),
    [receipt, digest]
  );

  if (!receipt) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullMd);
      message.success('已复制 Markdown 证据单');
    } catch {
      message.error('复制失败，请使用下载按钮');
    }
  };

  const handleDownload = () => {
    const blob = new Blob([fullMd], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeId = receipt.receiptId.replace(/[^a-zA-Z0-9_-]/g, '-');
    a.href = url;
    a.download = `zebraops-evidence-${safeId}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    message.success('已下载 Markdown 证据单');
  };

  const handlePrint = () => {
    const ok = openPrintableReceipt(receipt, digest || 'pending');
    if (!ok) {
      message.warning('浏览器拦截了新窗口，请允许弹窗后重试，或直接下载 Markdown');
    }
  };

  return (
    <Modal
      open
      width={840}
      onCancel={onClose}
      title={
        <Space size={8}>
          <SafetyCertificateOutlined />
          <span>只读变更与排障证据单</span>
          <Tag style={{ fontFamily: 'var(--zb-font-mono)', marginInlineEnd: 0 }}>{receipt.receiptId}</Tag>
        </Space>
      }
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <Typography.Text
            type="secondary"
            style={{ fontSize: 11, fontFamily: 'var(--zb-font-mono)' }}
            ellipsis={{ tooltip: digest }}
          >
            SHA-256: {digest ? `${digest.slice(0, 24)}…` : '计算中…'}
          </Typography.Text>
          <Space size={8}>
            <Button icon={<CopyOutlined />} onClick={handleCopy}>
              复制 Markdown
            </Button>
            <Button icon={<DownloadOutlined />} onClick={handleDownload}>
              下载 .md
            </Button>
            <Button type="primary" icon={<PrinterOutlined />} onClick={handlePrint}>
              打印 / 导出 PDF
            </Button>
          </Space>
        </div>
      }
    >
      <Space direction="vertical" size={14} style={{ width: '100%' }}>
        <Descriptions size="small" column={2} bordered>
          <Descriptions.Item label="事项标题">{receipt.title}</Descriptions.Item>
          <Descriptions.Item label="发起身份">
            <span style={{ fontFamily: 'var(--zb-font-mono)' }}>{receipt.initiator || '—'}</span>
          </Descriptions.Item>
          <Descriptions.Item label="作用对象" span={2}>
            {receipt.targetSummary}
          </Descriptions.Item>
          <Descriptions.Item label="开始时间">
            {receipt.startedAt ? dayjs(receipt.startedAt).format('YYYY-MM-DD HH:mm:ss') : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="完成时间">
            {receipt.finishedAt ? dayjs(receipt.finishedAt).format('YYYY-MM-DD HH:mm:ss') : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="执行终态">
            <Tag color={receipt.finalStatus.includes('失败') || receipt.finalStatus === 'failed' ? 'red' : 'green'}>
              {receipt.finalStatus}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="执行后验证 (Verify)">
            <Tag
              color={
                receipt.verifyStatus === 'verified'
                  ? 'green'
                  : receipt.verifyStatus === 'failed'
                    ? 'red'
                    : 'default'
              }
            >
              {receipt.verifyStatus || '—'}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="回滚就绪状态" span={2}>
            {receipt.rollbackStatus || '—'}
          </Descriptions.Item>
          {receipt.approvalSummary ? (
            <Descriptions.Item label="人工审批记录" span={2}>
              {receipt.approvalSummary}
            </Descriptions.Item>
          ) : null}
          {receipt.verificationSummary ? (
            <Descriptions.Item label="验证结论" span={2}>
              {receipt.verificationSummary}
            </Descriptions.Item>
          ) : null}
        </Descriptions>

        {receipt.preStateOrDiff ? (
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--zo-text-2)', marginBottom: 6 }}>
              执行前快照 / 变更差异
            </div>
            <pre
              style={{
                margin: 0,
                padding: '8px 10px',
                maxHeight: 180,
                overflow: 'auto',
                borderRadius: 6,
                background: 'var(--zo-surface-2)',
                border: '1px solid var(--zo-border)',
                fontFamily: 'var(--zb-font-mono)',
                fontSize: 11.5,
                whiteSpace: 'pre-wrap'
              }}
            >
              {receipt.preStateOrDiff}
            </pre>
          </div>
        ) : null}

        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--zo-text-2)', marginBottom: 6 }}>
            全链路时序流水（{receipt.steps.length} 步）
          </div>
          <Table<EvidenceStep>
            className="zo-table"
            size="small"
            tableLayout="fixed"
            rowKey={(_, i) => String(i)}
            pagination={false}
            scroll={{ x: 580 }}
            dataSource={receipt.steps}
            columns={[
              {
                title: '时间',
                dataIndex: 'time',
                width: 120,
                render: (v: string) => (
                  <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12, whiteSpace: 'nowrap' }}>
                    {v && dayjs(v).isValid() ? dayjs(v).format('MM-DD HH:mm:ss') : v || '—'}
                  </span>
                )
              },
              {
                title: '阶段',
                dataIndex: 'stage',
                width: 128,
                ellipsis: true
              },
              {
                title: '执行方',
                dataIndex: 'actor',
                width: 104,
                ellipsis: true,
                render: (v?: string) => <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>{v || '—'}</span>
              },
              {
                title: '状态',
                dataIndex: 'status',
                width: 88,
                render: (v?: string) => (v ? <Tag style={{ marginInlineEnd: 0 }}>{v}</Tag> : '—')
              },
              { title: '明细', dataIndex: 'detail', ellipsis: true }
            ]}
          />
        </div>
      </Space>
    </Modal>
  );
}
