// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import api from '../services/api';
import { streamSimulationLog } from './simulationStream';

export type SimulationEvent = {
  seq: number; at: string; elapsed_ms: number; stage: string; name?: string; status: string;
  data?: { issue?: string; error_code?: string; duration_ms?: number; rating?: string; note?: string; input_tokens?: number; output_tokens?: number; handoff_reason?: string; model?: string; model_call?: number };
};
export type SimulationLog = { turn_id: string; session_id: string; agent_id: number; status: string; content_mode?: 'metadata' | 'debug'; events: SimulationEvent[] };

export function newSimulationID() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // getRandomValues is also available on LAN HTTP development URLs.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const simulationToolLabels: Record<string, string> = {
  calculate_total: 'Menghitung subtotal', get_assistant_profile: 'Memeriksa identitas asisten', search_knowledge: 'Mencari pengetahuan', read_knowledge: 'Membaca rincian sumber',
  lookup_products: 'Memeriksa produk', get_order_status: 'Memeriksa pesanan', search_chat_history: 'Mencari riwayat', get_message_context: 'Membaca konteks pesan',
  get_customer_memory: 'Membaca ringkasan pelanggan', check_answer: 'Memeriksa bukti dan gaya jawaban', request_handoff: 'Mengalihkan ke CS', prepare_follow_up: 'Menyiapkan pengingat tindak lanjut',
};
const stages: Record<string, string> = {
  started: 'Pengujian dan pengaturan tercatat', routing_started: 'Memeriksa alur layanan', routing_completed: 'Alur layanan diperiksa', ai_started: 'Menjalankan AI',
  policy_selected: 'Gaya jawaban ditentukan', model_started: 'Model sedang memproses', model_completed: 'Respons model diterima',
  answer_recovery: 'Melanjutkan pemeriksaan yang terlewat', answer_recovery_stopped: 'Pemeriksaan belum selesai setelah dicoba ulang', answer_ready: 'Jawaban yang lolos siap dikirim',
  answer_synthesis: 'Menyelesaikan jawaban dari hasil pemeriksaan yang tersedia',
  finished: 'Pengujian selesai', feedback: 'Penilaian Anda tersimpan',
};
export const simulationIssueLabels: Record<string, string> = {
  emoji_context: 'Emoji disesuaikan dengan situasi pelanggan', exclamation_context: 'Nada tanda seru perlu diperhalus', punctuation_context: 'Tanda baca berulang perlu diperbaiki',
  price_list_required: 'Harga perlu dipisahkan per produk', list_layout_required: 'Tiap item perlu baris tersendiri', paragraph_layout_required: 'Paragraf perlu dipisahkan sesuai topik',
  steps_layout_required: 'Langkah perlu ditulis berurutan per baris',
  action_link_required: 'Tautan halaman yang dituju perlu disertakan', unsupported_links: 'Tautan belum sesuai sumber terverifikasi',
  answer_check_missing: 'Model belum menjalankan pemeriksaan jawaban', answer_changed_after_check: 'Teks berubah setelah diperiksa',
  response_too_long: 'Jawaban melebihi batas panjang', structure_required: 'Struktur jawaban perlu diperbaiki', unsupported_numbers: 'Ada angka tanpa dukungan sumber',
  answer_not_resolved: 'Pertanyaan belum terjawab; perlu sumber yang lebih relevan', indirect_answer: 'Jawaban perlu disampaikan lebih langsung',
  unsupported_claims: 'Ada klaim atau syarat yang belum sesuai bukti', missing_evidence: 'Bukti belum cukup', source_incomplete: 'Rincian sumber perlu dibaca',
  unknown_source: 'Sumber belum diperiksa', source_unavailable: 'Sumber belum tersedia atau belum terbit', source_changed: 'Sumber berubah',
  source_too_long: 'Sumber terlalu panjang', operational_changed: 'Data operasional berubah', review_unavailable: 'Pemeriksaan bukti belum berhasil',
  check_budget_exhausted: 'Batas pemeriksaan tercapai', tool_budget_exhausted: 'Batas penggunaan tool tercapai', provider_credit_exhausted: 'Saldo penyedia AI tidak cukup',
  provider_authentication_failed: 'API key ditolak', deadline_exceeded: 'Batas waktu tercapai', request_cancelled: 'Permintaan terputus',
  context_budget_exhausted: 'Konteks melebihi batas', execution_failed: 'Proses gagal; periksa hasil akhir', tool_failed: 'Pemeriksaan data gagal',
  model_call_budget_exhausted: 'Batas pemrosesan AI tercapai', knowledge_unavailable: 'Pengetahuan belum dapat dibaca', knowledge_changed: 'Pengetahuan berubah saat diperiksa',
};
export function simulationEventLabel(event: SimulationEvent) {
  if (event.stage === 'finished') return event.status === 'handoff' ? 'Dialihkan ke CS' : event.status === 'error' ? 'Pengujian gagal' : event.status === 'interrupted' ? 'Pengujian terputus' : 'Jawaban selesai';
  if (event.name && event.stage === 'tool_completed' && event.data?.issue === 'tool_budget_exhausted' && event.status === 'rejected') return `${simulationToolLabels[event.name] || event.name} · jatah habis`;
  if (event.name && event.stage.startsWith('tool_')) return `${simulationToolLabels[event.name] || event.name}${event.status === 'rejected' ? ' · perlu perbaikan' : event.status === 'error' ? ' · gagal' : event.stage === 'tool_completed' ? ' · selesai' : ''}`;
  return stages[event.stage] || event.stage;
}

export function useSimulationLog(agentId: number, turnId?: string, live = false) {
  const qc = useQueryClient();
  const [streamingTurn, setStreamingTurn] = useState('');
  const query = useQuery<SimulationLog | null>({
    queryKey: ['simulation-log', agentId, turnId], enabled: !!agentId && !!turnId,
    queryFn: async ({ signal }) => {
      try {
        const { data } = await api.get<SimulationLog>(`/agents/${agentId}/test-chat/logs/${turnId}`, { signal });
        if (!Array.isArray(data.events)) throw new Error('Log pengujian belum tersedia.');
        return data;
      } catch (error) {
        if ((error as { response?: { status?: number } }).response?.status === 404) return null;
        throw error;
      }
    },
    // A final HTTP reply can arrive while the last progress poll is in flight.
    // Keep polling an unfinished snapshot until the persisted terminal event.
    refetchInterval: query => streamingTurn === turnId ? false : (live && !query.state.data) || query.state.data?.status === 'running' ? 1000 : false,
    retry: false, refetchOnWindowFocus: false,
  });
  const status = query.data?.status;
  useEffect(() => {
    if (!live || !turnId || status !== 'running') return;
    const controller = new AbortController();
    const key = ['simulation-log', agentId, turnId];
    void streamSimulationLog(agentId, turnId, controller.signal, data => {
      if (controller.signal.aborted) return;
      // Cancel a stale polling response before applying the server snapshot.
      void qc.cancelQueries({ queryKey: key });
      qc.setQueryData<SimulationLog | null>(key, old => {
        if (old && (old.events.at(-1)?.seq || 0) > (data.events.at(-1)?.seq || 0)) return old;
        return data;
      });
      setStreamingTurn(turnId);
    }).catch(() => {
      if (!controller.signal.aborted) setStreamingTurn(''); // honest polling fallback
    });
    return () => controller.abort();
  }, [agentId, turnId, live, status, qc]);
  return { ...query, streaming: live && streamingTurn === turnId && status === 'running' };
}

export function useSimulationFeedback(agentId: number, turnId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { rating: 'correct' | 'needs_work'; note: string }) => {
      const { data } = await api.post<{ saved: boolean }>(`/agents/${agentId}/test-chat/logs/${turnId}/feedback`, input);
      if (!data.saved) throw new Error('Penilaian belum tersimpan.');
      return data;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['simulation-log', agentId, turnId] }); },
  });
}

export async function downloadSimulationLog(agentId: number, turnId: string) {
  const { data } = await api.get<SimulationLog>(`/agents/${agentId}/test-chat/logs/${turnId}?detail=1`);
  if (!Array.isArray(data.events)) throw new Error('Log belum tersedia.');
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = `simulasi-ai-${turnId}.json`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
