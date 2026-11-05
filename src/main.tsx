import './index.css';
import '@ant-design/v5-patch-for-react-19';
import '@/locales';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

/**
 * 部署后的「旧标签页」问题：dist 每次构建都会换 chunk 文件名，
 * 老页面懒加载时按旧名字取 chunk → 404 → 整页报 Failed to fetch dynamically imported module。
 * Vite 会把这类失败抛成 vite:preloadError，这里自动整页刷新一次（10 秒内不重复刷，避免死循环）。
 */
window.addEventListener('vite:preloadError', (event) => {
  const key = 'zb-preload-reload-at';
  const last = Number(sessionStorage.getItem(key) || 0);
  if (Date.now() - last < 10_000) return;
  sessionStorage.setItem(key, String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
