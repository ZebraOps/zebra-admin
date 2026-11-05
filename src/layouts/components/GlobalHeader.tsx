import { lazy, Suspense, useEffect, useState } from 'react';
import multiavatar from '@multiavatar/multiavatar';
import { App, Button, Tooltip, Dropdown, Space, Modal, Tag, Typography, Empty, type MenuProps } from 'antd';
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
import { useAppStore } from '@/store/app';
import { useAuthStore } from '@/store/auth';
import { useThemeStore } from '@/store/theme';
import { localStg } from '@/utils/storage';
import { updateMyAvatar } from '@/service/api/rbac/user';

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

function isImageUrl(v?: string | null): boolean {
  return Boolean(v && /^(https?:)?\/\//.test(v));
}

function ZbAvatar({ size = 'sm', name, seed }: { size?: 'sm' | 'lg'; name: string; seed?: string | null }) {
  const cls = `zb-avatar zb-avatar--${size}`;
  if (isImageUrl(seed)) {
    return <span className={cls}><img src={seed as string} alt={name} /></span>;
  }
  try {
    const svg = multiavatar(`${name || 'Admin'}${seed || ''}`);
    return <span className={cls} dangerouslySetInnerHTML={{ __html: svg }} />;
  } catch {
    const ch = (name || '?').trim().slice(0, 1).toUpperCase() || '?';
    return <span className={cls}>{ch}</span>;
  }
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
    i18n.changeLanguage(i18n.language === 'zh-CN' ? 'en-US' : 'zh-CN');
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
      label: <span style={{ color: '#ef4444' }}>{t('common.logout')}</span>,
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
          icon={isMobile
            ? (mobileSiderOpen ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />)
            : (siderCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />)
          }
          onClick={isMobile ? toggleMobileSider : toggleSiderCollapse}
          style={btnStyle}
        />

        {/* Right: actions */}
        <Space size={4}>
          <Tooltip title={t('icon.globalSearch')}>
            <Button
              type="text"
              icon={<SearchOutlined />}
              onClick={() => setSearchVisible(true)}
              style={btnStyle}
            />
          </Tooltip>

          {!isMobile && (
            <Tooltip title={isFullscreen ? t('icon.fullscreenExit') : t('icon.fullscreen')}>
              <Button
                type="text"
                icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                onClick={toggleFullscreen}
                style={btnStyle}
              />
            </Tooltip>
          )}

          <Tooltip title={t('icon.lang')}>
            <Button type="text" icon={<TranslationOutlined />} onClick={toggleLang} style={btnStyle} />
          </Tooltip>

          <Tooltip title={isDark ? t('theme.light') : t('theme.dark')}>
            <Button
              type="text"
              icon={<BulbOutlined />}
              onClick={() => setThemeScheme(isDark ? 'light' : 'dark')}
              style={btnStyle}
            />
          </Tooltip>

          {!isMobile && (
            <Tooltip title={t('icon.themeConfig')}>
              <Button
                type="text"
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
        destroyOnClose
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
              {isAllPermissions && (
                <Tag color="gold">{t('common.allComponents', { defaultValue: '全部组件权限' })}</Tag>
              )}
              {componentNames.length > 0
                ? componentNames.map(name => <Tag color="processing" key={name}>{name}</Tag>)
                : !isAllPermissions && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('common.noComponentData', { defaultValue: '暂无组件权限数据' })} />}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
