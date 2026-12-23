// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { inboxOwner, inboxSendHeaders } from '../../hooks';

type InboxTool = 'interactive' | 'message-info' | 'call-log' | 'account-info' | 'channels' | 'draft' | 'customer' | 'scheduled' | 'calls' | 'group' | 'group-intro' | 'group-link' | 'group-members' | 'group-invite' | 'expiry' | 'delete-for-me';
type Params = Record<string, string>;
export type Customer = { saved?: string; push?: string; business?: string; online?: boolean; seen?: string };

export function useInboxInfo<T>(agentId: number, tool: InboxTool, params: Params, enabled = true, interval?: number) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useQuery({
    queryKey: ['inbox-info', agentId, tool, owner, params],
    enabled: enabled && !!agentId,
    queryFn: async ({ signal }) => {
      const { data } = await api.request<{ data: T }>({
        url: `/agents/${agentId}/inbox/${tool === 'group-link' ? 'group' : tool}`,
        ...(tool === 'group-link' ? { method: 'POST', data: { ...params, action: 'invite' } } :
          tool === 'group-invite' ? { method: 'POST', data: { ...params, action: 'preview' } } : { method: 'GET', params }),
        signal, headers: owner ? { 'X-WhatsApp-Account': owner } : {}, timeout: 20_000,
      });
      if (owner !== inboxOwner(qc, agentId) || !data.data) throw new Error('Nomor atau data berubah.');
      return data.data;
    },
    retry: false, staleTime: tool === 'group-members' || tool === 'group-intro' ? 30_000 : 0,
    gcTime: tool === 'group-intro' ? 60_000 : 0, refetchInterval: interval || false,
    refetchIntervalInBackground: false, refetchOnWindowFocus: !!interval || tool === 'group-intro',
  });
}

export function useInboxCommand<T = { ok: boolean }>(agentId: number, tool: InboxTool) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useMutation({
    retry: false,
    mutationFn: async (body: object) => {
      if (owner !== inboxOwner(qc, agentId)) throw new Error('Nomor berubah.');
      const { data } = await api.request({
        url: `/agents/${agentId}/inbox/${tool}`, method: tool === 'calls' ? 'PUT' : 'POST',
        headers: inboxSendHeaders(body, owner), timeout: body instanceof FormData ? 120_000 : tool === 'draft' ? 90_000 : 22_000, data: body,
      });
      if (owner !== inboxOwner(qc, agentId) || !(data?.ok || data?.data)) throw new Error('Perubahan belum dikonfirmasi.');
      return (data.data || data) as T;
    },
    onSettled: (_, error, body) => {
      if (tool === 'channels' && (body as { action?: string }).action === 'preview') return;
      if (owner !== inboxOwner(qc, agentId)) return;
      if (tool === 'group' && error) void qc.invalidateQueries({ queryKey: ['inbox-info', agentId, 'group-intro'] });
      if (tool !== 'group-invite') void qc.invalidateQueries({ queryKey: ['inbox-info', agentId, tool] });
      if (tool === 'calls') void qc.invalidateQueries({ queryKey: ['inbox-info', agentId, 'scheduled'] });
    },
    onSuccess: (_, body) => {
      const { sender } = body as { sender?: string };
      if (tool === 'delete-for-me' && sender) {
        for (const key of ['conversation', 'pinned-messages', 'conversation-brief']) {
          void qc.invalidateQueries({ queryKey: [key, agentId, sender] });
        }
      }
      if (tool === 'group' || tool === 'group-invite') {
        void qc.invalidateQueries({ queryKey: ['managed-groups', agentId] });
        void qc.invalidateQueries({ queryKey: ['inbox-info', agentId, 'group-members'] });
        void qc.invalidateQueries({ queryKey: ['inbox-info', agentId, 'group-intro'] });
      }
      if (tool === 'delete-for-me' || tool === 'group' || tool === 'group-invite') void qc.invalidateQueries({ queryKey: ['contacts', agentId] });
    },
  });
}

export function presenceLabel(customer?: Customer) {
  if (customer?.online) return 'online';
  if (!customer?.seen) return '';
  const date = new Date(customer.seen);
  const now = new Date();
  if (!Number.isFinite(date.getTime()) || date.getTime() <= 0 || date > now) return '';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day = date.toDateString() === now.toDateString() ? 'hari ini' :
    date.toDateString() === yesterday.toDateString() ? 'kemarin' :
    date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  return `terakhir dilihat ${day} pukul ${date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
}
