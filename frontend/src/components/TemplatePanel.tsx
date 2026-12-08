// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useState } from 'react';
import { Alert, Box, Button, Chip, CircularProgress, IconButton, Menu, MenuItem, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import TemplateIcon from '@mui/icons-material/TextSnippetOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import MoreIcon from '@mui/icons-material/MoreVert';
import { useTemplates, useDeleteTemplate } from '../hooks';
import type { Template } from '../types';
import { swalConfirm, swalToast } from '../services/swal';
import PageHeader from './PageHeader';
import PageToolbar from './common/PageToolbar';
import DataTable from './common/DataTable';
import EmptyState from './common/EmptyState';
import TemplatePreviewDialog from './TemplatePreviewDialog';
import TemplateEditor from './templates/TemplateEditor';

export default function TemplatePanel({ agentId }: { agentId: number }) {
  const { data: templates = [], isLoading, isError, refetch } = useTemplates(agentId);
  const del = useDeleteTemplate(agentId);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'text' | 'media'>('all');
  const [editing, setEditing] = useState<{ template: Partial<Template>; duplicate?: boolean } | null>(null);
  const [preview, setPreview] = useState<Template | null>(null);
  const [menu, setMenu] = useState<{ anchor: HTMLElement; template: Template } | null>(null);
  const filtered = templates.filter(t => `${t.title} ${t.body} ${t.file_name || ''}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === 'all' || (filter === 'media' ? !!t.file_name : !t.file_name)));
  const remove = async (template: Template) => {
    setMenu(null);
    if (!await swalConfirm('Hapus template ini?', template.title)) return;
    try { await del.mutateAsync(template.id); swalToast('Template dihapus.'); }
    catch { swalToast('Template gagal dihapus. Coba lagi.', 'error'); }
  };
  const actions = (t: Template) => <Stack direction="row" sx={{ justifyContent: 'flex-end', flexShrink: 0 }}>
    <Tooltip title="Pratinjau"><IconButton aria-label={`Preview ${t.title}`} onClick={() => setPreview(t)}><VisibilityIcon fontSize="small" /></IconButton></Tooltip>
    <Tooltip title="Opsi template"><IconButton aria-label={`Opsi ${t.title}`} onClick={e => setMenu({ anchor: e.currentTarget, template: t })}><MoreIcon fontSize="small" /></IconButton></Tooltip>
  </Stack>;
  const content = (t: Template) => <Box sx={{ minWidth: 0 }}>
    <Button color="inherit" onClick={() => setPreview(t)} sx={{ p: 0, minHeight: 24, justifyContent: 'flex-start', fontWeight: 600, maxWidth: '100%', textAlign: 'left' }}>{t.title}</Button>
    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{t.body}</Typography>
    {t.file_name && <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: .5, mt: .75 }}><AttachFileIcon sx={{ fontSize: 14, flexShrink: 0 }} /><Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.file_name}</Box></Typography>}
  </Box>;
  return <Box>
    <PageHeader title="Template Pesan" subtitle="Pesan siap pakai untuk Inbox dan kampanye."
      action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({ template: {} })}>Tambah template</Button>} />
    {isLoading ? <Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress /></Box>
      : isError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void refetch()}>Coba lagi</Button>}>Template belum dapat dimuat.</Alert>
      : !templates.length ? <EmptyState icon={<TemplateIcon sx={{ fontSize: 36 }} />} title="Belum ada template" description="Buat pesan yang sering Anda kirim." />
      : <>
        <PageToolbar search={search} onSearch={setSearch} placeholder="Cari template" count={`${filtered.length} template`}>
          <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, value) => { if (value) setFilter(value); }} aria-label="Jenis template">
            <ToggleButton value="all">Semua</ToggleButton><ToggleButton value="text">Teks</ToggleButton><ToggleButton value="media">Lampiran</ToggleButton>
          </ToggleButtonGroup>
        </PageToolbar>
        <Box sx={{ display: { xs: 'none', sm: 'block' } }}><DataTable rows={filtered} rowKey={t => t.id} label="Daftar template pesan" emptyText="Template tidak ditemukan."
          columns={[{ id: 'message', label: 'Template', render: content },
            { id: 'type', label: 'Jenis', width: 125, render: t => <Chip size="small" variant="outlined" label={!t.file_name ? 'Teks' : ({ image: 'Gambar', video: 'Video', audio: 'Audio' }[t.media_type || ''] || 'Dokumen')} /> },
            { id: 'actions', label: '', width: 110, align: 'right', render: actions }]} /></Box>
        <Stack spacing={1} sx={{ display: { xs: 'flex', sm: 'none' } }}>{filtered.map(t => <Box key={t.id} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 1, bgcolor: 'background.paper' }}>
          {content(t)}{actions(t)}
        </Box>)}{!filtered.length && <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>Template tidak ditemukan.</Typography>}</Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>Ketik / di Inbox untuk memilih template.</Typography>
      </>}
    <Menu anchorEl={menu?.anchor} open={!!menu} onClose={() => setMenu(null)}>
      <MenuItem onClick={() => { if (menu) setEditing({ template: menu.template }); setMenu(null); }}>Edit</MenuItem>
      <MenuItem onClick={() => { if (menu) setEditing({ template: menu.template, duplicate: true }); setMenu(null); }}>Duplikat</MenuItem>
      <MenuItem disabled={del.isPending} sx={{ color: 'error.main' }} onClick={() => { if (menu) void remove(menu.template); }}>Hapus</MenuItem>
    </Menu>
    {editing && <TemplateEditor key={`${agentId}:${editing.template.id || 'new'}:${editing.duplicate || false}`} agentId={agentId} {...editing} onClose={() => setEditing(null)} />}
    {preview && <TemplatePreviewDialog key={`${agentId}:${preview.id}`} agentId={agentId} template={preview} onClose={() => setPreview(null)} onEdit={() => { setEditing({ template: preview }); setPreview(null); }} />}
  </Box>;
}
