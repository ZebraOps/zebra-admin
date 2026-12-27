import { create } from 'zustand';
import { agentJsonFetch } from '@/service/api/agent/client';
import * as jobApi from '@/service/api/job';
import * as deployApi from '@/service/api/publish/deploy-task';
import { readAuthToken } from '@/utils/storage';

interface ApprovalCountsState {
  agentPending: number;
  jobPending: number;
  deployPending: number;
  totalPending: number;
  loading: boolean;
  refreshCounts: () => Promise<void>;
}

export const useApprovalCountsStore = create<ApprovalCountsState>((set) => ({
  agentPending: 0,
  jobPending: 0,
  deployPending: 0,
  totalPending: 0,
  loading: false,
  refreshCounts: async () => {
    if (!readAuthToken()) return;
    set({ loading: true });
    try {
      const [ag, jb, dp] = await Promise.allSettled([
        agentJsonFetch<{ items?: unknown[]; total?: number }>('/agent/api/approvals?status=pending&limit=50&offset=0'),
        jobApi.listApprovals('pending'),
        deployApi.fetchApprovals('pending')
      ]);
      const agentPending =
        ag.status === 'fulfilled' ? Number(ag.value.total ?? ag.value.items?.length ?? 0) : 0;
      const jobPending =
        jb.status === 'fulfilled' ? Number(jb.value.items?.length ?? 0) : 0;
      const deployPending =
        dp.status === 'fulfilled' ? Number(dp.value.count ?? dp.value.approvals?.length ?? 0) : 0;
      set({
        agentPending,
        jobPending,
        deployPending,
        totalPending: agentPending + jobPending + deployPending
      });
    } finally {
      set({ loading: false });
    }
  }
}));
