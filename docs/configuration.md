# 配置参考（本仓库）

前端构建/运行时配置在 `.env`（`VITE_` 前缀，会被打进浏览器包；**不要放密钥**）。

| 变量 | 说明 |
|---|---|
| `VITE_APP_TITLE` | 应用标题 |
| `VITE_BASE_URL` | 网关地址（dev 代理目标，不要填 127.0.0.1 发到浏览器） |
| `VITE_API_BASE` | 浏览器端 baseURL，留空=同源走 dev 代理 |
| `VITE_SERVICE_SUCCESS_CODE` | 信封成功码（如 200） |
| `VITE_SERVICE_LOGOUT_CODES` / `_EXPIRED_TOKEN_CODES` / `_MODAL_LOGOUT_CODES` | 登出/过期/token 刷新码 |
| `VITE_AUTH_ROUTE_MODE` | `dynamic` = 菜单由 RBAC 动态下发 |

模板见 `.env.example`。
