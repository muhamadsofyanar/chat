// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Box, Typography, Button, Stack, Chip, IconButton, Checkbox, Card, CardContent, Alert, Collapse, Divider, Tooltip,
  Dialog, DialogTitle, DialogContent, DialogActions, TextField, CircularProgress, InputAdornment, FormControlLabel, Switch,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Pagination, MenuItem, Select, Tab, Tabs, useMediaQuery,
} from '@mui/material';
import FilterIcon from '@mui/icons-material/TuneOutlined';
import ClearFiltersIcon from '@mui/icons-material/FilterAltOffOutlined';
import EmptyState from './common/EmptyState';
import { AdSourceDetails } from './common/AdSource';
import { adFilterLabel } from '../services/adSource';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';
import LocalOfferIcon from '@mui/icons-material/LocalOfferOutlined';
import CloseIcon from '@mui/icons-material/Close';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useCrmContacts, useSaveCrmContact, useDeleteCrmContact, useCrmContactsExport, useBulkDeleteCrmContacts, useBulkStageCrmContacts } from '../hooks';
import type { CrmSegment, CrmSort, LeadStage, SavedContact } from '../types';
import api from '../services/api';
import { normalizePhone, isValidPhone, PHONE_INPUT_HINT } from '../services/phone';
import ContactHeader from './contacts/ContactHeader';
import ContactImportDialog from './contacts/ContactImportDialog';
import { ContactActions, ContactIdentity } from './contacts/ContactRowContent';
import { ActivePriority, ContactFollowUp, ContactPriorities } from './contacts/ContactPriorities';
import FollowUpTaskDialog from './FollowUpTaskDialog';
import { swalConfirm, swalToast } from '../services/swal';

const EMPTY: Partial<SavedContact> = { number: '', name: '', notes: '', tags: '', lead_stage: 'new' };

const LEAD_STAGES: { value: LeadStage; label: string; color: string; dark: string }[] = [
  { value: 'new', label: 'Baru', color: '#455a64', dark: '#afc9db' },
  { value: 'cold', label: 'Cold', color: '#1565c0', dark: '#8ab4f8' },
  { value: 'warm', label: 'Warm', color: '#a15c00', dark: '#fdd663' },
  { value: 'hot', label: 'Hot', color: '#c62828', dark: '#f28b82' },
  { value: 'customer', label: 'Pelanggan', color: '#2e7d32', dark: '#81c995' },
  { value: 'unqualified', label: 'Tidak potensial', color: '#616161', dark: '#9aa0a6' },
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
            <StageDot stage={meta} />
            <span>{meta.label}</span>
          </Stack>
        ),
      } }}
      sx={{ minWidth: fullWidth ? undefined : 155, '& .MuiInputBase-root': { minHeight: 44, bgcolor: 'background.paper', fontSize: 12.5, fontWeight: 500 }, '& .MuiSelect-select': { py: 1 } }}>
      {LEAD_STAGES.map(item => <MenuItem key={item.value} value={item.value}>{item.label}</MenuItem>)}
    </TextField>
  );
}

function StageDot({ stage }: { stage: typeof LEAD_STAGES[number] }) {
  return <Box component="span" sx={{
    width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
    bgcolor: theme => theme.palette.mode === 'dark' ? stage.dark : stage.color,
  }} />;
}

const WIDE_FILTERS = '@container crm-contacts (min-width: 780px)';
const TABLE_LAYOUT = '@container crm-contacts (min-width: 980px)';

function PipelineOverview({ counts, active, onPick, disabled, listId, selection }: {
  counts: Record<LeadStage, number>;
  active: LeadStage | '';
  onPick: (stage: LeadStage | '') => void;
  disabled: boolean;
  listId: string;
  selection: React.ReactNode;
}) {
  const total = LEAD_STAGES.reduce((sum, item) => sum + (counts[item.value] || 0), 0);
  const stages = [{ value: '' as const, label: 'Semua kontak' }, ...LEAD_STAGES];
  const stageLabel = (item: typeof stages[number]) => {
    const current = active === item.value;
    const count = item.value === '' ? total : counts[item.value] || 0;
    return (
      <Stack component="span" direction="row" sx={{
        alignItems: 'center', gap: 0.875, whiteSpace: 'nowrap', minWidth: 0,
        '.MuiMenuItem-root &': { flex: 1 },
        '@container crm-contacts (max-width: 339px)': { gap: 0.5, fontSize: 12 },
      }}>
        {item.value !== '' && <StageDot stage={item} />}
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</Box>
        <Box component="span" sx={{
          minWidth: 22, px: 0.75, borderRadius: '7px', fontSize: 12, textAlign: 'center', lineHeight: '21px',
          fontVariantNumeric: 'tabular-nums', flexShrink: 0,
          '.MuiMenuItem-root &': { ml: 'auto' },
          color: current ? 'var(--workspace-on-selected)' : 'text.secondary',
          bgcolor: current ? 'var(--workspace-selected)' : 'var(--color-surface-muted)',
        }}>{count.toLocaleString('id-ID')}</Box>
      </Stack>
    );
  };
  return (
    <Box component="section" aria-label="Ringkasan CRM">
      <Stack direction="row" sx={{
        alignItems: 'center', justifyContent: 'space-between', gap: 0.5, px: 1.5, minHeight: 50,
        borderBottom: '1px solid', borderColor: 'divider', [TABLE_LAYOUT]: { display: 'none' },
      }}>
        <Select variant="standard" displayEmpty disableUnderline value={active} disabled={disabled}
          inputProps={{ 'aria-label': 'Filter status CRM' }}
          onChange={event => onPick(event.target.value as LeadStage | '')}
          sx={{ minWidth: 0, color: 'primary.main', fontSize: 13, fontWeight: 500,
            '& .MuiSelect-select': { py: 1.5, pr: '26px !important' }, '& .MuiSelect-icon': { color: 'inherit' } }}>
          {stages.map(item => <MenuItem key={item.value} value={item.value} sx={{ minWidth: 220, minHeight: 44 }}>
            {stageLabel(item)}
          </MenuItem>)}
        </Select>
        {selection}
      </Stack>
      <Tabs aria-label="Filter status CRM" value={active} variant="scrollable" scrollButtons="auto"
        onChange={(_, value: LeadStage | '') => onPick(value)}
        sx={{
          display: 'none', [TABLE_LAYOUT]: { display: 'flex' }, minHeight: 48,
          '& .MuiTab-root': { flex: '1 0 auto', minHeight: 48, minWidth: 0, px: 1.5, fontSize: 13, color: 'text.secondary' },
          '& .MuiTab-root.Mui-selected': { color: 'primary.main' },
          '& .MuiTab-root:hover': { bgcolor: 'action.hover' },
          '& .MuiTab-root.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -3 },
        }}>
        {stages.map(item => (
          <Tab key={item.value} value={item.value} disabled={disabled} label={stageLabel(item)}
            id={listId + '-' + (item.value || 'all')} aria-controls={listId}
            onClick={active && active === item.value ? () => onPick('') : undefined} />
        ))}
      </Tabs>
    </Box>
  );
}

export default function ContactsPanel({ agentId, initialAdSource = '', onBroadcast, onScheduleBroadcast, onOpenChat, canBroadcast = true, canBulkDelete = true }: {
  agentId: number;
  initialAdSource?: string;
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
  const [adSource, setAdSource] = useState(initialAdSource);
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listId = useId();
  const smallScreen = useMediaQuery('(max-width: 599px)');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const { data, isLoading, isFetching, isError, refetch, searchPending } = useCrmContacts(agentId, q, tag, stage, page, segment, sort, adSource);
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
  const hasFilter = !!q.trim() || !!tag || !!stage || !!segment || !!adSource;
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
      delete payload.ad_referral;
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
  const pickAd = (key: string) => { setAdSource(key); setPage(1); setSelected(new Set()); };
  const pickSegment = (next: CrmSegment) => {
    setSegment(next); setPage(1); setSelected(new Set());
    if (next === 'due') setSort('follow_up');
    else if (next === 'inactive') setSort('oldest');
  };

  const resolveBroadcastRecipients = async () => {
    const list = selectedContacts.length > 0 ? selectedContacts : await crmExport.mutateAsync({ q, tag, stage, segment, ad_source: adSource });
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
      const res = await bulkDelete.mutateAsync({ all: true, q, tag, stage, segment, ad_source: adSource });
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

  const filtersActive = filtersOpen || !!segment || !!adSource;
  const due = data?.segment_counts?.due ?? 0;

  return (
    <Box data-testid="contacts-panel" sx={{ containerType: 'inline-size', containerName: 'crm-contacts' }}>
      <ContactHeader total={data?.total} selected={selectedContacts.length} filtered={hasFilter}
        busy={actionsPending || (!selectedContacts.length && !totalContacts) || crmExport.isPending}
        onAdd={openAdd} onImport={() => setImportOpen(true)}
        onBroadcast={canBroadcast ? handleBroadcast : undefined}
        onSchedule={canBroadcast && onScheduleBroadcast ? handleScheduleBroadcast : undefined} />

      {!crmBackendReady && (
        <Alert severity="warning" sx={{ mb: 1.25 }}>
          Backend masih memakai versi lama. Restart backend terlebih dahulu agar status CRM dapat disimpan.
        </Alert>
      )}

      <Box sx={{
        display: 'grid', gap: 1, alignItems: 'center', gridTemplateColumns: 'minmax(0, 1fr) auto',
        [WIDE_FILTERS]: { gridTemplateColumns: 'minmax(0, 1fr) minmax(120px, 14%) 188px auto' },
      }}>
        <TextField
          fullWidth size="small" placeholder={smallScreen ? 'Cari kontak' : 'Cari nama, nomor, atau catatan'}
          value={q} onChange={e => { setQ(e.target.value); setPage(1); setSelected(new Set()); }}
          sx={{
            '& input::placeholder': { color: 'text.secondary', opacity: 1 },
            '& .MuiOutlinedInput-root': { borderRadius: '24px', bgcolor: 'var(--color-surface-muted)' },
            '& .MuiOutlinedInput-root fieldset.MuiOutlinedInput-notchedOutline': { borderColor: 'transparent' },
            '& .MuiOutlinedInput-root.Mui-focused fieldset.MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' },
          }}
          slotProps={{
            htmlInput: { 'aria-label': 'Cari nama, nomor, atau catatan' },
            input: {
              startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
              endAdornment: q ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="Hapus pencarian"
                    onClick={() => { setQ(''); setPage(1); setSelected(new Set()); }}>
                    <CloseIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />
        <Box sx={{
          display: filtersOpen ? 'grid' : 'none', gridColumn: '1 / -1', gridRow: 2, gap: 1, mt: 0.75,
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.35fr)',
          [WIDE_FILTERS]: { display: 'contents' },
        }}>
          <TextField select size="small" label="Tag" value={tag} disabled={!allTags.length && !tag}
            onChange={e => { setTag(e.target.value); setPage(1); setSelected(new Set()); }}>
            <MenuItem value="">Semua tag</MenuItem>
            {allTags.map(item => <MenuItem key={item} value={item}>{item}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Urutkan" value={sort}
            onChange={e => { setSort(e.target.value as CrmSort); setPage(1); setSelected(new Set()); }}>
            <MenuItem value="name">Nama A–Z</MenuItem>
            <MenuItem value="recent">Chat terbaru</MenuItem>
            <MenuItem value="oldest">Paling lama tidak chat</MenuItem>
            <MenuItem value="follow_up">Jadwal follow-up</MenuItem>
          </TextField>
        </Box>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 0.25 }}>
          <Button onClick={() => setFiltersOpen(open => !open)} aria-expanded={filtersOpen} aria-controls={listId + '-filters'}
            aria-label="Filter dan prioritas tindak lanjut"
            aria-description={due ? String(due) + ' kontak jatuh tempo' : undefined} sx={{
              minWidth: 40, px: 1, gap: 0.75, borderRadius: '12px', position: 'relative',
              color: filtersActive ? 'primary.main' : 'text.secondary',
              bgcolor: filtersActive ? 'action.selected' : 'transparent',
              [WIDE_FILTERS]: { px: 1.5 },
              '@container crm-contacts (max-width: 779px)': tag || sort !== 'name' ? { bgcolor: 'action.selected', color: 'primary.main' } : {},
            }}>
            <FilterIcon fontSize="small" />
            <Box component="span" sx={{ display: 'none', [WIDE_FILTERS]: { display: 'inline' } }}>
              Filter
            </Box>
            <Box component="span" sx={{ display: 'none', '@container crm-contacts (min-width: 490px) and (max-width: 779px)': { display: 'inline' } }}>
              Filter
            </Box>
            {!!due && <Box component="span" sx={{
              fontSize: 12, bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)',
              px: 0.75, minWidth: 20, lineHeight: '21px', borderRadius: '7px',
              '@container crm-contacts (max-width: 419px)': {
                position: 'absolute', top: 2, right: 2, bgcolor: 'primary.main', width: 8, height: 8, minWidth: 0, p: 0, fontSize: 0,
              },
            }}>{due}</Box>}
          </Button>
          {(hasFilter || sort !== 'name') && <Tooltip title="Reset filter">
            <IconButton aria-label="Reset filter" onClick={() => {
              setQ(''); setTag(''); setStage(''); setSegment(''); setSort('name'); pickAd('');
            }}><ClearFiltersIcon fontSize="small" /></IconButton>
          </Tooltip>}
          <Tooltip title="Muat ulang kontak">
            <span>
              <IconButton sx={{ width: 40, height: 40 }} aria-label="Muat ulang kontak" onClick={() => refetch()} disabled={isFetching}>
                {isFetching || searchPending ? <CircularProgress size={20} aria-label="Memperbarui kontak" /> : <RefreshIcon fontSize="small" />}
              </IconButton>
            </span>
          </Tooltip>
        </Stack>
      </Box>
      <Collapse id={listId + '-filters'} in={filtersOpen} timeout={reducedMotion ? 0 : 180}>
        {data?.ad_source !== undefined && <Stack direction="row" sx={{ gap: 1, mt: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Asal kontak</Typography>
          <Button size="small" variant={adSource === 'all' ? 'contained' : 'outlined'} aria-pressed={adSource === 'all'}
            startIcon={<CampaignIcon />} onClick={() => pickAd(adSource === 'all' ? '' : 'all')}>
            Semua kontak dari iklan
          </Button>
        </Stack>}
        <ContactPriorities counts={isError ? undefined : data?.segment_counts} active={segment} onPick={pickSegment} disabled={actionsPending} />
      </Collapse>
      {!!adSource && <Chip color="primary" variant="outlined" icon={<CampaignIcon />} label={adFilterLabel(adSource)}
        aria-label={`Hapus filter ${adFilterLabel(adSource)}`} onClick={() => pickAd('')} onDelete={() => pickAd('')}
        sx={{ mt: 1.5, maxWidth: '100%', height: 'auto', minHeight: 34, '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: .5 } }} />}
      {!filtersOpen && (segment || tag) && (
        <Stack direction="row" sx={{ mt: 1, flexWrap: 'wrap', gap: 1,
          [WIDE_FILTERS]: { display: segment ? 'flex' : 'none' } }}>
          {segment && <ActivePriority segment={segment} onClear={() => pickSegment('')} />}
          {tag && <Chip label={tag} onDelete={() => { setTag(''); setPage(1); setSelected(new Set()); }}
            sx={{ [WIDE_FILTERS]: { display: 'none' } }} />}
        </Stack>
      )}

      <Paper variant="outlined" sx={{ mt: 1.75, overflow: 'hidden' }}>
        <PipelineOverview listId={listId} counts={stageCounts} active={stage} onPick={pickStage} disabled={actionsPending || !crmBackendReady}
          selection={contacts.length > 0 && (
            <FormControlLabel sx={{ m: 0, flexShrink: 0 }} label={<Typography sx={{ fontSize: 13 }}>Pilih semua</Typography>}
              control={<Checkbox size="small" checked={allPageSelected} indeterminate={somePageSelected && !allPageSelected} onChange={toggleSelectAll}
                slotProps={{ input: { 'aria-label': 'Pilih semua kontak pada halaman ini' } }} />} />
          )} />
        <Box role="tabpanel" id={listId} aria-labelledby={listId + '-' + (stage || 'all')}>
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
              illustration="people"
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

              <TableContainer sx={{ border: 0, borderRadius: 0, display: 'none', [TABLE_LAYOUT]: { display: 'block' } }}>
                <Table aria-label="Daftar kontak" sx={{
                  tableLayout: 'fixed', width: '100%',
                  '& .MuiTableCell-root': { verticalAlign: 'middle', py: 1, px: 2, borderColor: 'divider' },
                  '& .MuiTableHead-root .MuiTableCell-root': { fontSize: 12, fontWeight: 600, color: 'text.secondary', bgcolor: 'var(--color-surface-muted)', py: 0.5 },
                  '& .MuiTableBody-root .MuiTableRow-root:last-child .MuiTableCell-root': { borderBottom: 0 },
                }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 52, px: '8px !important' }}>
                        <Checkbox size="small" checked={allPageSelected} indeterminate={somePageSelected && !allPageSelected} onChange={toggleSelectAll}
                          slotProps={{ input: { 'aria-label': 'Pilih semua kontak pada halaman ini' } }} />
                      </TableCell>
                      <TableCell>Nama & nomor WhatsApp</TableCell>
                      <TableCell sx={{ width: '21%' }}>Status CRM</TableCell>
                      <TableCell sx={{ width: '22%' }}>Aktivitas & follow-up</TableCell>
                      <TableCell align="right" sx={{ width: 224 }}>Tindakan</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {contacts.map(ct => (
                      <TableRow key={ct.id} hover selected={selected.has(ct.id)}>
                        <TableCell sx={{ px: '8px !important' }}>
                          <Checkbox size="small" checked={selected.has(ct.id)} onChange={() => toggleSelect(ct.id)}
                            slotProps={{ input: { 'aria-label': `Pilih ${ct.name || ct.number}` } }} />
                        </TableCell>
                        <TableCell><ContactIdentity contact={ct} photo={contactPhoto(ct.number)} onAdFilter={pickAd} /></TableCell>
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

              <Box sx={{ display: 'block', [TABLE_LAYOUT]: { display: 'none' }, p: { xs: 1.5, sm: 2 } }}>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'minmax(0, 1fr)',
                  '@container crm-contacts (min-width: 690px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } }}>
                  {contacts.map(ct => (
                    <Card key={ct.id} variant="outlined" sx={{ borderColor: selected.has(ct.id) ? 'primary.main' : 'divider', boxShadow: 'none' }}>
                      <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
                          <ContactIdentity contact={ct} photo={contactPhoto(ct.number)} onAdFilter={pickAd} />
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
        </Box>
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
            {edit?.ad_referral ? <AdSourceDetails ad={edit.ad_referral} /> : <Alert severity="info" icon={false}>
              Kontak dari chat WhatsApp akan masuk otomatis. Form ini dipakai untuk menambah atau merapikan kontak manual.
            </Alert>}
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
