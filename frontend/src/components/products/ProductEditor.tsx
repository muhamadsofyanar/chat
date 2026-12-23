// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { isAxiosError } from 'axios';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, Chip,
  Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel, IconButton,
  MenuItem, Paper, Stack, Step, StepButton, Stepper, Switch, TextField, Tooltip, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/Delete';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ProductChoices from './ProductChoices';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import { useGenerateProductAI, useSaveProduct } from '../../hooks';
import type { CheckoutStepConfig, CheckoutStepType, Product, ProductButtonAction, ProductButtonConfig, ProductDetailItem, ProductType } from '../../types';
import { swalConfirm, swalToast } from '../../services/swal';
import ImageUploadField from '../common/ImageUploadField';
import { pickupDetails, pickupOnly, orderSteps, readOrderConfig, validProductOptions, buttonActions, buttonIcons, checkoutStepsForType, cleanKey, defaultButtonIcon, defaultButtons, usesOrderPreset, parseProductDetails, productDetailPlaceholder, productTypes, setupKinds, stepTypes, suggestedProductDetails } from './productConfig';

const defaultSuccess = 'Pesanan *{order_code}* berhasil dicatat. Terima kasih.';
const sectionNames = ['Info produk', 'Pengetahuan AI', 'Data pesanan'];
const fieldNames: Record<string, string> = { quantity: 'Jumlah', customer_name: 'Nama pelanggan', address: 'Alamat lengkap', delivery_account: 'Email / akun penerima', note: 'Catatan', need: 'Kebutuhan', schedule: 'Jadwal', location: 'Lokasi', package: 'Paket', account: 'Email / akun', start_date: 'Tanggal mulai', participant_name: 'Nama peserta', participants: 'Jumlah peserta', session: 'Sesi', contact: 'Kontak', donor_name: 'Nama donatur', items: 'Barang', condition: 'Kondisi', pickup_address: 'Alamat penjemputan', pickup_schedule: 'Jadwal penjemputan' };
function failureMessage(error: unknown, fallback: string) { return isAxiosError<{ error?: string }>(error) ? error.response?.data?.error || fallback : fallback; }

export default function ProductEditor({ agentId, product, onClose, onSaved }: { agentId: number; product: Product | null; onClose: () => void; onSaved?: () => void }) {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('sm'));
  const save = useSaveProduct(agentId);
  const generate = useGenerateProductAI(agentId);
  const [section, setSection] = useState(0);
  const [name, setName] = useState(product?.name || '');
  const [kind, setKind] = useState<ProductType>(product?.product_type || 'physical');
  const [price, setPrice] = useState(product?.price || '');
  const [description, setDescription] = useState(product?.description || '');
  const [initialDetails] = useState(() => parseProductDetails(product?.details_json, kind));
  const [pickup, setPickup] = useState(() => kind === 'physical' && pickupOnly(initialDetails));
  const [pickupLocation, setPickupLocation] = useState(() => initialDetails.find(d => d.label.trim().toLowerCase() === 'lokasi pengambilan')?.value || '');
  const [details, setDetails] = useState(() => {
    if (!pickup) return initialDetails;
    return initialDetails.filter(d => d.label.trim().toLowerCase() !== 'lokasi pengambilan').map(d => d.label.trim().toLowerCase() === 'pengiriman' ? { ...d, value: '' } : d);
  });
  const localPickup = kind === 'physical' && pickup;
  const effectiveDetails = localPickup
    ? [...details.filter(d => !['pengiriman', 'lokasi pengambilan'].includes(d.label.trim().toLowerCase())), ...pickupDetails(pickupLocation)]
    : details;
  const [knowledge, setKnowledge] = useState(product?.knowledge || '');
  const [guidance, setGuidance] = useState(product?.ai_sales_guidance || '');
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [initialOrder] = useState(() => readOrderConfig(product));
  const [buttons, setButtons] = useState(initialOrder.buttons);
  const [fields, setFields] = useState(initialOrder.fields);
  const [previousAddress, setPreviousAddress] = useState<{ field: CheckoutStepConfig; position: number }>();
  const [handoff, setHandoff] = useState(product?.checkout_handoff ?? true);
  const [success, setSuccess] = useState(product?.checkout_success_message ?? '');
  const [error, setError] = useState('');
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [buttonsOpen, setButtonsOpen] = useState(false);
  const checkout = buttons.some(button => button.action === 'checkout');
  const digital = kind === 'digital';
  const typeLabel = productTypes.find(type => type.value === kind)?.label || 'Produk';
  const busy = save.isPending || generate.isPending;
  const customFields = !usesOrderPreset(kind, pickup, fields);

  const changePickup = (enabled: boolean) => {
    const position = fields.findIndex(f => f.key === 'address');
    if (enabled) {
      if (position !== -1) setPreviousAddress({ field: fields[position], position });
      const withoutAddress = fields.filter(f => f.key !== 'address');
      setFields(withoutAddress.length ? withoutAddress : orderSteps('physical', true));
    } else if (position === -1 && (previousAddress || !customFields)) {
      const next = [...fields];
      next.splice(previousAddress?.position ?? 2, 0, previousAddress?.field ?? checkoutStepsForType('physical')[2]);
      setFields(next);
    }
    setPickup(enabled);
  };

  const changeType = (next: ProductType) => {
    const suggestions = suggestedProductDetails(next);
    setDetails(previous => [
      ...suggestions.map(item => previous.find(old => old.label === item.label) || item),
      ...previous.filter(item => item.value.trim() && !suggestions.some(nextItem => nextItem.label === item.label)),
    ]);
    if (!customFields && next !== kind) setFields(orderSteps(next, pickup));
    setKind(next); setError('');
  };
  const updateDetail = (index: number, patch: Partial<ProductDetailItem>) => setDetails(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const updateField = (index: number, patch: Partial<CheckoutStepConfig>) => setFields(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const updateButton = (index: number, patch: Partial<ProductButtonConfig>) => setButtons(items => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const moveField = (index: number, direction: number) => setFields(previous => {
    const next = [...previous]; const target = index + direction;
    if (target >= 0 && target < next.length) [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  const toggleCheckout = (enabled: boolean) => {
    if (enabled) {
      if (buttons.length >= 3) { setButtonsOpen(true); setError('Hapus satu tombol pada kartu produk untuk menambahkan pemesanan.'); return; }
      setButtons(previous => [{ key: `order_${Date.now()}`, label: 'Pesan Sekarang', icon: '🛒', action: 'checkout' }, ...previous]);
    } else {
      const remaining = buttons.filter(button => button.action !== 'checkout');
      setButtons(remaining.length ? remaining : [defaultButtons()[1]]);
    }
    setError('');
  };
  const validate = (): { message: string; section: number } | null => {
    if (!name.trim()) return { message: 'Isi nama produk terlebih dahulu.', section: 0 };
    const completed = effectiveDetails.filter(item => item.label.trim() && item.value.trim());
    if (completed.length > 30 || new Set(completed.map(item => item.label.trim().toLowerCase())).size !== completed.length) return { message: 'Gunakan maksimal 30 informasi dengan nama yang berbeda.', section: 1 };
    if (knowledge.length > 20000 || guidance.length > 8000) return { message: 'Pengetahuan maksimal 20.000 dan arahan AI maksimal 8.000 karakter.', section: 1 };
    if (!buttons.length || buttons.length > 3 || buttons.some(b => !b.label.trim() || b.action === 'reply' && !b.response?.trim())) {
      setButtonsOpen(true); return { message: 'Lengkapi label dan balasan tombol pada kartu produk.', section: 2 };
    }
    if (checkout && (!fields.length || fields.some(f => !f.label.trim() || f.type === 'select' && !validProductOptions(f.options)))) {
      setCustomFieldsOpen(true); return { message: 'Lengkapi data pesanan. Gunakan 2–10 pilihan yang berbeda.', section: 2 };
    }
    const keys = fields.map((f, i) => cleanKey(f.key, `field_${i + 1}`));
    if (localPickup && keys.includes('address')) { setCustomFieldsOpen(true); return { message: 'Untuk ambil di tempat, hapus kolom alamat pengiriman.', section: 2 }; }
    if (checkout && new Set(keys).size !== keys.length) { setCustomFieldsOpen(true); return { message: 'Kode data pesanan harus berbeda.', section: 2 }; }
    return null;
  };
  const submit = async () => {
    const invalid = validate();
    if (invalid) { setSection(invalid.section); setError(invalid.message); return; }
    const form = new FormData();
    for (const [key, value] of Object.entries({
      name: name.trim(), product_type: kind, price: price.trim(), description: description.trim(),
      details_json: JSON.stringify(effectiveDetails.map(d => ({ label: d.label.trim(), value: d.value.trim() })).filter(d => d.label && d.value)),
      knowledge: knowledge.trim(), ai_sales_guidance: guidance.trim(),
      buttons_json: JSON.stringify(buttons.map((b, i) => ({ ...b, key: cleanKey(b.key, `button_${i + 1}`), label: b.label.trim(), response: b.response?.trim() }))),
      checkout_steps_json: JSON.stringify(fields.map((f, i) => ({ ...f, key: cleanKey(f.key, `field_${i + 1}`), label: f.label.trim(), options: f.type === 'select' ? f.options?.map(o => o.trim()).filter(Boolean) : undefined }))),
      checkout_handoff: String(handoff), checkout_success_message: success.trim(), remove_image: String(removeImage),
    })) form.append(key, value);
    if (image) form.append('image', image);
    try { await save.mutateAsync({ id: product?.id, fd: form }); swalToast(product ? 'Produk diperbarui' : 'Produk ditambahkan', 'success'); onSaved?.(); onClose(); }
    catch (e) { setError(failureMessage(e, 'Produk belum tersimpan. Coba lagi.')); }
  };
  const generateDraft = async () => {
    const facts = effectiveDetails.filter(d => d.label.trim() && d.value.trim());
    if (!name.trim() || Array.from(description.trim() + knowledge.trim() + facts.map(d => d.value.trim()).join('')).length < 15) { setError('Isi nama dan minimal 15 karakter deskripsi, detail, atau FAQ.'); return; }
    if ((knowledge.trim() || guidance.trim()) && !await swalConfirm('Ganti draf pengetahuan dan arahan AI?', 'Tinjau hasilnya sebelum menyimpan produk.')) return;
    setError('');
    try {
      const result = await generate.mutateAsync({ name: name.trim(), product_type: kind, price: price.trim(), description: description.trim(), details_json: JSON.stringify(facts), existing_knowledge: knowledge.trim(), checkout_enabled: checkout });
      setKnowledge(result.knowledge || ''); setGuidance(result.ai_sales_guidance || '');
      swalToast('Draf siap. Periksa sebelum disimpan.', 'success');
    } catch (e) { setError(failureMessage(e, 'Draf AI belum tersedia.')); }
  };
  const next = () => {
    if (section === 0 && !name.trim()) { setError('Isi nama produk terlebih dahulu.'); return; }
    setError(''); setSection(current => Math.min(current + 1, 2));
  };

  return <Dialog open onClose={() => !busy && onClose()} maxWidth="md" fullWidth fullScreen={mobile} aria-labelledby="product-editor-title" slotProps={{ paper: { sx: { height: { sm: 'min(850px, 92dvh)' } } } }}>
    <DialogTitle component="div" sx={{ pb: 1 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <Box sx={{ minWidth: 0 }}><Typography id="product-editor-title" variant="h6" noWrap>{product ? 'Edit produk' : 'Produk baru'}</Typography><Typography variant="body2" color="text.secondary" noWrap>{product ? product.name : 'Siapkan produk untuk dijawab dan ditawarkan AI.'}</Typography></Box>
        <IconButton aria-label="Tutup editor produk" disabled={busy} onClick={onClose}><CloseIcon /></IconButton>
      </Stack>
      <Stepper nonLinear alternativeLabel={mobile} activeStep={section} sx={{ mt: 2.5, mb: 1, '& .MuiStepLabel-label': { fontSize: { xs: 11, sm: 13 } }, '& .MuiStep-root': { px: { xs: .5, sm: 1 } } }}>
        {sectionNames.map((label, index) => <Step key={label}><StepButton disabled={busy} onClick={() => { setSection(index); setError(''); }}>{label}</StepButton></Step>)}
      </Stepper>
    </DialogTitle>
    <DialogContent key={section} dividers sx={{ p: { xs: 2, sm: 3 } }}>
      {initialOrder.repaired && <Alert severity="warning" sx={{ mb: 2 }}>Pengaturan lama tidak valid. Periksa data pesanan sebelum menyimpan.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      <Box component="fieldset" disabled={busy} sx={{ m: 0, p: 0, border: 0, minWidth: 0 }}>
      {section === 0 && <Stack spacing={3}>
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>Apa yang dijual?</Typography>
          <ProductChoices value={kind} onChange={changeType} disabled={busy} />
          <TextField select size="small" label="Jenis lainnya" value={setupKinds.some(option => option === kind) ? '' : kind} onChange={e => changeType(e.target.value as ProductType)} sx={{ mt: 1.5, width: { xs: '100%', sm: 260 } }}>
            {productTypes.slice(setupKinds.length).map(type => <MenuItem value={type.value} key={type.value}>{type.label}</MenuItem>)}
          </TextField>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 240px' }, gap: 3, alignItems: 'start' }}>
          <Stack spacing={2.5}>
            <TextField required fullWidth label={kind === 'service' ? 'Nama jasa' : 'Nama produk'} value={name} onChange={e => setName(e.target.value)} placeholder={digital ? 'Nama file, aplikasi, atau paket' : kind === 'service' ? 'Konsultasi desain' : 'Nama produk'} error={!!error && !name.trim()} />
            <TextField fullWidth label="Harga" value={price} onChange={e => setPrice(e.target.value)} placeholder={kind === 'subscription' ? 'Rp99.000 / bulan' : kind === 'service' ? 'Rp150.000 per sesi' : 'Rp99.000'} helperText="Kosongkan jika harga perlu dikonfirmasi." />
            <TextField fullWidth label="Deskripsi singkat" multiline minRows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder={digital ? 'Isi produk dan manfaatnya untuk pembeli.' : kind === 'service' ? 'Cakupan dan hasil layanan.' : 'Ringkasan produk dan kegunaannya.'} />
            {kind === 'physical' && <Box>
              <FormControlLabel control={<Checkbox size="small" checked={pickup} onChange={e => changePickup(e.target.checked)} />} label="Hanya ambil di tempat" />
              {pickup && <TextField sx={{ mt: 1 }} fullWidth size="small" label="Lokasi pengambilan" placeholder="Cabang Dago, Bandung" value={pickupLocation}
                slotProps={{ htmlInput: { maxLength: 2000 } }} onChange={e => setPickupLocation(e.target.value)} />}
            </Box>}
          </Stack>
          <ImageUploadField title={digital ? 'Pratinjau digital' : 'Gambar produk'} file={image} preview={removeImage ? '' : product?.image_url}
            hint={digital ? 'Unggah gambar pratinjau yang boleh dibagikan.' : 'AI dapat mengirim gambar saat relevan.'}
            onChange={file => { setImage(file); setRemoveImage(false); }} onRemove={() => { setImage(null); setRemoveImage(true); }} disabled={busy} />
        </Box>
      </Stack>}

      {section === 1 && <Stack spacing={3}>
        <Box><Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: .5 }}><Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{digital ? 'File & lisensi' : kind === 'physical' ? 'Spesifikasi & pengiriman' : 'Detail & ketentuan'}</Typography><Chip size="small" label={typeLabel} variant="outlined" /></Stack><Typography variant="body2" color="text.secondary">Isi yang berlaku. AI memakai informasi ini saat menjawab.</Typography></Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.5 }}>
          {details.map((detail, index) => {
            if (localPickup && ['pengiriman', 'lokasi pengambilan'].includes(detail.label.trim().toLowerCase())) return null;
            const preset = suggestedProductDetails(kind).some(item => item.label === detail.label);
            return preset ? <TextField key={`${kind}-${index}`} fullWidth size="small" label={detail.label} value={detail.value} onChange={e => updateDetail(index, { value: e.target.value })} placeholder={productDetailPlaceholder(kind, detail.label)} multiline minRows={2} />
              : <Paper key={`${kind}-${index}`} variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1.5}><Stack direction="row" spacing={1}><TextField fullWidth size="small" label="Nama informasi" value={detail.label} onChange={e => updateDetail(index, { label: e.target.value })} /><IconButton aria-label="Hapus informasi" onClick={() => setDetails(previous => previous.filter((_, i) => i !== index))}><DeleteOutlineIcon /></IconButton></Stack><TextField fullWidth size="small" label="Isi informasi" multiline minRows={2} value={detail.value} onChange={e => updateDetail(index, { value: e.target.value })} /></Stack></Paper>;
          })}
        </Box>
        <Button startIcon={<AddIcon />} variant="text" sx={{ alignSelf: 'flex-start' }} disabled={details.length >= 30} onClick={() => setDetails(previous => [...previous, { label: '', value: '' }])}>Tambah informasi</Button>
        <Divider />
        <TextField fullWidth label="FAQ & ketentuan tambahan" multiline minRows={4} value={knowledge} onChange={e => setKnowledge(e.target.value)} placeholder={digital ? 'Syarat penggunaan, pembaruan, dukungan, dan penyerahan akses.' : 'Pertanyaan pelanggan, cara penggunaan, pengiriman, atau retur.'} slotProps={{ htmlInput: { maxLength: 20000 } }} />
        <Accordion variant="outlined" disableGutters>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="subtitle2">Gaya penawaran AI</Typography></AccordionSummary>
          <AccordionDetails><Stack spacing={2}><TextField fullWidth label="Arahan penawaran" helperText="Atur cara menawarkan produk. Tulis harga dan ketentuan di bagian produk agar bisa diperiksa AI." multiline minRows={3} value={guidance} onChange={e => setGuidance(e.target.value)} placeholder="Apa yang perlu dibantu atau ditanyakan sebelum pelanggan memesan?" slotProps={{ htmlInput: { maxLength: 8000 } }} /><Button startIcon={<AutoAwesomeIcon />} variant="outlined" onClick={() => void generateDraft()} disabled={busy} sx={{ alignSelf: 'flex-start' }}>{generate.isPending ? 'Menyusun…' : 'Bantu susun FAQ & arahan'}</Button></Stack></AccordionDetails>
        </Accordion>
      </Stack>}

      {section === 2 && <Stack spacing={2.5}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 2 }}><Box><Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Terima pesanan lewat chat</Typography><Typography variant="body2" color="text.secondary">{checkout ? (localPickup ? 'Pelanggan mengambil pesanan di lokasi.' : 'AI meminta data setelah pelanggan ingin memesan.') : 'AI hanya menjawab pertanyaan.'}</Typography></Box><Switch checked={checkout} onChange={e => toggleCheckout(e.target.checked)} slotProps={{ input: { 'aria-label': 'Terima pesanan lewat chat' } }} /></Stack>
        {checkout && <>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, alignItems: 'center', mb: 1.5 }}><Typography variant="subtitle2">Data yang dikumpulkan</Typography><Chip size="small" label={customFields ? 'Disesuaikan' : typeLabel} variant="outlined" /></Stack>
            <Stack spacing={1.5}>{fields.map((field, i) => <Stack key={i} direction="row" sx={{ justifyContent: 'space-between', gap: 2 }}><Typography variant="body2">{fieldNames[field.key] || field.label}</Typography><Typography variant="caption" color="text.secondary">{field.required ? 'Wajib' : 'Opsional'}</Typography></Stack>)}</Stack>
            {digital && fields.some(field => field.key === 'address' || field.key === 'pickup_address') ?
              <Alert severity="warning" sx={{ mt: 2 }} action={<Button size="small" onClick={() => setCustomFieldsOpen(true)}>Periksa</Button>}>Produk digital ini masih meminta alamat pengiriman.</Alert>
              : digital && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>AI mencatat permintaan. Tim Anda memeriksa pembayaran dan memberi akses.</Typography>}
          </Paper>
          <Accordion variant="outlined" disableGutters expanded={customFieldsOpen} onChange={(_, expanded) => setCustomFieldsOpen(expanded)}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="subtitle2">Sesuaikan data pesanan</Typography></AccordionSummary>
            <AccordionDetails><Stack spacing={2}>
              <Typography variant="body2" color="text.secondary">Panduan data untuk AI. Pertanyaan mengikuti percakapan pelanggan.</Typography>
              {customFields && <Button size="small" sx={{ alignSelf: 'flex-start' }} onClick={async () => { if (await swalConfirm('Gunakan data bawaan?', 'Pengaturan data pada draf ini akan diganti sesuai jenis produk.')) setFields(orderSteps(kind, pickup)); }}>Gunakan bawaan {typeLabel.toLowerCase()}</Button>}
              {fields.map((field, index) => <Paper key={index} variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1.5}>
                <TextField fullWidth size="small" label={`Data ${index + 1} yang dibutuhkan`} value={field.label} onChange={e => updateField(index, { label: e.target.value })} />
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
                  <TextField select size="small" label="Tipe jawaban" value={field.type} onChange={e => updateField(index, { type: e.target.value as CheckoutStepType, options: e.target.value === 'select' ? field.options || ['Pilihan 1', 'Pilihan 2'] : undefined })} sx={{ minWidth: 130 }}>{stepTypes.map(type => <MenuItem key={type.value} value={type.value}>{type.label}</MenuItem>)}</TextField>
                  <FormControlLabel control={<Switch size="small" checked={field.required} onChange={e => updateField(index, { required: e.target.checked })} />} label="Wajib" />
                  <Box sx={{ flex: 1 }} />
                  <Tooltip title="Naik"><span><IconButton size="small" aria-label={`Naikkan data ${index + 1}`} disabled={!index} onClick={() => moveField(index, -1)}><ArrowUpwardIcon fontSize="small" /></IconButton></span></Tooltip>
                  <Tooltip title="Turun"><span><IconButton size="small" aria-label={`Turunkan data ${index + 1}`} disabled={index === fields.length - 1} onClick={() => moveField(index, 1)}><ArrowDownwardIcon fontSize="small" /></IconButton></span></Tooltip>
                  <IconButton size="small" aria-label={`Hapus data ${index + 1}`} disabled={fields.length <= 1} onClick={() => setFields(previous => previous.filter((_, i) => i !== index))}><DeleteOutlineIcon fontSize="small" /></IconButton>
                </Stack>
                {field.type === 'select' && <TextField size="small" label="Pilihan, pisahkan dengan koma" value={field.options?.join(',') || ''} onChange={e => updateField(index, { options: e.target.value.split(',') })} />}
                <Box component="details"><Typography component="summary" variant="caption" sx={{ cursor: 'pointer', color: 'text.secondary' }}>Kode data</Typography><TextField size="small" label="Kode unik" value={field.key} onChange={e => updateField(index, { key: e.target.value })} sx={{ mt: 1 }} /></Box>
              </Stack></Paper>)}
              <Button startIcon={<AddIcon />} sx={{ alignSelf: 'flex-start' }} onClick={() => setFields(previous => [...previous, { key: `field_${Date.now()}`, label: '', type: 'text', required: true }])}>Tambah data</Button>
            </Stack></AccordionDetails>
          </Accordion>
          <TextField select fullWidth label="Setelah pesanan dikonfirmasi" value={handoff ? 'human' : 'ai'} onChange={e => setHandoff(e.target.value === 'human')}><MenuItem value="human">Teruskan percakapan ke CS</MenuItem><MenuItem value="ai">AI tetap menjawab pertanyaan</MenuItem></TextField>
          <Accordion variant="outlined" disableGutters><AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="subtitle2">Pesan konfirmasi</Typography></AccordionSummary><AccordionDetails><TextField fullWidth multiline minRows={3} label="Pesan setelah dicatat" placeholder={defaultSuccess} value={success} onChange={e => setSuccess(e.target.value)} helperText="Gunakan {order_code} untuk kode pesanan dan {product} untuk nama produk." /></AccordionDetails></Accordion>
        </>}
        <Accordion variant="outlined" disableGutters expanded={buttonsOpen} onChange={(_, expanded) => setButtonsOpen(expanded)}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography variant="subtitle2">Kartu produk WhatsApp</Typography></AccordionSummary>
          <AccordionDetails><Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">Tombol untuk kartu produk yang dikirim ke pelanggan.</Typography>
            {buttons.map((button, index) => <Paper key={index} variant="outlined" sx={{ p: 1.5 }}><Stack spacing={1.5}>
              <Stack direction="row" spacing={1}><TextField select size="small" label="Ikon" value={button.icon || 'none'} onChange={e => updateButton(index, { icon: e.target.value })} sx={{ width: 100, flexShrink: 0 }}>{buttonIcons.map(icon => <MenuItem key={icon} value={icon}>{icon === 'none' ? 'Tanpa' : icon}</MenuItem>)}</TextField><TextField size="small" fullWidth label="Nama tombol" value={button.label} onChange={e => updateButton(index, { label: e.target.value })} /><IconButton aria-label={`Hapus tombol ${index + 1}`} disabled={buttons.length <= 1} onClick={() => setButtons(previous => previous.filter((_, i) => i !== index))}><DeleteOutlineIcon /></IconButton></Stack>
              <TextField select fullWidth size="small" label="Saat dipilih" value={button.action} onChange={e => updateButton(index, { action: e.target.value as ProductButtonAction, icon: defaultButtonIcon(e.target.value as ProductButtonAction) })}>{buttonActions.map(action => <MenuItem key={action.value} value={action.value}>{action.label}</MenuItem>)}</TextField>
              {(button.action === 'reply' || button.action === 'handoff') && <TextField fullWidth size="small" label="Balasan" multiline minRows={2} value={button.response || ''} onChange={e => updateButton(index, { response: e.target.value })} />}
            </Stack></Paper>)}
            <Button startIcon={<AddIcon />} sx={{ alignSelf: 'flex-start' }} disabled={buttons.length >= 3} onClick={() => setButtons(previous => [...previous, { key: `button_${Date.now()}`, label: '', icon: '💬', action: 'ai' }])}>Tambah tombol</Button>
          </Stack></AccordionDetails>
        </Accordion>
      </Stack>}
      </Box>
    </DialogContent>
    <DialogActions disableSpacing sx={{ px: { xs: 1.5, sm: 3 }, py: 2, gap: { xs: .25, sm: 1 }, flexWrap: 'wrap', '& .MuiButton-root': { px: { xs: 1.25, sm: 2 } } }}>
      <Button color="inherit" disabled={busy} onClick={() => section ? setSection(section - 1) : onClose()}>{section ? 'Kembali' : 'Batal'}</Button>
      <Box sx={{ flex: 1 }} />
      {section < 2 && <Button variant={product ? 'outlined' : 'contained'} disabled={busy} onClick={next}>Lanjut</Button>}
      {(section === 2 || product) && <Button variant="contained" disabled={busy} onClick={() => void submit()}>{save.isPending ? 'Menyimpan…' : product ? 'Simpan perubahan' : 'Simpan produk'}</Button>}
    </DialogActions>
  </Dialog>;
}
