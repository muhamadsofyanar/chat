// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState, type ReactNode } from 'react';
import { Box, Typography, Card, CardContent, TextField, Button, Stack, Alert, Chip, Table, TableBody, TableCell, TableHead, TableRow, CircularProgress, Dialog, DialogTitle, DialogContent, DialogActions, Divider, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import HistoryIcon from '@mui/icons-material/HistoryOutlined';
import { useBroadcasts, useBroadcastDetail, useCancelBroadcast, useResumeBroadcast } from '../hooks';
import { swalToast, swalConfirm } from '../services/swal';
import PageHeader from './PageHeader';
import BroadcastProgress from './broadcast/BroadcastProgress';
import BroadcastQuarantineSummary from './broadcast/BroadcastQuarantineSummary';
import CampaignComposer from './broadcast/CampaignComposer';
import api from '../services/api';
import type { Broadcast } from '../types';

const STATUS_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  done: 'success', running: 'warning', pending: 'default', failed: 'error', interrupted: 'error',
  resuming: 'warning', wa_restricted: 'warning', cancel_requested: 'warning', cancelled: 'default',
};
const STATUS_LABEL: Record<string, string> = {
  done: 'Selesai', running: 'Berjalan', pending: 'Antre', failed: 'Gagal', interrupted: 'Terhenti',
  resuming: 'Mencoba lanjut', wa_restricted: 'Dijeda WhatsApp', cancel_requested: 'Membatalkan', cancelled: 'Dibatalkan',
};
const RCP_COLOR: Record<string, 'success' | 'warning' | 'error' | 'default'> = {
  sent: 'success', failed: 'error', skipped: 'default', pending: 'warning',
};
const RCP_LABEL: Record<string, string> = {
  sent: 'Terkirim', failed: 'Gagal', skipped: 'Dilewati', pending: 'Menunggu',
};
function SectionTitle({ icon, title, subtitle, action }: { icon: ReactNode; title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mb: 1 }}>
      <Box sx={{
        width: 30, height: 30, display: 'grid', placeItems: 'center', borderRadius: 1,
        bgcolor: 'action.hover', color: 'primary.main', flexShrink: 0,
      }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{title}</Typography>
        {subtitle && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{subtitle}</Typography>}
      </Box>
      {action}
    </Stack>
  );
}

export default function BroadcastPanel({ agentId, seed }: { agentId: number; seed?: { value: string; n: number } | null }) {
  const theme = useTheme();
  const mobileDetail = useMediaQuery(theme.breakpoints.down('sm'));
  const [composeOpen, setComposeOpen] = useState(!!seed?.value);
  const [page, setPage] = useState(1);
  const [lastStartedId, setLastStartedId] = useState<number | null>(null);

  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailFilter, setDetailFilter] = useState<'all' | 'sent' | 'failed' | 'skipped' | 'pending'>('all');
  const [detailSearch, setDetailSearch] = useState('');
  const [resultPreset, setResultPreset] = useState('');
  const [presetSaving, setPresetSaving] = useState(false);
  const saveResultPreset = async () => {
    if (!detail || presetSaving || detail.broadcast.status !== 'done') return;
    const groups = [...new Set(detail.recipients.filter(r => r.status === 'sent' && r.number.endsWith('@g.us')).map(r => r.number))];
    const name = resultPreset.trim();
    if (!name || !groups.length || groups.length > 200) return;
    setPresetSaving(true);
    try {
      const path = `/agents/${agentId}/group-presets`;
      const {data} = await api.get(path);
      if (data.data.some((p: {name: string}) => p.name.toLowerCase() === name.toLowerCase()) && !await swalConfirm('Timpa preset?', 'Daftar grup preset ini akan diganti dengan hasil terkirim.')) return;
      await api.put(path, {name, groups});
      swalToast(`Preset disimpan (${groups.length} grup).`);
      setResultPreset('');
    } catch { swalToast('Preset gagal disimpan.', 'error'); } finally { setPresetSaving(false); }
  }; 
  const closeDetail = () => { setDetailId(null); setDetailFilter('all'); setDetailSearch(''); setResultPreset(''); };

  const cancelBroadcast = useCancelBroadcast(agentId);
  const resumeBroadcast = useResumeBroadcast(agentId);
  const { data: bpage, isPending: loadingHistory, isError: historyError, refetch: reloadHistory } = useBroadcasts(agentId, page);
  const { data: detail } = useBroadcastDetail(agentId, detailId);
  const broadcasts = bpage?.data || [];
  const totalPages = Math.max(1, Math.ceil((bpage?.total || 0) / (bpage?.limit || 10)));

  const resume = async (broadcast: Broadcast) => {
    const ok = await swalConfirm(
      'Tetap lanjutkan Blast?',
      'Periksa status nomor di aplikasi WhatsApp terlebih dahulu. Sisa antrean akan dicoba lagi, termasuk melalui nomor yang sebelumnya dibatasi jika tidak ada nomor lain yang siap. Pengiriman tetap mengikuti pembatasan WhatsApp.',
    );
    if (!ok) return;
    try {
      await resumeBroadcast.mutateAsync(broadcast.id);
      swalToast('Mencoba melanjutkan Blast.');
    } catch (error) {
      const detail = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      swalToast(detail || 'Blast belum bisa dilanjutkan.', 'error');
    }
  };

  const cancel = async (broadcast: Broadcast) => {
    if (!await swalConfirm('Batalkan Blast ini?', 'Pesan yang sudah terkirim tidak bisa ditarik.')) return;
    if (broadcast.id === lastStartedId) setLastStartedId(null);
    cancelBroadcast.mutate(broadcast.id);
  };

  const broadcastActions = (broadcast: Broadcast, fullWidth = false) => {
    const remaining = Math.max(0, broadcast.total - broadcast.sent - broadcast.failed - broadcast.skipped);
    const canCancel = ['pending', 'running', 'resuming', 'interrupted', 'wa_restricted', 'cancel_requested'].includes(broadcast.status);
    if (!canCancel) return null;
    return (
      <Stack direction={{ xs: fullWidth ? 'column' : 'row', sm: 'row' }} spacing={0.75} sx={{ justifyContent: 'flex-end' }}>
        {['wa_restricted', 'interrupted'].includes(broadcast.status) && (
          <Button size="small" variant="contained" fullWidth={fullWidth}
            disabled={resumeBroadcast.isPending} onClick={() => resume(broadcast)}>
            Coba lanjutkan ({remaining})
          </Button>
        )}
        {canCancel && (
          <Button size="small" color="error" variant="outlined" fullWidth={fullWidth}
            disabled={cancelBroadcast.isPending} onClick={() => cancel(broadcast)}>
            Batalkan
          </Button>
        )}
      </Stack>
    );
  };

  return (
    <Box>
      <PageHeader title="Blast" subtitle="Kirim pesan massal dan pantau hasilnya."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setComposeOpen(true)}>Buat Blast</Button>} />
      <CampaignComposer key={agentId} agentId={agentId} seed={seed} open={composeOpen} onClose={() => setComposeOpen(false)}
        onStarted={id => { setComposeOpen(false); setPage(1); setLastStartedId(id || null); }} />
      <Card sx={{ mt: 2 }}>
        <CardContent>
          <SectionTitle
            icon={<HistoryIcon fontSize="small" />}
            title="Riwayat Blast"
          />
          {loadingHistory ? <Box sx={{ py: 4, textAlign: 'center' }}><CircularProgress size={24} /></Box> : historyError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void reloadHistory()}>Coba lagi</Button>}>Riwayat belum bisa dimuat.</Alert> : broadcasts.length === 0 ? (
            <Box sx={{ py: 6, textAlign: 'center' }}><Typography color="text.secondary">Belum ada pengiriman.</Typography></Box>
          ) : (
            <>
              <Box sx={{ display: { xs: 'none', md: 'block' }, overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 820 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 145 }}>Waktu</TableCell>
                      <TableCell>Pesan</TableCell>
                      <TableCell align="center" sx={{ width: 130 }}>Status</TableCell>
                      <TableCell sx={{ width: 280 }}>Progres</TableCell>
                      <TableCell align="right" sx={{ width: 230 }}>Aksi</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {broadcasts.map(b => (
                      <TableRow key={b.id} hover sx={{ cursor: 'pointer', bgcolor: b.id === lastStartedId && b.status === 'pending' ? 'action.hover' : 'inherit' }} onClick={() => setDetailId(b.id)}>
                        <TableCell>
                          <Typography variant="caption" sx={{ display: 'block', fontWeight: 600 }}>
                            {new Date(b.created_at).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {new Date(b.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                          </Typography>
                          {b.id === lastStartedId && b.status === 'pending' && <Chip label="Baru dibuat" size="small" color="primary" sx={{ mt: 0.5 }} />}
                        </TableCell>
                        <TableCell sx={{ maxWidth: 260 }}>
                          <Typography variant="body2" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }}>{b.message}</Typography>
                          <Typography variant="caption" color="text.secondary">{b.total} penerima</Typography>
                        </TableCell>
                        <TableCell align="center">
                          <Chip label={STATUS_LABEL[b.status] ?? b.status} size="small" color={STATUS_COLOR[b.status] ?? 'default'} />
                        </TableCell>
                        <TableCell><BroadcastProgress broadcast={b} /></TableCell>
                        <TableCell align="right" onClick={e => e.stopPropagation()}>{broadcastActions(b)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>

              <Stack spacing={1} sx={{ display: { xs: 'flex', md: 'none' } }}>
                {broadcasts.map(b => (
                  <Box key={b.id} role="button" tabIndex={0} onClick={() => setDetailId(b.id)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setDetailId(b.id); }}
                    sx={{ p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1, cursor: 'pointer', bgcolor: b.id === lastStartedId && b.status === 'pending' ? 'action.hover' : 'background.paper' }}>
                    <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, mb: 0.75 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">
                          {new Date(b.created_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </Typography>
                        <Typography variant="body2" sx={{ mt: 0.2, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.message}</Typography>
                      </Box>
                      <Chip label={STATUS_LABEL[b.status] ?? b.status} size="small" color={STATUS_COLOR[b.status] ?? 'default'} sx={{ flexShrink: 0 }} />
                    </Stack>
                    {b.id === lastStartedId && b.status === 'pending' && <Chip label="Baru dibuat" size="small" color="primary" sx={{ mb: 0.75 }} />}
                    <BroadcastProgress broadcast={b} />
                    {broadcastActions(b, true) && (
                      <Box onClick={e => e.stopPropagation()} sx={{ mt: 1 }}>{broadcastActions(b, true)}</Box>
                    )}
                  </Box>
                ))}
              </Stack>

            <Stack direction="row" sx={{ justifyContent: 'flex-end', alignItems: 'center', mt: 1, gap: 1 }}>
              <Button size="small" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Sebelumnya</Button>
              <Typography variant="caption">Hal {page} / {totalPages}</Typography>
              <Button size="small" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Berikutnya</Button>
            </Stack>
            </>
          )}
        </CardContent>
      </Card>

      {/* Detail Blast: status per penerima */}
      <Dialog open={!!detailId} onClose={closeDetail} fullWidth maxWidth="md" fullScreen={mobileDetail}>
        <DialogTitle>Detail Blast</DialogTitle>
        <DialogContent dividers>
          {detail ? (() => {
            const recs = detail.recipients;
            const q = detailSearch.trim().toLowerCase();
            const shown = recs.filter(r =>
              (detailFilter === 'all' || r.status === detailFilter) && (!q || r.number.includes(q.replace(/[+\s()-]/g, '')) || (r.name || '').toLowerCase().includes(q)));
            const FILTERS = [
              { k: 'all' as const, label: `Semua ${recs.length}` },
              { k: 'sent' as const, label: `Terkirim ${detail.broadcast.sent}` },
              { k: 'failed' as const, label: `Gagal ${detail.broadcast.failed}` },
              { k: 'skipped' as const, label: `Dilewati ${detail.broadcast.skipped}` },
              { k: 'pending' as const, label: `Menunggu ${Math.max(0, detail.broadcast.total - detail.broadcast.sent - detail.broadcast.failed - detail.broadcast.skipped)}` },
            ];
            return (
              <>
                <Box sx={{ p: 1.25, mb: 1.5, bgcolor: 'action.hover', borderRadius: 1 }}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1, mb: 1 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Progres pengiriman</Typography>
                    <Chip label={STATUS_LABEL[detail.broadcast.status] ?? detail.broadcast.status} size="small" color={STATUS_COLOR[detail.broadcast.status] ?? 'default'} />
                  </Stack>
                  <BroadcastProgress broadcast={detail.broadcast} />
                </Box>
                <BroadcastQuarantineSummary rotation={detail.rotation} />
                {detail.broadcast.target_type === 'group' && detail.broadcast.status === 'done' && detail.broadcast.sent > 0 && (
                  <Stack spacing={1} sx={{ my: 1.5 }}>
                    <Typography variant="subtitle2">Simpan grup terkirim sebagai preset</Typography>
                    <Typography variant="caption">Hanya grup berstatus terkirim. Izin dan persetujuan tetap harus diperiksa untuk pesan berikutnya.</Typography>
                    <Stack direction={{xs:'column', sm:'row'}} spacing={1}>
                      <TextField size="small" label="Nama preset baru atau lama" value={resultPreset} onChange={e => setResultPreset(e.target.value)} fullWidth />
                      <Button variant="outlined" disabled={presetSaving || !resultPreset.trim() || detail.broadcast.sent > 200} onClick={() => void saveResultPreset()}>Simpan ({detail.broadcast.sent})</Button>
                    </Stack>
                  </Stack>
                )}
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(260px, 0.8fr) minmax(0, 1.2fr)' }, gap: 1.5, alignItems: 'start', mt: 1.5 }}>
                  <Box sx={{ minWidth: 0, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Konten Blast</Typography>
                    <Divider sx={{ my: 1 }} />
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{detail.broadcast.message}</Typography>
                    {detail.broadcast.media_type && (
                      <Chip size="small" icon={<AttachFileIcon />} label={detail.broadcast.file_name || detail.broadcast.media_type} sx={{ mt: 1.25 }} />
                    )}
                    {detail.broadcast.risk_level === 'high' && (
                      <Alert severity="warning" icon={false} sx={{ mt: 1.25 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>Blast ini perlu perhatian</Typography>
                        {detail.broadcast.override_reason && <Typography variant="caption">Alasan pengguna: {detail.broadcast.override_reason}</Typography>}
                      </Alert>
                    )}
                    {['wa_restricted', 'interrupted'].includes(detail.broadcast.status) && (
                      <Alert severity="warning" icon={false} sx={{ mt: 1.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>
                          {detail.broadcast.status === 'wa_restricted' ? 'Pengiriman dijeda' : 'Pengiriman terhenti'}
                        </Typography>
                        <Typography variant="body2">
                          {detail.broadcast.status === 'wa_restricted'
                            ? 'Pengiriman menerima pembatasan WhatsApp. Periksa status nomor di aplikasi WhatsApp sebelum mencoba kembali.'
                            : 'Sisa antrean tetap tersimpan. Anda dapat melanjutkan setelah ada nomor pengirim yang tersambung.'}
                        </Typography>
                      </Alert>
                    )}
                  </Box>

                  <Box sx={{ minWidth: 0, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Daftar Penerima</Typography>
                    <Button size="small" onClick={() => {
                      const cell = (value: unknown) => {
                        const raw = String(value ?? '');
                        const safe = /^[\s]*[=+@-]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
                        return '"' + safe.replace(/"/g, '""') + '"';
                      };
                      const csv = [['ID / Nomor', 'Nama', 'Status', 'Alasan'], ...shown.map(r => [r.number, r.name, r.status, r.error])].map(row => row.map(cell).join(',')).join('\r\n');
                      const url = URL.createObjectURL(new Blob(['\uFEFF', csv], {type: 'text/csv;charset=utf-8'}));
                      const a = document.createElement('a'); a.href = url; a.download = 'laporan-blast.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
                    }} disabled={!shown.length}>Ekspor hasil filter (CSV)</Button>
                    <Stack direction="row" spacing={0.75} sx={{ my: 1, flexWrap: 'wrap', gap: 0.75 }}>
                      {FILTERS.map(f => (
                        <Chip key={f.k} size="small" label={f.label} onClick={() => setDetailFilter(f.k)}
                          color={detailFilter === f.k ? 'primary' : 'default'} variant={detailFilter === f.k ? 'filled' : 'outlined'} />
                      ))}
                    </Stack>
                    <TextField size="small" fullWidth placeholder={detail.broadcast.target_type === 'group' ? "Cari nama atau ID grup…" : "Cari nama atau nomor…"} value={detailSearch}
                      onChange={e => setDetailSearch(e.target.value)} sx={{ mb: 1 }} />
                    <Box sx={{ display: { xs: 'none', sm: 'block' }, maxHeight: { sm: 420, md: 'min(48vh, 460px)' }, overflowY: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                      <Table size="small" stickyHeader>
                        <TableHead>
                          <TableRow>
                            <TableCell>{detail.broadcast.target_type === 'group' ? 'ID grup' : 'Nomor'}</TableCell>
                            <TableCell>Nama</TableCell>
                            {detail.rotation?.enabled && <TableCell>CS</TableCell>}
                            <TableCell align="right">Status</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {shown.map(r => {
                            const cs = detail.rotation?.agents?.find(a => a.id === r.agent_id);
                            return (
                              <TableRow key={r.id}>
                                <TableCell>{detail.broadcast.target_type === 'group' ? r.number : `+${r.number}`}</TableCell>
                                <TableCell>{r.name || '-'}</TableCell>
                                {detail.rotation?.enabled && (
                                  <TableCell>
                                    <Typography variant="caption" color="text.secondary" noWrap>
                                      {cs?.name || (r.agent_id ? `#${r.agent_id}` : '—')}
                                    </Typography>
                                  </TableCell>
                                )}
                                <TableCell align="right">
                                  <Chip size="small" label={RCP_LABEL[r.status] ?? r.status} color={RCP_COLOR[r.status] ?? 'default'} />
                                  {r.error && <Typography variant="caption" color={r.status === 'pending' ? 'warning.main' : 'error'} sx={{ display: 'block' }}>{r.error}</Typography>}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </Box>
                    <Stack spacing={0.75} sx={{ display: { xs: 'flex', sm: 'none' }, maxHeight: '44svh', overflowY: 'auto', pr: 0.25 }}>
                      {shown.map(r => {
                        const cs = detail.rotation?.agents?.find(a => a.id === r.agent_id);
                        return (
                          <Stack key={r.id} direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, p: 1, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>{detail.broadcast.target_type === 'group' ? r.number : `+${r.number}`}</Typography>
                              <Typography variant="caption" color="text.secondary">{r.name || 'Tanpa nama'}</Typography>
                              {detail.rotation?.enabled && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                  CS: {cs?.name || (r.agent_id ? `#${r.agent_id}` : '—')}
                                </Typography>
                              )}
                              {r.error && <Typography variant="caption" color={r.status === 'pending' ? 'warning.main' : 'error'} sx={{ display: 'block' }}>{r.error}</Typography>}
                            </Box>
                            <Chip size="small" label={RCP_LABEL[r.status] ?? r.status} color={RCP_COLOR[r.status] ?? 'default'} sx={{ flexShrink: 0 }} />
                          </Stack>
                        );
                      })}
                    </Stack>
                    {shown.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>Tidak ada penerima yang cocok.</Typography>}
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                      Menampilkan {shown.length} dari {recs.length} penerima
                    </Typography>
                  </Box>
                </Box>
              </>
            );
          })() : (
            <Box sx={{ textAlign: 'center', py: 3 }}><CircularProgress /></Box>
          )}
        </DialogContent>
        <DialogActions>
          {detail && ['wa_restricted', 'interrupted'].includes(detail.broadcast.status) && (
            <Button variant="contained" disabled={resumeBroadcast.isPending} onClick={() => resume(detail.broadcast)}>
              Coba lanjutkan ({Math.max(0, detail.broadcast.total - detail.broadcast.sent - detail.broadcast.failed - detail.broadcast.skipped)})
            </Button>
          )}
          <Button variant="outlined" onClick={closeDetail}>Tutup</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
