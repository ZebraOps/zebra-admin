import { Drawer, Space, Typography, Divider, Segmented, ColorPicker, Button, Tooltip } from 'antd';
import { SunOutlined, MoonOutlined, LaptopOutlined, UndoOutlined, CheckOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useThemeStore, onAccentFor } from '@/store/theme';
import type { ButtonFx } from '@/store/theme';
import { useAppStore } from '@/store/app';

/** 常用强调色。第一项不是具体颜色，而是「跟随明暗」（浅底墨/深底白）。 */
const PRESET_COLORS = [
  { hex: '#0D9488', name: '青绿' },
  { hex: '#2F6FED', name: '蓝' },
  { hex: '#6366F1', name: '靛' },
  { hex: '#8B5CF6', name: '紫' },
  { hex: '#E0559A', name: '玫' },
  { hex: '#F97316', name: '安全橙' },
  { hex: '#16A34A', name: '绿' },
];

/** 按钮图标跳色预设：取自当前色板，饱和但不刺眼。 */
const ICON_PRESETS = [
  { hex: '#FF9D50', name: '暖橙' },
  { hex: '#1DCED8', name: '青' },
  { hex: '#55E07E', name: '嫩绿' },
  { hex: '#2F6FED', name: '电蓝' },
  { hex: '#E0559A', name: '玫红' },
  { hex: '#8B5CF6', name: '紫' },
];

// 系统是否要求减少动效：只读一次。Windows「调整为最佳性能」会返回 true，
// 这时「界面动效 = 跟随系统」就等同于关闭，需要在抽屉里明确告诉用户。
const systemReduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function ThemeDrawer() {
  const { t } = useTranslation();
  const { themeScheme, primaryColor, customColor, accentAdjusted, darkMode, buttonFx, iconAccent, uiMotion, setThemeScheme, setPrimaryColor, resetPrimaryColor, setButtonFx, setIconAccent, resetIconAccent, setUiMotion } =
    useThemeStore();
  const { themeDrawerVisible, closeThemeDrawer } = useAppStore();

  const schemeOptions = [
    { label: <Space size={4}><SunOutlined />{t('theme.light')}</Space>, value: 'light' },
    { label: <Space size={4}><MoonOutlined />{t('theme.dark')}</Space>, value: 'dark' },
    { label: <Space size={4}><LaptopOutlined />{t('theme.auto')}</Space>, value: 'auto' },
  ];

  const isDefault = !customColor;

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

        {/* 强调色：默认跟随明暗（墨/纸），用户可自行指定 */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {t('theme.primaryColor')}
            </Typography.Text>
            {!isDefault && (
              <Button type="link" size="small" icon={<UndoOutlined />} onClick={resetPrimaryColor} style={{ padding: 0, height: 20 }}>
                恢复默认
              </Button>
            )}
          </div>

          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {/* 默认：跟随明暗（浅底墨 / 深底白），不是某个固定色值 */}
            <Tooltip title="默认 · 跟随明暗">
              <button
                type="button"
                aria-label="默认跟随明暗"
                onClick={resetPrimaryColor}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  cursor: 'pointer',
                  border: '1px solid rgba(128,128,128,.35)',
                  background: 'linear-gradient(135deg, #0A0A0A 0 50%, #FFFFFF 50% 100%)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  outline: isDefault ? '2px solid var(--zb-accent)' : '2px solid transparent',
                  outlineOffset: 2,
                }}
              >
                {isDefault && <CheckOutlined style={{ fontSize: 11, color: darkMode ? '#0A0A0A' : '#FFFFFF' }} />}
              </button>
            </Tooltip>

            {PRESET_COLORS.map((c) => {
              const active = primaryColor.toLowerCase() === c.hex.toLowerCase();
              return (
                <Tooltip key={c.hex} title={c.name}>
                  <button
                    type="button"
                    aria-label={c.name}
                    onClick={() => setPrimaryColor(c.hex)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: c.hex,
                      border: '1px solid rgba(128,128,128,.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      outline: active ? '2px solid var(--zb-accent)' : '2px solid transparent',
                      outlineOffset: 2,
                    }}
                  >
                    {active && <CheckOutlined style={{ fontSize: 11, color: onAccentFor(c.hex) }} />}
                  </button>
                </Tooltip>
              );
            })}

            <ColorPicker
              value={primaryColor}
              size="small"
              onChangeComplete={(color) => setPrimaryColor(color.toHexString().toUpperCase())}
            >
              <button
                type="button"
                aria-label="自定义颜色"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  cursor: 'pointer',
                  border: '1px dashed var(--zb-text-3)',
                  background: 'conic-gradient(#E0559A, #F97316, #16A34A, #14B8A6, #2F6FED, #8B5CF6, #E0559A)',
                }}
              />
            </ColorPicker>
          </div>

          <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 8 }}>
            {isDefault
              ? '默认跟随明暗：浅底墨、深底白。挑一个颜色即改为自定义。'
              : accentAdjusted
                ? `所选颜色在当前${darkMode ? '深色' : '浅色'}底上对比过低，已自动${darkMode ? '提亮' : '加深'}一档（色相不变）；切回另一模式会恢复你选的原色。`
                : '已使用自定义颜色，主按钮文字会自动取对比度更高的一侧。'}
          </Typography.Text>
        </div>

        <Divider style={{ margin: '4px 0' }} />

        {/* 按钮图标跳色：只给按钮里的图标上色，按钮底色不变。
            默认关闭以维持黑白基调；开对比过低时会自动微调明暗保证看清。 */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              按钮图标跳色
            </Typography.Text>
            {iconAccent && (
              <Button type="link" size="small" icon={<UndoOutlined />} onClick={resetIconAccent} style={{ padding: 0, height: 20 }}>
                关闭
              </Button>
            )}
          </div>

          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <Tooltip title="关闭 · 图标跟随按钮文字">
              <button
                type="button"
                aria-label="关闭图标跳色"
                onClick={resetIconAccent}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  cursor: 'pointer',
                  border: '1px solid rgba(128,128,128,.35)',
                  background: 'var(--zb-surface)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  outline: !iconAccent ? '2px solid var(--zb-accent)' : '2px solid transparent',
                  outlineOffset: 2,
                }}
              >
                {!iconAccent && <CheckOutlined style={{ fontSize: 11, color: 'var(--zb-text-1)' }} />}
              </button>
            </Tooltip>

            {ICON_PRESETS.map((c) => {
              const active = iconAccent?.toLowerCase() === c.hex.toLowerCase();
              return (
                <Tooltip key={c.hex} title={c.name}>
                  <button
                    type="button"
                    aria-label={c.name}
                    onClick={() => setIconAccent(c.hex)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: c.hex,
                      border: '1px solid rgba(128,128,128,.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      outline: active ? '2px solid var(--zb-accent)' : '2px solid transparent',
                      outlineOffset: 2,
                    }}
                  >
                    {active && <CheckOutlined style={{ fontSize: 11, color: onAccentFor(c.hex) }} />}
                  </button>
                </Tooltip>
              );
            })}

            <ColorPicker
              value={iconAccent ?? '#FF9D50'}
              size="small"
              onChangeComplete={(color) => setIconAccent(color.toHexString().toUpperCase())}
            >
              <button
                type="button"
                aria-label="自定义跳色"
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  cursor: 'pointer',
                  border: '1px dashed var(--zb-text-3)',
                  background: 'conic-gradient(#FF9D50, #1DCED8, #55E07E, #2F6FED, #E0559A, #8B5CF6, #FF9D50)',
                }}
              />
            </ColorPicker>
          </div>

          <Typography.Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 8 }}>
            {iconAccent
              ? '按钮图标已使用跳色，按钮底色保持不变；与底色对比不足时会自动微调明暗。'
              : '给按钮里的图标加一点颜色，按钮底色不变。默认关闭，保持黑白基调。'}
          </Typography.Text>
        </div>

        <Divider style={{ margin: '4px 0' }} />

        {/* 界面动效：默认跟随系统。Windows「调整为最佳性能」会让浏览器报
            prefers-reduced-motion，这时侧栏滑动等动效会被系统意图关掉 ——
            给一个明确的开关，别让用户以为是功能没做。 */}
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>界面动效</Typography.Text>
          <div style={{ marginTop: 8 }}>
            <Segmented
              block
              value={uiMotion}
              onChange={(val) => setUiMotion(val as 'auto' | 'on' | 'off')}
              options={[
                { label: '跟随系统', value: 'auto' },
                { label: '开启', value: 'on' },
                { label: '关闭', value: 'off' },
              ]}
            />
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {systemReduce && uiMotion === 'auto'
              ? '系统当前关闭了动画效果（Win「最佳性能」会这样），侧栏滑动等动效已停用；想看得打开「开启」。'
              : uiMotion === 'on'
                ? '忽略系统设置，始终播放侧栏滑动等动效。'
                : uiMotion === 'off'
                  ? '不做过渡，切换即时到位。'
                  : '跟随系统设置，系统关动画时这里也不做过渡。'}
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
