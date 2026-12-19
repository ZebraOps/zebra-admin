import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { message as antMessage } from 'antd';
import { localStg } from '@/utils/storage';

export interface ServiceResponse<T = unknown> {
  code: string;
  msg: string;
  data: T;
}

/** Track pending refresh */
let isRefreshing = false;
let refreshSubscribers: Array<{ resolve: (token: string) => void; reject: (err: unknown) => void }> = [];

function subscribeTokenRefresh(resolve: (token: string) => void, reject: (err: unknown) => void) {
  refreshSubscribers.push({ resolve, reject });
}

function onRefreshed(token: string) {
  refreshSubscribers.forEach(sub => sub.resolve(token));
  refreshSubscribers = [];
}

function onRefreshFailed(err: unknown) {
  refreshSubscribers.forEach(sub => sub.reject(err));
  refreshSubscribers = [];
}

// 浏览器端 baseURL：只读 VITE_API_BASE（留空 = 同源，走 dev server / 反代的 /rbac 等前缀）。
// 绝不能回退读 VITE_BASE_URL —— 它是给 vite proxy 用的，.env.production 里的占位域名一旦打进包会导致线上全挂。
const rawBaseURL = String(import.meta.env.VITE_API_BASE ?? '').trim();
const baseURL = rawBaseURL.replace(/\/$/, '') || '/';

/** Create axios instance */
const instance: AxiosInstance = axios.create({
  baseURL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json'
  }
});

/** Request interceptor - inject Authorization header */
instance.interceptors.request.use(
  config => {
    const token = localStg.get<string>('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  error => Promise.reject(error)
);

/** Response interceptor */
instance.interceptors.response.use(
  async (response: AxiosResponse<ServiceResponse>) => {
    const successCode = import.meta.env.VITE_SERVICE_SUCCESS_CODE || '0000';
    const data = response.data;
    const code = String(data?.code);

    if (code === successCode) {
      return response;
    }

    // Handle expired token codes
    const expiredTokenCodes = (import.meta.env.VITE_SERVICE_EXPIRED_TOKEN_CODES || '').split(',').filter(Boolean);
    if (expiredTokenCodes.includes(code)) {
      if (!isRefreshing) {
        isRefreshing = true;
        try {
          const refreshed = await refreshToken();
          if (refreshed) {
            onRefreshed(refreshed);
            // Retry original request
            const originalRequest = response.config;
            originalRequest.headers.Authorization = `Bearer ${refreshed}`;
            return instance(originalRequest);
          }
          // refresh 返回 null（无 refreshToken 或后端拒绝）——必须按失败处理并清空等待队列，
          // 否则排队的并发请求会永久挂起。
          onRefreshFailed(response.data);
          forceLogout();
          return Promise.reject(response.data);
        } catch (err) {
          onRefreshFailed(err);
          forceLogout();
          return Promise.reject(response.data);
        } finally {
          isRefreshing = false;
        }
      }

      // Queue request until token refresh is done
      return new Promise<AxiosResponse>((resolve, reject) => {
        subscribeTokenRefresh(
          token => {
            response.config.headers.Authorization = `Bearer ${token}`;
            resolve(instance(response.config));
          },
          err => reject(err)
        );
      });
    }

    // Handle logout codes
    const logoutCodes = (import.meta.env.VITE_SERVICE_LOGOUT_CODES || '').split(',').filter(Boolean);
    if (logoutCodes.includes(code)) {
      forceLogout();
      return Promise.reject(response.data);
    }

    // Handle modal logout codes
    const modalLogoutCodes = (import.meta.env.VITE_SERVICE_MODAL_LOGOUT_CODES || '').split(',').filter(Boolean);
    if (modalLogoutCodes.includes(code)) {
      // Show modal then logout - handled by caller via error interceptor
      forceLogout();
      return Promise.reject(response.data);
    }

    return Promise.reject(response.data);
  },
  error => {
    if (error.response?.status === 401) {
      forceLogout();
    }
    // 统一提取后端 {code, message} 格式的错误信息
    const serverData = error.response?.data as { code?: number; message?: string; detail?: string } | undefined;
    const msg = serverData?.message || serverData?.detail || error.message || '请求失败';

    // 登录接口的错误由登录页自己说 —— 否则后端"用户名或密码错误"和页面文案会各弹一次
    const isAuthCall = (error.config?.url ?? '').includes('/login/access-token');

    // 权限不足时弹窗提示，并标记已处理，业务代码不再重复提示
    if (!isAuthCall && (error.response?.status === 400 || error.response?.status === 403)) {
      antMessage.error(msg);
      return Promise.reject({ code: serverData?.code ?? error.response?.status, message: msg, _handled: true });
    }

    return Promise.reject({ code: serverData?.code ?? error.response?.status, message: msg });
  }
);

async function refreshToken(): Promise<string | null> {
  const refreshTokenValue = localStg.get<string>('refreshToken');
  if (!refreshTokenValue) return null;

  try {
    const apiPrefix = baseURL === '/' ? '' : baseURL;
    const response = await axios.post<ServiceResponse<{ token: string; refreshToken: string }>>(
      `${apiPrefix}/rbac/login/refresh-token`,
      { refreshToken: refreshTokenValue }
    );
    const data = response.data;
    if (String(data.code) === (import.meta.env.VITE_SERVICE_SUCCESS_CODE || '0000')) {
      localStg.set('token', data.data.token);
      localStg.set('refreshToken', data.data.refreshToken);
      return data.data.token;
    }
    return null;
  } catch {
    return null;
  }
}

function forceLogout() {
  localStg.remove('token');
  localStg.remove('refreshToken');
  localStg.remove('userInfo');
  // Navigate to login
  if (!window.location.pathname.startsWith('/login')) {
    window.location.href = '/login';
  }
}

/** 判断是否已在拦截器中处理过的错误（400/403权限不足等） */
export function isHandledError(error: unknown): boolean {
  return (error as any)?._handled === true;
}

/** Generic request helper with typed response */
async function request<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  const response = await instance.request<ServiceResponse<T>>(config);
  return response.data.data;
}

/** 单次请求的额外选项：探测类调用要给自己一个短超时，不能被实例的 30s 拖着 */
export interface RequestOpts {
  timeout?: number;
  signal?: AbortSignal;
}

/**
 * 裸 JSON 后端（ZebraAlert 这类 API-first 服务，不做 {code,msg,data} 信封）。
 *
 * 必须用独立实例：主实例的响应拦截器会把「没有 code 字段」的响应当失败 reject，
 * 直接复用 instance 只会得到 undefined 错误（踩过一次，错误信息还是 undefined）。
 */
const rawInstance: AxiosInstance = axios.create({ baseURL, timeout: 30000, headers: { 'Content-Type': 'application/json' } });
rawInstance.interceptors.request.use(config => {
  const token = localStg.get<string>('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
rawInstance.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) forceLogout();
    const d = error.response?.data as { message?: string; detail?: string } | undefined;
    return Promise.reject({ code: error.response?.status, message: d?.message || d?.detail || error.message });
  }
);

async function rawRequest<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  const response = await rawInstance.request<T>(config);
  return response.data;
}

export const httpRaw = {
  get: <T = unknown>(url: string, params?: Record<string, unknown>) =>
    rawRequest<T>({ method: 'GET', url, params }),
  post: <T = unknown>(url: string, data?: unknown) => rawRequest<T>({ method: 'POST', url, data }),
  put: <T = unknown>(url: string, data?: unknown) => rawRequest<T>({ method: 'PUT', url, data }),
  patch: <T = unknown>(url: string, data?: unknown) => rawRequest<T>({ method: 'PATCH', url, data }),
  delete: <T = unknown>(url: string) => rawRequest<T>({ method: 'DELETE', url })
};

/** 测试导出：控制 downloadFile 收到的 blob，绕开 MockAdapter 在 node 下的 blob 打包差异 */
export const _rawInstance = rawInstance;

export const http = {
  get: <T = unknown>(url: string, params?: Record<string, unknown>, opts?: RequestOpts) =>
    request<T>({ method: 'GET', url, params, ...opts }),

  post: <T = unknown>(url: string, data?: unknown, opts?: RequestOpts) =>
    request<T>({ method: 'POST', url, data, ...opts }),

  put: <T = unknown>(url: string, data?: unknown) =>
    request<T>({ method: 'PUT', url, data }),

  delete: <T = unknown>(url: string, data?: unknown) =>
    request<T>({ method: 'DELETE', url, data }),

  patch: <T = unknown>(url: string, data?: unknown) =>
    request<T>({ method: 'PATCH', url, data })
};

/**
 * 下载后端生成的文件（CSV 等）。
 *
 * 不能直接用 http.get：它按 JSON 解析，二进制下载会变成乱码字符串。
 * 也不能用 window.open 带 query：鉴权靠 Authorization 头，URL 里带不了 token。
 *
 * 后端出错时会返回 JSON（比如「超过导出上限 100000 条」），而 responseType=blob
 * 会把它也包成 Blob——直接把 blob 存成 .csv，用户拿到的就是一个装着错误信息的
 * 文件，还看不出哪里错了。所以这里要先嗅探 content-type，是 JSON 就解出来抛错。
 */
export async function downloadFile(url: string, params?: Record<string, unknown>): Promise<void> {
  // 必须用 rawInstance（裸通道）：主 instance 的响应拦截器对没有 code 字段的响应一律 reject，
  // 而文件下载是裸 blob（无 code），会被它直接吞掉，根本到不了下面的 content-type 嗅探。
  // rawInstance 不做信封检查，但仍注入 Authorization、并在 401 时 forceLogout。
  const resp = await rawInstance.request<Blob>({ method: 'GET', url, params, responseType: 'blob' });
  const blob = resp.data as Blob;
  if (blob.type.includes('application/json')) {
    const text = await blob.text();
    let msg = '导出失败';
    try {
      msg = (JSON.parse(text) as { message?: string }).message ?? msg;
    } catch {
      msg = text.slice(0, 200) || msg;
    }
    throw new Error(msg);
  }
  const disposition = resp.headers['content-disposition'] as string | undefined;
  const filename = disposition?.match(/filename="?([^"]+)"?/)?.[1] ?? 'export.csv';
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 立即 revoke 会让部分浏览器下载失败，延后释放
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

export default http;
