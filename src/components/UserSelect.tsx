import { useEffect, useState } from 'react';
import { ProFormSelect } from '@ant-design/pro-components';
import type { ProFormSelectProps } from '@ant-design/pro-components';
import { fetchUsers } from '@/service/api/rbac/user';

/**
 * 用户下拉（负责人、值班人这类字段统一用它）。
 *
 * 存的 value 是 **username**（唯一、稳定，改昵称不影响历史数据），
 * 显示成「昵称（username·部门）」，选的时候不用记登录名。
 *
 * 用户列表在多个表单里都要用，这里做了一次进程内缓存，避免每开一个弹窗就打一次接口。
 */
export interface UserOption {
  label: string;
  value: string;
  nickname?: string;
  department?: string;
}

let cached: UserOption[] | null = null;
let inflight: Promise<UserOption[]> | null = null;

export async function loadUserOptions(force = false): Promise<UserOption[]> {
  if (cached && !force) return cached;
  if (!inflight || force) {
    inflight = fetchUsers({ current: 1, size: 500 })
      .then((res) => {
        const records = (res as any)?.records ?? [];
        cached = (records as any[])
          .filter((u) => u?.username)
          .map((u) => ({
            label: u.nickname
              ? `${u.nickname}（${u.username}${u.department ? '·' + u.department : ''}）`
              : u.username,
            value: u.username,
            nickname: u.nickname,
            department: u.department,
          }));
        return cached;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useUserOptions(): UserOption[] {
  const [options, setOptions] = useState<UserOption[]>(cached ?? []);
  useEffect(() => {
    let alive = true;
    loadUserOptions()
      .then((o) => {
        if (alive) setOptions(o);
      })
      .catch(() => {
        /* 用户列表拿不到时退化成空下拉，不阻断表单其它字段 */
      });
    return () => {
      alive = false;
    };
  }, []);
  return options;
}

/** username → 「昵称（username）」，用于表格展示 */
export function useUserName() {
  const options = useUserOptions();
  return (username?: string) => {
    if (!username) return '—';
    const hit = options.find((o) => o.value === username);
    return hit?.nickname ? `${hit.nickname}（${username}）` : username;
  };
}

export default function UserSelect(props: ProFormSelectProps) {
  const options = useUserOptions();
  const { fieldProps, ...rest } = props;
  return (
    <ProFormSelect
      showSearch
      allowClear
      options={options}
      fieldProps={{ optionFilterProp: 'label', ...(fieldProps as object) }}
      {...rest}
    />
  );
}
