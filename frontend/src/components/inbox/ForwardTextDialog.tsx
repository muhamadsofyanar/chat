// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, ListItemButton, ListItemText, TextField, Typography } from '@mui/material';
import { normalizePhone } from '../../services/phone';
import type { Contact } from '../../types';

export default function ForwardTextDialog({ contacts, sender, drafts, onSelect, onClose, nativeCount }: {
  nativeCount?: number;
  contacts: Contact[];
  sender: string;
  drafts: ReadonlyMap<string, string>;
  onSelect: (contact: Contact) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(40);
  const term = query.trim().toLowerCase();
  const phone = normalizePhone(term);
  const matches = contacts.filter(c => !c.read_only && c.sender !== sender && c.sender !== '0' && c.sender !== '16505361212'
    && (!term || c.name?.toLowerCase().includes(term) || c.sender.includes(phone || term)));
  return <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="forward-title">
    <DialogTitle id="forward-title">{nativeCount ? 'Teruskan pesan' : 'Teruskan teks'}</DialogTitle>
    <DialogContent>
      <Typography variant="body2" color="text.secondary">{nativeCount ? 'Pilih penerima untuk ' + nativeCount + ' pesan.' : 'Pilih chat. Periksa draf sebelum mengirim.'}</Typography>
      <TextField autoFocus size="small" fullWidth label="Cari penerima" value={query}
        onChange={event => { setQuery(event.target.value); setLimit(40); }} sx={{ my: 2 }} />
      <Box sx={{ maxHeight: '45dvh', overflowY: 'auto' }}>
        {!matches.length && <Typography variant="body2">Chat tidak ditemukan.</Typography>}
        {matches.slice(0, limit).map(c => <ListItemButton key={c.sender} disabled={!nativeCount && drafts.has(c.sender)}
          onClick={() => onSelect(c)} sx={{ borderRadius: '14px' }}>
          <ListItemText primary={c.name || (c.is_group ? 'Grup WhatsApp' : '+' + c.sender)}
            secondary={!nativeCount && drafts.has(c.sender) ? 'Sudah ada draf' : c.is_group ? 'Grup' : c.name ? '+' + c.sender : undefined}
            slotProps={{ primary: { noWrap: true } }} />
        </ListItemButton>)}
        {matches.length > limit && <Button fullWidth onClick={() => setLimit(limit + 40)}>Lihat lainnya</Button>}
      </Box>
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Batal</Button></DialogActions>
  </Dialog>;
}
