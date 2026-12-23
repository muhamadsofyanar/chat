// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Avatar, Box, Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import ChatIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import type { SavedContact } from '../../types';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import { adKey, adPlatform } from '../../services/adSource';

export function ContactIdentity({ contact, photo, onAdFilter }: { contact: SavedContact; photo?: string; onAdFilter: (key: string) => void }) {
  const number = `+${contact.number.replace(/^\+/, '')}`;
  const name = contact.name?.trim();
  const hasName = Boolean(name && name !== '.' && name !== '~' && name.replace(/^\+/, '') !== contact.number.replace(/^\+/, ''));
  const tags = [...new Set((contact.tags || '').split(',').map(tag => tag.trim()).filter(Boolean))];
  const ad = contact.ad_referral;
  const adLabel = ad && [adPlatform(ad), ad.ad_title || (ad.source_id && 'ID ' + ad.source_id)].filter(Boolean).join(' · ');
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Avatar src={photo} slotProps={{ img: { loading: 'lazy' } }} sx={{
        width: 40, height: 40, fontSize: 15, fontWeight: 600, bgcolor: 'var(--workspace-selected)', color: 'var(--workspace-on-selected)',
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
        {ad && <Box sx={{ mt: .5 }}>
          <Tooltip title={[adPlatform(ad), ad.ad_title, ad.source_id ? 'ID ' + ad.source_id : 'ID tidak tersedia'].filter(Boolean).join(' · ')} arrow>
            <Button startIcon={<CampaignIcon />} size="small" aria-label={`Filter kontak dari ${adLabel}`} onClick={() => onAdFilter(adKey(ad))}
              sx={{ px: 1, py: .5, maxWidth: '100%', minWidth: 0, borderRadius: '8px', bgcolor: 'action.selected', fontSize: 12, '& .MuiButton-startIcon': { flexShrink: 0, mr: .5 } }}>
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{adLabel}</Box>
            </Button>
          </Tooltip>
          {(ad.prior_customer || contact.lead_stage === 'customer') && <Typography color="text.secondary" variant="caption" sx={{ display: 'block' }}>
            {ad.prior_customer ? 'Pelanggan lama' : 'Pelanggan baru'}
          </Typography>}
        </Box>}
        {tags.length > 0 && (
          <Stack direction="row" sx={{ gap: 0.5, mt: 0.75, flexWrap: 'wrap' }}>
            {tags.slice(0, 2).map(tag => (
              <Chip key={tag} label={tag} size="small" sx={{ height: 22, maxWidth: 130, bgcolor: 'var(--color-surface-muted)', color: 'text.secondary', fontSize: 11, borderRadius: 0.75 }} />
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
        <IconButton aria-label={`Edit ${name}`} onClick={onEdit} sx={{ width: 44, height: 44, color: 'text.secondary' }}>
          <EditIcon sx={{ fontSize: 19 }} />
        </IconButton>
      </Tooltip>
      <Tooltip title="Hapus kontak">
        <IconButton aria-label={`Hapus ${name}`} onClick={onDelete} sx={{ width: 44, height: 44, color: 'text.secondary', '&:hover': { color: 'error.main' } }}>
          <DeleteIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}
