// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Alert, Box, Button, ButtonBase, Checkbox, CircularProgress, FormControlLabel, IconButton, InputAdornment, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import type { FlowOption } from '../../types';
import ImageUploadField from '../common/ImageUploadField';
import { FLOW_ACTIONS, flowDisplayHint, flowOptionLabel, flowOptionLabelParts, type FlowDraft, type FlowIssue } from './flowDraft';
import FlowOptionEmoji from './FlowOptionEmoji';

interface Props {
  draft: FlowDraft; nodeId: string; expanded: number | null; issues: FlowIssue[];
  imageBaseURL: string; uploading: boolean; uploadError: string;
  onExpand: (index: number | null) => void;
  onMessage: (message: string) => void;
  onDisplayMode: (mode: FlowDraft['displayMode']) => void;
  onOption: (index: number, patch: Partial<FlowOption>) => void;
  onAction: (index: number, action: FlowOption['action']) => void;
  onUpload: (index: number, file: File) => void;
  onAdd: () => void; onDelete: (index: number) => void; onNavigate: (id: string) => void;
}

function ReplyImage({ image, imageBaseURL, uploading, error, onUpload, onRemove }: {
  image?: string; imageBaseURL: string; uploading: boolean; error: string; onUpload: (file: File) => void; onRemove: () => void;
}) {
  return <Box>
    <ImageUploadField compact title="Gambar balasan" preview={image ? imageBaseURL + image : ''} disabled={uploading}
      onChange={onUpload} onRemove={onRemove} />
    {uploading && <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1 }}><CircularProgress size={16} /><Typography variant="caption">Mengunggah gambar…</Typography></Stack>}
    {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
  </Box>;
}

export default function FlowMenuEditor({ draft, nodeId, expanded, issues, imageBaseURL, uploading, uploadError, onExpand, onMessage, onDisplayMode, onOption, onAction, onUpload, onAdd, onDelete, onNavigate }: Props) {
  const node = draft.nodes[nodeId];
  const error = (field: string, index?: number) => issues.find(issue => issue.nodeId === nodeId && issue.field === field && issue.optionIndex === index)?.message;
  return <Stack component="section" aria-label="Editor menu" spacing={3}>
    <TextField fullWidth multiline minRows={2} maxRows={6} label="Pesan pembuka" value={node.message}
      placeholder="Halo, silakan pilih layanan yang dibutuhkan."
      onChange={e => onMessage(e.target.value)} error={!!error('message')}
      helperText={error('message') || 'Pilihan di bawah ditambahkan otomatis.'} />
    <TextField select size="small" fullWidth label="Tampilan pilihan" value={draft.displayMode}
      onChange={event => onDisplayMode(event.target.value as FlowDraft['displayMode'])}
      helperText={flowDisplayHint(draft.displayMode, node)}>
      <MenuItem value="auto">Tombol WhatsApp</MenuItem>
      <MenuItem value="text">Teks bernomor</MenuItem>
    </TextField>
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1.25 }}>Pilihan pelanggan</Typography>
      <Stack spacing={1}>
        {node.options.map((option, index) => {
          const open = index === expanded;
          const hasIssue = issues.some(issue => issue.nodeId === nodeId && issue.optionIndex === index);
          const isReply = option.action === 'reply' || option.action === 'reply_menu';
          const { emoji, name } = flowOptionLabelParts(option.label);
          const summary = option.action === 'goto' ? 'Submenu' : option.action === 'handoff' ? 'Teruskan ke CS' : option.reply?.trim() || (option.image ? 'Balasan gambar' : 'Isi balasan');
          return <Box key={index} sx={{ border: '1px solid', borderColor: hasIssue ? 'error.main' : open ? 'primary.main' : 'divider', borderRadius: 1, overflow: 'hidden' }}>
            <ButtonBase onClick={() => onExpand(open ? null : index)} aria-expanded={open} aria-label={`Edit pilihan ${index + 1}`}
              sx={{ width: '100%', display: 'flex', gap: 1.5, textAlign: 'left', px: 1.75, py: 1.5, bgcolor: open ? 'action.hover' : 'background.paper' }}>
              <Typography variant="body2" color="text.secondary" sx={{ minWidth: 22, maxWidth: 60, overflowWrap: 'anywhere' }}>{option.key || '?'}</Typography>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{option.label?.trim() || 'Pilihan baru'}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>{summary}</Typography>
              </Box>
              {option.image && <ImageIcon fontSize="small" color="action" />}
              <ExpandMoreIcon color="action" sx={{ transform: open ? 'rotate(180deg)' : undefined, fontSize: 20 }} />
            </ButtonBase>
            {open && <Stack spacing={2} sx={{ p: { xs: 1.5, sm: 2 }, borderTop: '1px solid', borderColor: 'divider' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 76px', gap: 1.5 }}>
                <TextField label="Nama pilihan" value={name} onChange={e => onOption(index, { label: flowOptionLabel(emoji, e.target.value) })}
                  slotProps={{ input: { startAdornment: <InputAdornment position="start"><FlowOptionEmoji value={emoji} onChange={value => onOption(index, { label: flowOptionLabel(value, name) })} /></InputAdornment> } }}
                  error={!!error('label', index)} helperText={error('label', index) || 'Emoji opsional. Nama dan emoji tampil di WhatsApp.'} placeholder="Contoh: Lihat katalog" size="small" />
                <TextField label="Kode" value={option.key} onChange={e => onOption(index, { key: e.target.value })}
                  error={!!error('key', index)} helperText={error('key', index)} size="small" />
              </Box>
              <TextField select fullWidth size="small" label="Tindakan" value={isReply ? 'reply' : option.action}
                onChange={e => onAction(index, e.target.value as FlowOption['action'])}>
                {FLOW_ACTIONS.filter(action => action.value !== 'reply_menu').map(action => <MenuItem key={action.value} value={action.value}>{action.label}</MenuItem>)}
              </TextField>
              {option.action === 'goto' ? <Box>
                <Button variant="outlined" endIcon={<ChevronRightIcon />} disabled={!option.target || !draft.nodes[option.target]} onClick={() => onNavigate(option.target!)}>Edit submenu</Button>
                {error('target', index) && <Typography variant="caption" color="error.main" sx={{ display: 'block', mt: 1 }}>{error('target', index)}</Typography>}
              </Box> : <>
                <TextField fullWidth multiline minRows={3} maxRows={8} label={option.action === 'handoff' ? 'Pesan sebelum ke CS' : 'Teks balasan'}
                  placeholder="Tulis jawaban untuk pilihan ini." value={option.reply || ''} onChange={e => onOption(index, { reply: e.target.value })} error={!!error('reply', index)} helperText={error('reply', index)} />
                <ReplyImage image={option.image} imageBaseURL={imageBaseURL} uploading={uploading} error={uploadError || error('image', index) || ''}
                  onUpload={file => onUpload(index, file)} onRemove={() => onOption(index, { image: undefined })} />
                {isReply ? <FormControlLabel sx={{ m: 0 }} control={<Checkbox size="small" checked={option.action === 'reply_menu'} onChange={e => onOption(index, { action: e.target.checked ? 'reply_menu' : 'reply' })} />}
                  label={<Typography variant="body2">Tampilkan menu lagi setelah balasan</Typography>} />
                  : <Typography variant="caption" color="text.secondary">AI dijeda sampai CS menyelesaikan percakapan.</Typography>}
              </>}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}><Tooltip title="Hapus pilihan"><IconButton size="small" color="error" aria-label="Hapus pilihan" onClick={() => onDelete(index)}><DeleteIcon fontSize="small" /></IconButton></Tooltip></Box>
            </Stack>}
          </Box>;
        })}
        {node.options.length === 0 && <Box sx={{ py: 3, textAlign: 'center', border: '1px dashed', borderColor: 'divider', borderRadius: 1 }}>
          <Typography variant="body2" color="text.secondary">Belum ada pilihan.</Typography>
        </Box>}
        {error('options') && <Typography variant="caption" color="error.main">{error('options')}</Typography>}
      </Stack>
      <Button variant="outlined" startIcon={<AddIcon />} onClick={onAdd} disabled={node.options.length >= 20} sx={{ mt: 1.5 }}>Tambah pilihan</Button>
    </Box>
  </Stack>;
}
