// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Chip, Stack, Typography } from '@mui/material';
import type { TestChatResponse } from '../hooks';
import { responseModeLabel } from './responseStyles';

const TOOL_LABELS: Record<string, string> = {
  calculate_total: 'Hitung subtotal dari harga resmi', get_assistant_profile: 'Periksa identitas asisten', search_knowledge: 'Cari pengetahuan', read_knowledge: 'Baca rincian sumber', read_product: 'Baca rincian produk', lookup_products: 'Periksa produk', get_order_status: 'Periksa pesanan',
  search_chat_history: 'Cari riwayat', get_message_context: 'Baca konteks pesan', get_customer_memory: 'Baca ringkasan pelanggan',
  check_answer: 'Periksa bukti dan gaya jawaban', request_handoff: 'Alihkan ke CS', prepare_follow_up: 'Siapkan pengingat tindak lanjut',
};
const HANDOFF_LABELS: Record<string, string> = {
  provider_credit_exhausted: 'Saldo penyedia AI tidak cukup.', provider_unavailable: 'Konfigurasi atau koneksi model perlu diperiksa.',
  source_changed: 'Sumber berubah saat jawaban diproses. Tim perlu memeriksa ulang.', source_unavailable: 'Sumber dicabut, dihapus, atau sudah tidak berlaku.',
  insufficient_evidence: 'Sumber belum cukup untuk memastikan jawaban.', knowledge_conflict: 'Ada sumber pengetahuan yang bertentangan.',
  custom_trigger: 'Sesuai aturan pengalihan yang Anda atur.', customer_request: 'Pelanggan meminta CS manusia.', sensitive_issue: 'Permintaan memerlukan keputusan CS.',
  operational_changed: 'Data produk atau pesanan berubah saat jawaban disusun.', answer_validation_failed: 'Jawaban belum lolos pemeriksaan.', knowledge_changed: 'Pengetahuan berubah saat jawaban disusun.',
};
export default function AnswerEvidence({ result, embedded = false }: { result: TestChatResponse; embedded?: boolean }) {
  const tools = result.tool_names?.split(',').filter(Boolean) || [];
  return <Box sx={{ mt: 1, fontSize: 12 }}>
    <Stack direction="row" sx={{ gap: .75, flexWrap: 'wrap', alignItems: 'center' }}>
      {result.model && <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{result.provider === 'deepseek' ? 'DeepSeek' : 'OpenRouter'} · {result.model}</Typography>}
      {result.response_mode && <Chip size="small" variant="outlined" label={responseModeLabel(result.response_mode)} />}
      {result.answer_kind === 'clarification' && <Typography variant="caption" color="text.secondary">Meminta penjelasan pelanggan</Typography>}
      {result.response_validated && <Typography variant="caption" color="success.main">Lolos pemeriksaan jawaban</Typography>}
      {result.response_kind === 'workflow' && <Typography variant="caption" color="text.secondary">Alur layanan · mengikuti langkah dan konfirmasi</Typography>}
    </Stack>
    {(tools.length > 0 || !!result.response_mode || !!result.answer_products?.length || !!result.answer_sources?.length || !!result.handoff_reason) && <Box component={embedded ? 'div' : 'details'} sx={{ mt: .5 }}>
      <Typography component={embedded ? 'p' : 'summary'} variant="caption" sx={{ cursor: embedded ? 'default' : 'pointer', minHeight: embedded ? 'auto' : 44, alignContent: 'center', mb: embedded ? 1 : 0 }}>{embedded ? 'Pemeriksaan & sumber' : 'Lihat pemeriksaan & sumber'}</Typography>
      <Stack spacing={1} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: '6px', bgcolor: 'background.paper' }}>
        <Typography variant="caption" color="text.secondary">{result.response_chars ?? Array.from(result.reply || '').length} karakter{result.response_kind === 'answer' && result.response_max_chars ? ` · batas ${result.response_max_chars}` : ''}{result.response_preference_source === 'customer' ? ' · mengikuti permintaan pelanggan' : result.response_preference_source === 'greeting' ? ' · sapaan tetap singkat' : ' · pengaturan tersimpan'}{result.response_retried ? ' · diperbaiki sebelum dikirim' : ''}</Typography>
        {!!tools.length && <Typography variant="caption">{tools.map(name => TOOL_LABELS[name] || 'Pemeriksaan data').join(' → ')}</Typography>}
        {result.handoff_reason && <Typography variant="caption" color="warning.main">{result.answer_check_issue === 'answer_check_missing' ? 'Model belum berhasil menjalankan pemeriksaan jawaban setelah dicoba ulang.' : HANDOFF_LABELS[result.handoff_reason] || 'Percakapan perlu dilanjutkan oleh CS.'}</Typography>}
        {result.answer_sources?.map(source => <Box key={source.id} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{source.question}</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'pre-wrap', mt: .5 }}>{source.excerpt}</Typography>
          {source.scope !== 'general' && <Typography variant="caption">Berlaku untuk: {source.scope}</Typography>}
          {source.url && /^https?:\/\//i.test(source.url) && <Typography component="a" href={source.url} target="_blank" rel="noopener noreferrer" variant="caption" sx={{ display: 'block', mt: .5, color: 'primary.main', overflowWrap: 'anywhere' }}>Buka sumber asli</Typography>}
        </Box>)}
        {result.answer_products?.map(product => <Box key={'product-' + product.id} sx={{ borderTop: '1px solid', borderColor: 'divider', pt: 1, overflowWrap: 'anywhere' }}>
          <Typography variant="caption" color="text.secondary">Katalog produk</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{product.name}{product.price ? ' · ' + product.price : ''}</Typography>
        </Box>)}
        {!result.answer_sources?.length && !result.answer_products?.length && <Typography variant="caption" color="text.secondary">Tidak memakai sumber Pengetahuan pada jawaban ini. Periksa langkah di atas untuk melihat data yang digunakan.</Typography>}
      </Stack>
    </Box>}
  </Box>;
}
