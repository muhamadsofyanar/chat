// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, FormControlLabel, IconButton, MenuItem, Stack, Switch, TextField, Tooltip, Typography, useMediaQuery } from '@mui/material';
import PlayIcon from '@mui/icons-material/PlayArrowRounded';
import PreviewIcon from '@mui/icons-material/WhatsApp';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import RefreshIcon from '@mui/icons-material/Refresh';
import { useFlow, useSaveFlow, useUploadFlowImage } from '../hooks';
import PageHeader from './PageHeader';
import { swalConfirm, swalToast } from '../services/swal';
import type { FlowOption } from '../types';
import FlowMenuEditor from './flow/FlowMenuEditor';
import FlowSimulator from './flow/FlowSimulator';
import FlowSettingsDialog from './flow/FlowSettingsDialog';
import FlowDraftPreview from './flow/FlowDraftPreview';
import FlowStep from './flow/FlowStep';
import {
  cloneDraft, draftFromFlow, draftKey, flowIssues, flowMenuEntries,
  flowPayload, nextFlowKey, pruneFlowBranch, removeFlowOption, restoreDraft,
  type FlowDraft, type FlowIssue,
} from './flow/flowDraft';

export default function FlowPanel({ agentId, agentName }: { agentId: number; agentName?: string }) {
  const query = useFlow(agentId);
  const parsed = useMemo(() => {
    if (!query.data) return null;
    try { return { saved: draftFromFlow(query.data), error: '' }; }
    catch (error) { return { saved: null, error: (error as Error).message }; }
  }, [query.data]);
  if (query.isPending) return <Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress aria-label="Memuat alur" /></Box>;
  if (query.isError || !parsed?.saved) return <Box>
    <PageHeader title="Alur Otomatis" />
    <Alert severity="error" action={<Button color="inherit" onClick={() => { void query.refetch(); }} startIcon={<RefreshIcon />}>Coba lagi</Button>}>
      {parsed?.error || 'Alur belum bisa dimuat. Data tersimpan tidak diganti.'}
    </Alert>
  </Box>;
  // Each primary number owns its editor and local draft, including pending saves.
  return <FlowWorkspace key={agentId} agentId={agentId} name={agentName?.trim() || 'Bisnis Anda'} saved={parsed.saved} imageBaseURL={query.data?.image_base_url || ''} />;
}

function FlowWorkspace({ agentId, name, saved, imageBaseURL }: { agentId: number; name: string; saved: FlowDraft; imageBaseURL: string }) {
  const saveFlow = useSaveFlow(agentId);
  const uploadImage = useUploadFlowImage(agentId);
  const busy = saveFlow.isPending || uploadImage.isPending;
  const [uploadError, setUploadError] = useState('');
  const storageKey = `wai_flow_draft_${agentId}`;
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return { draft: restoreDraft(raw, saved), notice: raw ? 'Draf dipulihkan.' : '' };
    } catch { return { draft: cloneDraft(saved), notice: 'Draf browser tidak dapat dibaca. Editor menampilkan versi tersimpan.' }; }
  });
  const [draft, setDraft] = useState(initial.draft);
  const [baseline, setBaseline] = useState(saved);
  const [notice, setNotice] = useState(initial.notice);
  const [storageError, setStorageError] = useState('');
  const [selected, setSelected] = useState(draft.root);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showIssues, setShowIssues] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [simulator, setSimulator] = useState<FlowDraft | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const sideBySide = useMediaQuery('(min-width: 1160px)');
  const editor = useRef<HTMLDivElement>(null);
  const triggerInput = useRef<HTMLInputElement>(null);
  const entries = flowMenuEntries(draft);
  const current = entries.find(entry => entry.id === selected) || entries[0];
  const nodeId = current.id;
  const issues = flowIssues(draft);
  const hasChanges = draftKey(draft) !== draftKey(baseline);
  const persist = (next: FlowDraft, savedDraft = baseline) => {
    try {
      if (draftKey(next) === draftKey(savedDraft)) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(next));
      setStorageError('');
    } catch { setStorageError('Browser tidak dapat menyimpan draf sementara. Simpan alur sebelum meninggalkan halaman.'); }
  };
  const change = (next: FlowDraft) => { setDraft(next); setSaveError(''); persist(next); };
  const scrollToEditor = (index?: number) => requestAnimationFrame(() => {
    const target = index === undefined ? editor.current : editor.current?.querySelector('[data-flow-option="' + index + '"]');
    target?.scrollIntoView({ block: 'start', behavior: 'instant' });
  });
  const navigate = (id: string) => { setSelected(id); setExpanded(null); setUploadError(''); scrollToEditor(); };
  const patchOption = (index: number, patch: Partial<FlowOption>) => change({ ...draft, nodes: { ...draft.nodes,
    [nodeId]: { ...draft.nodes[nodeId], options: draft.nodes[nodeId].options.map((option, i) => i === index ? { ...option, ...patch } : option) },
  } });
  const changeAction = async (index: number, action: FlowOption['action']) => {
    const previous = draft.nodes[nodeId].options[index];
    if (previous.action === action) return;
    if (action === 'goto') {
      if (entries.length >= 30) { swalToast('Maksimal 30 menu. Hapus menu yang tidak diperlukan dahulu.', 'error'); return; }
      if ((previous.reply?.trim() || previous.image) &&
        !await swalConfirm('Buka submenu?', 'Teks dan gambar balasan pada pilihan ini akan diganti dengan submenu baru.', 'Ganti', 'workspace')) return;
      const id = `n${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
      change({ ...draft, nodes: { ...draft.nodes,
        [nodeId]: { ...draft.nodes[nodeId], options: draft.nodes[nodeId].options.map((option, i) => i === index ? { ...option, action, reply: '', image: undefined, target: id } : option) },
        [id]: { message: 'Silakan pilih informasi yang dibutuhkan.', options: [] },
      } });
      return;
    }
    const reply = previous.reply?.trim() ? previous.reply : action === 'handoff' ? 'Saya teruskan ke tim CS agar bisa dibantu lebih lanjut.' : '';
    const next = pruneFlowBranch(draft, { ...draft, nodes: { ...draft.nodes,
      [nodeId]: { ...draft.nodes[nodeId], options: draft.nodes[nodeId].options.map((option, i) => i === index ? { ...option, action, reply, target: undefined } : option) },
    } }, previous.action === 'goto' ? previous.target : undefined);
    const removed = entries.length - Object.keys(next.nodes).length;
    if (removed && !await swalConfirm('Ganti tindakan pilihan ini?', `${removed} submenu yang terhubung beserta isinya akan dihapus dari draf.`, 'Ganti', 'workspace')) return;
    change(next);
  };
  const deleteOption = async (index: number) => {
    const next = removeFlowOption(draft, nodeId, index);
    const removed = entries.length - Object.keys(next.nodes).length;
    if (!await swalConfirm('Hapus pilihan ini?', removed ? `${removed} submenu yang terhubung beserta isinya akan dihapus dari draf.` : 'Perubahan berlaku setelah alur disimpan.', 'Hapus', 'workspace')) return;
    change(next); setExpanded(null);
  };
  const deleteDetached = async () => {
    if (current.connected || !await swalConfirm('Hapus menu yang tidak terhubung?', 'Menu ini dan bagian yang hanya terhubung melalui menu ini akan dihapus dari draf.', 'Hapus', 'workspace')) return;
    const nodes = Object.fromEntries(Object.entries(draft.nodes).filter(([id]) => id !== nodeId).map(([id, node]) => [id, { ...node, options: node.options.filter(option => option.action !== 'goto' || option.target !== nodeId) }]));
    change(pruneFlowBranch(draft, { ...draft, nodes }, nodeId)); navigate(draft.root);
  };
  const focusIssue = (issue: FlowIssue) => {
    if (issue.nodeId && draft.nodes[issue.nodeId]) {
      setUploadError('');
      setSelected(issue.nodeId); setExpanded(issue.optionIndex ?? null);
      scrollToEditor(issue.optionIndex);
    } else if (issue.field === 'trigger') triggerInput.current?.focus();
    else setSettingsOpen(true);
  };
  const validate = () => {
    setShowIssues(true);
    if (issues.length) { focusIssue(issues[0]); return false; }
    return true;
  };
  const save = async () => {
    if (!validate()) return;
    setSaveError('');
    try {
      const result = await saveFlow.mutateAsync(flowPayload(draft));
      const next = draftFromFlow(result.data);
      setDraft(next); setBaseline(next); persist(next, next); setNotice(''); setShowIssues(false);
      swalToast('Alur disimpan.');
    } catch (cause) { setSaveError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Alur belum berhasil disimpan. Draf tetap tersedia.'); }
  };
  const discard = async () => {
    if (!await swalConfirm('Batalkan perubahan?', 'Editor kembali ke versi terakhir yang disimpan.', 'Buang perubahan', 'workspace')) return;
    change(cloneDraft(baseline)); navigate(baseline.root); setNotice(''); setShowIssues(false);
  };
  const upload = async (index: number, file: File) => {
    setUploadError('');
    try { const image = await uploadImage.mutateAsync(file); patchOption(index, { image: image.image }); }
    catch (cause) { setUploadError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Gambar gagal diunggah. Coba lagi.'); }
  };
  const node = draft.nodes[nodeId];
  const editMenu = (patch: Partial<typeof node>) => change({
    ...draft, nodes: { ...draft.nodes, [nodeId]: { ...node, ...patch } },
  });
  const expand = (index: number | null) => { setExpanded(index); setUploadError(''); };
  const addChoice = () => {
    const index = node.options.length;
    editMenu({ options: [...node.options, { key: nextFlowKey(node.options), label: '', action: 'reply', reply: '' }] });
    expand(index);
    scrollToEditor(index);
  };
  const addExample = () => {
    if (node.options.length || nodeId !== draft.root) return;
    editMenu({ options: [
      { key: '1', label: '🕒 Jam buka', action: 'reply', reply: 'Kami buka *Senin–Sabtu*, pukul 09.00–17.00 WIB.' },
      { key: '2', label: '🛍️ Cara pesan', action: 'reply', reply: 'Kirim nama produk dan jumlah yang ingin dipesan. Kami akan membantu mengecek stoknya.' },
      { key: '3', label: 'Hubungi CS', action: 'handoff', reply: 'Baik, saya teruskan ke tim CS. Mohon tunggu sebentar, ya.' },
    ] });
    setNotice('Sesuaikan jam buka dan balasan contoh sebelum menyimpan.');
    expand(null);
  };
  const tryFlow = () => {
    setPreviewOpen(false);
    if (!busy && validate()) setSimulator(cloneDraft(draft));
  };
  const trigger = draft.trigger.trim();
  const triggerHint = !trigger ? 'Ketik kata untuk membuka menu.' : draft.matchType === 'prefix'
    ? `Menu terbuka jika pesan diawali “${trigger}”.` : draft.matchType === 'contains'
      ? `Menu terbuka jika pesan memuat “${trigger}”.` : `Pelanggan mengetik “${trigger}” untuk membuka menu.`;
  const enabledChanged = draft.enabled !== baseline.enabled;
  const state = enabledChanged ? (draft.enabled ? 'Aktif setelah disimpan' : 'Nonaktif setelah disimpan')
    : hasChanges ? 'Belum disimpan' : draft.nodes[draft.root].options.length ? 'Tersimpan' : 'Belum ada pilihan';
  const preview = <FlowDraftPreview name={name} draft={draft} nodeId={nodeId} selected={expanded} busy={busy}
    imageBaseURL={imageBaseURL} onSelect={expand} onTry={tryFlow} onClose={sideBySide ? undefined : () => setPreviewOpen(false)} />;
  const selector = entries.length > 1 && <TextField select size="small" label="Menu yang diedit" value={nodeId}
    onChange={event => navigate(event.target.value)} sx={{ width: { xs: '100%', sm: 215 }, minWidth: 0, maxWidth: '100%' }}
    slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxWidth: 'min(400px, calc(100vw - 32px))' } } } } } }}>
    {entries.map(entry => <MenuItem key={entry.id} value={entry.id} sx={{ pl: 1.5 + Math.min(entry.depth, 4) * 2, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
      {entry.title}{!entry.connected ? ' (belum terhubung)' : ''}
    </MenuItem>)}
  </TextField>;

  return <Box sx={{ maxWidth: 1176, mx: 'auto', minWidth: 0 }}>
    <PageHeader title="Alur Otomatis" dense compactMobile action={<>
      <Tooltip title="Pengaturan alur">
        <IconButton aria-label="Pengaturan alur" disabled={busy} onClick={() => setSettingsOpen(true)}>
          <SettingsIcon fontSize="small" />
        </IconButton>
      </Tooltip>
      <Button variant="outlined" startIcon={<PlayIcon />} disabled={busy} onClick={tryFlow}
        sx={{ px: { xs: 1.25, sm: 2.5 }, '@media (max-width: 359px)': { fontSize: 13, '& .MuiButton-startIcon': { display: 'none' } } }}>
        Coba alur
      </Button>
    </>} />
    {notice && <Alert severity="info" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
    {storageError && <Alert severity="warning" sx={{ mb: 2 }}>{storageError}</Alert>}
    {showIssues && issues.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>
      <Typography variant="body2" sx={{ fontWeight: 500 }}>Periksa {issues.length} bagian.</Typography>
      <Stack spacing={0.25}>{issues.map((issue, i) => <Button key={i} color="inherit" onClick={() => focusIssue(issue)}
        sx={{ justifyContent: 'flex-start', textAlign: 'left', minHeight: 32, px: 0 }}>{issue.message}</Button>)}</Stack>
    </Alert>}
    <Box sx={{ display: 'grid', alignItems: 'start', gridTemplateColumns: sideBySide ? 'minmax(0, 1fr) clamp(354px, 29vw, 416px)' : 'minmax(0, 1fr)', gap: 3 }}>
      <Box sx={{ minWidth: 0 }}>
        <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, minWidth: 0,
          '& input, & textarea': { scrollMarginTop: { xs: 125, lg: 40 }, scrollMarginBottom: '100px' } }}>
          <FlowStep step={1} title="Mulai percakapan" action={
            <FormControlLabel sx={{ m: 0, gap: .5 }} control={<Switch checked={draft.enabled}
              onChange={event => change({ ...draft, enabled: event.target.checked })} />}
              label={<Typography variant="body2" sx={{ fontWeight: 500 }}>{draft.enabled ? 'Alur aktif' : 'Alur nonaktif'}</Typography>} />
          }>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(170px, 36%) minmax(0, 1fr)' },
              alignItems: 'center', gap: { xs: .75, sm: 2 } }}>
              <TextField size="small" fullWidth label="Kata pemicu" value={draft.trigger} inputRef={triggerInput}
                onChange={event => change({ ...draft, trigger: event.target.value })}
                error={showIssues && issues.some(issue => issue.field === 'trigger')} placeholder="menu" />
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, overflowWrap: 'anywhere' }}>{triggerHint}</Typography>
            </Box>
          </FlowStep>
          <Box ref={editor} sx={{ mt: 2, scrollMarginTop: 16 }}>
            {nodeId !== draft.root && <Button size="small" startIcon={<ArrowBackIcon />} onClick={() => navigate(draft.root)} sx={{ mb: 1 }}>Menu utama</Button>}
            {!current.connected && <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => { void deleteDetached(); }}>Hapus menu</Button>}>Menu belum terhubung.</Alert>}
            <FlowMenuEditor key={nodeId} draft={draft} nodeId={nodeId} expanded={expanded} issues={showIssues ? issues : []}
              selector={selector} imageBaseURL={imageBaseURL} uploading={uploadImage.isPending} uploadError={uploadError}
              onExpand={expand} onNavigate={navigate} onMessage={message => editMenu({ message })}
              onDisplayMode={displayMode => change({ ...draft, displayMode })}
              onOption={patchOption} onAction={changeAction} onDelete={deleteOption} onUpload={upload} onAdd={addChoice} onExample={addExample} />
          </Box>
        </Box>
        <Box sx={{ mt: 1.5, py: 1, px: { xs: 1.5, sm: 2 }, position: 'sticky', bottom: 0, bgcolor: 'background.paper',
          borderTop: '1px solid', borderColor: 'divider', zIndex: 2, mx: { xs: -2, sm: -2, lg: 0 },
          pb: 'max(8px, env(safe-area-inset-bottom))' }}>
          {saveError && <Alert severity="error" sx={{ mb: 1 }}>{saveError}</Alert>}
          <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', gap: { xs: .25, sm: 1 }, justifyContent: 'flex-end',
            '& .MuiButton-root': { px: { xs: 1.25, sm: 2.25 } },
            '@media (max-width: 359px)': { '& .MuiButton-root': { fontSize: 13, px: 1 } } }}>
            {!sideBySide && <Button startIcon={<PreviewIcon />} disabled={busy} onClick={() => setPreviewOpen(true)} sx={{ mr: 'auto' }}>Pratinjau</Button>}
            <Typography variant="body2" role="status" color={hasChanges ? 'warning.main' : 'text.secondary'} sx={{
              fontSize: 13, mr: sideBySide ? 'auto' : 0, display: { xs: enabledChanged ? 'block' : 'none', sm: 'block' },
              '@media (max-width: 599px)': { width: '100%', order: -1, textAlign: 'right', pr: 1 },
            }}>{state}</Typography>
            {hasChanges && <Button size="small" color="inherit" disabled={busy} onClick={discard}>Batalkan</Button>}
            <Button variant="contained" startIcon={saveFlow.isPending ? <CircularProgress size={18} color="inherit" /> : undefined}
              disabled={!hasChanges || busy} onClick={save}>{saveFlow.isPending ? 'Menyimpan…' : 'Simpan alur'}</Button>
          </Stack>
        </Box>
      </Box>
      {sideBySide && preview}
    </Box>
    {!sideBySide && previewOpen && preview}
    {settingsOpen && <FlowSettingsDialog draft={draft} onChange={change} onClose={() => setSettingsOpen(false)} />}
    {simulator && <FlowSimulator agentId={agentId} name={name} draft={simulator} onClose={() => setSimulator(null)} />}
  </Box>;
}
