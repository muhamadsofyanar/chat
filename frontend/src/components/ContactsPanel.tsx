// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Box, Typography, Button, Stack, Chip, IconButton, Checkbox, Card, CardContent, Alert, Collapse, Divider, Tooltip,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField, CircularProgress, InputAdornment, FormControlLabel, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Pagination, MenuItem,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import EmptyState from './common/EmptyState';
import PeopleIcon from '@mui/icons-material/PeopleOutlined';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import ScheduleIcon from '@mui/icons-material/ScheduleOutlined';
import LocalOfferIcon from '@mui/icons-material/LocalOfferOutlined';
import CloseIcon from '@mui/icons-material/Close';
import UploadFileIcon from '@mui/icons-material/UploadFileOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useCrmContacts, useSaveCrmContact, useDeleteCrmContact, useCrmContactsExport, useBulkDeleteCrmContacts, useBulkStageCrmContacts } from '../hooks';
import type { CrmSegment, CrmSort, LeadStage, SavedContact } from '../types';
import api from '../services/api';
import { normalizePhone, isValidPhone, PHONE_INPUT_HINT } from '../services/phone';
import PageHeader from './PageHeader';
import ContactImportDialog from './contacts/ContactImportDialog';
import { ContactActions, ContactIdentity } from './contacts/ContactRowContent';
import { ContactFollowUp, ContactPriorities } from './contacts/ContactPriorities';
import FollowUpTaskDialog from './FollowUpTaskDialog';
import { swalConfirm, swalToast } from '../services/swal';

const EMPTY: Partial<SavedContact> = { number: '', name: '', notes: '', tags: '', lead_stage: 'new' };
const AI_INFO_DISMISSED_KEY = 'chatloop.contacts.ai-info-dismissed';

const LEAD_STAGES: { value: LeadStage; label: string; color: string; bg: string }[] = [
  { value: 'new', label: 'Baru', color: '#455a64', bg: '#eceff1' },
  { value: 'cold', label: 'Cold', color: '#1565c0', bg: '#e3f2fd' },
  { value: 'warm', label: 'Warm', color: '#a15c00', bg: '#fff3e0' },
  { value: 'hot', label: 'Hot', color: '#c62828', bg: '#ffebee' },
  { value: 'customer', label: 'Pelanggan', color: '#2e7d32', bg: '#e8f5e9' },
  { value: 'unqualified', label: 'Tidak potensial', color: '#616161', bg: '#eeeeee' },
];

const stageMeta = (stage: LeadStage) => LEAD_STAGES.find(item => item.value === stage) || LEAD_STAGES[0];
const safeLeadStage = (value: unknown): LeadStage =>
  LEAD_STAGES.some(item => item.value === value) ? value as LeadStage : 'new';
const apiStatus = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } } | null)?.response?.status;

const stageSourceLabel = (contact: SavedContact): string => {
  if (contact.lead_stage_locked) return 'Diatur manual';
  if (contact.lead_stage_source === 'ai') return `Dinilai AI${contact.lead_stage_confidence ? ` · ${Math.round(contact.lead_stage_confidence * 100)}%` : ''}`;
  if (contact.lead_stage_source === 'activity') return 'Dari aktivitas';
  if (contact.lead_stage_source === 'manual') return 'AI aktif · menunggu penilaian';
  return 'Otomatis';
};

function StageAssessment({ contact }: { contact: SavedContact }) {
  const manual = contact.lead_stage_locked;
  return (
    <Tooltip title={contact.lead_stage_reason || (manual ? 'AI tidak akan mengubah status ini.' : 'Status diperbarui otomatis.')} arrow>
      <Stack direction="row" spacing={0.5} sx={{ mt: 0.6, alignItems: 'center', color: 'text.secondary', width: 'fit-content' }}>
        {manual ? <LockIcon sx={{ fontSize: 12 }} /> : <AutoAwesomeIcon sx={{ fontSize: 12 }} />}
        <Typography variant="caption" sx={{ fontSize: 11 }}>{stageSourceLabel(contact)}</Typography>
      </Stack>
    </Tooltip>
  );
}

function StageSelect({ value, onChange, fullWidth = false, disabled = false }: {
  value: LeadStage | undefined | null;
  onChange: (stage: LeadStage) => void;
  fullWidth?: boolean;
  disabled?: boolean;
}) {
  const safeValue = safeLeadStage(value);
  const meta = stageMeta(safeValue);
  return (
    <TextField select size="small" value={safeValue} onChange={e => onChange(e.target.value as LeadStage)} fullWidth={fullWidth} disabled={disabled}
      slotProps={{ select: {
        inputProps: { 'aria-label': 'Status CRM' },
        renderValue: () => (
          <Stack component="span" direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: meta.color, flexShrink: 0 }} />
            <span>{meta.label}</span>
          </Stack>
        ),
      } }}
      sx={{ minWidth: fullWidth ? undefined : 155, '& .MuiInputBase-root': { minHeight: 44, bgcolor: 'background.paper', fontSize: 12.5, fontWeight: 500 }, '& .MuiSelect-select': { py: 1 } }}>
      {LEAD_STAGES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
    </TextField>
  );
}

function PipelineOverview({ counts, active, onPick, disabled }: {
  counts: Record<LeadStage, number>;
  active: LeadStage | '';
  onPick: (stage: LeadStage | '') => void;
  disabled: boolean;
}) {
  const total = LEAD_STAGES.reduce((sum, item) => sum + (counts[item.value] || 0), 0);
  const stages = [{ value: '' as const, label: 'Semua kontak', color: '#168A4A', bg: '#edf5ef' }, ...LEAD_STAGES];
  return (
    <Box component="section" aria-label="Ringkasan CRM">
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.25 }}>
        <Typography sx={{ fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>Ringkasan CRM</Typography>
        <Typography variant="caption" color="text.secondary">Pilih status untuk menyaring kontak</Typography>
      </Stack>
      <Paper variant="outlined" sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))', lg: 'repeat(7, minmax(0, 1fr))' }, gap: 0.75, p: 1, borderRadius: 1.25 }}>
        {stages.map(item => {
          const selected = active === item.value;
          return (
            <Button key={item.value} disabled={disabled} onClick={() => onPick(item.value)} aria-pressed={selected}
              sx={{
                minWidth: 0, minHeight: { xs: item.value === '' ? 52 : 76, sm: 86 }, px: { xs: 1, sm: 1.5 }, py: 1.25, textAlign: 'left',
                display: item.value === '' ? { xs: 'flex', sm: 'block' } : 'block', justifyContent: 'space-between', alignItems: 'center',
                gridColumn: item.value === '' ? { xs: 'span 3', sm: 'auto' } : 'auto',
                border: '1px solid', borderColor: selected ? 'divider' : 'transparent',
                bgcolor: theme => selected ? (theme.palette.mode === 'dark' ? alpha(item.color, 0.18) : item.bg) : 'transparent', color: 'text.primary',
                '&:hover': { bgcolor: theme => theme.palette.mode === 'dark' ? alpha(item.color, 0.18) : item.bg },
                '&.Mui-disabled': { color: 'text.secondary' },
              }}>
              <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.75 }}>
                <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: item.color, flexShrink: 0 }} />
                <Typography component="span" sx={{ fontSize: { xs: 11, sm: 12 }, lineHeight: 1.4, fontWeight: selected ? 600 : 400, whiteSpace: 'normal', color: selected ? 'text.primary' : 'text.secondary' }}>{item.label}</Typography>
              </Stack>
              <Typography component="span" sx={{ fontSize: 24, lineHeight: 1.2, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: theme => selected && theme.palette.mode !== 'dark' ? item.color : theme.palette.text.primary }}>
                {item.value === '' ? total : counts[item.value] || 0}
              </Typography>
            </Button>
          );
        })}
      </Paper>
    </Box>
  );
}

export default function ContactsPanel({ agentId, onBroadcast, onScheduleBroadcast, onOpenChat, canBroadcast = true, canBulkDelete = true }: {
  agentId: number;
  onBroadcast: (recipients: string) => void;
  /** Kirim daftar penerima ke tab Jadwal Blast (opsional). */
  onScheduleBroadcast?: (recipients: string) => void;
  onOpenChat: (number: string) => void;
  canBroadcast?: boolean;
  canBulkDelete?: boolean;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [edit, setEdit] = useState<SavedContact | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Partial<SavedContact>>(EMPTY);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [stage, setStage] = useState<LeadStage | ''>('');
  const [segment, setSegment] = useState<CrmSegment>('');
  const [sort, setSort] = useState<CrmSort>('name');
  const [followUpContact, setFollowUpContact] = useState<SavedContact | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkTag, setBulkTag] = useState('');
  const [bulkApplying, setBulkApplying] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [bulkStage, setBulkStage] = useState<LeadStage>('warm');
  const [importOpen, setImportOpen] = useState(false);
  const [aiInfoDismissed, setAiInfoDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(AI_INFO_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  const { data, isLoading, isFetching, isError, refetch, searchPending } = useCrmContacts(agentId, q, tag, stage, page, segment, sort);
  const actionsPending = isLoading || searchPending || isError;
  const saveCrmContact = useSaveCrmContact(agentId);
  const deleteCrmContact = useDeleteCrmContact(agentId);
  const bulkDelete = useBulkDeleteCrmContacts(agentId);
  const bulkStageMutation = useBulkStageCrmContacts(agentId);
  const crmExport = useCrmContactsExport(agentId);
  const queryClient = useQueryClient();

  const contacts = data?.data || [];
  const allTags = data?.all_tags || [];
  const totalContacts = data?.total ?? 0;
  const crmBackendReady = !data || !!data.stage_counts;
  const stageCounts: Record<LeadStage, number> = data?.stage_counts || {
    new: totalContacts, cold: 0, warm: 0, hot: 0, customer: 0, unqualified: 0,
  };
  const totalPages = Math.max(1, Math.ceil(totalContacts / (data?.limit ?? 20)));
  const selectedContacts = contacts.filter(c => selected.has(c.id));
  const selectedIDs = selectedContacts.map(contact => contact.id);
  const hasFilter = !!q.trim() || !!tag || !!stage || !!segment;
  const allPageSelected = contacts.length > 0 && contacts.every(contact => selected.has(contact.id));
  const somePageSelected = contacts.some(contact => selected.has(contact.id));

  const openAdd = () => { setForm(EMPTY); setFormErrors({}); setAddOpen(true); };
  const openEdit = (ct: SavedContact) => {
    const normalized = { ...ct, lead_stage: safeLeadStage(ct.lead_stage) };
    setForm(normalized); setFormErrors({}); setEdit(normalized); setOpen(true);
  };
  const closeDialog = () => { setAddOpen(false); setOpen(false); setEdit(null); setFormErrors({}); };

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.number?.trim()) errs.number = 'Nomor WhatsApp wajib diisi';
    else if (!edit && !isValidPhone(normalizePhone(form.number))) errs.number = 'Isi nomor lengkap dengan kode negara (7–15 digit).';
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    try {
      const payload = { ...form };
      if (edit && payload.lead_stage === edit.lead_stage) delete payload.lead_stage;
      if (edit && payload.lead_stage_locked === edit.lead_stage_locked) delete payload.lead_stage_locked;
      await saveCrmContact.mutateAsync(payload);
      swalToast(addOpen ? 'Kontak ditambahkan' : 'Kontak disimpan');
      closeDialog();
    } catch {
      swalToast('Kontak belum bisa disimpan', 'error');
    }
  };

  const remove = async (ct: SavedContact) => {
    if (!await swalConfirm(`Hapus kontak ${ct.name || ct.number}?`, 'Kontak yang dihapus tidak muncul lagi di daftar CRM.')) return;
    try {
      await deleteCrmContact.mutateAsync(ct.id);
      setSelected(prev => {
        const next = new Set(prev);
        next.delete(ct.id);
        return next;
      });
      swalToast('Kontak dihapus');
    } catch {
      swalToast('Kontak belum bisa dihapus', 'error');
    }
  };

  const pickStage = (next: LeadStage | '') => { setStage(prev => prev === next ? '' : next); setPage(1); setSelected(new Set()); };
  const pickSegment = (next: CrmSegment) => {
    setSegment(next); setPage(1); setSelected(new Set());
    if (next === 'due') setSort('follow_up');
    else if (next === 'inactive') setSort('oldest');
  };

  const resolveBroadcastRecipients = async () => {
    const list = selectedContacts.length > 0 ? selectedContacts : await crmExport.mutateAsync({ q, tag, stage, segment });
    if (!list.length) throw new Error('Tidak ada penerima');
    return {
      list,
      lines: list.map(c => `${c.number},${c.name || ''}`).join('\n'),
    };
  };

  const handleBroadcast = async () => {
    try {
      const { list, lines } = await resolveBroadcastRecipients();
      onBroadcast(lines);
      swalToast(`${list.length} kontak dikirim ke Blast`);
    } catch {
      swalToast('Kontak belum bisa dikirim ke Blast', 'error');
    }
  };

  const handleScheduleBroadcast = async () => {
    if (!onScheduleBroadcast) return;
    try {
      const { list, lines } = await resolveBroadcastRecipients();
      onScheduleBroadcast(lines);
      swalToast(`${list.length} kontak dikirim ke Jadwal Blast`);
    } catch {
      swalToast('Kontak belum bisa dikirim ke Jadwal Blast', 'error');
    }
  };

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allPageSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(contacts.map(c => c.id)));
    }
  };

  const handleBulkTag = async () => {
    if (!bulkTag.trim() || selectedIDs.length === 0) return;
    setBulkApplying(true);
    try {
      await api.post(`/agents/${agentId}/crm/contacts/bulk-tag`, {
        ids: selectedIDs,
        tag: bulkTag.trim(),
      });
      queryClient.invalidateQueries({ queryKey: ['crm-contacts', agentId] });
      setSelected(new Set());
      setBulkTag('');
      swalToast('Tag ditambahkan');
    } catch {
      swalToast('Tag belum bisa ditambahkan', 'error');
    } finally {
      setBulkApplying(false);
    }
  };

  const changeStage = async (ids: number[], leadStage: LeadStage, clearSelection = false): Promise<boolean> => {
    if (ids.length === 0) return false;
    try {
      const res = await bulkStageMutation.mutateAsync({ ids, lead_stage: leadStage });
      if (clearSelection) setSelected(new Set());
      else setSelected(prev => {
        const next = new Set(prev);
        ids.forEach(id => next.delete(id));
        return next;
      });
      swalToast(`${res.updated} kontak dipindahkan ke ${stageMeta(leadStage).label}`);
      return true;
    } catch (error) {
      swalToast(apiStatus(error) === 404
        ? 'Backend belum dimuat ulang. Restart backend agar fitur status CRM aktif.'
        : 'Status CRM belum bisa diubah', 'error');
      return false;
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedIDs.length === 0) return;
    if (!await swalConfirm(`Hapus ${selectedIDs.length} kontak terpilih?`, 'Kontak yang dihapus tidak muncul lagi di daftar CRM.')) return;
    try {
      const res = await bulkDelete.mutateAsync({ ids: selectedIDs });
      setSelected(new Set());
      swalToast(`${res.deleted} kontak dihapus`);
    } catch {
      swalToast('Kontak belum bisa dihapus', 'error');
    }
  };

  const handleDeleteAll = async () => {
    const scope = hasFilter ? 'semua kontak yang cocok filter ini' : 'SEMUA kontak';
    if (!await swalConfirm(`Hapus ${scope}?`, 'Tindakan ini tidak bisa dibatalkan. Kontak akan hilang dari daftar CRM.')) return;
    try {
      const res = await bulkDelete.mutateAsync({ all: true, q, tag, stage, segment });
      setSelected(new Set());
      setPage(1);
      swalToast(`${res.deleted} kontak dihapus`);
    } catch {
      swalToast('Kontak belum bisa dihapus', 'error');
    }
  };

  const contactPhoto = (number: string) => {
    if (!data?.media_token) return undefined;
    return `/api/agents/${agentId}/profile-picture?sender=${encodeURIComponent(number)}&token=${encodeURIComponent(data.media_token)}`;
  };

  const dismissAIInfo = () => {
    setAiInfoDismissed(true);
    try {
      window.localStorage.setItem(AI_INFO_DISMISSED_KEY, '1');
    } catch {
      // Penyimpanan browser dapat dinonaktifkan; state sesi tetap cukup.
    }
  };

  return (
    <Box data-testid="contacts-panel" sx={{ containerType: 'inline-size', containerName: 'crm-contacts' }}>
      <PageHeader
        dense
        title="Kontak"
        subtitle="Kelola prospek, catatan pelanggan, dan pengingat tindak lanjut."
        action={
          <Stack direction="row" spacing={1} sx={{ width: '100%' }}>
            <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)}
              sx={{ flex: { xs: 1, sm: 'initial' }, whiteSpace: 'nowrap' }}>
              Impor
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}
              sx={{ flex: { xs: 1, sm: 'initial' }, whiteSpace: 'nowrap' }}>
              Tambah Kontak
            </Button>
          </Stack>
        }
      />

      {!crmBackendReady && (
        <Alert severity="warning" sx={{ mb: 1.25 }}>
          Backend masih memakai versi lama. Restart backend terlebih dahulu agar status CRM dapat disimpan.
        </Alert>
      )}

      <PipelineOverview counts={stageCounts} active={stage} onPick={pickStage} disabled={actionsPending || !crmBackendReady} />
      {crmBackendReady && (
        <Collapse in={!aiInfoDismissed}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1, px: 0.5, color: 'text.secondary' }}>
            <AutoAwesomeIcon sx={{ fontSize: 17, color: 'primary.main', flexShrink: 0 }} />
            <Typography variant="caption" sx={{ flex: 1, fontSize: 12 }}>
              AI membantu menilai status dari chat. Status yang Anda atur manual tetap dikunci.
            </Typography>
            <IconButton size="small" onClick={dismissAIInfo} aria-label="Tutup info"><CloseIcon sx={{ fontSize: 17 }} /></IconButton>
          </Stack>
        </Collapse>
      )}

      <ContactPriorities counts={isError ? undefined : data?.segment_counts} active={segment} onPick={pickSegment} disabled={actionsPending} />

      <Paper variant="outlined" sx={{ mt: 2.5, borderRadius: 1.25, overflow: 'hidden' }}>
        <Box sx={{ p: { xs: 2, sm: 2.5 }, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 2 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <Typography sx={{ fontSize: 15, fontWeight: 600 }}>Daftar kontak</Typography>
              <Chip size="small" label={totalContacts} sx={{ height: 24, bgcolor: 'action.hover', fontSize: 12 }} />
            </Stack>
            <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
              {(isFetching || searchPending) && <CircularProgress size={14} aria-label="Memperbarui kontak" />}
              {hasFilter && <Button size="small" color="inherit" onClick={() => { setQ(''); setTag(''); setStage(''); setSegment(''); setPage(1); setSelected(new Set()); }}>Reset filter</Button>}
              <Tooltip title="Muat ulang kontak"><IconButton size="small" aria-label="Muat ulang kontak" onClick={() => refetch()} disabled={isFetching}>
                <RefreshIcon fontSize="small" />
              </IconButton></Tooltip>
            </Stack>
          </Stack>
          <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.25} sx={{ alignItems: { xs: 'stretch', lg: 'center' } }}>
            <TextField
              fullWidth size="small" placeholder="Cari nama, nomor, atau catatan"
              value={q} onChange={e => { setQ(e.target.value); setPage(1); setSelected(new Set()); }}
              slotProps={{
                htmlInput: { 'aria-label': 'Cari nama, nomor, atau catatan' },
                input: {
                  startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                  endAdornment: q ? (
                    <InputAdornment position="end">
                      <IconButton size="small" aria-label="Hapus pencarian"
                        onClick={() => { setQ(''); setPage(1); setSelected(new Set()); }}>
                        <CloseIcon fontSize="small" />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                },
              }}
            />
            <TextField select size="small" label="Tag" value={tag} disabled={allTags.length === 0}
              onChange={e => { setTag(e.target.value); setPage(1); setSelected(new Set()); }}
              sx={{ minWidth: { lg: 140 } }}>
              <MenuItem value="">Semua tag</MenuItem>
              {allTags.map(item => <MenuItem key={item} value={item}>{item}</MenuItem>)}
            </TextField>
            <TextField select size="small" label="Urutkan" value={sort}
              onChange={e => { setSort(e.target.value as CrmSort); setPage(1); setSelected(new Set()); }} sx={{ minWidth: { lg: 185 } }}>
              <MenuItem value="name">Nama A–Z</MenuItem>
              <MenuItem value="recent">Chat terbaru</MenuItem>
              <MenuItem value="oldest">Paling lama tidak chat</MenuItem>
              <MenuItem value="follow_up">Jadwal follow-up</MenuItem>
            </TextField>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ mt: 1.5, gap: 1, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
            <Typography variant="caption" color="text.secondary">Kontak dari chat masuk dan impor. Pencarian juga menerima nomor 08…</Typography>
            {canBroadcast && (
              <Box sx={{
                display: 'grid',
                gridTemplateColumns: onScheduleBroadcast
                  ? { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }
                  : 'minmax(0, 1fr)',
                gap: 1,
                flexShrink: 0,
              }}>
                <Button
                  variant="outlined"
                  startIcon={<CampaignIcon />}
                  onClick={handleBroadcast}
                  disabled={actionsPending || (selectedContacts.length === 0 && totalContacts === 0) || crmExport.isPending}
                  sx={{ minWidth: { lg: 148 }, whiteSpace: 'nowrap' }}
                >
                  {selectedContacts.length
                    ? `Blast ${selectedContacts.length} dipilih`
                    : hasFilter ? 'Blast hasil filter' : 'Blast semua'}
                </Button>
                {onScheduleBroadcast && (
                  <Button
                    variant="outlined"
                    startIcon={<ScheduleIcon />}
                    onClick={handleScheduleBroadcast}
                    disabled={actionsPending || (selectedContacts.length === 0 && totalContacts === 0) || crmExport.isPending}
                    sx={{ minWidth: { lg: 148 }, whiteSpace: 'nowrap' }}
                  >
                    {selectedContacts.length
                      ? `Jadwalkan ${selectedContacts.length}`
                      : hasFilter ? 'Jadwalkan hasil' : 'Jadwalkan semua'}
                  </Button>
                )}
              </Box>
            )}
          </Stack>
        </Box>

        {isError && (
          <Alert severity="error" sx={{ m: 2 }} action={<Button onClick={() => refetch()} disabled={isFetching}>Coba lagi</Button>}>
            Kontak belum bisa dimuat.{data ? ' Daftar berikut adalah data terakhir yang berhasil dimuat.' : ' Periksa koneksi lalu coba lagi.'}
          </Alert>
        )}
        {isLoading ? (
          <Box sx={{ textAlign: 'center', py: 5 }}>
            <CircularProgress size={24} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Memuat kontak...</Typography>
          </Box>
        ) : contacts.length === 0 && !isError ? (
          <EmptyState
            icon={<PeopleIcon sx={{ fontSize: 48 }} />}
            title={hasFilter ? 'Tidak ada kontak' : 'Belum ada kontak'}
            description={hasFilter
              ? 'Coba ubah filter atau kata kunci.'
              : 'Kontak masuk otomatis saat pelanggan chat. Atau impor manual, dari nomor terkoneksi, maupun file CSV.'}
            actionLabel={hasFilter ? undefined : 'Impor Kontak'}
            onAction={hasFilter ? undefined : () => setImportOpen(true)}
          />
        ) : contacts.length > 0 ? (
          <>
            {selectedContacts.length > 0 && (
              <Paper variant="outlined" sx={{ p: 1.5, m: 1.5, borderColor: 'divider', bgcolor: 'action.hover', boxShadow: 'none' }}>
                <Stack direction="row" sx={{ alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Chip label={`${selectedContacts.length} dipilih`} size="small" color="primary" onDelete={() => setSelected(new Set())} />
                  <Box sx={{ flex: 1 }} />
                  <Button variant="outlined" size="small" onClick={() => setStageModalOpen(true)} disabled={actionsPending || !crmBackendReady}>
                    Ubah status
                  </Button>
                  <Button variant="outlined" size="small" startIcon={<LocalOfferIcon />} onClick={() => setTagModalOpen(true)} disabled={actionsPending}>
                    Tambah Tag
                  </Button>
                  {canBulkDelete && <Button variant="text" size="small" color="error" startIcon={<DeleteIcon />}
                    onClick={handleBulkDeleteSelected} disabled={actionsPending || bulkDelete.isPending}>
                    Hapus
                  </Button>}
                </Stack>
              </Paper>
            )}

            <TableContainer sx={{ display: 'none', '@container crm-contacts (min-width: 980px)': { display: 'block' } }}>
              <Table aria-label="Daftar kontak" sx={{
                tableLayout: 'fixed', width: '100%',
                '& .MuiTableCell-root': { verticalAlign: 'middle', py: 1.5, px: 2, borderColor: 'divider' },
                '& .MuiTableHead-root .MuiTableCell-root': { fontSize: 12, fontWeight: 600, color: 'text.secondary', bgcolor: 'background.default', py: 0.75 },
                '& .MuiTableBody-root .MuiTableRow-root:last-child .MuiTableCell-root': { borderBottom: 0 },
              }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 52, px: '8px !important' }}>
                      <Checkbox size="small" checked={allPageSelected} indeterminate={somePageSelected && !allPageSelected} onChange={toggleSelectAll}
                        slotProps={{ input: { 'aria-label': 'Pilih semua kontak pada halaman ini' } }} />
                    </TableCell>
                    <TableCell>Nama & nomor WhatsApp</TableCell>
                    <TableCell sx={{ width: 195 }}>Status CRM</TableCell>
                    <TableCell sx={{ width: 210 }}>Aktivitas & follow-up</TableCell>
                    <TableCell align="right" sx={{ width: 210 }}>Tindakan</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {contacts.map(ct => (
                    <TableRow key={ct.id} hover selected={selected.has(ct.id)}>
                      <TableCell sx={{ px: '8px !important' }}>
                        <Checkbox size="small" checked={selected.has(ct.id)} onChange={() => toggleSelect(ct.id)}
                          slotProps={{ input: { 'aria-label': `Pilih ${ct.name || ct.number}` } }} />
                      </TableCell>
                      <TableCell><ContactIdentity contact={ct} photo={contactPhoto(ct.number)} /></TableCell>
                      <TableCell>
                        <StageSelect value={ct.lead_stage} onChange={next => changeStage([ct.id], next)} disabled={!crmBackendReady || bulkStageMutation.isPending} />
                        <StageAssessment contact={ct} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12 }}>{ct.last_at ? `Chat ${lastChatLabel(ct.last_at)}` : 'Belum ada chat'}</Typography>
                        <ContactFollowUp contact={ct} serverNow={data?.server_now} onOpen={() => setFollowUpContact(ct)} disabled={actionsPending} />
                      </TableCell>
                      <TableCell>
                        <ContactActions contact={ct} onChat={() => onOpenChat(ct.number)} onEdit={() => openEdit(ct)} onDelete={() => remove(ct)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ display: 'block', '@container crm-contacts (min-width: 980px)': { display: 'none' }, p: { xs: 1.5, sm: 2 } }}>
              <FormControlLabel sx={{ mx: 0, mb: 1 }} label={<Typography variant="body2">Pilih semua di halaman ini</Typography>}
                control={<Checkbox size="small" checked={allPageSelected} indeterminate={somePageSelected && !allPageSelected} onChange={toggleSelectAll}
                  slotProps={{ input: { 'aria-label': 'Pilih semua kontak pada halaman ini' } }} />} />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, gap: 1.5 }}>
                {contacts.map(ct => (
                  <Card key={ct.id} variant="outlined" sx={{ borderColor: selected.has(ct.id) ? 'primary.main' : 'divider', boxShadow: 'none' }}>
                    <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <ContactIdentity contact={ct} photo={contactPhoto(ct.number)} />
                        <Checkbox size="small" checked={selected.has(ct.id)} onChange={() => toggleSelect(ct.id)}
                          slotProps={{ input: { 'aria-label': `Pilih ${ct.name || ct.number}` } }} sx={{ mr: -1, mt: -0.5 }} />
                      </Stack>
                      <Stack direction="row" spacing={1.5} sx={{ mt: 2, alignItems: 'flex-start', justifyContent: 'space-between' }}>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <StageSelect value={ct.lead_stage} onChange={next => changeStage([ct.id], next)} fullWidth disabled={!crmBackendReady || bulkStageMutation.isPending} />
                          <StageAssessment contact={ct} />
                        </Box>
                        <Box sx={{ pt: 0.25, textAlign: 'right', flexShrink: 0 }}>
                          <Typography variant="caption" color="text.secondary">Chat terakhir</Typography>
                          <Typography sx={{ mt: 0.5, fontSize: 12 }}>{ct.last_at ? lastChatLabel(ct.last_at) : 'Belum ada'}</Typography>
                        </Box>
                      </Stack>
                      {ct.notes && <Typography variant="caption" color="text.secondary" sx={{ mt: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', whiteSpace: 'pre-wrap' }}>{ct.notes}</Typography>}
                      <ContactFollowUp contact={ct} serverNow={data?.server_now} onOpen={() => setFollowUpContact(ct)} disabled={actionsPending} />
                      <Divider sx={{ my: 1.5 }} />
                      <ContactActions contact={ct} onChat={() => onOpenChat(ct.number)} onEdit={() => openEdit(ct)} onDelete={() => remove(ct)} />
                    </CardContent>
                  </Card>
                ))}
              </Box>
            </Box>

            <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between', p: 2, gap: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <Typography variant="body2" color="text.secondary">
                  Menampilkan {contacts.length} dari {totalContacts} kontak
                </Typography>
                {canBulkDelete && <Button size="small" color="error" startIcon={<DeleteIcon />} onClick={handleDeleteAll} disabled={actionsPending || bulkDelete.isPending}>
                  {hasFilter ? 'Hapus hasil filter' : 'Hapus semua'}
                </Button>}
              </Stack>
              <Pagination
                count={totalPages}
                page={data?.page ?? page}
                onChange={(_e, p) => { setPage(p); setSelected(new Set()); }}
                size="medium"
                shape="rounded"
                sx={{ '& .MuiPaginationItem-root': { minWidth: 40, height: 44, borderRadius: 1 } }}
                siblingCount={0}
                boundaryCount={1}
              />
            </Stack>
          </>
        ) : null}
      </Paper>

      {followUpContact && <FollowUpTaskDialog
        key={`${agentId}:${followUpContact.id}:${followUpContact.next_follow_up?.id || 'new'}`}
        agentId={agentId}
        taskId={followUpContact.next_follow_up?.id}
        initialContact={followUpContact}
        onClose={() => setFollowUpContact(null)}
        onSaved={message => { setFollowUpContact(null); swalToast(message); }}
        onOpenChat={number => { setFollowUpContact(null); onOpenChat(number); }}
      />}

      <Dialog open={stageModalOpen} onClose={() => setStageModalOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Ubah Status CRM</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <Alert severity="info" icon={false}>
              Status baru akan diterapkan ke {selectedContacts.length} kontak terpilih.
            </Alert>
            <TextField select label="Status CRM" size="small" value={bulkStage}
              onChange={e => setBulkStage(e.target.value as LeadStage)}>
              {LEAD_STAGES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setStageModalOpen(false)}>Batal</Button>
          <Button variant="contained" disabled={bulkStageMutation.isPending || selectedIDs.length === 0}
            onClick={async () => { if (await changeStage(selectedIDs, bulkStage, true)) setStageModalOpen(false); }}>
            Terapkan
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={tagModalOpen} onClose={() => { setTagModalOpen(false); setBulkTag(''); }} maxWidth="xs" fullWidth>
        <DialogTitle>Tambah Tag</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" icon={false}>
              Tag akan ditambahkan ke {selectedContacts.length} kontak yang sedang dipilih.
            </Alert>
            <TextField
              label="Tag"
              size="small"
              value={bulkTag}
              onChange={e => setBulkTag(e.target.value)}
              placeholder="vip, pelanggan tetap"
              autoFocus
            />
            {allTags.length > 0 && (
              <Box>
                <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: 'block' }}>
                  Tag yang sudah ada:
                </Typography>
                <Stack direction="row" sx={{ gap: 0.5, flexWrap: 'wrap' }}>
                  {allTags.map(t => (
                    <Chip key={t} label={t} size="small" variant="outlined" onClick={() => setBulkTag(t)}
                      sx={{ cursor: 'pointer', '&:hover': { opacity: 0.8 } }} />
                  ))}
                </Stack>
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setTagModalOpen(false); setBulkTag(''); }}>Batal</Button>
          <Button variant="contained" onClick={async () => { await handleBulkTag(); setTagModalOpen(false); }} disabled={!bulkTag.trim() || bulkApplying}>
            {bulkApplying ? '...' : 'Terapkan'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={addOpen || open} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>{addOpen ? 'Tambah Kontak' : 'Edit Kontak'}</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <Alert severity="info" icon={false}>
              Kontak dari chat WhatsApp akan masuk otomatis. Form ini dipakai untuk menambah atau merapikan kontak manual.
            </Alert>
            <TextField label="Nama kontak" size="small" value={form.name || ''} onChange={e => setForm({...form, name: e.target.value})}
              placeholder="Budi, Sinta, Toko Maju" />
            <TextField label="Nomor WhatsApp" size="small" value={form.number || ''}
              onChange={e => { setForm({...form, number: e.target.value}); if (formErrors.number) setFormErrors(p => ({ ...p, number: '' })); }}
              disabled={!!edit} error={!!formErrors.number}
              helperText={formErrors.number || (edit ? 'Nomor tidak bisa diubah setelah kontak dibuat.' : PHONE_INPUT_HINT)} />
            <TextField select label="Status CRM" size="small" value={safeLeadStage(form.lead_stage)} disabled={!crmBackendReady}
              onChange={e => setForm({ ...form, lead_stage: e.target.value as LeadStage, lead_stage_locked: true })}
              helperText={crmBackendReady ? 'Gunakan satu status utama; tag tetap untuk segmentasi tambahan.' : 'Restart backend untuk mengaktifkan status CRM.'}>
              {LEAD_STAGES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
            </TextField>
            {!!edit && form.lead_stage_reason && (
              <Alert severity="info" icon={form.lead_stage_locked ? <LockIcon fontSize="inherit" /> : <AutoAwesomeIcon fontSize="inherit" />}>
                <Typography variant="caption" sx={{ display: 'block', fontWeight: 800 }}>{stageSourceLabel(form as SavedContact)}</Typography>
                <Typography variant="body2">{form.lead_stage_reason}</Typography>
              </Alert>
            )}
            {!!edit && (
              <FormControlLabel
                control={<Switch checked={!form.lead_stage_locked} onChange={e => setForm({ ...form, lead_stage_locked: !e.target.checked })} />}
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>Izinkan AI memperbarui status</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Nonaktifkan bila status pilihan Anda tidak boleh diubah otomatis.
                    </Typography>
                  </Box>
                }
              />
            )}
            <TextField label="Tag" size="small" value={form.tags || ''} onChange={e => setForm({...form, tags: e.target.value})}
              placeholder="vip, pelanggan tetap" helperText="Pisahkan beberapa tag dengan koma." />
            <TextField label="Catatan" size="small" multiline rows={2} value={form.notes || ''} onChange={e => setForm({...form, notes: e.target.value})}
              placeholder="Contoh: suka produk A, follow up bulan depan." />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Batal</Button>
          <Button variant="contained" onClick={save} disabled={saveCrmContact.isPending}>Simpan</Button>
        </DialogActions>
      </Dialog>

      <ContactImportDialog agentId={agentId} open={importOpen} onClose={() => setImportOpen(false)} />
    </Box>
  );
}

function lastChatLabel(d: string | undefined | null): string {
  if (!d) return '';
  const now = Date.now();
  const then = new Date(d).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return new Date(d).toLocaleDateString('id-ID');
}
