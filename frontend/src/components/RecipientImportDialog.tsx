// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFileOutlined';
import DataTable from './common/DataTable';
import RecipientExampleDownloads from './RecipientExampleDownloads';
import { appendImportedRecipients, guessRecipientMapping, inspectRecipientRows, readRecipientFile, type ImportMapping, type ImportSheet } from '../services/recipientImport';
import { customRecipientColumns } from '../services/recipientColumns';

export default function RecipientImportDialog({ existing, onApply, onClose, customVariables = false }: {
  existing: string; onApply: (value: string, count: number) => void; onClose: () => void;
  customVariables?: boolean;
}) {
  const [sheets, setSheets] = useState<ImportSheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [mapping, setMapping] = useState<ImportMapping>(guessRecipientMapping([]));
  const [filename, setFilename] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const sheet = sheets[sheetIndex];
  const rows = useMemo(() => sheet ? inspectRecipientRows(sheet, mapping, existing) : [], [sheet, mapping, existing]);
  const valid = rows.filter(row => row.status === 'valid');
  const invalid = rows.filter(row => row.status === 'invalid').length;
  const duplicates = rows.filter(row => row.status === 'duplicate').length;
  const custom = sheet && mapping.header && mapping.includeVariables ? customRecipientColumns(sheet.rows[0] || [], mapping.phoneColumn, mapping.nameColumn) : { columns: [], error: '' };
  const columns = sheet ? Array.from({ length: sheet.rows.reduce((max, row) => Math.max(max, row.length), 0) }, (_, index) => ({
    value: index, label: `Kolom ${index + 1}${mapping.header && sheet.rows[0]?.[index] != null ? ` · ${String(sheet.rows[0][index]).slice(0, 60)}` : ''}`,
  })) : [];
  const close = () => { request.current++; onClose(); };
  const load = async (file?: File) => {
    if (!file) return;
    const current = ++request.current;
    setLoading(true); setError(''); setSheets([]); setFilename(file.name);
    try {
      const result = await readRecipientFile(file);
      if (current !== request.current) return;
      setSheets(result); setSheetIndex(0); setMapping(guessRecipientMapping(result[0].rows, customVariables));
    } catch (failure) {
      if (current === request.current) setError(failure instanceof Error && /^(Gunakan|File|Isi file|Format CSV|Maksimal)/.test(failure.message)
        ? failure.message : 'File tidak dapat dibaca. Simpan ulang sebagai CSV UTF-8 atau Excel .xlsx, lalu coba lagi.');
    } finally {
      if (current === request.current) setLoading(false);
    }
  };
  return <Dialog open onClose={close} fullWidth maxWidth="md" aria-labelledby="recipient-import-title">
    <DialogTitle id="recipient-import-title">Impor penerima CSV / XLSX</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <RecipientExampleDownloads customVariables={customVariables} guide />
        <Typography variant="body2" color="text.secondary">Pilih kolom nomor dan nama, lalu periksa hasilnya. Maksimal 10.000 baris per sheet dan 5 MB. Simpan nomor sebagai Teks di Excel agar angka awal tetap utuh.</Typography>
        <Stack direction="row" sx={{ gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
          <Button component="label" variant="outlined" startIcon={<UploadFileIcon />}>
            {filename ? 'Ganti file' : 'Pilih file'}
            <input hidden type="file" accept=".csv,.xlsx" aria-label="File penerima CSV atau XLSX" onChange={event => { void load(event.target.files?.[0]); event.target.value = ''; }} />
          </Button>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>{filename || 'Belum ada file dipilih'}</Typography>
        </Stack>
        {loading && <Stack role="status" direction="row" sx={{ gap: 1, alignItems: 'center' }}><CircularProgress size={20} /><Typography variant="body2">Membaca file…</Typography></Stack>}
        {error && <Alert severity="error">{error}</Alert>}
        {sheet && <>
          {sheets.length > 1 && <TextField select label="Sheet Excel" value={sheetIndex} onChange={event => {
            const next = Number(event.target.value); setSheetIndex(next); setMapping(guessRecipientMapping(sheets[next].rows, customVariables));
          }}>{sheets.map((item, index) => <MenuItem key={index} value={index}>{item.name}</MenuItem>)}</TextField>}
          <Box>
            <FormControlLabel control={<Checkbox checked={mapping.header} onChange={(_, header) => setMapping(value => ({ ...value, header }))} />} label="Baris pertama adalah judul kolom" />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 1 }}>
              <TextField select fullWidth label="Kolom nomor WhatsApp" value={mapping.phoneColumn} onChange={event => setMapping(value => ({ ...value, phoneColumn: Number(event.target.value) }))}>
                {columns.map(column => <MenuItem key={column.value} value={column.value}>{column.label}</MenuItem>)}
              </TextField>
              <TextField select fullWidth label="Kolom nama" value={mapping.nameColumn} onChange={event => setMapping(value => ({ ...value, nameColumn: Number(event.target.value) }))}>
                <MenuItem value={-1}>Tanpa nama</MenuItem>
                {columns.map(column => <MenuItem key={column.value} value={column.value}>{column.label}</MenuItem>)}
              </TextField>
            </Stack>
          </Box>
          {customVariables && <Box>
            <FormControlLabel control={<Checkbox checked={!!mapping.includeVariables} onChange={(_, includeVariables) => setMapping(value => ({ ...value, includeVariables }))} />} label="Gunakan kolom tambahan sebagai variabel pesan" />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Judul kolom menjadi nama variabel, misalnya Jatuh tempo → {'{jatuh_tempo}'}. Nilainya mengikuti setiap baris penerima.</Typography>
            {mapping.includeVariables && !mapping.header && <Typography variant="caption" color="warning.main">Aktifkan judul kolom untuk menggunakan variabel tambahan.</Typography>}
            {custom.error ? <Alert severity="error" sx={{ mt: 1 }}>{custom.error}</Alert> : <Stack direction="row" sx={{ gap: .75, flexWrap: 'wrap', mt: 1 }}>
              {custom.columns.map(({ key }) => <Chip key={key} size="small" variant="outlined" label={`{${key}}`} />)}
            </Stack>}
          </Box>}
          <Box>
            <FormControlLabel control={<Checkbox checked={mapping.localEight} onChange={(_, localEight) => setMapping(value => ({ ...value, localEight }))} />} label="Nomor berawalan 8 adalah nomor Indonesia (08…)" />
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Aktifkan hanya jika angka 0 awal hilang saat disimpan di Excel. Nomor internasional sebaiknya ditulis dengan +kode negara.</Typography>
          </Box>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }} aria-live="polite">
            <Chip color="success" variant="outlined" label={`${valid.length} valid`} />
            <Chip color={invalid ? 'warning' : 'default'} variant="outlined" label={`${invalid} bermasalah`} />
            <Chip variant="outlined" label={`${duplicates} duplikat`} />
          </Stack>
          {invalid > 0 && <Alert severity="warning">Baris bermasalah tidak akan ditambahkan. Perbaiki file atau pilihan kolom jika data tersebut perlu dimasukkan.</Alert>}
          <DataTable key={`${filename}-${sheetIndex}-${mapping.header}`} label="Preview penerima impor" rows={rows} rowKey={row => row.row} columns={[
            { id: 'row', label: 'Baris', width: 60, render: row => row.row },
            { id: 'recipient', label: 'Penerima', render: row => <Stack spacing={.25}>
              {row.name && <Typography variant="body2" sx={{ fontWeight: 600 }}>{row.name}</Typography>}
              <Typography variant="body2">{row.raw || '(kosong)'}</Typography>
              {row.number && row.number !== row.raw && <Typography variant="caption" color="text.secondary">→ {row.number}</Typography>}
            </Stack> },
            ...(custom.columns.length && !custom.error ? [{ id: 'variables', label: 'Variabel pesan', render: (row: typeof rows[number]) => <Stack spacing={.25}>
              {Object.entries(row.variables || {}).map(([key, value]) => <Typography key={key} variant="caption" sx={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{`{${key}}: ${value || '(kosong)'}`}</Typography>)}
            </Stack> }] : []),
            { id: 'status', label: 'Hasil pemeriksaan', render: row => <Stack spacing={.5}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} color={row.status === 'valid' ? 'success.main' : row.status === 'invalid' ? 'warning.main' : 'text.secondary'}>{row.status === 'valid' ? 'Valid' : row.status === 'invalid' ? 'Perlu diperbaiki' : 'Duplikat'}</Typography>
              <Typography variant="caption" color="text.secondary">{row.reason}</Typography>
            </Stack> },
          ]} />
        </>}
      </Stack>
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Button color="inherit" onClick={close}>Batal</Button>
      <Button variant="contained" disabled={loading || !valid.length} onClick={() => {
        try { onApply(appendImportedRecipients(existing, valid), valid.length); close(); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Data penerima belum dapat digabung.'); }
      }}>Tambahkan {valid.length} penerima valid</Button>
    </DialogActions>
  </Dialog>;
}
