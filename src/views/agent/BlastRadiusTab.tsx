import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Col, Empty, Row, Segmented, Select, Space, Spin, Table, Tag, Typography, message } from 'antd';
import { DownloadOutlined, ReloadOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import StatTile from '@/components/dashboard/StatTile';
import { agentJsonFetch } from '@/service/api/agent/client';

interface OptionItem {
  value: string;
  label: string;
}

interface ActionRow {
  tool: string;
  tool_title: string;
  service: string;
  action: string;
  risk: string;
  method: string;
  path: string;
  verify: string;
  effective: boolean;
  verdict: string;
  verdict_zh: string;
}

interface BlastRadiusData {
  subject: {
    kind: string;
    value: string;
    title: string;
    is_admin: boolean;
    roles: string[];
    binding_mode: 'unlimited_default' | 'explicit_whitelist';
    platform_write_enabled: boolean;
    has_user_grants: boolean;
  };
  ui_layer: {
    menus_all: boolean;
    menus: { name: string; path: string }[];
    components_all: boolean;
    components: { key: string; label: string }[];
    functions_count: number;
  };
  data_scope: {
    repos_all: boolean;
    repos: { id: number; name: string }[];
    collections_all: boolean;
    collections: { id: number; name: string }[];
  };
  ai_read_surface: {
    total: number;
    effective_count: number;
    blocked_count: number;
    items: ActionRow[];
  };
  ai_write_blast_radius: {
    total: number;
    effective_count: number;
    destructive_effective_count: number;
    blocked_count: number;
    items: ActionRow[];
  };
}

const RISK_COLOR: Record<string, string> = { read: 'default', write: 'orange', destructive: 'red' };
const RISK_LABEL: Record<string, string> = { read: '只读', write: '可写', destructive: '高危' };
const VERIFY_COLOR: Record<string, string> = {
  strong: 'green',
  medium: 'cyan',
  weak: 'gold',
  unverifiable: 'default',
  'n/a': 'default',
  none: 'red'
};

export default function BlastRadiusTab({
  users,
  roles
}: {
  users: OptionItem[];
  roles: OptionItem[];
}) {
  const [kind, setKind] = useState<'user' | 'role'>('user');
  const [subject, setSubject] = useState<string>('1');
  const [filterMode, setFilterMode] = useState<'effective_write' | 'destructive' | 'effective_read' | 'blocked' | 'all'>('effective_write');
  const [data, setData] = useState<BlastRadiusData | null>(null);
  const [loading, setLoading] = useState(false);

  // 切换用户/角色维度时自动选第一项有效候选
  useEffect(() => {
    if (kind === 'user' && users.length > 0 && !users.some(u => u.value === subject)) {
      setSubject(users[0].value);
    } else if (kind === 'role' && roles.length > 0 && !roles.some(r => r.value === subject)) {
      setSubject(roles[0].value);
    }
  }, [kind, users, roles, subject]);

  const load = useCallback(async () => {
    if (!subject) return;
    setLoading(true);
    try {
      const res = await agentJsonFetch<BlastRadiusData>(
        `/assistant/capabilities/blast-radius?subject_kind=${kind}&subject=${encodeURIComponent(subject)}`
      );
      setData(res);
    } catch (e) {
      message.error(e instanceof Error ? e.message : '计算权限透视矩阵失败');
    } finally {
      setLoading(false);
    }
  }, [kind, subject]);

  useEffect(() => {
    void load();
  }, [load]);

  const allRows = useMemo(() => {
    if (!data) return [];
    const combined = [...data.ai_write_blast_radius.items, ...data.ai_read_surface.items];
    if (filterMode === 'effective_write') {
      return data.ai_write_blast_radius.items.filter(x => x.effective);
    }
    if (filterMode === 'destructive') {
      return data.ai_write_blast_radius.items.filter(x => x.effective && x.risk === 'destructive');
    }
    if (filterMode === 'effective_read') {
      return data.ai_read_surface.items.filter(x => x.effective);
    }
    if (filterMode === 'blocked') {
      return combined.filter(x => !x.effective);
    }
    return combined;
  }, [data, filterMode]);

  const exportCsv = () => {
    if (!data) return;
    const combined = [...data.ai_write_blast_radius.items, ...data.ai_read_surface.items];
    const header = ['主体', '服务', '工具', '中文名', '动作', '风险等级', 'HTTP方法', '网关路径', '验证强度', '最终是否放行', '判定结论'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      header.map(esc).join(','),
      ...combined.map(r =>
        [
          data.subject.title,
          r.service,
          r.tool,
          r.tool_title,
          r.action,
          r.risk,
          r.method,
          r.path,
          r.verify,
          r.effective ? 'YES' : 'NO',
          r.verdict_zh
        ]
          .map(esc)
          .join(',')
      )
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zebraops-blast-radius-${kind}-${subject}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    message.success('已导出内审权限与 AI 边界 CSV');
  };

  return (
    <Space direction="vertical" size={14} style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '10px 12px',
          borderRadius: 8,
          background: 'var(--zo-surface-2)',
          border: '1px solid var(--zo-border)'
        }}
      >
        <Space size={10} wrap>
          <Segmented
            value={kind}
            onChange={v => setKind(v as 'user' | 'role')}
            options={[
              { label: '按用户透视（含 user_grants 叠加）', value: 'user' },
              { label: '按角色透视', value: 'role' }
            ]}
          />
          <Select
            showSearch
            style={{ width: 280 }}
            value={subject}
            onChange={setSubject}
            optionFilterProp="label"
            placeholder={kind === 'user' ? '选择平台用户' : '选择角色'}
            options={kind === 'user' ? users : roles}
          />
          {data ? (
            <Space size={4} wrap>
              {data.subject.is_admin ? <Tag color="red">超级管理员</Tag> : null}
              {data.subject.has_user_grants ? <Tag color="purple">含个人附加授权 (user_grants)</Tag> : null}
              <Tag color={data.subject.binding_mode === 'explicit_whitelist' ? 'blue' : 'default'}>
                {data.subject.binding_mode === 'explicit_whitelist' ? 'AI 白名单绑定模式' : 'AI 默认开放只读模式'}
              </Tag>
            </Space>
          ) : null}
        </Space>
        <Space size={8}>
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
            重新计算
          </Button>
          <Button type="primary" icon={<DownloadOutlined />} disabled={!data} onClick={exportCsv}>
            导出内审 CSV
          </Button>
        </Space>
      </div>

      {loading && !data ? (
        <div style={{ padding: 48, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : data ? (
        <>
          <Row gutter={[12, 12]}>
            <Col xs={12} md={6}>
              <StatTile
                label="菜单与页面按钮"
                value={data.ui_layer.menus_all ? '全部' : data.ui_layer.menus.length}
                hint={`组件按钮 ${data.ui_layer.components_all ? '全部' : data.ui_layer.components.length} · 功能点 ${data.ui_layer.functions_count}`}
              />
            </Col>
            <Col xs={12} md={6}>
              <StatTile
                label="数据作用域 (项目 / 集合)"
                value={
                  data.data_scope.repos_all
                    ? '全量'
                    : `${data.data_scope.repos.length} / ${data.data_scope.collections.length}`
                }
                hint={
                  data.data_scope.repos_all
                    ? '不受项目与知识集合隔离限制'
                    : `可见项目 ${data.data_scope.repos.length} 个 · 知识集合 ${data.data_scope.collections.length} 个`
                }
              />
            </Col>
            <Col xs={12} md={6}>
              <StatTile
                label="小马只读可调动作"
                value={`${data.ai_read_surface.effective_count} / ${data.ai_read_surface.total}`}
                tone="ok"
                hint={`被网关或绑定拦截 ${data.ai_read_surface.blocked_count} 项`}
              />
            </Col>
            <Col xs={12} md={6}>
              <StatTile
                label="写模式爆炸半径 (需审批)"
                value={`${data.ai_write_blast_radius.effective_count} / ${data.ai_write_blast_radius.total}`}
                tone={data.ai_write_blast_radius.destructive_effective_count > 0 ? 'warn' : undefined}
                hint={`其中高危 destructive ${data.ai_write_blast_radius.destructive_effective_count} 项（均强制人工审批）`}
              />
            </Col>
          </Row>

          {/* 四栏数据作用域与菜单快照 */}
          <Row gutter={[12, 12]}>
            <Col xs={24} md={12}>
              <Card size="small" title="1. 可访问菜单与组件按钮（UI 层）">
                <div style={{ maxHeight: 112, overflowY: 'auto' }}>
                  <Space size={[4, 6]} wrap>
                    {data.ui_layer.menus.length === 0 ? (
                      <Typography.Text type="secondary">无可见页面菜单</Typography.Text>
                    ) : (
                      data.ui_layer.menus.slice(0, 28).map(m => (
                        <Tag key={m.path}>
                          {m.name} <span style={{ color: 'var(--zo-text-3)', fontFamily: 'var(--zb-font-mono)' }}>{m.path}</span>
                        </Tag>
                      ))
                    )}
                    {data.ui_layer.menus.length > 28 ? (
                      <Tag>+{data.ui_layer.menus.length - 28} 个菜单</Tag>
                    ) : null}
                  </Space>
                </div>
              </Card>
            </Col>
            <Col xs={24} md={12}>
              <Card size="small" title="2. 数据隔离边界（X-Allowed-Repos / X-Allowed-Collections）">
                <div style={{ maxHeight: 112, overflowY: 'auto' }}>
                  <div style={{ fontSize: 12, marginBottom: 6 }}>
                    <b>项目范围：</b>{' '}
                    {data.data_scope.repos_all ? (
                      <Tag color="green">全部项目可见</Tag>
                    ) : data.data_scope.repos.length ? (
                      data.data_scope.repos.map(r => <Tag key={r.id}>{r.name}</Tag>)
                    ) : (
                      <Tag color="default">0 个项目（发布查询为空）</Tag>
                    )}
                  </div>
                  <div style={{ fontSize: 12 }}>
                    <b>知识集合：</b>{' '}
                    {data.data_scope.collections_all ? (
                      <Tag color="green">全部知识库集合可检索</Tag>
                    ) : data.data_scope.collections.length ? (
                      data.data_scope.collections.map(c => <Tag key={c.id} color="blue">{c.name}</Tag>)
                    ) : (
                      <Tag color="default">0 个集合（rag_query 拒止）</Tag>
                    )}
                  </div>
                </div>
              </Card>
            </Col>
          </Row>

          {/* 3 & 4. AI 工具动作级爆炸半径明细表 */}
          <Card
            size="small"
            title={
              <Space size={6}>
                <SafetyCertificateOutlined />
                <span>3 & 4. 小马工具动作级权限交集与爆炸半径明细</span>
              </Space>
            }
            extra={
              <Segmented
                size="small"
                value={filterMode}
                onChange={v => setFilterMode(v as typeof filterMode)}
                options={[
                  { label: `可发起写审批 (${data.ai_write_blast_radius.effective_count})`, value: 'effective_write' },
                  { label: `高危动作 (${data.ai_write_blast_radius.destructive_effective_count})`, value: 'destructive' },
                  { label: `可调只读 (${data.ai_read_surface.effective_count})`, value: 'effective_read' },
                  {
                    label: `被拦截 (${data.ai_read_surface.blocked_count + data.ai_write_blast_radius.blocked_count})`,
                    value: 'blocked'
                  },
                  { label: '全部动作', value: 'all' }
                ]}
              />
            }
          >
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 10 }}
              message="黑白分明铁律：即使某项写动作在此表显示「可发起 dry-run 与人工审批单」，小马也绝不能无人值守直接落库，仍须人工批准并执行后回查 Verify；且所有 /approve、/reject、/decide 裁决端点已从工具目录永久物理剔除。"
            />
            <Table<ActionRow>
              className="zo-table"
              size="small"
              rowKey={r => `${r.tool}.${r.action}`}
              dataSource={allRows}
              scroll={{ x: 860 }}
              pagination={{ pageSize: 15, showSizeChanger: true }}
              locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前筛选下无动作条目" /> }}
              columns={[
                {
                  title: '服务 / 工具',
                  width: 210,
                  render: (_, r) => (
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{r.tool_title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--zo-text-3)', fontFamily: 'var(--zb-font-mono)' }}>
                        {r.service} · {r.tool}
                      </div>
                    </div>
                  )
                },
                {
                  title: '动作',
                  dataIndex: 'action',
                  width: 130,
                  render: (v: string) => <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>{v}</span>
                },
                {
                  title: '风险',
                  dataIndex: 'risk',
                  width: 84,
                  render: (v: string) => <Tag color={RISK_COLOR[v]}>{RISK_LABEL[v] || v}</Tag>
                },
                {
                  title: '网关接口',
                  width: 250,
                  ellipsis: true,
                  render: (_, r) => (
                    <span style={{ fontFamily: 'var(--zb-font-mono)', fontSize: 12 }}>
                      <b>{r.method}</b> {r.path}
                    </span>
                  )
                },
                {
                  title: 'Verify 强度',
                  dataIndex: 'verify',
                  width: 100,
                  render: (v: string, r) =>
                    r.risk === 'read' ? (
                      <span style={{ color: 'var(--zo-text-3)', fontSize: 12 }}>只读免验</span>
                    ) : (
                      <Tag color={VERIFY_COLOR[v] || 'default'}>{v}</Tag>
                    )
                },
                {
                  title: '四层交集判定结论',
                  dataIndex: 'verdict_zh',
                  width: 210,
                  render: (v: string, r) => (
                    <Tag color={r.effective ? (r.risk === 'read' ? 'green' : 'gold') : 'default'}>
                      {v}
                    </Tag>
                  )
                }
              ]}
            />
          </Card>
        </>
      ) : null}
    </Space>
  );
}
