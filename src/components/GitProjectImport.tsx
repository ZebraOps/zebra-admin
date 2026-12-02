import { useEffect, useState } from 'react';
import { Modal, Select, Input, Table, Button, Tag, Space, Typography, message, Empty } from 'antd';
import { CommandButton } from '@/components/ui';
import { SyncOutlined } from '@ant-design/icons';
import * as api from '@/service/api/publish/git-server';
import { isHandledError } from '@/service/request';

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

/**
 * 从「代码仓库」站点导入项目。
 *
 * 手工填仓库地址既容易写错，也拿不到描述/默认分支/语言；这里先选站点，
 * 再在站点里搜项目（默认 10 条/页，服务端搜索），勾一下导入，
 * 导入时把站点已知的信息（地址、描述、默认分支、语言）一起写进来。
 */
export default function GitProjectImport({ open, onClose, onImported }: Props) {
  const [servers, setServers] = useState<api.GitServer[]>([]);
  const [serverId, setServerId] = useState<number | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<api.RemoteProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<React.Key[]>([]);
  const [importing, setImporting] = useState(false);

  // 列后端支持的站点（GitLab/GitHub/Gitee/Gitea）；早期这里只放了 GitLab，
  // 结果配好 GitHub 站点后，导入弹窗里根本选不到它
  const SUPPORTED = api.SUPPORTED_GIT_PLATFORMS;
  useEffect(() => {
    if (!open) return;
    void api
      .fetchGitServers({})
      .then((res) => {
        const list = (res?.records ?? []).filter((s) => SUPPORTED.includes(s.platform));
        setServers(list);
        if (!serverId && list.length) {
          // 默认选一个「已配令牌」的站点：没令牌的站点连项目列表都拉不到，
          // 默认选它只会让人一进来就看见空表
          const usable = list.find((s) => s.has_token && s.last_test_ok) ?? list.find((s) => s.has_token) ?? list[0];
          setServerId(usable.id);
        }
      })
      .catch(() => setServers([]));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || !serverId) return;
    setLoading(true);
    setError('');
    void api
      .fetchGitProjects(serverId, { search, page, size: 10 })
      .then((res) => {
        setRows(res?.records ?? []);
        // 换站点/改搜索时把上一批勾选清掉，避免误导入
        setSelected([]);
      })
      .catch((e: any) => {
        setError(e?.message || '读取站点项目失败');
        setRows([]);
      })
      .finally(() => setLoading(false));
  }, [open, serverId, search, page]);

  const doImport = async () => {
    if (!serverId || selected.length === 0) {
      message.warning('先勾选要导入的项目');
      return;
    }
    setImporting(true);
    try {
      const res = await api.importGitProjects(serverId, selected as string[]);
      message.success(`导入完成：新增 ${res.created} 个，更新 ${res.updated} 个${res.skipped ? `，跳过 ${res.skipped} 个` : ''}`);
      setSelected([]);
      onImported();
      onClose();
    } catch (e: any) {
      if (!isHandledError(e)) message.error(e?.message || '导入失败');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      title="从代码仓库导入项目"
      open={open}
      onCancel={onClose}
      width={920}
      destroyOnHidden
      footer={[
        <Typography.Text key="tip" type="secondary" style={{ fontSize: 12, float: 'left', lineHeight: '32px' }}>
          导入会带上站点的地址、描述、默认分支与语言；已导入的项目会按站点内 ID 更新，不会重复
        </Typography.Text>,
        <Button key="cancel" onClick={onClose}>取消</Button>,
        <Button key="ok" type="primary" icon={<SyncOutlined />} loading={importing} onClick={doImport}>
          导入选中（{selected.length}）
        </Button>,
      ]}
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Select
          style={{ width: 260 }}
          placeholder="选择代码仓库"
          value={serverId}
          onChange={(v) => { setServerId(v); setPage(1); }}
          options={servers.map((s) => ({
            value: s.id,
            label: `${s.name}${s.has_token ? '' : '（未配令牌）'}`,
          }))}
          notFoundContent={<Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有 GitLab 站点，先去「配置管理 → 代码仓库」添加" />}
        />
        <CommandButton
          defaultOpen
          shortcut={null}
          width={320}
          placeholder="搜仓库名 / 路径，留空看最近活跃的 10 个"
          value={searchInput}
          onChange={(v) => { setSearchInput(v); if (!v.trim()) { setSearch(''); setPage(1); } }}
          onSearch={(v) => { setSearch(v.trim()); setPage(1); }}
        />
        {error ? <Tag color="red">{error}</Tag> : null}
        {servers.find((s) => s.id === serverId)?.has_token === false ? (
          <Tag color="orange">该站点还没配访问令牌，先去「代码仓库」里补</Tag>
        ) : null}
      </Space>

      <Table<api.RemoteProject>
        size="small"
        rowKey="full_path"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 'max-content' }}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => setSelected(keys),
          getCheckboxProps: (r) => ({ disabled: false, title: r.imported ? '已导入，导入会更新元信息' : '' }),
        }}
        pagination={{
          current: page,
          pageSize: 10,
          total: rows.length < 10 ? (page - 1) * 10 + rows.length : page * 10 + 1,
          showSizeChanger: false,
          onChange: (p) => setPage(p),
          showTotal: () => `第 ${page} 页`,
        }}
        columns={[
          { title: '项目', dataIndex: 'name', width: 200 },
          { title: '路径', dataIndex: 'full_path', width: 260, ellipsis: true },
          { title: '默认分支', dataIndex: 'default_branch', width: 120 },
          {
            title: '状态', dataIndex: 'imported', width: 100,
            render: (v: boolean) => (v ? <Tag color="blue">已导入</Tag> : <Tag>未导入</Tag>),
          },
          { title: '描述', dataIndex: 'description', ellipsis: true },
        ]}
      />
    </Modal>
  );
}
