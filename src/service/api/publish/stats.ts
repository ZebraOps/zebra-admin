import http from '@/service/request';

export interface DailyStat {
  date: string;
  total: number;
  success: number;
  failed: number;
  running: number;
}

export interface DeployStats {
  days: DailyStat[];
  total: number;
  success: number;
  failed: number;
  running: number;
  operator?: string;
}

/** 按天统计发布任务；operator=me 表示当前登录人 */
export const fetchDeployStats = (days = 7, operator?: string) =>
  http.get<DeployStats>('/cicd/api/stats/deploys', { days, operator });

export interface OperatorStat {
  operator: string;
  total: number;
  success: number;
  failed: number;
}

export const fetchDeploysByOperator = (days = 7) =>
  http.get<OperatorStat[]>('/cicd/api/stats/deploys/by-operator', { days });
