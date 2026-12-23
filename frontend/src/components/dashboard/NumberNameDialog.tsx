// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Box, TextField, Typography } from '@mui/material';
import AddPhoneIcon from '@mui/icons-material/AddIcCallOutlined';
import EditIcon from '@mui/icons-material/EditOutlined';
import AccountDialog from '../common/AccountDialog';
import type { Agent } from '../../types';

interface Props {
  agent?: Agent;
  busy: boolean;
  onDismiss: () => void;
  onSave: (name: string) => Promise<void>;
}

export default function NumberNameDialog({ agent, busy, onDismiss, onSave }: Props) {
  const [name, setName] = useState(agent?.name || '');
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim()) { setError('Isi nama asisten.'); return false; }
    try {
      await onSave(name.trim());
      return true;
    } catch (cause) {
      const response = isAxiosError<{ error?: string }>(cause) ? cause.response : undefined;
      setError(response?.data?.error || (!agent && response?.status === 403 ? 'Kuota nomor CS penuh.' : 'Nama belum bisa disimpan. Coba lagi.'));
      return false;
    }
  };
  return <AccountDialog title={agent ? 'Ganti nama asisten' : 'Tambah nomor WhatsApp'} width={490}
    icon={agent ? <EditIcon /> : <AddPhoneIcon />} submitLabel="Simpan" busy={busy} onDismiss={onDismiss} onSubmit={submit}>
    <Box sx={{ pb: .5 }}>
      <Typography color="text.secondary" variant="body2" sx={{ mb: 2.5, overflowWrap: 'anywhere' }}>
        {agent ? `Ganti nama untuk ${agent.number ? '+' + agent.number.replace(/^\+/, '') : agent.name || 'nomor ini'}.`
          : 'Beri nama asisten terlebih dahulu. Anda bisa menautkan WhatsApp setelah nama disimpan.'}
      </Typography>
      <TextField fullWidth required autoFocus label="Nama asisten" placeholder="CS Penjualan" value={name} disabled={busy}
        onChange={e => { setName(e.target.value); setError(''); }}
        error={!!error} helperText={error || 'AI memakai nama ini saat memperkenalkan diri.'} />
    </Box>
  </AccountDialog>;
}
