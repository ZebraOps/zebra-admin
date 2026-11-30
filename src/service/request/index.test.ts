import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type MockAdapterType from 'axios-mock-adapter';

/**
 * axios 层（src/service/request/index.ts）行为测试。
 *
 * 拦截器逻辑是平台所有请求的咽喉，重点测：信封解析、token 刷新队列、
 * 401/400/403 处理与 _handled 标记、httpRaw 裸 JSON 通道、downloadFile 嗅探。
 *
 * 策略：用 vi.importActual 拿到真实 axios.create 产生的实例（这样拦截器管道照常运行），
 * 再用 axios-mock-adapter 替换实例的 adapter，从而在跑通完整拦截器链路的前提下喂入响应。
 */

// 捕获 request 模块在 import 时创建的两个实例（main / raw），并接管 axios.post（refreshToken 用）。
const capture = vi.hoisted(() => ({ created: [] as unknown[], post: vi.fn() }));

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  const create = (...args: unknown[]) => {
    const inst = (actual.default.create as (...a: unknown[]) => unknown)(...args);
    capture.created.push(inst);
    return inst;
  };
  return {
    ...actual,
    default: { ...(actual.default as object), create, post: capture.post }
  };
});

// antd message 在 jsdom 里会尝试渲染，mock 掉；测试里 import { message } 拿到的就是这套 spy。
vi.mock('antd', () => ({
  message: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() }
}));

import MockAdapter from 'axios-mock-adapter';
import { http, httpRaw, downloadFile, isHandledError, _rawInstance } from '@/service/request';
import { localStg } from '@/utils/storage';
import { message as antMessage } from 'antd';

const SUCCESS = '200';
const CODE_EXPIRED = '4003';
const CODE_LOGOUT = '4001';
const CODE_MODAL_LOGOUT = '4002';

let mainMock: InstanceType<typeof MockAdapterType>;
let rawMock: InstanceType<typeof MockAdapterType>;

beforeEach(() => {
  vi.stubEnv('VITE_SERVICE_SUCCESS_CODE', SUCCESS);
  vi.stubEnv('VITE_SERVICE_EXPIRED_TOKEN_CODES', CODE_EXPIRED);
  vi.stubEnv('VITE_SERVICE_LOGOUT_CODES', CODE_LOGOUT);
  vi.stubEnv('VITE_SERVICE_MODAL_LOGOUT_CODES', CODE_MODAL_LOGOUT);
  vi.stubEnv('VITE_API_BASE', '');

  localStg.clear();
  capture.post.mockReset();
  (antMessage.error as ReturnType<typeof vi.fn>).mockClear();

  mainMock = new MockAdapter(capture.created[0] as never);
  rawMock = new MockAdapter(capture.created[1] as never);
});

afterEach(() => {
  mainMock.restore();
  rawMock.restore();
  vi.restoreAllMocks();
});

describe('http 信封通道', () => {
  it('成功 code 返回 data.data', async () => {
    mainMock.onGet('/x').reply(200, { code: SUCCESS, msg: 'ok', data: { a: 1 } });
    await expect(http.get('/x')).resolves.toEqual({ a: 1 });
  });

  it('非特殊业务 code 直接 reject response.data', async () => {
    mainMock.onGet('/x').reply(200, { code: '999', msg: '业务错误', data: null });
    await expect(http.get('/x')).rejects.toEqual({ code: '999', msg: '业务错误', data: null });
  });

  it('请求拦截器注入 Authorization 头', async () => {
    localStg.set('token', 'abc');
    mainMock.onGet('/x').reply(200, { code: SUCCESS, data: null });
    await http.get('/x');
    const first = mainMock.history?.get?.at(0);
    expect(first?.headers?.Authorization).toBe('Bearer abc');
  });
});

describe('token 刷新', () => {
  it('expired code 触发 refresh 并用新 token 重试原请求', async () => {
    localStg.set('token', 'old');
    localStg.set('refreshToken', 'oldrefresh');
    capture.post.mockResolvedValue({
      data: { code: SUCCESS, msg: 'ok', data: { token: 'newtoken', refreshToken: 'newrefresh' } }
    });
    mainMock
      .onGet('/x')
      .replyOnce(200, { code: CODE_EXPIRED, msg: 'expired', data: null })
      .onGet('/x')
      .reply(200, { code: SUCCESS, msg: 'ok', data: { ok: true } });

    const res = await http.get('/x');

    expect(res).toEqual({ ok: true });
    expect(capture.post).toHaveBeenCalledWith(expect.stringContaining('/rbac/login/refresh-token'), {
      refreshToken: 'oldrefresh'
    });
    expect(localStg.get('token')).toBe('newtoken');
    expect(localStg.get('refreshToken')).toBe('newrefresh');
    // 重试带新 token
    expect(mainMock.history.get).toHaveLength(2);
    const retry = mainMock.history?.get?.at(1);
    expect(retry?.headers?.Authorization).toBe('Bearer newtoken');
  });

  it('refresh 期间到达的并发请求排队，刷新成功后一并完成', async () => {
    localStg.set('token', 'old');
    localStg.set('refreshToken', 'oldrefresh');
    capture.post.mockResolvedValue({
      data: { code: SUCCESS, data: { token: 'new', refreshToken: 'newr' } }
    });
    mainMock
      .onGet('/a')
      .replyOnce(200, { code: CODE_EXPIRED, data: null })
      .onGet('/a')
      .reply(200, { code: SUCCESS, data: { a: 1 } });
    mainMock
      .onGet('/b')
      .replyOnce(200, { code: CODE_EXPIRED, data: null })
      .onGet('/b')
      .reply(200, { code: SUCCESS, data: { b: 2 } });

    const [ra, rb] = await Promise.all([http.get('/a'), http.get('/b')]);

    expect(ra).toEqual({ a: 1 });
    expect(rb).toEqual({ b: 2 });
    expect(localStg.get('token')).toBe('new');
  });

  it('refresh 返回 null（无 refreshToken）时 forceLogout 并 reject，不再挂起', async () => {
    localStg.set('token', 'old');
    // 不设 refreshToken → refreshToken() 返回 null
    mainMock.onGet('/x').reply(200, { code: CODE_EXPIRED, msg: 'expired', data: null });

    await expect(http.get('/x')).rejects.toEqual({ code: CODE_EXPIRED, msg: 'expired', data: null });
    expect(localStg.get('token')).toBeNull();
    expect(localStg.get('refreshToken')).toBeNull();
  });

  it('refresh 后端返回非成功 code 时同样 forceLogout', async () => {
    localStg.set('token', 'old');
    localStg.set('refreshToken', 'oldrefresh');
    capture.post.mockResolvedValue({ data: { code: '500', data: null } });
    mainMock.onGet('/x').reply(200, { code: CODE_EXPIRED, msg: 'expired', data: null });

    await expect(http.get('/x')).rejects.toEqual({ code: CODE_EXPIRED, msg: 'expired', data: null });
    expect(localStg.get('token')).toBeNull();
  });
});

describe('登出 / 错误码', () => {
  it('logout code 触发 forceLogout', async () => {
    localStg.set('token', 'old');
    mainMock.onGet('/x').reply(200, { code: CODE_LOGOUT, msg: 'kick', data: null });
    await expect(http.get('/x')).rejects.toEqual({ code: CODE_LOGOUT, msg: 'kick', data: null });
    expect(localStg.get('token')).toBeNull();
  });

  it('HTTP 401 触发 forceLogout', async () => {
    localStg.set('token', 'old');
    mainMock.onGet('/x').reply(401, { message: 'unauthorized' });
    await expect(http.get('/x')).rejects.toMatchObject({ code: 401 });
    expect(localStg.get('token')).toBeNull();
  });

  it('HTTP 403（非登录接口）弹错并标记 _handled', async () => {
    mainMock.onGet('/x').reply(403, { message: '权限不足' });
    await expect(http.get('/x')).rejects.toMatchObject({ _handled: true, message: '权限不足' });
    expect(antMessage.error).toHaveBeenCalledWith('权限不足');
  });

  it('登录接口 403 不弹错、不标 _handled（交给登录页自己说）', async () => {
    mainMock.onPost('/rbac/login/access-token').reply(403, { message: '用户名或密码错误' });
    await expect(http.post('/rbac/login/access-token', {})).rejects.toMatchObject({
      message: '用户名或密码错误'
    });
    expect((antMessage.error as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });
});

describe('httpRaw 裸 JSON 通道', () => {
  it('不做信封解析，直接返回 response.data', async () => {
    rawMock.onGet('/y').reply(200, { any: 'shape', nested: { x: 1 } });
    await expect(httpRaw.get('/y')).resolves.toEqual({ any: 'shape', nested: { x: 1 } });
  });

  it('401 同样 forceLogout', async () => {
    localStg.set('token', 'old');
    rawMock.onGet('/y').reply(401);
    await expect(httpRaw.get('/y')).rejects.toMatchObject({ code: 401 });
    expect(localStg.get('token')).toBeNull();
  });
});

describe('downloadFile', () => {
  // downloadFile 走 rawInstance；直接 spy 其 request，用受控 blob 测两个分支，
  // 绕开 MockAdapter 在 node 下对 responseType:'blob' 的打包差异。
  it('后端返回 JSON 错误体时抛出解析后的 message，不存成文件', async () => {
    const blob = {
      type: 'application/json',
      text: async () => JSON.stringify({ message: '超过导出上限 100000 条' })
    };
    vi.spyOn(_rawInstance, 'request').mockResolvedValue({ data: blob, headers: {} } as never);
    await expect(downloadFile('/export')).rejects.toThrow('超过导出上限 100000 条');
  });

  it('正常 blob 下载触发 createObjectURL + <a>.click', async () => {
    const blob = { type: 'text/csv', text: async () => 'a,b\n1,2' };
    vi.spyOn(_rawInstance, 'request').mockResolvedValue({
      data: blob,
      headers: { 'content-disposition': 'attachment; filename="r.csv"' }
    } as never);
    await downloadFile('/export');
    expect(URL.createObjectURL).toHaveBeenCalled();
  });
});

describe('isHandledError', () => {
  it('带 _handled 标记返回 true', () => {
    expect(isHandledError({ _handled: true })).toBe(true);
  });
  it('无标记返回 false', () => {
    expect(isHandledError({})).toBe(false);
    expect(isHandledError(null)).toBe(false);
  });
});
