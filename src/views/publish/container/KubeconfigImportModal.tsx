import { useState } from 'react';
import { Modal, Input, Button, Space, Alert, Typography, message } from 'antd';
import { ImportOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/k8s-cluster';
import type { KubeconfigImport } from '@/service/api/publish/k8s-cluster';
import { isHandledError } from '@/service/request';

/**
 * 从 kubeconfig 导入集群接入信息。
 *
 * 只做「解析 + 回填表单」，不落库：用户仍然要看到填进去的是什么、可以改，
 * 也避免把 kubeconfig 原文存到后端。
 */
export default function KubeconfigImportModal({
  open, onClose, onParsed,
}: {
  open: boolean;
  onClose: () => void;
  onParsed: (r: KubeconfigImport) => void;
}) {
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  const parse = async () => {
    if (!content.trim()) {
      message.warning('请先粘贴 kubeconfig 内容');
      return;
    }
    setBusy(true);
    try {
      const r = await api.parseKubeconfig(content);
      setWarnings(r.warnings || []);
      onParsed(r);
      message.success('已解析，表单已回填，请核对后再保存');
      if (!r.warnings?.length) {
        setContent('');
        onClose();
      }
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '解析失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={720}
      title="从 KubeConfig 导入"
      footer={
        <Space>
          <Button onClick={onClose}>关闭</Button>
          <Button type="primary" icon={<ImportOutlined />} loading={busy} onClick={() => void parse()}>
            解析并回填
          </Button>
        </Space>
      }
    >
      <Typography.Paragraph style={{ fontSize: 12, color: 'var(--zb-text-3)', marginBottom: 8 }}>
        粘贴完整的 kubeconfig（含 <code>current-context</code>、集群 CA 与用户凭据）。
        支持内嵌的 <code>certificate-authority-data</code> / <code>client-certificate-data</code> /
        <code>client-key-data</code> 与 Bearer token；exec 插件、auth-provider 这类需要本机执行命令的凭据不支持。
      </Typography.Paragraph>
      <Input.TextArea
        rows={14}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={'apiVersion: v1\nkind: Config\ncurrent-context: my-cluster\nclusters:\n  - name: my-cluster\n    cluster:\n      server: https://10.0.0.1:6443\n      certificate-authority-data: LS0t...'}
        style={{ fontFamily: 'monospace', fontSize: 12 }}
      />
      {warnings.map((w) => (
        <Alert key={w} type="warning" showIcon message={w} style={{ marginTop: 8 }} />
      ))}
    </Modal>
  );
}
