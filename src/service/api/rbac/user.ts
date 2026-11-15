import http from '../../request';

export interface User {
  user_id: number;
  username: string;
  nickname?: string;
  email?: string;
  tel?: string;
  wechat?: string;
  department?: string;
  gender?: string;
  avatar?: string;
  superuser?: string;
  status?: string;
  employee_id?: string;
  last_ip?: string;
  last_login?: string;
  disable_at?: string;
  ctime?: string;
  role_ids?: number[];
  job_ids?: number[];
}

export interface UserForm {
  username: string;
  password?: string;
  nickname?: string;
  email?: string;
  tel?: string;
  department?: string;
  superuser?: string;
  status?: string;
  avatar?: string;
  role_ids?: number[];
  job_ids?: number[];
}

export interface ListParams {
  current?: number;
  size?: number;
  username?: string;
  nickname?: string;
  status?: string;
}

export const fetchUsers = (params?: ListParams) =>
  http.get<{ total: number; records: User[] }>('/rbac/users', params as Record<string, unknown>);

export const fetchUser = (id: number) =>
  http.get<User>(`/rbac/users/${id}`);

export const createUser = (data: UserForm) =>
  http.post<User>('/rbac/users', data);

export const updateUser = (id: number, data: Partial<UserForm>) =>
  http.put<User>(`/rbac/users/${id}`, data);

export const deleteUser = (id: number) =>
  http.delete(`/rbac/users/${id}`);

/**
 * 改自己的头像（种子）。
 * 走独立接口 /rbac/users/me/avatar：普通用户没有 rbac:users:update 权限，
 * 用 PUT /rbac/users/{id} 会被 403 挡掉，而头像属于个人偏好。
 */
export const updateMyAvatar = (avatar: string | null) =>
  http.put<{ avatar: string | null }>('/rbac/users/me/avatar', { avatar });

/** 个人中心改密码：必须带原密码（token 被借走时也不该能改密码） */
export const changeMyPassword = (oldPassword: string, newPassword: string) =>
  http.post<{ user_id: number }>('/rbac/users/me/password', {
    old_password: oldPassword,
    new_password: newPassword,
  });
