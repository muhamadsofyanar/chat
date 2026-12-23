// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { Alert, Box, Button, Collapse, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { ASSISTANT_INSTRUCTION_LIMIT, instructionLimitError, type ResponseMode } from './responseStyles';

type Props = {
  name: string; tone: string; responseLength: ResponseMode; prompt: string;
  defaultPrompt?: string; preparing: boolean; preparationError: boolean; onRetry: () => void;
  nameError?: string; promptError?: string; loading: boolean; saving: boolean; dirty: boolean;
  onName: (value: string) => void; onTone: (value: string) => void;
  onResponseLength: (value: ResponseMode) => void; onPrompt: (value: string) => void;
  onSave: () => void;
};

export default function AssistantPersonaPanel(p: Props) {
  const [editing, setEditing] = useState(false);
  const [previousPrompt, setPreviousPrompt] = useState<string | null>(null);
  const disabled = p.loading || p.saving;
  const standard = !!p.defaultPrompt && p.prompt === p.defaultPrompt;
  const lengthError = instructionLimitError(p.prompt);
  const promptError = lengthError || p.promptError;
  const expanded = editing || !!promptError;
  const generate = () => {
    if (!p.defaultPrompt) return;
    setPreviousPrompt(p.prompt);
    p.onPrompt(p.defaultPrompt);
    setEditing(true);
  };
  return <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, minWidth: 0 }}>
    <Typography variant="h6" sx={{ mb: .5 }}>Profil asisten</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>Isi nama dan pilih gaya jawaban. Instruksi dasar disiapkan otomatis.</Typography>
    <Stack spacing={2.5}>
      <TextField id="assistant-name" fullWidth size="small" label="Nama asisten" value={p.name} disabled={disabled}
        onChange={e => p.onName(e.target.value)} error={!!p.nameError} helperText={p.nameError || 'Nama yang digunakan saat memperkenalkan diri.'} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
        <TextField select fullWidth size="small" label="Gaya bahasa" value={p.tone} disabled={disabled} onChange={e => p.onTone(e.target.value)}>
          {[['ramah', 'Ramah'], ['formal', 'Formal'], ['santai', 'Santai'], ['persuasif', 'Persuasif'], ['custom', 'Sesuai instruksi']].map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </TextField>
        <TextField select fullWidth size="small" label="Panjang jawaban" value={p.responseLength} disabled={disabled} onChange={e => p.onResponseLength(e.target.value as ResponseMode)}>
          <MenuItem value="short">Singkat</MenuItem><MenuItem value="balanced">Seimbang</MenuItem><MenuItem value="detailed">Terperinci</MenuItem>
        </TextField>
      </Box>
      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 2 }}>
        <Stack direction="row" spacing={1.25} sx={{ alignItems: 'flex-start' }}>
          <AutoAwesomeOutlinedIcon color="primary" fontSize="small" sx={{ mt: .25 }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2">Instruksi asisten</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>
              {!p.prompt.trim() ? p.preparing ? 'Menyiapkan instruksi otomatis…' : 'Buat otomatis untuk mulai menggunakan asisten.'
                : standard ? 'Instruksi standar siap digunakan. Edit hanya jika diperlukan.' : 'Instruksi khusus tersedia. Bisa diedit atau dibuat ulang otomatis.'}
            </Typography>
            <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>Nama perkenalan: <Box component="span" sx={{ fontWeight: 600 }}>{p.name.trim() || 'Isi nama asisten di atas'}</Box></Typography>
          </Box>
        </Stack>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
          <Button size="small" onClick={() => setEditing(value => !value)} aria-expanded={expanded} aria-controls="assistant-instructions-editor"
            endIcon={<ExpandMoreIcon sx={{ transform: expanded ? 'rotate(180deg)' : undefined }} />}>{expanded ? 'Tutup instruksi' : 'Lihat / edit instruksi'}</Button>
          <Button size="small" onClick={generate} disabled={disabled || !p.defaultPrompt || standard}>Buat otomatis</Button>
        </Stack>
        {p.preparationError && <Alert severity="info" sx={{ mt: 1.5 }} action={<Button size="small" onClick={p.onRetry} disabled={p.preparing}>Coba lagi</Button>}>
          Instruksi otomatis belum bisa dimuat. Isian Anda tetap tersedia.
        </Alert>}
        <Collapse in={expanded}>
          <Box id="assistant-instructions-editor" sx={{ pt: 2 }}>
            {previousPrompt !== null && standard && p.dirty && <Alert severity="success" sx={{ mb: 2 }} action={<Button size="small" disabled={disabled} onClick={() => { p.onPrompt(previousPrompt); setPreviousPrompt(null); }}>Urungkan</Button>}>
              Instruksi otomatis siap. Simpan profil untuk menerapkannya.
            </Alert>}
            <TextField id="assistant-instructions" multiline minRows={6} maxRows={14} fullWidth size="small" label="Instruksi asisten" value={p.prompt} disabled={disabled}
              onChange={e => p.onPrompt(e.target.value)} error={!!promptError}
              helperText={<>
                {promptError || 'Gunakan instruksi untuk sapaan dan cara melayani. Simpan harga, fitur, dan kebijakan di Pengetahuan atau Produk.'}
                <Box component="span" sx={{ display: 'block', textAlign: 'right', mt: .5 }}>
                  {Array.from(p.prompt).length.toLocaleString('id-ID')} / {ASSISTANT_INSTRUCTION_LIMIT.toLocaleString('id-ID')} karakter
                </Box>
              </>}
              sx={{ '& textarea': { lineHeight: 1.65 } }} />
          </Box>
        </Collapse>
      </Box>
      <Stack direction="row" sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
        <Typography variant="body2" role="status" color={p.dirty ? 'warning.main' : 'text.secondary'}>
          {p.loading ? 'Memuat profil…' : p.dirty ? 'Belum disimpan' : 'Tersimpan'}
        </Typography>
        <Button variant="contained" onClick={p.onSave} disabled={disabled || !p.dirty || !!lengthError}>{p.saving ? 'Menyimpan…' : 'Simpan profil'}</Button>
      </Stack>
    </Stack>
  </Paper>;
}
