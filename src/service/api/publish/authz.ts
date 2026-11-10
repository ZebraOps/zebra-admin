import http from '@/service/request';

/** 当前用户的高危动作权限（前端据此决定按钮显不显示） */
export const getCapabilities = () => http.get<Record<string, boolean>>('/cicd/api/authz/capabilities');
