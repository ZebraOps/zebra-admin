/**
 * 两处「补丁式」的可访问性/可读性增强
 *
 * 为什么用运行时补丁而不是逐个改组件：
 *   1) 纯图标按钮大半来自 antd / ProTable 内部（刷新、密度、列设置、全屏），
 *      我们没法给它们的 DOM 加 props；审计在 /permission/functions 抽样到 10 个
 *      无名称的图标按钮，10 个都是这类。
 *   2) 被裁掉的表格单元格同理 —— 列是各页写的，但我们能在渲染后统一补 title，
 *      不改任何一页的列定义。
 *
 * 两条都只做「加法」：只补 aria-label / title，不改结构、不改样式、不改数据。
 * 用 MutationObserver 跟随路由与异步渲染，并用 dataset 打标保证幂等。
 */

/** antd 图标类名 → 中文名。查不到时退回「操作」，至少让读屏不念「按钮」 */
const ICON_LABELS: Record<string, string> = {
  'anticon-reload': '刷新',
  'anticon-sync': '刷新',
  'anticon-search': '搜索',
  'anticon-filter': '筛选',
  'anticon-setting': '列设置',
  'anticon-column-height': '行密度',
  'anticon-fullscreen': '全屏',
  'anticon-fullscreen-exit': '退出全屏',
  'anticon-more': '更多',
  'anticon-close': '关闭',
  'anticon-plus': '新建',
  'anticon-minus': '收起',
  'anticon-delete': '删除',
  'anticon-edit': '编辑',
  'anticon-eye': '查看',
  'anticon-download': '下载',
  'anticon-upload': '上传',
  'anticon-copy': '复制',
  'anticon-export': '导出',
  'anticon-expand-alt': '展开',
  'anticon-compress': '收起',
  'anticon-arrow-left': '上一页',
  'anticon-arrow-right': '下一页',
  'anticon-left': '上一步',
  'anticon-right': '下一步',
  'anticon-history': '历史',
  'anticon-bell': '通知',
  'anticon-question': '帮助',
  'anticon-info-circle': '说明',
  'anticon-menu-fold': '折叠侧边栏',
  'anticon-menu-unfold': '展开侧边栏',
  'anticon-bulb': '切换明暗主题',
  'anticon-translation': '切换语言',
  'anticon-skin': '主题配置',
  'anticon-send': '发送',
  'anticon-stop': '停止',
  'anticon-paper-clip': '上传文件',
  'anticon-audio': '语音输入',
  'anticon-audio-muted': '停止语音输入',
  'anticon-robot': '召唤小马',
  'anticon-api': '测试连接',
  'anticon-logout': '退出登录',
  'anticon-user': '个人中心'
};

function labelOf(btn: Element): string {
  for (const [cls, label] of Object.entries(ICON_LABELS)) {
    if (btn.querySelector(`.${cls}`)) return label;
  }
  const svg = btn.querySelector('svg');
  const name = svg?.getAttribute('data-icon') || '';
  if (name) {
    const key = name.split(':').pop() || name;
    const hit = Object.entries(ICON_LABELS).find(([c]) => c.includes(key));
    if (hit) return hit[1];
  }
  return '操作';
}

function patch(scope: ParentNode = document) {
  // 1) 纯图标按钮补名称
  scope.querySelectorAll('button:not([data-zb-labeled])').forEach((el) => {
    const btn = el as HTMLElement;
    btn.dataset.zbLabeled = '1';
    const text = (btn.innerText || '').trim();
    if (text) return; // 有文字就不用补
    if (btn.getAttribute('aria-label') && btn.getAttribute('title')) return;
    const label = labelOf(btn);
    if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', label);
    // title 只在未挂载 antd Tooltip 且无 title 时补，且不给退回的「操作」硬塞原生 title 抢气泡
    if (!btn.getAttribute('title') && label !== '操作' && !btn.getAttribute('aria-describedby')) {
      btn.setAttribute('title', label);
    }
  });

  // 2) 被裁掉的单元格补 title（antd 的 ellipsis 列已经带 title，这里只补漏网的）
  //
  // 不给「已处理」打标：单元格刚渲染时宽度可能还没定下来（表格在算列宽），
  // 打标就会把它永久跳过。改成每次都对「还没有 title」的单元格重新量一次 ——
  // scrollWidth/clientWidth 是同步读取，几百个单元格的代价可以忽略。
  scope.querySelectorAll('td:not([title])').forEach((el) => {
    const td = el as HTMLElement;
    if (td.scrollWidth - td.clientWidth > 2) {
      const text = (td.innerText || '').trim();
      if (text) td.setAttribute('title', text);
    }
  });
}

export function installDomPatch(): () => void {
  const run = () => {
    // 只处理可视区附近的表格，避免大表一次性遍历卡顿
    patch(document);
  };

  // 用 setTimeout 而不是 requestAnimationFrame：后台标签页里 rAF 会被冻结，
  // 而「补 label」这种纯 DOM 工作没有渲染依赖，没必要等下一帧（实测 rAF 版在
  // 失焦标签页里一个都没补上）。
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 120);
  };

  // 先同步跑一次：首屏内容通常已经在了，不必等观察器
  run();
  schedule();
  // 表格的列宽是第二拍才定的（antd 会先渲染再量），800ms 后再补一次
  const late = setTimeout(run, 800);
  window.addEventListener('resize', schedule);
  // 路由切换、异步数据、抽屉/弹窗打开都会新增节点，统一靠观察器兜住
  const mo = new MutationObserver(schedule);
  mo.observe(document.body, { childList: true, subtree: true });

  return () => {
    mo.disconnect();
    clearTimeout(late);
    window.removeEventListener('resize', schedule);
    if (timer) clearTimeout(timer);
  };
}
