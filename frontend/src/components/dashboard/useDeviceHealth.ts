// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useQuery } from '@tanstack/react-query';
import api from '../../services/api';
import type { BlastProtection } from '../broadcast/protection';

export type DeviceReport = {
  agent_id: number;
  status: string;
  blast_protection?: BlastProtection;
  health: {
    last_connected_at: string | null;
    last_disconnected_at: string | null;
    last_reason: string;
    reconnects_today: number;
    reconnect_day: string;
    temporary_ban: boolean;
    ban_until: string | null;
    reachout_limited: boolean;
    reachout_until: string | null;
  };
  queue: { scheduled?: number; pending: number; sending: number; uncertain: number };
  media_bytes: number | null;
  process?: { go_memory_bytes?: number; disk_total_bytes?: number; disk_available_bytes?: number; heap_bytes?: number; uptime_seconds: number };
  checked_at: string;
};

// Share one polling query between the alerts and the expandable report.
export function useDeviceHealth(agentId?: number) {
  return useQuery({
    queryKey: ['device-health', agentId],
    queryFn: async ({ signal }) => (await api.get<DeviceReport>(`/agents/${agentId}/wa/health`, { signal })).data,
    enabled: !!agentId,
    select: data => data?.agent_id === agentId ? data : undefined,
    staleTime: 15_000, refetchInterval: 30_000, retry: 1,
  });
}

export type DeviceHealthQuery = ReturnType<typeof useDeviceHealth>;
