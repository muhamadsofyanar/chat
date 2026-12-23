// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import api from '../../services/api';
import { swalToast } from '../../services/swal';
import { inboxOwner, useTemplates } from '../../hooks';
import type { Template } from '../../types';

export function templateError(error: unknown, fallback: string) {
  return isAxiosError(error) && error.response?.data?.error || fallback;
}

type QuickReplyList = {
  data: { id: string; shortcut: string; message: string }[];
  connected: boolean;
  synced: boolean;
};

// Business replies are scoped to the linked number. Never persist them in the
// agent's template library, which is also used by scheduled campaigns.
export function useInboxTemplates(agentId: number, canManage: boolean) {
  const local = useTemplates(agentId);
  const requested = useRef(false);
  const qc = useQueryClient();
  const owner = inboxOwner(qc, agentId);
  const key = ['inbox-quick-replies', agentId, owner];
  const url = `/agents/${agentId}/inbox/quick-replies`;
  const headers = owner ? { 'X-WhatsApp-Account': owner } : undefined;
  const quick = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => (await api.get<QuickReplyList>(url, { signal, headers })).data,
    enabled: !!agentId,
    staleTime: 30_000, retry: false,
  });
  const update = useMutation({
    mutationFn: async (reply: { shortcut: string; message: string } | null) => {
      if (!canManage || owner !== inboxOwner(qc, agentId)) throw new Error('Nomor aktif berubah.');
      const { data } = await api.post<QuickReplyList>(reply ? url : url + '/sync', reply || {}, { headers, timeout: 40_000 });
      if (owner !== inboxOwner(qc, agentId)) throw new Error('Nomor aktif berubah.');
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, data);
    },
  });
  const sync = () => update.mutate(null, {
    onSuccess: () => swalToast('Balasan cepat diperbarui', 'success'),
    onError: error => swalToast(templateError(error, 'Sinkronisasi gagal. Periksa koneksi WhatsApp.'), 'error'),
  });
  // A reconnect may only deliver changed items. Request a full snapshot once
  // on first use, never for every keystroke or when merely opening a chat.
  const refresh = async () => {
    if (update.isPending) return;
    const { data, isSuccess } = await quick.refetch({ cancelRefetch: false });
    if (canManage && isSuccess && data?.connected && data.synced === false && !requested.current) {
      requested.current = true;
      update.mutate(null);
    }
  };
  const data: Template[] = [...(local.data || []), ...(quick.data?.data || []).map((q, index) => ({
    id: -index - 1, title: '/' + q.shortcut, body: q.message, sort_order: index,
  }))];
  return {
    data, canManage, update, sync, refresh,
    connected: !!quick.data?.connected,
    isPending: !data.length && (local.isPending || quick.isPending || update.isPending),
    isError: !data.length && (local.isError || quick.isError || (update.isError && update.variables === null)),
    refetch: () => { void local.refetch(); if (update.isError && update.variables === null) sync(); else void refresh(); },
  };
}

export type InboxTemplates = ReturnType<typeof useInboxTemplates>;
