import { installGlobalButtonFx } from '@/components/ui/particle-button';
import { installDomPatch } from '@/utils/domPatch';
import { useEffect } from 'react';
import { ConfigProvider, theme as antdTheme, App as AntApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { useTranslation } from 'react-i18next';
import { RouterProvider } from 'react-router';
import { router } from '@/router/routes';
import { useThemeStore } from '@/store/theme';

/** 把 #RRGGBB 转成带透明度的 rgba 字符串（antd token 需要具体颜色，不能直接用 CSS 变量） */
function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n) || full.length !== 6) return `rgba(10,10,10,${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}


const localeMap = { 'zh-CN': zhCN, 'en-US': enUS } as const;

function App() {
  const { i18n } = useTranslation();
  const { darkMode, primaryColor } = useThemeStore();

  // 全站按钮点击动效：装一次，所有 antd 按钮生效（不逐个改调用点）。
  // 返回的清理函数在 HMR 时会把旧监听摘掉，否则开发热更新会叠加出多次粒子。
  useEffect(() => installGlobalButtonFx(), []);

  // 给 antd/ProTable 内部的纯图标按钮补 aria-label、给被裁掉的单元格补 title。
  // 这两件事没法通过 props 做（DOM 不是我们渲染的），所以放在渲染后统一补。
  useEffect(() => installDomPatch(), []);

  const locale = localeMap[i18n.language as keyof typeof localeMap] ?? zhCN;

  return (
    <ConfigProvider
      locale={locale}
      renderEmpty={() => (
        // 全局空态：所有表格/列表统一成「一个小图标 + 为什么空 + 下一步」，
        // 不再各自留一个白洞（antd 默认只有一个灰图）
        <div className="zb-empty">
          <span className="zb-empty__icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <rect x="3" y="5" width="18" height="14" rx="2.5" />
              <path d="M3 10h18M8 15h5" />
            </svg>
          </span>
          <span className="zb-empty__t">还没有数据</span>
          <span className="zb-empty__d">换个筛选条件，或者先新建一条。</span>
        </div>
      )}
      theme={{
        cssVar: true,
        algorithm: darkMode ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          // 强调色只有墨 / 纸两个值，跟随明暗模式：浅底黑字、深底白字。
          // 语义色留给状态，且全部降饱和（黑白灰基调下不允许出现彩色装饰）。
          colorPrimary: primaryColor,
          colorLink: primaryColor,
          // 表面：浅色=白（内容空间），深色=黑底 + 深灰卡片
          colorBgBase: darkMode ? '#060606' : '#F5F5F5',
          colorBgContainer: darkMode ? '#191919' : '#FFFFFF',
          colorBgElevated: darkMode ? '#232323' : '#FFFFFF',
          colorBorder: darkMode ? '#3E3E3E' : '#E5E5E5',
          colorBorderSecondary: darkMode ? '#333333' : '#EFEFEF',
          colorText: darkMode ? '#FFFFFF' : '#0A0A0A',
          colorTextSecondary: darkMode ? '#D4D4D4' : '#202020',
          colorTextTertiary: darkMode ? '#A3A3A3' : '#6E6E6E',
          colorTextQuaternary: darkMode ? '#8E8E8E' : '#9A9A9A', // 占位符：深色下 #777 只有 3.6:1
          colorInfo: darkMode ? '#98A2B3' : '#475467',
          colorSuccess: darkMode ? '#47CD89' : '#067647',
          colorWarning: darkMode ? '#FDB022' : '#B45309',
          colorError: darkMode ? '#F97066' : '#B42318',
          // 状态底色一律中性灰：状态靠文字与图标区分，颜色只做辅助，不铺满色块
          colorSuccessBg: darkMode ? 'rgba(71,205,137,0.12)' : '#ECFDF3',
          colorErrorBg: darkMode ? 'rgba(249,112,102,0.12)' : '#FCEBE9',
          colorWarningBg: darkMode ? 'rgba(253,176,34,0.12)' : '#FCF0E3',
          colorInfoBg: darkMode ? 'rgba(152,162,179,0.12)' : '#F2F4F7',
          colorSuccessBorder: darkMode ? 'rgba(71,205,137,0.28)' : '#CDEFDD',
          colorErrorBorder: darkMode ? 'rgba(249,112,102,0.28)' : '#F5D3CF',
          colorWarningBorder: darkMode ? 'rgba(253,176,34,0.28)' : '#F5DCC0',
          colorInfoBorder: darkMode ? 'rgba(152,162,179,0.28)' : '#E4E7EC',
          // 圆角只留三档：小控件 6 / 常规 8 / 容器 12。
          // 原来 4/6/10 + 各页硬编码，单页能数出十几种圆角（审计第 5 条）。
          borderRadius: 8,
          borderRadiusLG: 12,
          borderRadiusSM: 6,
          // 动效：统一曲线比统一时长更重要。antd 默认 ease-in-out 偏"机械"，
          // 换成减速曲线（起步快、收尾慢），下拉、弹窗、Tab 一起变沉稳。
          motionDurationFast: '0.12s',
          motionDurationMid: '0.2s',
          motionDurationSlow: '0.3s',
          motionEaseInOut: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
          motionEaseOut: 'cubic-bezier(0.16, 1, 0.3, 1)',
          motionEaseInOutCirc: 'cubic-bezier(0.22, 0.61, 0.36, 1)',
          // 阴影：带一点暖黑而不是纯黑，纯黑投影在浅灰底上会发脏
          boxShadow: '0 6px 16px -4px rgba(10, 10, 10, 0.10), 0 2px 6px -2px rgba(10, 10, 10, 0.06)',
          boxShadowSecondary: '0 14px 32px -8px rgba(10, 10, 10, 0.16), 0 4px 10px -4px rgba(10, 10, 10, 0.08)',
          fontSize: 14,
          fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', system-ui, sans-serif",
          // 控件高度只有这一个来源。之前 CSS 里又把 input/select 钉成 38px，
          // 按钮走 token 是 34px，于是「搜索框 38、搜索按钮 34」差了 4px，
          // 工具条看着就是参差的。改高度只改这里。
          controlHeight: 38,
        },
        components: {
          Layout: {
            siderBg: darkMode ? '#060606' : '#FFFFFF',
            headerBg: darkMode ? 'rgba(6,6,6,0.88)' : 'rgba(255,255,255,0.88)',
            bodyBg: darkMode ? '#060606' : '#FFFFFF',
          },
          Menu: {
            darkItemBg: '#060606',
            darkSubMenuItemBg: '#191919',
          },
          Table: {
            headerBg: darkMode ? '#232323' : '#F7F7F7',
            headerSplitColor: 'transparent',
            cellPaddingBlock: 10,
            cellPaddingInline: 12,
            rowHoverBg: darkMode ? withAlpha(primaryColor, 0.06) : withAlpha(primaryColor, 0.04),
          },
          Card: {
            // 尺寸走 token，不再用 !important 覆盖
            bodyPadding: 24,     // 普通卡片
            bodyPaddingSM: 16,   // size="small" 时也不低于 16
            headerHeight: 52,
            headerPadding: 24,   // antd 用 `padding: 0 ${unit(headerPadding)}`，传数字 24 才等于 '0 24px'
            headerFontSize: 20,
          },
          Button: {
            fontWeight: 600,
            primaryShadow: 'none',
            defaultShadow: 'none',
          },
          Descriptions: { itemPaddingBottom: 10 },
          Tabs: { horizontalItemGutter: 24 },
        },
      }}
    >
      <AntApp>
        <RouterProvider router={router} />
      </AntApp>
    </ConfigProvider>
  );
}

export default App;
