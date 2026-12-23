// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { inboxOwner } from '../../hooks';
import api from '../../services/api';
import type { ChatMsg } from '../../types';
import { useDebouncedValue } from '../../useDebouncedValue';
import { inboxDay } from './inboxDate';

export type Cursor = { before_at: string; before_id: string };
type FileInfo = Pick<ChatMsg, 'file_name' | 'mimetype' | 'media_available' | 'media_size' | 'media_downloadable' | 'media_recoverable'>;
type Hit = { sender: string; id: number; date: string; snippet: string; outgoing: boolean; media?: string; wa_msg_id?: string; file?: FileInfo };
type Page = { data: Hit[]; has_more: boolean; next_before_at?: string; next_before_id?: number; media_token?: string };

export function useInboxSearch({ agentId, sender, kind, query, date = '', before, archived = false, gallery = false }: {
  agentId: number; sender?: string; kind: 'media' | 'document' | 'link' | 'message'; query: string;
  date?: string; before?: Cursor; archived?: boolean; gallery?: boolean;
}) {
  const owner = inboxOwner(useQueryClient(), agentId);
  const term = useDebouncedValue(query.trim(), 250);
  const waiting = term !== query.trim();
  const day = inboxDay(date);
  const empty = kind === 'message' && !query.trim() && !day;
  const result = useInfiniteQuery({
    queryKey: ['inbox-search', agentId, owner, sender, archived, kind, term, before, date, gallery],
    initialPageParam: before || null as Cursor | null,
    enabled: !empty && !waiting && (!gallery || !!sender),
    queryFn: async ({ signal, pageParam }) => {
      const response = await api.post<Page>(`/agents/${agentId}/inbox/search`,
        { query: term, kind, archived, sender, gallery, ...day, ...pageParam },
        { signal, timeout: 10000, headers: owner ? { 'X-WhatsApp-Account': owner } : undefined });
      const page = response.data;
      if (!Array.isArray(page?.data) || (sender && page.data.some(hit => hit.sender !== sender))) {
        throw new Error('Pencarian belum tersedia');
      }
      return page;
    },
    getNextPageParam: page => {
      if (!page.has_more) return;
      const last = page.data.at(-1);
      const at = page.next_before_at || last?.date;
      const id = page.next_before_id || last?.id;
      return at && id ? { before_at: at, before_id: String(id) } : undefined;
    },
    gcTime: 0, retry: false, refetchOnWindowFocus: false,
  });
  return { result, waiting, empty };
}
