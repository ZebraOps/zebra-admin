import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Card, Empty, Input, InputNumber, Popconfirm, Space, Spin, Switch, Table, Tag, Tooltip, Typography, message,
} from 'antd';
import { HistoryOutlined, ReloadOutlined, SaveOutlined, SendOutlined, SettingOutlined } from '@ant-design/icons';
import { usePermission } from '@/hooks/usePermission';
import { PageHeadExtra } from '@/components/PageHead';
import {
  getRagHealth, getSettingAudit, getSettings, resetSetting, saveSettings,
  type ServiceHealth, type SettingAudit, type SettingItem, type SettingsPayload,
} from '@/service/api/settings';
import { testNotify } from '@/service/api/publish/deploy-task';

/**
 * 平台设置：改配置不用再动文件 + 重启。
 *
 * 三个刻意的设计：
 * 1. 保存按钮按分组走，不做一个「全页保存」——一次改 20 项出问题不知道是哪项。
 * 2. 敏感项（key）永远只显示尾号；留空 = 不修改，而不是「清空」。
 * 3. 每项都能「恢复默认」，且保存后明确写「约 30 秒内生效」——热加载有延迟，
 *    不写清楚用户会以为没保存上。
 */
export default function PlatformSettings() {
  const { hasComp } = usePermission();
  const canUpdate = hasComp('settings_update');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [testingNotify, setTestingNotify] = useState(false);
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [draft, setDraft] = useState<Record<string, string | null>>({});
  const [audit, setAudit] = useState<SettingAudit[] | null>(null);
  // 服务自报的生效状态：配置页改完只能证明「库里改了」，服务有没有吃到要看这里
  const [health, setHealth] = useState<ServiceHealth | null>(null);
  const [healthErr, setHealthErr] = useState<string | null>(null);
  const [auditOpen, setAuditOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getSettings();
      const payload = (res as unknown as { data?: SettingsPayload })?.data ?? (res as unknown as SettingsPayload);
      setData(payload);
      setDraft({});
    } catch (e) {
      message.error('读取平台配置失败：' + ((e as Error)?.message || '未知错误'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHealth = useCallback(async () => {
    try {
      const res = await getRagHealth();
      setHealth((res as unknown as { data?: ServiceHealth })?.data ?? (res as unknown as ServiceHealth));
      setHealthErr(null);
    } catch (e) {
      setHealth(null);
      setHealthErr((e as Error)?.message || '读取失败');
    }
  }, []);

  useEffect(() => { void load(); void loadHealth(); }, [load, loadHealth]);

  const dirty = useMemo(() => Object.keys(draft).length, [draft]);

  const setValue = (key: string, value: string | null) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const currentOf = (it: SettingItem) => (it.key in draft ? draft[it.key] : it.value ?? null);

  const saveGroup = async (items: SettingItem[]) => {
    const payload = items
      .filter((it) => it.key in draft)
      .map((it) => ({ key: it.key, value: draft[it.key] }));
    if (!payload.length) {
      message.info('这一组没有改动');
      return;
    }
    setSaving(items[0].group);
    try {
      const res = await saveSettings(payload);
      const r = (res as unknown as { data?: { updated: number; version: number } })?.data ?? res;
      message.success(`已保存 ${r.updated ?? payload.length} 项（版本 ${r.version}），约 30 秒内生效`);
      await load();
    } catch (e) {
      const err = e as { response?: { data?: { detail?: string } }; message?: string };
      message.error('保存失败：' + (err?.response?.data?.detail || err?.message || '未知错误'), 8);
    } finally {
      setSaving(null);
    }
  };

  const doReset = async (it: SettingItem) => {
    try {
      await resetSetting(it.key);
      message.success(`${it.label} 已恢复默认，约 30 秒内生效`);
      await load();
    } catch (e) {
      message.error('恢复默认失败：' + ((e as Error)?.message || '未知错误'));
    }
  };

  const openAudit = async (key?: string) => {
    setAuditOpen(true);
    setAudit(null);
    try {
      const res = await getSettingAudit(key);
      const r = (res as unknown as { data?: { items: SettingAudit[] } })?.data ?? res;
      setAudit((r as { items: SettingAudit[] }).items || []);
    } catch {
      setAudit([]);
    }
  };

  const doTestNotify = async () => {
    setTestingNotify(true);
    try {
      await testNotify();
      message.success('测试消息已发出，去飞书群看看');
    } catch (e: any) {
      // 失败原因原样展示：签名错、关键词不匹配、机器人被移除都靠这句话定位
      message.error(e?.message || '发送失败');
    } finally {
      setTestingNotify(false);
    }
  };

  const control = (it: SettingItem) => {
    if (it.secret) {
      return (
        <Input.Password
          placeholder={it.has_value ? `已设置 ${it.masked_value}，留空表示不修改` : '未设置'}
          style={{ width: 320 }}
          onChange={(e) => setValue(it.key, e.target.value === '' ? null : e.target.value)}
        />
      );
    }
    if (it.type === 'bool') {
      const checked = String(currentOf(it) ?? it.default_value ?? 'false').toLowerCase() === 'true';
      return (
        <Switch
          checked={checked}
          checkedChildren="开"
          unCheckedChildren="关"
          onChange={(v) => setValue(it.key, v ? 'true' : 'false')}
        />
      );
    }
    if (it.type === 'int' || it.type === 'float') {
      return (
        <InputNumber
          style={{ width: 200 }}
          step={it.type === 'float' ? 0.05 : 1}
          min={0}
          value={currentOf(it) === null ? undefined : Number(currentOf(it))}
          onChange={(v) => setValue(it.key, v === null || v === undefined ? null : String(v))}
        />
      );
    }
    return (
      <Input
        style={{ width: 420 }}
        value={currentOf(it) ?? ''}
        placeholder={it.default_value ?? ''}
        onChange={(e) => setValue(it.key, e.target.value)}
      />
    );
  };

  if (loading) {
    return (
      <Card><Spin tip="读取平台配置..."><div style={{ height: 120 }} /></Spin></Card>
    );
  }

  if (!data) {
    return (
      <Card><Empty description="读不到平台配置，检查 4125 控制面与数据库" /></Card>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeadExtra>
        <Space wrap>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            当前版本 <b className="zo-num">{data.version}</b> · 改动约 30 秒内热生效
          </Typography.Text>
          <Button icon={<HistoryOutlined />} onClick={() => void openAudit()}>变更记录</Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>刷新</Button>
        </Space>
      </PageHeadExtra>

      <Card size="small" title={<Space><SettingOutlined /><span>配置说明</span></Space>}>
        <Alert
          type="info"
          showIcon
          message="这些配置直接决定线上行为"
          description="改错了不会报错，只会表现为「答得不对 / 拒答 / 上传失败」。每项都写了它影响什么；不确定就点「恢复默认」。"
        />
        {dirty > 0 ? (
          <Alert
            style={{ marginTop: 12 }}
            type="warning"
            showIcon
            message={`有 ${dirty} 项改动还没保存`}
            description="保存按分组进行：改完一组点该组右上角的保存按钮。"
          />
        ) : null}
      </Card>

      {health || healthErr ? (
        <Card
          size="small"
          title="服务生效状态（RAG）"
          extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => void loadHealth()}>刷新</Button>}
        >
          {healthErr ? (
            <Alert type="warning" showIcon message={`读不到 RAG 服务状态：${healthErr}`}
              description="服务可能没起来，或网关 /rag 路由不通；此时页面上的改动不会生效。" />
          ) : (
            <Space size={24} wrap>
              <span>
                配置版本 <Typography.Text strong>{health?.config_version ?? '—'}</Typography.Text>
                {health?.config_version === data.version
                  ? <Tag color="green" style={{ marginLeft: 8 }}>已生效</Tag>
                  : <Tag color="orange" style={{ marginLeft: 8 }}>待生效（约 30 秒）</Tag>}
              </span>
              <span>
                向量模型 <Typography.Text code>{health?.embedding_model || '—'}</Typography.Text>
                {health?.embedding_dim ? `（${health.embedding_dim} 维）` : ''}
              </span>
              <span>
                一致性 {health?.embedding_consistent
                  ? <Tag color="green">一致</Tag>
                  : <Tag color="red">不一致（{health?.stale_chunks ?? '?'} 块待重建）</Tag>}
              </span>
              <span>
                来源 <Typography.Text type="secondary">{health?.config_source === 'platform' ? '平台配置' : '环境变量'}</Typography.Text>
              </span>
            </Space>
          )}
        </Card>
      ) : null}

      {data.groups.map((g) => (
        <Card
          key={g.name}
          title={g.name}
          extra={
            <Space>
              <Button size="small" onClick={() => void openAudit(g.items[0]?.key)}>本组变更</Button>
              {g.name === '通知' && canUpdate ? (
                <Button
                  size="small"
                  icon={<SendOutlined />}
                  loading={testingNotify}
                  onClick={() => void doTestNotify()}
                >
                  发送测试消息
                </Button>
              ) : null}
              <Tooltip title={!canUpdate ? '当前账号无 settings_update 修改权限' : undefined}>
                <Button
                  type="primary"
                  size="small"
                  icon={<SaveOutlined />}
                  loading={saving === g.name}
                  disabled={!canUpdate || !g.items.some((it) => it.key in draft)}
                  onClick={() => void saveGroup(g.items)}
                >
                  保存本组
                </Button>
              </Tooltip>
            </Space>
          }
        >
          {g.items.map((it) => (
            <div
              key={it.key}
              style={{
                display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap',
                padding: '12px 0', borderBottom: '1px solid var(--zb-border)',
              }}
            >
              <div style={{ width: 260, flex: 'none' }}>
                <Space size={8} wrap>
                  <Typography.Text strong>{it.label}</Typography.Text>
                  {it.source === '平台配置' ? <Tag color="blue">已改</Tag> : null}
                  {it.secret ? <Tag color="orange">敏感</Tag> : null}
                  {it.restart_required ? <Tag color="red">需重启</Tag> : null}
                </Space>
                <div>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{it.key}</Typography.Text>
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Space align="start" size={12} wrap>
                  {control(it)}
                  {it.restart_required ? (
                    <Typography.Text type="danger" style={{ fontSize: 12, lineHeight: '32px' }}>
                      保存后需重启服务才生效
                    </Typography.Text>
                  ) : null}
                  {!it.secret ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12, lineHeight: '32px' }}>
                      默认 {it.default_value ?? '（空）'}
                    </Typography.Text>
                  ) : null}
                  {canUpdate ? (
                    <Popconfirm title={`恢复 ${it.label} 为默认值？`} onConfirm={() => void doReset(it)}>
                      <Button size="small" type="link">恢复默认</Button>
                    </Popconfirm>
                  ) : null}
                </Space>
                <div style={{ marginTop: 4 }}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>{it.description}</Typography.Text>
                </div>
                {it.updated_by ? (
                  <div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      最后修改 {it.updated_by} · {it.updated_at?.replace('T', ' ').slice(0, 19)}
                    </Typography.Text>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </Card>
      ))}

      {auditOpen ? (
        <Card
          title="变更记录"
          extra={<Button size="small" onClick={() => setAuditOpen(false)}>收起</Button>}
        >
          {audit === null ? (
            <Spin />
          ) : audit.length === 0 ? (
            <Empty description="还没有改动记录" />
          ) : (
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              dataSource={audit}
              columns={[
                { title: '时间', dataIndex: 'created_at', width: 180, render: (v: string) => v.replace('T', ' ').slice(0, 19) },
                { title: '配置项', dataIndex: 'key', width: 240, ellipsis: true },
                {
                  title: '变更', key: 'diff', ellipsis: true, render: (_: unknown, r: SettingAudit) => (
                    r.masked
                      ? <Tag>敏感值已修改（不记录内容）</Tag>
                      : <span>{r.old_value ?? '（默认）'} → {r.new_value ?? '（默认）'}</span>
                  ),
                },
                { title: '操作人', dataIndex: 'actor', width: 120 },
              ]}
            />
          )}
        </Card>
      ) : null}
    </div>
  );
}
