// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { memo, useEffect, useRef, useState } from 'react';
import { Button, Menu, MenuItem, ListItemText, Typography, Chip, CircularProgress, Stack } from '@mui/material';
import TextSnippetIcon from '@mui/icons-material/TextSnippetOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import AddIcon from '@mui/icons-material/AddRounded';
import SyncIcon from '@mui/icons-material/SyncRounded';
import { useTemplates } from '../hooks';
import type { InboxTemplates } from './inbox/useInboxTemplates';
import { loadTemplateAttachment } from '../services/templateAttachment';
import { swalToast } from '../services/swal';
import type { Template } from '../types';
import TemplateEditor from './templates/TemplateEditor';

interface Props {
  inbox?: InboxTemplates;
  onAdd?: () => void;
  agentId: number;
  onPick: (body: string, attachment?: File) => void;
  supportsAttachment?: boolean;
  size?: 'small' | 'medium';
  variant?: 'text' | 'outlined' | 'contained';
  label?: string;
  compact?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
  onLoadingChange?: (loading: boolean) => void;
}

// TemplatePicker = tombol kecil untuk menyisipkan isi template ke composer pesan.
// Dipakai di Inbox, Broadcast, dan Jadwal.
const TemplatePicker = memo(function TemplatePicker({ agentId, inbox, onAdd, onPick, supportsAttachment = false, size = 'small', variant = 'outlined', label = 'Template', compact = false, iconOnly = false, disabled = false, onLoadingChange }: Props) {
  const local = useTemplates(agentId, !inbox);
  const templates = inbox?.data ?? local.data;
  const [adding, setAdding] = useState(false);
  const status = inbox || local;
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, [agentId]);

  const pick = async (template: Template) => {
    if (disabled || loadingId !== null) return;
    if (!template.file_name || !supportsAttachment) {
      onPick(template.body);
      setAnchor(null);
      return;
    }
    setLoadingId(template.id);
    setAnchor(null);
    const controller = new AbortController(); pending.current = controller; onLoadingChange?.(true);
    try {
      const attachment = await loadTemplateAttachment(agentId, template, controller.signal);
      if (controller.signal.aborted) return;
      onPick(template.body, attachment);
      setAnchor(null);
    } catch {
      if (!controller.signal.aborted) swalToast('Lampiran template belum berhasil dimuat. Coba pilih lagi.', 'error');
    } finally {
      if (!controller.signal.aborted) { setLoadingId(null); onLoadingChange?.(false); }
    }
  };

  return (
    <>
      <Button aria-label="Pilih template" title={label} disabled={disabled || loadingId !== null} size={size} variant={variant} startIcon={loadingId !== null ? <CircularProgress size={16} /> : iconOnly ? undefined : <TextSnippetIcon fontSize="small" />}
        onClick={e => { void inbox?.refresh(); setAnchor(e.currentTarget); }} sx={{ flexShrink: 0 }}>
        {iconOnly ? <TextSnippetIcon fontSize="small" /> : <Typography component="span" sx={{ display: compact ? { xs: 'none', sm: 'inline' } : 'inline', fontSize: 'inherit', fontWeight: 'inherit' }}>{label}</Typography>}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
        slotProps={{ paper: { sx: { maxWidth: 'min(360px, calc(100vw - 32px))', maxHeight: 360, borderRadius: '18px' } } }}>
        {(!templates || templates.length === 0) ? (
          <MenuItem disabled={!status.isError} onClick={() => void status.refetch()}>
            <Typography variant="body2" color="text.secondary">
              {status.isPending ? 'Memuat template…' : status.isError ? 'Muat ulang template' : 'Belum ada template.'}
            </Typography>
          </MenuItem>
        ) : templates.map(t => (
          <MenuItem key={t.id} disabled={loadingId !== null} onClick={() => void pick(t)} sx={{ display: 'block', py: 1, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
            <ListItemText
              primary={(
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Typography sx={{ fontWeight: 600, flex: 1 }} noWrap>{t.title}</Typography>
                  {t.id < 0 && <Typography variant="caption" color="text.secondary">WhatsApp</Typography>}
                  {loadingId === t.id && <CircularProgress size={14} />}
                  {t.file_name && (
                    <Chip
                      size="small"
                      icon={<AttachFileIcon />}
                      label={supportsAttachment ? 'Ada lampiran' : 'Teks saja'}
                      variant="outlined"
                    />
                  )}
                </Stack>
              )}
              secondary={<Typography variant="caption" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.body}</Typography>}
            />
          </MenuItem>
        ))}
        {(inbox ? inbox.canManage : !templates?.length && !local.isPending) &&
          <MenuItem onClick={() => {
            setAnchor(null);
            if (onAdd) onAdd(); else setAdding(true);
          }} sx={{ gap: 1, color: 'primary.main', fontSize: 14, borderTop: 1, borderColor: 'divider' }}>
            <AddIcon fontSize="small" /> Tambah template
          </MenuItem>}
        {inbox?.canManage && inbox.connected && <MenuItem disabled={inbox.update.isPending}
          onClick={inbox.sync} sx={{ gap: 1, fontSize: 14 }}>
          {inbox.update.isPending ? <CircularProgress size={20} /> : <SyncIcon fontSize="small" />} Sinkronkan dari WhatsApp
        </MenuItem>}
      </Menu>
      {adding && <TemplateEditor agentId={agentId} template={{}} onClose={() => setAdding(false)} />}
    </>
  );
});

// A new sender must never inherit an in-flight attachment or the previous menu.
export default function ScopedTemplatePicker(props: Props) {
  return <TemplatePicker key={props.agentId} {...props} />;
}
