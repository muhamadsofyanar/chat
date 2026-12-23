// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import { inboxOwner } from '../../hooks';
import type { Address } from './contactDirectory';

export function useDirectorySource(agentId: number, scope: string, wa: boolean, enabled: boolean) {
  const qc = useQueryClient();
  const owner = wa ? inboxOwner(qc, agentId) : undefined;
  return useQuery({
    queryKey: [wa ? 'chat-wa-contacts' : 'crm-contacts', agentId, 'chat', scope, owner],
    queryFn: async ({ signal }) => {
      const path = wa ? 'wa-contacts' : 'crm/contacts';
      const { data } = await api.get<{ data: Address[]; total?: number }>('/agents/' + agentId + '/' + path,
        { signal, params: wa ? undefined : { view: 'chat', all: 1 }, headers: owner ? { 'X-WhatsApp-Account': owner } : {} });
      if (wa && owner !== inboxOwner(qc, agentId)) throw new Error('Nomor WhatsApp berubah.');
      if (!Array.isArray(data.data) || Number(data.total) > data.data.length) throw new Error('Daftar kontak belum lengkap');
      return data.data;
    },
    enabled: !!agentId && enabled, staleTime: 60_000, gcTime: 180_000, retry: false, refetchOnWindowFocus: false,
  });
}
