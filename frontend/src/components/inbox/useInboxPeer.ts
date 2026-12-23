// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { inboxOwner, inboxSendHeaders } from '../../hooks';
import api from '../../services/api';
import type { Contact } from '../../types';

export type BlockedContact = { key: string; number?: string; name?: string };
export type InboxPeer = {
  sender: string;
  saved: boolean;
  ask: boolean;
  crm_name: string;
  blocked: boolean;
  block_known: boolean;
};
export type PeerAction =
  | { kind: 'contact'; sender: string; name: string }
  | { kind: 'block'; sender: string; name: string; blocked: boolean }
  | { kind: 'list' };

export function inboxPrivacyError(error: unknown, fallback: string) {
  return (error as { response?: { data?: { error?: string } } })?.response?.data?.error || fallback;
}

export function useInboxPeer(agentId: number, sender: string, enabled: boolean) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useQuery({
    queryKey: ['inbox-peer', agentId, owner, sender],
    enabled: enabled && !!agentId && !!sender && owner !== sender && /^[1-9]\d{6,14}$/.test(sender),
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ data: InboxPeer }>(`/agents/${agentId}/inbox/peer`, {
        params: { sender }, signal, headers: owner ? { 'X-WhatsApp-Account': owner } : {}, timeout: 12_000,
      });
      if (data.data?.sender !== sender || inboxOwner(qc, agentId) !== owner) throw new Error('Kontak berubah.');
      return data.data;
    },
    staleTime: 15_000,
    refetchInterval: 45_000,
    retry: false,
  });
}

export function useInboxContactSave(agentId: number) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useMutation({
    mutationFn: async (body: { sender: string; previous: string; name: string }) => {
      const { data } = await api.post(`/agents/${agentId}/inbox/contact`, body, { headers: inboxSendHeaders(body, owner) });
      if (data.data?.sender !== body.sender || owner !== inboxOwner(qc, agentId)) throw new Error('Kontak berubah.');
    },
    onSuccess: (_, { sender, name }) => {
      qc.setQueryData<InboxPeer>(['inbox-peer', agentId, owner, sender], peer =>
        peer && { ...peer, saved: true, ask: false, crm_name: name });
      qc.setQueryData<Contact[]>(['contacts', agentId], rows => rows?.map(c =>
        c.sender === sender ? { ...c, inbox_name: name, name: c.name || name } : c));
      void qc.invalidateQueries({ queryKey: ['contacts', agentId] });
      void qc.invalidateQueries({ queryKey: ['crm-contacts', agentId] });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['inbox-peer', agentId, owner] }),
    retry: false,
  });
}

export function useBlockedContacts(agentId: number) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useQuery({
    queryKey: ['inbox-blocked', agentId, owner],
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ data: BlockedContact[] }>(`/agents/${agentId}/inbox/blocked`, {
        signal, headers: owner ? { 'X-WhatsApp-Account': owner } : {}, timeout: 12_000,
      });
      if (inboxOwner(qc, agentId) !== owner || !Array.isArray(data.data)) throw new Error('Nomor berubah.');
      return data.data;
    },
    retry: false,
    gcTime: 0,
    refetchInterval: 60_000,
  });
}

export function useSetBlocked(agentId: number) {
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  return useMutation({
    mutationFn: async (body: { sender: string; blocked: boolean } | { key: string; blocked: false }) => {
      const { data } = await api.post(`/agents/${agentId}/inbox/block`, body, {
        headers: inboxSendHeaders(body, owner), timeout: 16_000,
      });
      if (!data.ok || data.blocked !== body.blocked || owner !== inboxOwner(qc, agentId)) throw new Error('Status berubah.');
    },
    onSuccess: async (_, body) => {
      const listKey = ['inbox-blocked', agentId, owner];
      const sender = 'sender' in body ? body.sender :
        qc.getQueryData<BlockedContact[]>(listKey)?.find(item => item.key === body.key)?.number;
      if (sender) {
        const key = ['inbox-peer', agentId, owner, sender];
        await qc.cancelQueries({ queryKey: key });
        qc.setQueryData<InboxPeer>(key, peer =>
          peer && { ...peer, ask: false, blocked: body.blocked, block_known: true });
      }
      if ('key' in body) qc.setQueryData<BlockedContact[]>(listKey, rows => rows?.filter(row => row.key !== body.key));
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['inbox-blocked', agentId, owner] });
      void qc.invalidateQueries({ queryKey: ['inbox-peer', agentId, owner] });
    },
    retry: false,
  });
}
