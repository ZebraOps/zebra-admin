import { Drawer, Space, Typography, Divider, Segmented } from 'antd';
import { SunOutlined, MoonOutlined, LaptopOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Button } from 'antd';
import { useThemeStore } from '@/store/theme';
import type { ButtonFx } from '@/store/theme';
import { useAppStore } from '@/store/app';

export default function ThemeDrawer() {
  const { t } = useTranslation();
  const { themeScheme, buttonFx, setThemeScheme, setButtonFx } = useThemeStore();
  const { themeDrawerVisible, closeThemeDrawer } = useAppStore();


  const schemeOptions = [
    { label: <Space size={4}><SunOutlined />{t('theme.light')}</Space>, value: 'light' },
    { label: <Space size={4}><MoonOutlined />{t('theme.dark')}</Space>, value: 'dark' },
    { label: <Space size={4}><LaptopOutlined />{t('theme.auto')}</Space>, value: 'auto' },
  ];

  return (
    <Drawer
      title={t('icon.themeConfig')}
      open={themeDrawerVisible}
      onClose={closeThemeDrawer}
      width={300}
      placement="right"
    >
      <Space direction="vertical" size={20} style={{ width: '100%' }}>
        {/* Color Scheme */}
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('icon.themeSchema')}
          </Typography.Text>
          <div style={{ marginTop: 8 }}>
            <Segmented
              options={schemeOptions}
              value={themeScheme}
              onChange={(val) => setThemeScheme(val as 'light' | 'dark' | 'auto')}
              block
            />
          </div>
        </div>

        <Divider style={{ margin: '4px 0' }} />

        {/* 强调色不再可选：黑白灰基调下靠「反白」表达强调 */}
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            强调色
          </Typography.Text>
          <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
            <div style={{ flex: 1, height: 26, borderRadius: 4, background: '#0F0F10', border: '1px solid rgba(0,0,0,.12)' }} title="浅色模式：墨" />
            <div style={{ flex: 1, height: 26, borderRadius: 4, background: '#F2F2EF', border: '1px solid rgba(0,0,0,.12)' }} title="深色模式：纸" />
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 6 }}>
            跟随明暗模式：浅底黑字、深底白字。全站不使用彩色强调。
          </Typography.Text>
        </div>
        <Divider style={{ margin: '4px 0' }} />

        {/* 按钮点击动效：三选一，跟主题一样存本地。
            给了一个真按钮让人当场点一下试，比看文字描述靠谱。 */}
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>按钮动效</Typography.Text>
          <div style={{ marginTop: 8 }}>
            <Segmented
              block
              value={buttonFx}
              onChange={(val) => setButtonFx(val as ButtonFx)}
              options={[
                { label: '默认', value: 'none' },
                { label: '粒子', value: 'particles' },
                { label: '波纹', value: 'ripple' },
              ]}
            />
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
            <Button type="primary" onClick={() => undefined}>点我试试</Button>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              {buttonFx === 'none' ? '只有 antd 默认状态' : buttonFx === 'particles' ? '按钮中心炸一圈小点' : '从点击处扩散水波纹'}
            </Typography.Text>
          </div>
        </div>

      </Space>
    </Drawer>
  );
}
