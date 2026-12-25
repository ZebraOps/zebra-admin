import { lazy, Suspense, useEffect, useState } from 'react';
import ZbAvatar, { isImageUrl } from '@/components/ZbAvatar';
import { App, Button, Tooltip, Dropdown, Space, Modal, Tag, Typography, Empty, Form, Input, type MenuProps } from 'antd';
import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  BulbOutlined,
  TranslationOutlined,
  UserOutlined,
  LogoutOutlined,
  FullscreenOutlined,
  FullscreenExitOutlined,
  SkinOutlined,
  SearchOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { CommandButton } from '@/components/ui';
import { useAppStore } from '@/store/app';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { localStg } from '@/utils/storage';
import { updateMyAvatar, changeMyPassword } from '@/service/api/rbac/user';

const GlobalSearch = lazy(() => import('./GlobalSearch'));

/**
 * 头像：
 * 1. 用户上传过真实图片（avatar 是 URL）→ 用图片
 * 2. 否则用 multiavatar 按「用户名 + 头像种子」生成的图案（用户管理里能换种子）
 * 3. 生成失败再退回首字母
 * 之前为了去掉"演示感"直接换成了首字母，但用户管理里的「头像种子」就白设了，属于我改错，已还原。
 */
function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

export default function GlobalHeader() {
  const { t, i18n } = useTranslation();
  const { modal, message } = App.useApp();
  const siderCollapsed = useAppStore((s) => s.siderCollapsed);
  const toggleSiderCollapse = useAppStore((s) => s.toggleSiderCollapse);
  const openThemeDrawer = useAppStore((s) => s.openThemeDrawer);
  const isMobile = useAppStore((s) => s.isMobile);
  const mobileSiderOpen = useAppStore((s) => s.mobileSiderOpen);
  const toggleMobileSider = useAppStore((s) => s.toggleMobileSider);
  const { userInfo, logout, initUserInfo } = useAuthStore();
  const { themeScheme, setThemeScheme } = useThemeStore();
  const isDark = themeScheme === 'dark';

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [permissionModalOpen, setPermissionModalOpen] = useState(false);

  // 头像：本地草稿 + 保存后才写后端，避免每点一次「换一个」就发一次请求
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  useEffect(() => {
    if (permissionModalOpen) setAvatarDraft(userInfo?.avatar ?? null);
  }, [permissionModalOpen, userInfo?.avatar]);

  const submitPassword = async () => {
    try {
      const v = await pwdForm.validateFields();
      setPwdBusy(true);
      await changeMyPassword(v.oldPassword, v.newPassword);
      message.success('密码已修改，下次登录请用新密码');
      setPwdOpen(false);
      pwdForm.resetFields();
    } catch (e: any) {
      // 校验失败（表单）不发请求；接口错误由请求层弹提示
      if (e?.errorFields) return;
    } finally {
      setPwdBusy(false);
    }
  };

  const saveAvatar = async () => {
    setSavingAvatar(true);
    try {
      const res = await updateMyAvatar(avatarDraft);
      // 直接把结果写回 store：initUserInfo 若失败（网络抖动）也不会让头像看起来没保存成功
      const next = res?.avatar ?? avatarDraft;
      useAuthStore.setState({ userInfo: { ...(userInfo as App.Auth.UserInfo), avatar: next ?? undefined } });
      localStg.set('userInfo', { ...(userInfo as App.Auth.UserInfo), avatar: next ?? undefined });
      void initUserInfo();
      message.success('头像已更新');
    } catch {
      message.error('头像保存失败');
    } finally {
      setSavingAvatar(false);
    }
  };

  // Sync fullscreen state with browser events
  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleLang = () => {
    const next = i18n.language === 'zh-CN' ? 'en-US' : 'zh-CN';
    void i18n.changeLanguage(next);
    localStg.set('lang', next);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: t('common.userCenter'),
      onClick: () => setPermissionModalOpen(true),
    },
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: <span style={{ color: 'var(--zb-danger)' }}>{t('common.logout')}</span>,
      onClick: () => {
        modal.confirm({
          title: t('common.logout'),
          content: t('common.logoutConfirm'),
          okText: t('common.confirm'),
          cancelText: t('common.cancel'),
          okButtonProps: { danger: true },
          onOk: logout,
        });
      },
    },
  ];

  const btnStyle: React.CSSProperties = {
    color: 'var(--zb-text-2)',
    border: 'none',
    background: 'transparent',
    boxShadow: 'none',
  };

  const roleNames = userInfo?.roles?.all
    ? [t('common.superAdmin', { defaultValue: '超级管理员' })]
    : (userInfo?.roles?.data ?? []);

  const isAllPermissions = userInfo?.permissions?.all ?? false;
  // 组件权限显示中文名：后端在 authorization 里给了 component_labels（code → 描述）
  const componentLabels = (userInfo?.permissions as { component_labels?: Record<string, string> } | undefined)?.component_labels ?? {};

  // 改密码弹窗
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdForm] = Form.useForm<{ oldPassword: string; newPassword: string; confirm: string }>();
  const componentNames = Object.entries(userInfo?.permissions?.components ?? {})
    .filter(([, enabled]) => Boolean(enabled))
    .map(([name]) => name);

  return (
    <>
      {searchVisible && (
        <Suspense fallback={null}>
          <GlobalSearch open={searchVisible} onClose={() => setSearchVisible(false)} />
        </Suspense>
      )}

      <div style={{
        height: 56,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 16px',
        width: '100%',
      }}>
        {/* Left: collapse toggle */}
        <Button
          type="text"
          aria-label={isMobile
            ? (mobileSiderOpen ? t('icon.collapse') : t('icon.expand'))
            : (siderCollapsed ? t('icon.expand') : t('icon.collapse'))
          }
          icon={isMobile
            ? (mobileSiderOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />)
            : (siderCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />)
          }
          onClick={isMobile ? toggleMobileSider : toggleSiderCollapse}
          style={btnStyle}
        />

        {/* Right: actions */}
        <Space size={4}>
          {/* 全局搜索入口：统一组件。窄屏只留图标，宽屏显示药丸 + 快捷键提示 */}
          {isMobile ? (
            <Tooltip title={t('icon.globalSearch')}>
              <Button type="text" aria-label={t('icon.globalSearch')} icon={<SearchOutlined />} onClick={() => setSearchVisible(true)} style={btnStyle} />
            </Tooltip>
          ) : (
            <CommandButton
              size="sm"
              variant="ghost"
              shortcut="mod+k"
              mode="trigger"
              onActivate={() => setSearchVisible(true)}
            >
              {t('icon.globalSearch')}
            </CommandButton>
          )}

          {!isMobile && (
            <Tooltip title={isFullscreen ? t('icon.fullscreenExit') : t('icon.fullscreen')}>
              <Button
                type="text"
                aria-label={isFullscreen ? t('icon.fullscreenExit') : t('icon.fullscreen')}
                icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                onClick={toggleFullscreen}
                style={btnStyle}
              />
            </Tooltip>
          )}

          <Tooltip title={t('icon.lang')}>
            <Button type="text" aria-label={t('icon.lang')} icon={<TranslationOutlined />} onClick={toggleLang} style={btnStyle} />
          </Tooltip>

          <Tooltip title={isDark ? t('theme.light') : t('theme.dark')}>
            <Button
              type="text"
              aria-label={isDark ? t('theme.light') : t('theme.dark')}
              icon={<BulbOutlined />}
              onClick={() => setThemeScheme(isDark ? 'light' : 'dark')}
              style={btnStyle}
            />
          </Tooltip>

          {!isMobile && (
            <Tooltip title={t('icon.themeConfig')}>
              <Button
                type="text"
                aria-label={t('icon.themeConfig')}
                icon={<SkinOutlined />}
                onClick={openThemeDrawer}
                style={btnStyle}
              />
            </Tooltip>
          )}

          <div style={{ width: 1, height: 16, background: 'var(--zb-border)', margin: '0 4px' }} />

          <Dropdown menu={{ items: userMenuItems }} placement="bottomRight">
            <Space style={{ cursor: 'pointer', padding: '4px 8px', borderRadius: 6 }}>
              <ZbAvatar name={userInfo?.userName || 'Admin'} seed={userInfo?.avatar} />
              {!isMobile && (
                <span style={{ fontSize: 13, color: 'var(--zb-text-1)', fontWeight: 500 }}>
                  {userInfo?.userName || 'Admin'}
                </span>
              )}
            </Space>
          </Dropdown>
        </Space>
      </div>

      <Modal
        title={t('common.userCenter', { defaultValue: '个人中心' })}
        open={permissionModalOpen}
        onCancel={() => setPermissionModalOpen(false)}
        footer={null}
        transitionName=""
        maskTransitionName=""
        destroyOnHidden
        width={680}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="zb-profile">
            <ZbAvatar size="lg" name={userInfo?.userName || 'Admin'} seed={avatarDraft} />
            <div className="zb-profile__meta">
              <Typography.Text strong>{userInfo?.userName || 'Admin'}</Typography.Text>
              {userInfo?.email && (
                <div>
                  <Typography.Text type="secondary">{userInfo.email}</Typography.Text>
                </div>
              )}
              <div className="zb-profile__acts">
                <Button size="small" icon={<SyncOutlined />} onClick={() => setAvatarDraft(randomSeed())}>
                  换一个
                </Button>
                {avatarDraft !== (userInfo?.avatar || null) && (
                  <Button size="small" type="primary" loading={savingAvatar} onClick={() => void saveAvatar()}>
                    保存头像
                  </Button>
                )}
                <Button size="small" onClick={() => { pwdForm.resetFields(); setPwdOpen(true); }}>
                  修改密码
                </Button>
              </div>
              <span className="zb-field-hint">头像按用户名 + 种子生成，随时可以换；保存后对这个账号生效。</span>
            </div>
          </div>

          <div>
            <Typography.Text strong>{t('common.myRoles', { defaultValue: '我的角色' })}</Typography.Text>
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {roleNames.length > 0
                ? roleNames.map(role => <Tag key={role}>{role}</Tag>)
                : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('common.noRoleData', { defaultValue: '暂无角色数据' })} />}
            </div>
          </div>

          <div>
            <Typography.Text strong>{t('common.myComponents', { defaultValue: '我的组件权限' })}</Typography.Text>
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {isAllPermissions ? (
                // 管理员本来就是全部权限，逐条列 72 个名字只是噪音
                <Tag color="gold">全部组件权限（{Object.keys(componentLabels).length || Object.keys(userInfo?.permissions?.components ?? {}).length} 个）</Tag>
              ) : componentNames.length > 0 ? (
                componentNames.map((name) => (
                  <Tag color="processing" key={name}>{componentLabels[name] || name}</Tag>
                ))
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('common.noComponentData', { defaultValue: '暂无组件权限数据' })} />
              )}
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        title="修改登录密码"
        open={pwdOpen}
        onCancel={() => setPwdOpen(false)}
        destroyOnHidden
        width={420}
        footer={[
          <Button key="cancel" onClick={() => setPwdOpen(false)}>取消</Button>,
          <Button key="ok" type="primary" loading={pwdBusy} onClick={() => void submitPassword()}>确认修改</Button>,
        ]}
      >
        <Form form={pwdForm} layout="vertical" requiredMark={false}>
          <Form.Item name="oldPassword" label="原密码" rules={[{ required: true, message: '请输入原密码' }]}>
            <Input.Password placeholder="当前登录密码" autoComplete="current-password" />
          </Form.Item>
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: '请输入新密码' },
              { min: 6, message: '新密码至少 6 位' },
            ]}
          >
            <Input.Password placeholder="至少 6 位" autoComplete="new-password" />
          </Form.Item>
          <Form.Item
            name="confirm"
            label="确认新密码"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: '请再输入一次新密码' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || value === getFieldValue('newPassword')) return Promise.resolve();
                  return Promise.reject(new Error('两次输入不一致'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="再输入一次" autoComplete="new-password" />
          </Form.Item>
        </Form>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          改完立即生效，当前会话不会掉线；下次登录用新密码。
        </Typography.Text>
      </Modal>
    </>
  );
}
