// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Pagination, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import { type FollowUpReminder, type ReminderSummary, reminderTimeLabel } from '../followUpReminders';
import { followUpDate } from '../followUpTasks';
export default function FollowUpReminderCenter({ onClose, onOpen, userKey }: { onClose: () => void; onOpen: (item: FollowUpReminder) => void; userKey: string }) {
 const [page, setPage] = useState(1);
 const query = useQuery({ queryKey: ['follow-up-reminders', userKey, page], queryFn: async () => (await api.get('/follow-up-reminders', { params: { page } })).data as ReminderSummary, refetchInterval: 30000 });
 return <Dialog open onClose={onClose} fullWidth maxWidth="sm">
  <DialogTitle>Tindak lanjut menunggu</DialogTitle>
  <DialogContent dividers>
   <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Semua nomor yang dapat Anda tangani. Membuka daftar tidak menyelesaikan pengingat.</Typography>
   {query.isPending && <Typography>Memuat pengingat...</Typography>}
   {query.isError && <Alert severity="warning" action={<Button onClick={() => void query.refetch()}>Coba lagi</Button>}>Pengingat belum dapat dimuat.</Alert>}
   {query.isSuccess && !(query.data.data || []).length && <Typography>Tidak ada tindak lanjut yang menunggu.</Typography>}
   {(query.data?.data || []).map(item => <Box key={item.id} sx={{ py: 2, borderTop: '1px solid', borderColor: 'divider' }}>
     <Typography sx={{ fontWeight: 600 }}>{item.name || `+${item.number}`}</Typography>
     <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{item.reason}</Typography>
     <Typography variant="caption" color="text.secondary">{item.agent_name} · {item.assigned_name || 'Antrean tim'}</Typography>
     <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, alignItems: 'center', mt: 1 }}>
       <Typography variant="caption" color="warning.main">{reminderTimeLabel(item.due_at, query.data!.server_now)}<br />{followUpDate(item.due_at)}</Typography>
       <Button variant="outlined" onClick={() => onOpen(item)}>Tinjau pesan</Button>
     </Stack>
   </Box>)}
   {(query.data?.due_count || 0) > 50 && <Pagination page={page} count={Math.ceil(query.data!.due_count / 50)} onChange={(_, value) => setPage(value)} />}
  </DialogContent>
  <DialogActions><Button onClick={onClose}>Tutup</Button></DialogActions>
 </Dialog>;
}
