// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ReactNode } from 'react';
import { Alert, Box, Button, ButtonBase, Checkbox, CircularProgress, FormControlLabel, IconButton, InputAdornment, MenuItem, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import ChevronRightIcon from '@mui/icons-material/ChevronRightRounded';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import MenuIcon from '@mui/icons-material/AccountTreeOutlined';
import SupportIcon from '@mui/icons-material/SupportAgentOutlined';
import RepeatIcon from '@mui/icons-material/ReplayRounded';
import ReplyIcon from '@mui/icons-material/ReplyRounded';
import type { FlowOption } from '../../types';
import ImageUploadField from '../common/ImageUploadField';
import { FLOW_ACTIONS, flowDisplayHint, flowOptionLabel, flowOptionLabelParts, type FlowDraft, type FlowIssue } from './flowDraft';
import FlowOptionEmoji from './FlowOptionEmoji';
import FlowStep from './FlowStep';

interface Props {
  draft: FlowDraft; nodeId: string; expanded: number | null; issues: FlowIssue[];
  imageBaseURL: string; uploading: boolean; uploadError: string;
  selector: ReactNode;
  onExpand: (index: number | null) => void;
  onMessage: (message: string) => void;
  onDisplayMode: (mode: FlowDraft['displayMode']) => void;
  onOption: (index: number, patch: Partial<FlowOption>) => void;
  onAction: (index: number, action: FlowOption['action']) => void;
  onUpload: (index: number, file: File) => void;
  onAdd: () => void; onDelete: (index: number) => void; onNavigate: (id: string) => void;
  onExample: () => void;
}

const icons = { goto: MenuIcon, handoff: SupportIcon, reply: ReplyIcon, reply_menu: RepeatIcon };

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

export default function FlowMenuEditor({ draft, nodeId, expanded, issues, imageBaseURL, uploading, uploadError, selector, onExpand, onMessage, onDisplayMode, onOption, onAction, onUpload, onAdd, onDelete, onNavigate, onExample }: Props) {
  const node = draft.nodes[nodeId];
  const error = (field: string, index?: number) => issues.find(issue => issue.nodeId === nodeId && issue.field === field && issue.optionIndex === index)?.message;
  const add = <Button size="small" startIcon={<AddIcon />} onClick={onAdd} disabled={node.options.length >= 20}
    sx={{ minHeight: 38, mr: -.75 }}>Tambah pilihan</Button>;
  return <Stack component="section" aria-label="Editor menu" spacing={2} useFlexGap>
    <FlowStep step={2} title={nodeId === draft.root ? 'Pesan menu' : 'Pesan submenu'} action={selector}>
      <Stack spacing={2}>
        <TextField fullWidth multiline minRows={2} maxRows={6} label="Pesan pembuka" value={node.message}
          placeholder="Halo, silakan pilih layanan yang dibutuhkan."
          onChange={e => onMessage(e.target.value)} error={!!error('message')} helperText={error('message')} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(170px, 36%) minmax(0, 1fr)' },
          alignItems: 'center', gap: { xs: .75, sm: 2 } }}>
          <TextField select size="small" fullWidth label="Tampilan pilihan" value={draft.displayMode}
            onChange={event => onDisplayMode(event.target.value as FlowDraft['displayMode'])}>
            <MenuItem value="auto">Tombol WhatsApp</MenuItem>
            <MenuItem value="text">Teks bernomor</MenuItem>
          </TextField>
          <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, lineHeight: 1.45 }}>
            {flowDisplayHint(draft.displayMode, node)}
          </Typography>
        </Box>
      </Stack>
    </FlowStep>
    <FlowStep step={3} title="Pilihan pelanggan" action={add}>
      {!node.options.length ? <Stack sx={{ alignItems: 'center', textAlign: 'center', gap: 1.5,
        borderRadius: '12px', p: 2.5, bgcolor: 'var(--color-surface-muted)' }}>
        <Typography variant="body2" color="text.secondary">{nodeId === draft.root
          ? 'Tambahkan pilihan dan isi balasannya, atau mulai dari contoh.'
          : 'Tanpa pilihan, pelanggan hanya menerima pesan submenu.'}</Typography>
        {nodeId === draft.root && <Button variant="outlined" onClick={onExample}>Gunakan contoh</Button>}
      </Stack> : <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '12px', overflow: 'hidden' }}>
        {node.options.map((option, index) => {
          const open = index === expanded;
          const hasIssue = issues.some(issue => issue.nodeId === nodeId && issue.optionIndex === index);
          const isReply = option.action === 'reply' || option.action === 'reply_menu';
          const { emoji, name } = flowOptionLabelParts(option.label);
          const summary = option.action === 'goto' ? 'Buka submenu' : option.action === 'handoff' ? 'Teruskan ke CS'
            : option.reply?.trim() || (option.image ? 'Balasan gambar' : 'Isi balasan');
          const ActionIcon = option.image ? ImageIcon : icons[option.action];
          return <Box key={index} data-flow-option={index} sx={{ borderTop: index ? '1px solid' : 0, borderColor: 'divider',
            scrollMarginBlock: '96px', ...(hasIssue && { boxShadow: 'inset 0 0 0 1px var(--color-danger)' }) }}>
            <ButtonBase onClick={() => onExpand(open ? null : index)} aria-expanded={open} aria-label={`Edit pilihan ${index + 1}`}
              aria-describedby={`flow-label-${index}`}
              sx={{ width: '100%', gap: { xs: 1, sm: 1.5 }, textAlign: 'left', px: { xs: 1.25, sm: 2 }, py: 1.25,
                bgcolor: open ? 'var(--color-surface-muted)' : 'transparent', '&:hover': { bgcolor: 'var(--workspace-hover)' } }}>
              <Typography component="span" variant="body2" color={hasIssue ? 'error.main' : 'text.secondary'}
                sx={{ minWidth: 26, maxWidth: 55, px: .5, py: .25, textAlign: 'center', borderRadius: '8px', bgcolor: 'action.selected', overflowWrap: 'anywhere' }}>
                {option.key || '?'}
              </Typography>
              <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
                <Typography component="span" id={`flow-label-${index}`} variant="body2" noWrap
                  sx={{ display: 'block', fontWeight: 500, fontSize: 15 }}>{option.label?.trim() || 'Pilihan baru'}</Typography>
                <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: .5, color: 'text.secondary' }}>
                  <ActionIcon sx={{ fontSize: 16 }} />
                  <Typography component="span" variant="caption" color="inherit" noWrap sx={{ fontSize: 13 }}>{summary}</Typography>
                </Box>
              </Box>
              <ExpandMoreIcon color="action" sx={{ transform: open ? 'rotate(180deg)' : undefined, fontSize: 22 }} />
            </ButtonBase>
            {open && <Stack spacing={2} sx={{ p: { xs: 1.5, sm: 2.25 }, pt: { xs: 2, sm: 2.5 } }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(62px, 19%)', gap: 1.25 }}>
                <TextField label="Nama pilihan" autoFocus={!option.label} value={name} onChange={e => onOption(index, { label: flowOptionLabel(emoji, e.target.value) })}
                  slotProps={{ input: { startAdornment: <InputAdornment position="start" sx={{ ml: -1.25, mr: .25 }}><FlowOptionEmoji value={emoji} onChange={value => onOption(index, { label: flowOptionLabel(value, name) })} /></InputAdornment> } }}
                  error={!!error('label', index)} helperText={error('label', index)} placeholder="Lihat katalog" size="small" />
                <TextField label="Kode" value={option.key} onChange={e => onOption(index, { key: e.target.value })}
                  error={!!error('key', index)} size="small" />
                {error('key', index) && <Typography role="alert" color="error" variant="caption" sx={{ gridColumn: '1 / -1' }}>{error('key', index)}</Typography>}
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
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Tooltip title="Hapus pilihan"><IconButton color="error" aria-label="Hapus pilihan" onClick={() => onDelete(index)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                <Button size="small" onClick={() => onExpand(null)}>Selesai</Button>
              </Stack>
            </Stack>}
          </Box>;
        })}
      </Box>}
      {error('options') && <Typography role="alert" variant="caption" color="error.main">{error('options')}</Typography>}
      {node.options.length >= 20 && <Typography variant="caption" color="text.secondary">Maksimal 20 pilihan per menu.</Typography>}
    </FlowStep>
  </Stack>;
}
