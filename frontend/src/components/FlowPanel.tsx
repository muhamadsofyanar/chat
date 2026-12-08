// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Card, CircularProgress, FormControlLabel, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import SaveIcon from '@mui/icons-material/SaveOutlined';
import PlayIcon from '@mui/icons-material/PlayArrowOutlined';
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
import {
  cloneDraft, draftFromFlow, draftKey, flowIssues, flowMenuEntries,
  flowPayload, nextFlowKey, pruneFlowBranch, removeFlowOption, restoreDraft,
  type FlowDraft, type FlowIssue,
} from './flow/flowDraft';

export default function FlowPanel({ agentId }: { agentId: number }) {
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
  return <FlowWorkspace key={agentId} agentId={agentId} saved={parsed.saved} imageBaseURL={query.data?.image_base_url || ''} />;
}

function FlowWorkspace({ agentId, saved, imageBaseURL }: { agentId: number; saved: FlowDraft; imageBaseURL: string }) {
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
  const navigate = (id: string) => { setSelected(id); setExpanded(null); setUploadError(''); };
  const patchOption = (index: number, patch: Partial<FlowOption>) => change({ ...draft, nodes: { ...draft.nodes,
    [nodeId]: { ...draft.nodes[nodeId], options: draft.nodes[nodeId].options.map((option, i) => i === index ? { ...option, ...patch } : option) },
  } });
  const changeAction = async (index: number, action: FlowOption['action']) => {
    const previous = draft.nodes[nodeId].options[index];
    if (previous.action === action) return;
    if (action === 'goto') {
      if (entries.length >= 30) { swalToast('Maksimal 30 menu. Hapus menu yang tidak diperlukan dahulu.', 'error'); return; }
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
    if (removed && !await swalConfirm('Ganti tindakan pilihan ini?', `${removed} submenu yang terhubung beserta isinya akan dihapus dari draf.`)) return;
    change(next);
  };
  const deleteOption = async (index: number) => {
    const next = removeFlowOption(draft, nodeId, index);
    const removed = entries.length - Object.keys(next.nodes).length;
    if (!await swalConfirm('Hapus pilihan ini?', removed ? `${removed} submenu yang terhubung beserta isinya akan dihapus dari draf.` : 'Pilihan ini akan dihapus dari draf. Perubahan berlaku setelah disimpan.')) return;
    change(next); setExpanded(null);
  };
  const deleteDetached = async () => {
    if (current.connected || !await swalConfirm('Hapus menu yang tidak terhubung?', 'Menu ini dan bagian yang hanya terhubung melalui menu ini akan dihapus dari draf.')) return;
    const nodes = Object.fromEntries(Object.entries(draft.nodes).filter(([id]) => id !== nodeId).map(([id, node]) => [id, { ...node, options: node.options.filter(option => option.action !== 'goto' || option.target !== nodeId) }]));
    change(pruneFlowBranch(draft, { ...draft, nodes }, nodeId)); navigate(draft.root);
  };
  const focusIssue = (issue: FlowIssue) => {
    if (issue.nodeId && draft.nodes[issue.nodeId]) {
      setSelected(issue.nodeId); setExpanded(issue.optionIndex ?? null);
      requestAnimationFrame(() => editor.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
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
    if (!await swalConfirm('Batalkan perubahan?', 'Editor kembali ke versi terakhir yang disimpan.')) return;
    change(cloneDraft(baseline)); navigate(baseline.root); setNotice(''); setShowIssues(false);
  };
  const upload = async (index: number, file: File) => {
    setUploadError('');
    try { const image = await uploadImage.mutateAsync(file); patchOption(index, { image: image.image }); }
    catch (cause) { setUploadError((cause as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Gambar gagal diunggah. Coba lagi.'); }
  };
  return <Box sx={{ maxWidth: 1280, mx: 'auto' }}>
    <PageHeader title="Alur Otomatis" subtitle="Balasan berdasarkan pilihan pelanggan."
      action={<>
        <Button color="inherit" startIcon={<SettingsIcon />} disabled={busy} onClick={() => setSettingsOpen(true)}>Pengaturan</Button>
        <Button variant="outlined" startIcon={<PlayIcon />} disabled={busy} onClick={() => { if (validate()) setSimulator(cloneDraft(draft)); }}>Coba alur</Button>
      </>} />
    {notice && <Alert severity="info" onClose={() => setNotice('')} sx={{ mb: 2 }}>{notice}</Alert>}
    {storageError && <Alert severity="warning" sx={{ mb: 2 }}>{storageError}</Alert>}
    {showIssues && issues.length > 0 && <Alert severity="warning" sx={{ mb: 2 }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>Periksa {issues.length} bagian.</Typography>
      <Stack spacing={0.25}>{issues.map((issue, i) => <Button key={i} color="inherit" onClick={() => focusIssue(issue)} sx={{ justifyContent: 'flex-start', textAlign: 'left', minHeight: 32 }}>{issue.message}</Button>)}</Stack>
    </Alert>}
    <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
      <Card sx={{ overflow: 'visible' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: { xs: 2, sm: 2.5 }, alignItems: { sm: 'center' }, borderBottom: '1px solid', borderColor: 'divider' }}>
          <FormControlLabel sx={{ m: 0, minWidth: 140 }} control={<Switch checked={draft.enabled} onChange={event => change({ ...draft, enabled: event.target.checked })} />}
            label={<Typography variant="body2" sx={{ fontWeight: 600 }}>{draft.enabled ? 'Alur aktif' : 'Alur nonaktif'}</Typography>} />
          <TextField size="small" label="Kata pemicu" value={draft.trigger} inputRef={triggerInput} onChange={event => change({ ...draft, trigger: event.target.value })}
            error={showIssues && issues.some(issue => issue.field === 'trigger')} sx={{ width: { xs: '100%', sm: 240 }, ml: { sm: 'auto !important' } }} placeholder="menu" />
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 320px' } }}>
          <Box ref={editor} sx={{ minWidth: 0, p: { xs: 2, sm: 3 } }}>
            <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2.5 }}>
              {entries.length > 1 ? <TextField select size="small" label="Menu yang diedit" value={nodeId} onChange={event => navigate(event.target.value)} sx={{ flex: 1, maxWidth: 300 }}>
                {entries.map(entry => <MenuItem key={entry.id} value={entry.id}>{'　'.repeat(Math.min(entry.depth, 3))}{entry.title}{!entry.connected ? ' (belum terhubung)' : ''}</MenuItem>)}
              </TextField> : <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Menu utama</Typography>}
            </Stack>
            {nodeId !== draft.root && <Button size="small" color="inherit" startIcon={<ArrowBackIcon />} onClick={() => navigate(draft.root)} sx={{ mb: 2 }}>Menu utama</Button>}
            {!current.connected && <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => { void deleteDetached(); }}>Hapus menu</Button>}>Menu belum terhubung.</Alert>}
            <FlowMenuEditor key={nodeId} draft={draft} nodeId={nodeId} expanded={expanded} issues={showIssues ? issues : []}
              imageBaseURL={imageBaseURL} uploading={uploadImage.isPending} uploadError={uploadError}
              onExpand={index => { setExpanded(index); setUploadError(''); }} onNavigate={navigate}
              onMessage={message => change({ ...draft, nodes: { ...draft.nodes, [nodeId]: { ...draft.nodes[nodeId], message } } })}
              onDisplayMode={displayMode => change({ ...draft, displayMode })}
              onOption={patchOption} onAction={(index, action) => { void changeAction(index, action); }} onDelete={index => { void deleteOption(index); }}
              onUpload={(index, file) => { void upload(index, file); }}
              onAdd={() => { const node = draft.nodes[nodeId]; change({ ...draft, nodes: { ...draft.nodes, [nodeId]: { ...node, options: [...node.options, { key: nextFlowKey(node.options), label: '', action: 'reply', reply: '' }] } } }); setExpanded(node.options.length); setUploadError(''); }} />
          </Box>
          <Box sx={{ display: { xs: 'none', lg: 'block' }, borderLeft: '1px solid', borderColor: 'divider', minWidth: 0 }}>
            <FlowDraftPreview draft={draft} nodeId={nodeId} selected={expanded} imageBaseURL={imageBaseURL} onSelect={setExpanded} />
          </Box>
        </Box>
      </Card>
    </Box>
    {saveError && <Alert severity="error" sx={{ mt: 2 }}>{saveError}</Alert>}
    <Stack direction="row" spacing={1} sx={{ mt: 2, p: 1.5, alignItems: 'center', justifyContent: 'space-between', position: 'sticky', bottom: 8, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, zIndex: 2 }}>
      <Typography variant="caption" color={hasChanges ? 'warning.main' : 'text.secondary'} sx={{ mr: 'auto' }}>{hasChanges ? 'Belum disimpan' : 'Tersimpan'}</Typography>
      {hasChanges && <Button size="small" color="inherit" disabled={busy} onClick={() => { void discard(); }}>Batalkan</Button>}
      <Button variant="contained" startIcon={saveFlow.isPending ? <CircularProgress size={18} color="inherit" /> : <SaveIcon />} disabled={!hasChanges || busy} onClick={() => { void save(); }}>{saveFlow.isPending ? 'Menyimpan…' : 'Simpan alur'}</Button>
    </Stack>
    {settingsOpen && <FlowSettingsDialog draft={draft} onChange={change} onClose={() => setSettingsOpen(false)} />}
    {simulator && <FlowSimulator agentId={agentId} draft={simulator} onClose={() => setSimulator(null)} />}
  </Box>;
}
