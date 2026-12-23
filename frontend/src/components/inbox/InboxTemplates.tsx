// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Button, CircularProgress, FormControlLabel, InputAdornment, Stack, Switch, TextField, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import SyncIcon from '@mui/icons-material/SyncRounded';
import TextSnippetIcon from '@mui/icons-material/TextSnippetOutlined';
import { useSaveTemplate } from '../../hooks';
import { templateError, type InboxTemplates } from './useInboxTemplates';
import InboxDialog from './InboxDialog';

export function TemplateActions({ templates, onAdd }: { templates: InboxTemplates; onAdd: () => void }) {
  if (!templates.canManage) return null;
  const busy = templates.update.isPending;
  return <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: .5,
    px: 1, py: .75, borderTop: 1, borderColor: 'divider', '& .MuiButton-root': { borderRadius: 6, minHeight: 36 } }}>
    <Button size="small" startIcon={<AddIcon />} onClick={onAdd}>Tambah template</Button>
    {templates.connected && <Button size="small" aria-label="Sinkronkan dari WhatsApp" title="Sinkronkan dari WhatsApp"
      disabled={busy} startIcon={busy ? <CircularProgress size={16} /> : <SyncIcon />}
      onClick={templates.sync}>Sinkronkan</Button>}
  </Stack>;
}

export function AddInboxTemplate({ agentId, templates, initialTitle, onClose }: {
  agentId: number;
  templates: InboxTemplates;
  initialTitle: string;
  onClose: (saved: boolean) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState('');
  const [business, setBusiness] = useState(false);
  const [error, setError] = useState('');
  const local = useSaveTemplate(agentId);
  const busy = local.isPending || (templates.update.isPending && !!templates.update.variables);
  const shortcut = title.trim().replace(/^\//, '');
  const invalid = business && !/^[\p{L}\p{N}_-]{1,25}$/u.test(shortcut);
  const disabled = busy || !shortcut || !body.trim() || invalid || (business && (!templates.connected || templates.update.isPending));
  const submit = async () => {
    if (disabled) return;
    setError('');
    try {
      if (business) {
        await templates.update.mutateAsync({ shortcut, message: body.trim() });
      } else {
        await local.mutateAsync({ template: { title: shortcut, body: body.trim() } });
      }
      onClose(true);
    } catch (err) {
      setError(templateError(err, business ? 'Periksa balasan cepat di WhatsApp sebelum mencoba lagi.' : 'Template belum tersimpan. Coba lagi.'));
    }
  };
  return <InboxDialog title="Tambah template" icon={<TextSnippetIcon />}
    subtitle={business ? 'Balasan cepat WhatsApp Business' : 'Template ChatLoop'}
    busy={busy} onClose={() => onClose(false)} actions={<>
      <Button disabled={busy} onClick={() => onClose(false)}>Batal</Button>
      <Button variant="contained" disabled={disabled} onClick={() => void submit()} startIcon={busy ? <CircularProgress size={16} /> : undefined}>Simpan</Button>
    </>}>
    <Stack spacing={2} sx={{ pt: .5 }}>
      <TextField autoFocus fullWidth label={business ? 'Pintasan' : 'Nama template'} value={title}
        disabled={busy} placeholder={business ? 'jadwal' : 'Jam buka'} onChange={e => setTitle(e.target.value.replace(/^\//, ''))}
        slotProps={{ input: business ? { startAdornment: <InputAdornment position="start">/</InputAdornment> } : undefined }}
        error={invalid && !!shortcut} helperText={business ? 'Maks. 25 karakter. Gunakan huruf, angka, - atau _.' : undefined} />
      <TextField fullWidth multiline minRows={4} maxRows={8} label="Isi pesan" disabled={busy}
        slotProps={{ htmlInput: { maxLength: 4096 } }} value={body} onChange={e => setBody(e.target.value)} />
      <FormControlLabel labelPlacement="start" sx={{ justifyContent: 'space-between', gap: 1 }}
        control={<Switch checked={business} disabled={busy || (!templates.connected && !business)}
          onChange={e => { setBusiness(e.target.checked); setError(''); }} />}
        label={<>
          <Typography component="span" sx={{ display: 'block', fontWeight: 500, fontSize: 14 }}>Simpan di WhatsApp Business</Typography>
          <Typography component="span" sx={{ display: 'block', color: 'text.secondary', fontSize: 12 }}>
            {!templates.connected ? 'Hubungkan nomor untuk menyimpan di WhatsApp.' : business
              ? 'Tersedia di Inbox dan balasan cepat nomor ini.' : 'Saat ini hanya disimpan di ChatLoop.'}
          </Typography>
        </>} />
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  </InboxDialog>;
}
