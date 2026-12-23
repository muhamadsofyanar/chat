// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from './services/api';
import { swalActionToast, swalToast } from './services/swal';
import { followUpError } from './followUpTasks';

export type FollowUpReminder = { id: number; agent_id: number; agent_name: string; number: string; name: string; reason: string; due_at: string; assigned_user_id: number; assigned_name: string };
export type ReminderSummary = { due_count: number; data: FollowUpReminder[]; notification_ids: number[]; next: FollowUpReminder | null; server_now: string };

export function reminderTimeLabel(due: string, serverNow: string) {
  const minutes = Math.floor((Date.parse(serverNow) - Date.parse(due)) / 60000);
  if (!Number.isFinite(minutes)) return 'Waktu belum tersedia';
  if (minutes < 0) return 'Belum waktunya';
  if (minutes === 0) return 'Sudah waktunya';
  if (minutes < 60) return `Lewat ${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `Lewat ${hours} jam${minutes % 60 ? ` ${minutes % 60} menit` : ''}` : `Lewat ${Math.floor(hours / 24)} hari`;
}

export function useFollowUpReminders(userKey: string, onOpen: (item?: FollowUpReminder) => void, onSound: () => void) {
  const qc = useQueryClient();
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const callbacks = useRef({ onOpen, onSound });
  useLayoutEffect(() => {
    callbacks.current = { onOpen, onSound };
  }, [onOpen, onSound]);
  const busy = useRef(false);
  const active = useRef<object | null>(null);
  const toastCleanup = useRef<(() => void) | undefined>(undefined);
  const query = useQuery({
    queryKey: ['follow-up-reminders', userKey],
    queryFn: async () => (await api.get('/follow-up-reminders')).data as ReminderSummary,
    refetchInterval: 30000, refetchOnWindowFocus: 'always', retry: 1,
  });
  useEffect(() => {
    active.current = {};
    busy.current = false;
    const listener = () => { setVisible(document.visibilityState === 'visible'); if (document.visibilityState === 'visible') void qc.invalidateQueries({ queryKey: ['follow-up-reminders', userKey] }); };
    document.addEventListener('visibilitychange', listener);
    return () => { active.current = null; document.removeEventListener('visibilitychange', listener); toastCleanup.current?.(); };
  }, [qc, userKey]);
  useEffect(() => {
    const ids = query.data?.notification_ids || [];
    if (!visible || query.isError || !ids.length || busy.current) return;
    busy.current = true;
    const session = active.current;
    const stillActive = () => session !== null && active.current === session;
    void Promise.resolve().then(() => stillActive() ? api.post<{ data: FollowUpReminder[] }>('/follow-up-reminders/claim', { ids }) : undefined).then(response => {
      if (!response || !stillActive()) return;
      const { data } = response;
      const items = data.data || [];
      if (!items.length) return;
      const first = items[0];
      toastCleanup.current?.();
      const title = items.length === 1 ? `Saatnya menghubungi ${first.name || `+${first.number}`} · ${first.reason}` : `${items.length} pengingat perlu ditindaklanjuti. Buka daftar untuk meninjau pesan.`;
      toastCleanup.current = swalActionToast(title, [
        { label: items.length === 1 ? 'Tinjau pesan' : 'Lihat pengingat', onClick: () => { if (stillActive()) callbacks.current.onOpen(items.length === 1 ? first : undefined); } },
        { label: 'Ingatkan 15 menit lagi', onClick: () => {
          if (!stillActive()) return;
          void Promise.all(items.map(item => api.post(`/follow-up-reminders/${item.id}/snooze`)))
            .then(() => { if (stillActive()) swalToast('Notifikasi ditunda 15 menit. Jadwal pelanggan tetap sama.'); })
            .catch(error => { if (stillActive()) swalToast(followUpError(error, 'Sebagian pengingat belum dapat ditunda. Muat ulang daftar.'), 'error'); })
            .finally(() => { void qc.invalidateQueries({ queryKey: ['follow-up-reminders', userKey] }); });
        } },
      ]);
      callbacks.current.onSound();
    }).catch(() => { /* Persistent card shows the task; retry claim on the next successful poll. */ })
      .finally(() => { if (stillActive()) busy.current = false; });
  }, [query.data, query.dataUpdatedAt, query.isError, visible, qc, userKey]);
  return query;
}
