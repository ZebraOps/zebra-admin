/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [
      react(),
      tailwindcss()
    ],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src')
      }
    },
    server: {
      // 只监听回环：dev server 不再对局域网/公网开放。
      // 公网入口走 nginx 边缘（deploy/nginx/default.conf）托管构建产物。
      host: '127.0.0.1',
      port: 4120,
      // 内网穿透用：允许 Cloudflare 隧道域名（本地开发默认只信任 localhost）
      allowedHosts: ['.trycloudflare.com', '.zops.org.cn'],
      proxy: {
        '/rbac': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        '/admin': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        '/cicd': {
          target: env.VITE_BASE_URL,
          changeOrigin: true,
          // 容器终端走 WebSocket，dev server 不设 ws:true 会把升级请求当普通 HTTP，
          // 表现就是「本地终端连不上、线上却好的」
          ws: true
        },
        // 知识库（RAG）—— 走网关 /rag，网关 rewrite 到 4124 的 /api。
        // 不加这条时，dev 下 /rag/* 会被 SPA 回退成 index.html（HTTP 200！），
        // 前端报 Unexpected token '<'，看起来像后端坏了。
        '/rag': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        // 告警（ZebraAlert）—— 走网关 /alert。和 /rag 同样的坑：
        // 不配这条，dev 下 /alert/* 会被 SPA 回退成 index.html，前端报 JSON 解析错误。
        '/alert/': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        '/job/': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        // 小马（平台内置助手）—— 独立进程 4126
        '/assistant': {
          target: 'http://127.0.0.1:4126',
          changeOrigin: true
        },
        // 控制面 API（incident / 审批 / 审计）：页面调 /agent/api/* → 本机 4125
        '/agent/api': {
          target: 'http://127.0.0.1:4125',
          changeOrigin: true,
          rewrite: (p: string) => p.replace(/^\/agent/, '')
        },
        '/route': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        },
        '/auth': {
          target: env.VITE_BASE_URL,
          changeOrigin: true
        }
      }
    },
    preview: {
      port: 9725
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom', 'react-router'],
            'vendor-antd-core': ['antd'],
            'vendor-antd-pro': ['@ant-design/pro-components'],
            'vendor-icons': ['@ant-design/icons', '@iconify/react'],
            'vendor-charts': ['recharts'],
            'vendor-utils': ['axios', 'zustand', 'i18next', 'react-i18next', 'dayjs']
          }
        }
      }
    },
    test: {
      environment: 'jsdom',
      environmentOptions: { jsdom: { url: 'http://localhost/login' } },
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        include: ['src/service/**', 'src/store/**', 'src/router/**']
      }
    }
  };
});
