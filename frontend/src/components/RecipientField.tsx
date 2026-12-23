// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useEffect, useMemo, useState } from 'react';
import { TextField, Button, Stack, Typography, Menu, MenuItem, CircularProgress, Box, IconButton, InputAdornment, Chip, Table, TableHead, TableRow, TableCell, TableBody } from '@mui/material';
import ForumIcon from '@mui/icons-material/ForumOutlined';
import ContactsIcon from '@mui/icons-material/ContactsOutlined';
import GroupsIcon from '@mui/icons-material/GroupsOutlined';
import LabelIcon from '@mui/icons-material/LabelOutlined';
import CloseIcon from '@mui/icons-material/Close';
import SearchIcon from '@mui/icons-material/Search';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHighOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFileOutlined';
import RecipientImportDialog from './RecipientImportDialog';
import RecipientExampleDownloads from './RecipientExampleDownloads';
import { useChatContacts, useWAContacts, useGroups, useGroupMembers, useLabels, useLabelContacts, useCheckNumbers } from '../hooks';
import { PHONE_INPUT_HINT } from '../services/phone';
import { analyzeRecipients, mergeWhatsAppRecipients, parseRecipientLine, serializeRecipients } from '../services/recipients';
import { recipientVariableKeys } from '../services/messageVariables';
import type { WAGroup, LabelInfo } from '../types';

type Contact = { number: string; name: string };

const PREVIEW_CAP = 300; // batas baris yang dirender agar daftar besar tetap ringan

export default function RecipientField({ agentId, value, onChange, error, compact = false, onLoadingChange, customVariables = false }: {
  agentId: number; value: string; onChange: (v: string) => void; error?: string; compact?: boolean;
  onLoadingChange?: (loading: boolean) => void;
  customVariables?: boolean;
}) {
  const chatContacts = useChatContacts(agentId);
  const waContacts = useWAContacts(agentId);
  const groups = useGroups(agentId);
  const groupMembers = useGroupMembers(agentId);
  const labels = useLabels(agentId);
  const labelContacts = useLabelContacts(agentId);
  const checkNumbers = useCheckNumbers(agentId);

  const [note, setNote] = useState('');
  const [noteWarn, setNoteWarn] = useState(false);
  const [unregistered, setUnregistered] = useState<string[]>([]);
  const [groupList, setGroupList] = useState<WAGroup[]>([]);
  const [labelList, setLabelList] = useState<LabelInfo[]>([]);
  const [groupAnchor, setGroupAnchor] = useState<null | HTMLElement>(null);
  const [labelAnchor, setLabelAnchor] = useState<null | HTMLElement>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [filter, setFilter] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [sourceAnchor, setSourceAnchor] = useState<HTMLElement | null>(null);
  const sourceBusy = chatContacts.isPending || waContacts.isPending || groups.isPending || groupMembers.isPending || labels.isPending || labelContacts.isPending || checkNumbers.isPending;
  useEffect(() => { onLoadingChange?.(sourceBusy); return () => onLoadingChange?.(false); }, [sourceBusy, onLoadingChange]);

  // Parse isi kotak jadi daftar penerima (nomor dinormalkan), buang duplikat & baris tak valid.
  const rawLines = useMemo(() => value.split('\n').map(l => l.trim()).filter(Boolean), [value]);
  const { recipients, invalid, duplicate: dupCount } = useMemo(() => analyzeRecipients(value), [value]);
  const variableKeys = recipientVariableKeys(recipients);

  const f = filter.trim().toLowerCase();
  const filtered = f ? recipients.filter(r => r.name.toLowerCase().includes(f) || r.number.includes(f)) : recipients;
  const shown = filtered.slice(0, PREVIEW_CAP);
  const capped = filtered.length - shown.length;
  const unregSet = new Set(unregistered);

  const removeNumber = (num: string) => {
    if (variableKeys.length) { onChange(serializeRecipients(recipients.filter(r => r.number !== num))); return; }
    const kept = rawLines.filter(line => parseRecipientLine(line).number !== num);
    onChange(kept.join('\n'));
  };
  const clearAll = () => { onChange(''); setNote(''); setFilter(''); setUnregistered([]); };

  // Cek ke server WhatsApp nomor mana yang benar terdaftar (kurangi gagal-kirim & risiko ban).
  const runCheck = async () => {
    if (recipients.length === 0) return;
    try {
      const res = await checkNumbers.mutateAsync(recipients.map(r => r.number));
      setUnregistered(res.not_registered);
      setNoteWarn(res.not_registered.length > 0);
      setNote(`${res.registered_count}/${res.total} nomor terdaftar di WhatsApp`
        + (res.not_registered.length > 0 ? ` · ${res.not_registered.length} tidak terdaftar` : ' · semua valid'));
    } catch {
      setNoteWarn(true);
    setNote('Gagal mengecek nomor. Pastikan WhatsApp terhubung.');
    }
  };
  const removeUnregistered = () => {
    const set = new Set(unregistered);
    onChange(variableKeys.length ? serializeRecipients(recipients.filter(r => !set.has(r.number))) : rawLines.filter(line => !set.has(parseRecipientLine(line).number)).join('\n'));
    setUnregistered([]);
    setNoteWarn(false);
    setNote('Nomor tidak terdaftar dibuang.');
  };

  const formatRecipients = () => {
    if (recipients.length === 0) return;
    onChange(serializeRecipients(recipients));
    setNoteWarn(invalid > 0);
    setNote([
      `${recipients.length} nomor dirapikan`,
      dupCount > 0 ? `${dupCount} duplikat digabung` : '',
      invalid > 0 ? `${invalid} baris tidak valid dibuang` : '',
    ].filter(Boolean).join(' · ') + '.');
  };

  const merge = (list: Contact[], label: string, warm = false) => {
    onChange(mergeWhatsAppRecipients(value, list));
    setNoteWarn(!warm && !compact);
    setNote(warm || compact
      ? `${list.length} kontak dari ${label} dimuat.`
      : `${list.length} kontak dari ${label} ditambahkan — belum tentu pernah berinteraksi, risiko pembatasan lebih tinggi.`);
  };

  const loadContacts = async (load: () => Promise<Contact[]>, label: string, warm = false) => {
    setSourceAnchor(null);
    try { merge(await load(), label, warm); }
    catch (cause) { setNoteWarn(true); setNote((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Kontak belum bisa dimuat. Pastikan WhatsApp terhubung.'); }
  };

  const openGroups = async (e: React.MouseEvent<HTMLElement>) => {
    const target = (compact && sourceAnchor) || e.currentTarget;
    try { const g = await groups.mutateAsync(); setGroupList(g); setGroupAnchor(target); }
    catch { setNoteWarn(true); setNote('Grup belum bisa dimuat. Pastikan WhatsApp terhubung.'); }
  };
  const openLabels = async (e: React.MouseEvent<HTMLElement>) => {
    const target = (compact && sourceAnchor) || e.currentTarget;
    try { const l = await labels.mutateAsync(); setLabelList(l); setLabelAnchor(target); }
    catch { setNoteWarn(true); setNote('Label belum bisa dimuat.'); }
  };

  const formatButton = <Button size="small" variant="outlined" startIcon={<AutoFixHighIcon fontSize="small" />}
      disabled={recipients.length === 0} onClick={formatRecipients}
      sx={{
        whiteSpace: 'nowrap', minHeight: 28, bgcolor: 'background.paper', borderColor: 'divider', color: 'text.primary',
        '&:hover': { bgcolor: 'action.hover', borderColor: 'primary.main' },
        '&.Mui-disabled': { bgcolor: 'action.selected', borderColor: 'divider', color: 'text.secondary' },
      }}>
      Format otomatis
    </Button>;

  return (
    <Box component="fieldset" disabled={sourceBusy} sx={{ border: 0, p: 0, m: 0, minWidth: 0 }}>
      {compact && <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 2 }}>
        <Button size="small" variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)}>Impor CSV/XLSX</Button>
        <Button size="small" variant="outlined" startIcon={sourceBusy ? <CircularProgress size={16} /> : <ContactsIcon />} onClick={event => setSourceAnchor(event.currentTarget)}>Ambil dari WhatsApp</Button>
      </Stack>}
      {customVariables && <Stack spacing={.75} sx={{ mb: 1.5 }}>
        <Typography variant="body2" color="text.secondary">Gunakan satu baris per penerima. Kolom seperti Paket bisa dipakai sebagai {'{paket}'} di pesan.</Typography>
        <RecipientExampleDownloads customVariables />
      </Stack>}
      <TextField fullWidth multiline rows={customVariables ? 3 : 4} value={value} onChange={e => { onChange(e.target.value); setUnregistered([]); setNote(''); }}
        label={customVariables ? 'Tempel data penerima' : compact ? 'Nomor penerima' : undefined}
        placeholder={customVariables ? 'nomor,nama,paket,tagihan\n081234567890,Budi,Reguler,Rp5000000' : '081234567890,Budi\n+65 8123 4567,Alex\n+81 90 1234 5678,Yuki'} error={!!error} helperText={error || (customVariables ? 'Sertakan judul kolom saat menempel tabel dari Excel.' : compact ? 'Satu nomor per baris. Untuk nomor luar negeri, gunakan +kode negara.' : PHONE_INPUT_HINT)} sx={{ mb: 1 }}
        slotProps={{
          input: {
            endAdornment: (
              !customVariables && <InputAdornment position="end" sx={{ alignSelf: 'flex-start', mt: -0.25, mr: -0.75 }}>
                {formatButton}
              </InputAdornment>
            ),
          },
        }} />
      {customVariables && <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: .5 }}>{formatButton}</Box>}
      {!compact && <Box sx={{ p: 1, mb: 0.5, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'action.hover' }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 0.75 }}>
          <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.primary' }}>Ambil penerima dari</Typography>
          <Chip size="small" label="Pernah chat disarankan" color="success" variant="outlined" />
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 0.75 }}>
          <Button size="small" variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)} sx={{ gridColumn: '1 / -1', bgcolor: 'background.paper' }}>
            Impor CSV/XLSX
          </Button>
          <Button size="small" variant="contained" color="success" disabled={chatContacts.isPending}
            startIcon={chatContacts.isPending ? <CircularProgress size={14} color="inherit" /> : <ForumIcon />}
            onClick={() => void loadContacts(() => chatContacts.mutateAsync(), 'pernah chat', true)} sx={{ minWidth: 0 }}>
            Pernah chat
          </Button>
          <Button size="small" variant="outlined" color="inherit" disabled={waContacts.isPending}
            startIcon={waContacts.isPending ? <CircularProgress size={14} /> : <ContactsIcon />}
            onClick={() => void loadContacts(() => waContacts.mutateAsync(), 'kontak WhatsApp')} sx={{ minWidth: 0, bgcolor: 'background.paper' }}>
            Kontak WA
          </Button>
          <Button size="small" variant="outlined" color="inherit" disabled={groups.isPending}
            startIcon={groups.isPending ? <CircularProgress size={14} /> : <GroupsIcon />}
            onClick={openGroups} sx={{ minWidth: 0, bgcolor: 'background.paper' }}>
            Grup WA
          </Button>
          <Button size="small" variant="outlined" color="inherit" disabled={labels.isPending}
            startIcon={labels.isPending ? <CircularProgress size={14} /> : <LabelIcon />}
            onClick={openLabels} sx={{ minWidth: 0, bgcolor: 'background.paper' }}>
            Label WA
          </Button>
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
          Sumber lain mungkin berisi kontak yang belum pernah berinteraksi dengan nomor Anda.
        </Typography>
      </Box>}
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        Nama dari WhatsApp mengikuti kontak tersimpan. Nama dan variabel dari file mengikuti data yang Anda impor.
      </Typography>
      {note && <Typography variant="caption" color={noteWarn ? 'warning.main' : 'success.main'} sx={{ display: 'block' }}>{note}</Typography>}

      {/* Pratinjau daftar target */}
      {recipients.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <Stack direction="row" sx={{ alignItems: 'center', gap: 1, mb: 0.5, flexWrap: 'wrap' }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'success.main' }}>
              {recipients.length} nomor unik
            </Typography>
            {dupCount > 0 && <Typography variant="caption" color="text.secondary">· {dupCount} duplikat digabung{customVariables && ', data pertama dipakai'}</Typography>}
            {invalid > 0 && <Typography variant="caption" color="warning.main">· {invalid} baris tak valid</Typography>}
            <Box sx={{ flex: 1 }} />
            {checkNumbers.isPending ? (
              <Stack direction="row" sx={{ alignItems: 'center', gap: 0.5 }}>
                <CircularProgress size={12} /><Typography variant="caption" color="text.secondary">Cek…</Typography>
              </Stack>
            ) : (
              <Button size="small" onClick={() => void runCheck()}>Cek terdaftar WA</Button>
            )}
            {unregistered.length > 0 && (
              <Button size="small" color="warning" onClick={removeUnregistered}>
                Buang {unregistered.length} tak terdaftar
              </Button>
            )}
            <Button size="small" color="error" onClick={clearAll}>Kosongkan</Button>
            <Button size="small"
              onClick={() => setShowPreview(v => !v)}>
              {showPreview ? 'Sembunyikan' : 'Tampilkan'}
            </Button>
          </Stack>

          {showPreview && (
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 0.5 }}>
              {recipients.length > 8 && (
                <TextField size="small" fullWidth placeholder="Cari nama atau nomor…" value={filter}
                  onChange={e => setFilter(e.target.value)} sx={{ mb: 0.5 }}
                  slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }} />
              )}
              <Box sx={{ maxHeight: customVariables ? 260 : 200, overflow: 'auto', maxWidth: '100%' }}>
                {shown.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 1, display: 'block' }}>Tidak ada yang cocok.</Typography>
                ) : customVariables ? <Table size="small" stickyHeader aria-label="Data penerima dan variabel">
                  <TableHead><TableRow><TableCell>Nama</TableCell><TableCell>Nomor</TableCell>{variableKeys.map(key => <TableCell key={key} sx={{ whiteSpace: 'nowrap' }}>{`{${key}}`}</TableCell>)}<TableCell /></TableRow></TableHead>
                  <TableBody>{shown.map(r => <TableRow key={r.number}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.name || 'kak'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', color: unregSet.has(r.number) ? 'warning.main' : 'text.primary' }}>
                      {r.number}
                      {unregSet.has(r.number) && <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>Tidak terdaftar WA</Typography>}
                    </TableCell>
                    {variableKeys.map(key => <TableCell key={key} sx={{ minWidth: 140, maxWidth: 240, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{r.variables?.[key] || <Typography variant="caption" color="text.secondary">Belum diisi</Typography>}</TableCell>)}
                    <TableCell><IconButton size="small" aria-label={`Hapus penerima ${r.name || r.number}`} onClick={() => removeNumber(r.number)}><CloseIcon sx={{ fontSize: 16 }} /></IconButton></TableCell>
                  </TableRow>)}</TableBody>
                </Table> : shown.map(r => (
                  <Stack key={r.number} direction="row" sx={{ alignItems: 'center', gap: 1, px: 1, py: 0.4, borderRadius: 0.5, '&:hover': { bgcolor: 'action.hover' } }}>
                    <Typography variant="body2" color={unregSet.has(r.number) ? 'warning.main' : 'text.primary'}
                      sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.name ? <>{r.name} <Typography component="span" variant="caption" color="text.secondary">· {r.number}</Typography></> : r.number}
                      {unregSet.has(r.number) && <Typography component="span" variant="caption" color="warning.main"> · tidak terdaftar</Typography>}
                      {customVariables && r.variables && <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis' }}>{Object.entries(r.variables).map(([key, val]) => `${key}: ${val || '(kosong)'}`).join(' · ')}</Typography>}
                    </Typography>
                    <IconButton size="small" aria-label="Hapus nomor" onClick={() => removeNumber(r.number)} sx={{ p: 0.25 }}>
                      <CloseIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Stack>
                ))}
                {capped > 0 && (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 1, display: 'block' }}>
                    … dan {capped} lainnya. Pakai kotak cari untuk mempersempit.
                  </Typography>
                )}
              </Box>
            </Box>
          )}
        </Box>
      )}

      <Menu anchorEl={sourceAnchor} open={!!sourceAnchor} onClose={() => setSourceAnchor(null)}>
        <MenuItem onClick={() => void loadContacts(() => chatContacts.mutateAsync(), 'pernah chat', true)}><ForumIcon fontSize="small" sx={{ mr: 1 }} />Pernah chat</MenuItem>
        <MenuItem onClick={() => void loadContacts(() => waContacts.mutateAsync(), 'kontak WhatsApp')}><ContactsIcon fontSize="small" sx={{ mr: 1 }} />Kontak WA</MenuItem>
        <MenuItem onClick={event => { setSourceAnchor(null); void openGroups(event); }}><GroupsIcon fontSize="small" sx={{ mr: 1 }} />Anggota grup</MenuItem>
        <MenuItem onClick={event => { setSourceAnchor(null); void openLabels(event); }}><LabelIcon fontSize="small" sx={{ mr: 1 }} />Label WA</MenuItem>
      </Menu>
      <Menu anchorEl={groupAnchor} open={!!groupAnchor} onClose={() => setGroupAnchor(null)}>
        {groupList.length === 0 && <MenuItem disabled>Tidak ada grup</MenuItem>}
        {groupList.map(g => (
          <MenuItem key={g.jid} onClick={() => { setGroupAnchor(null); void loadContacts(() => groupMembers.mutateAsync(g.jid), `grup ${g.name}`); }}>
            {g.name || g.jid} · {g.participants} anggota
          </MenuItem>
        ))}
      </Menu>
      <Menu anchorEl={labelAnchor} open={!!labelAnchor} onClose={() => setLabelAnchor(null)}>
        {labelList.length === 0 && <MenuItem disabled>Tidak ada label (akun Business?)</MenuItem>}
        {labelList.map(l => (
          <MenuItem key={l.label_id} onClick={() => { setLabelAnchor(null); void loadContacts(() => labelContacts.mutateAsync(l.label_id), `label ${l.name}`); }}>
            {l.name} · {l.count} kontak
          </MenuItem>
        ))}
      </Menu>
      {importOpen && <RecipientImportDialog existing={value} customVariables={customVariables} onClose={() => setImportOpen(false)} onApply={(next, count) => {
        onChange(next); setNoteWarn(false); setNote(`${count} penerima dari file ditambahkan.`);
      }} />}
    </Box>
  );
}
