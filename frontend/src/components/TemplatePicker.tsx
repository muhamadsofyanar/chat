// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { memo, useEffect, useRef, useState } from 'react';
import { Button, Menu, MenuItem, ListItemText, Typography, Chip, CircularProgress, Stack } from '@mui/material';
import TextSnippetIcon from '@mui/icons-material/TextSnippetOutlined';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import { useTemplates } from '../hooks';
import { loadTemplateAttachment } from '../services/templateAttachment';
import { swalToast } from '../services/swal';
import type { Template } from '../types';

interface Props {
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
const TemplatePicker = memo(function TemplatePicker({ agentId, onPick, supportsAttachment = false, size = 'small', variant = 'outlined', label = 'Template', compact = false, iconOnly = false, disabled = false, onLoadingChange }: Props) {
  const { data: templates } = useTemplates(agentId);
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
        onClick={e => setAnchor(e.currentTarget)} sx={{ flexShrink: 0 }}>
        {iconOnly ? <TextSnippetIcon fontSize="small" /> : <Typography component="span" sx={{ display: compact ? { xs: 'none', sm: 'inline' } : 'inline', fontSize: 'inherit', fontWeight: 'inherit' }}>{label}</Typography>}
      </Button>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}
        slotProps={{ paper: { sx: { maxWidth: 360, maxHeight: 360 } } }}>
        {(!templates || templates.length === 0) ? (
          <MenuItem disabled>
            <Typography variant="body2" color="text.secondary">Belum ada template. Buat di menu Template.</Typography>
          </MenuItem>
        ) : templates.map(t => (
          <MenuItem key={t.id} disabled={loadingId !== null} onClick={() => void pick(t)} sx={{ display: 'block', py: 1 }}>
            <ListItemText
              primary={(
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                  <Typography sx={{ fontWeight: 600, flex: 1 }} noWrap>{t.title}</Typography>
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
      </Menu>
    </>
  );
});

// A new sender must never inherit an in-flight attachment or the previous menu.
export default function ScopedTemplatePicker(props: Props) {
  return <TemplatePicker key={props.agentId} {...props} />;
}
