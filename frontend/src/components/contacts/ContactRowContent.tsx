// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Avatar, Box, Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import type { SavedContact } from '../../types';

export function ContactIdentity({ contact, photo }: { contact: SavedContact; photo?: string }) {
  const number = `+${contact.number.replace(/^\+/, '')}`;
  const name = contact.name?.trim();
  const hasName = Boolean(name && name !== '.' && name !== '~' && name.replace(/^\+/, '') !== contact.number.replace(/^\+/, ''));
  const tags = [...new Set((contact.tags || '').split(',').map(tag => tag.trim()).filter(Boolean))];
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Avatar src={photo} slotProps={{ img: { loading: 'lazy' } }} sx={{
        width: 40, height: 40, fontSize: 15, fontWeight: 600, bgcolor: '#edf3ef', color: 'primary.dark',
        border: '1px solid', borderColor: 'divider', flexShrink: 0,
      }}>
        {(hasName ? name : '?')?.slice(0, 1).toUpperCase()}
      </Avatar>
      <Box sx={{ minWidth: 0 }}>
        <Typography title={hasName ? name : number} noWrap sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.5 }}>
          {hasName ? name : number}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
          {hasName ? number : 'Nama belum disimpan'}
        </Typography>
        {tags.length > 0 && (
          <Stack direction="row" sx={{ gap: 0.5, mt: 0.75, flexWrap: 'wrap' }}>
            {tags.slice(0, 2).map(tag => (
              <Chip key={tag} label={tag} size="small" sx={{ height: 22, maxWidth: 130, bgcolor: '#f3f5f3', color: 'text.secondary', fontSize: 11, borderRadius: 0.75 }} />
            ))}
            {tags.length > 2 && <Tooltip title={tags.slice(2).join(', ')}><Chip label={`+${tags.length - 2}`} size="small" variant="outlined" sx={{ height: 22, fontSize: 11 }} /></Tooltip>}
          </Stack>
        )}
      </Box>
    </Stack>
  );
}

export function ContactActions({ contact, onChat, onEdit, onDelete }: {
  contact: SavedContact;
  onChat: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = contact.name || contact.number;
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
      <Button variant="outlined" size="small" startIcon={<ChatIcon sx={{ fontSize: 18 }} />}
        aria-label={`Buka chat ${name}`} onClick={onChat} sx={{ minHeight: 44, px: 1.5, fontSize: 13 }}>
        Chat
      </Button>
      <Tooltip title="Edit kontak">
        <IconButton aria-label={`Edit ${name}`} onClick={onEdit} sx={{ width: 44, height: 44, borderRadius: 1, color: 'text.secondary', border: '1px solid', borderColor: 'divider' }}>
          <EditIcon sx={{ fontSize: 19 }} />
        </IconButton>
      </Tooltip>
      <Tooltip title="Hapus kontak">
        <IconButton aria-label={`Hapus ${name}`} onClick={onDelete} sx={{ width: 44, height: 44, borderRadius: 1, color: 'text.secondary', '&:hover': { color: 'error.main', bgcolor: '#fff2f1' } }}>
          <DeleteIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}
