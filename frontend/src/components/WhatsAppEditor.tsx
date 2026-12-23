// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { lazy, Suspense, useState, useRef, useCallback } from 'react';
import { Box, Button, Chip, CircularProgress, IconButton, Popover, Stack, ToggleButton, ToggleButtonGroup, TextField, Tooltip, Typography } from '@mui/material';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import StrikethroughSIcon from '@mui/icons-material/StrikethroughS';
import CodeIcon from '@mui/icons-material/Code';
import EmojiIcon from '@mui/icons-material/SentimentSatisfiedAlt';
import ShuffleIcon from '@mui/icons-material/Shuffle';
import CloseIcon from '@mui/icons-material/Close';
import WhatsAppText from './inbox/WhatsAppText';
import SpinTextPopover from './editor/SpinTextPopover';
import MessageVariablePopover from './editor/MessageVariablePopover';
import { insertAtSelection, spinTextAtSelection, type TextSelection } from './editor/textInsertion';

const EmojiPickerContent = lazy(() => import('./editor/EmojiPickerContent'));

const FORMATS = [
  { key: 'bold', icon: <FormatBoldIcon fontSize="small" />, label: 'Bold', wrapper: '*' },
  { key: 'italic', icon: <FormatItalicIcon fontSize="small" />, label: 'Italic', wrapper: '_' },
  { key: 'strike', icon: <StrikethroughSIcon fontSize="small" />, label: 'Coret', wrapper: '~' },
  { key: 'mono', icon: <CodeIcon fontSize="small" />, label: 'Monospace', wrapper: '```' },
];

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  error?: boolean;
  helperText?: string;
  label?: string;
  compact?: boolean;
  maxLength?: number;
  disabled?: boolean;
  showPreviewToggle?: boolean;
  nameVariable?: boolean;
  spinText?: boolean;
  variables?: string[];
}

export default function WhatsAppEditor({ value, onChange, placeholder, rows = 4, error, helperText, label, compact = false, maxLength, disabled = false, showPreviewToggle = true, nameVariable = false, spinText = false, variables }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const selection = useRef<TextSelection>({ start: value.length, end: value.length });
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
  const [variableAnchor, setVariableAnchor] = useState<HTMLElement | null>(null);
  const [spin, setSpin] = useState<({ anchor: HTMLElement } & ReturnType<typeof spinTextAtSelection>) | null>(null);
  const captureSelection = () => {
    const element = textareaRef.current;
    if (element) selection.current = { start: element.selectionStart, end: element.selectionEnd };
    return selection.current;
  };
  const insert = (text: string, range = selection.current) => {
    const result = insertAtSelection(value, text, range);
    onChange(result.value); setPreview(false); setEmojiAnchor(null); setSpin(null); setVariableAnchor(null);
    selection.current = { start: result.cursor, end: result.cursor };
    requestAnimationFrame(() => { if (textareaRef.current) updateCursor(textareaRef.current, result.cursor, result.cursor); });
  };
  const focusEditor = () => requestAnimationFrame(() => { textareaRef.current?.focus(); });

  const updateCursor = (el: HTMLTextAreaElement, selStart: number, selEnd: number) => {
    // Pastikan fokus dulu, lalu set selection range.
    // Pakai requestAnimationFrame hanya untuk memastikan browser sudah selesai layout.
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(selStart, selEnd));
  };

  const insertFormat = useCallback((wrapper: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const wlen = wrapper.length;
    const hasSelection = start !== end;

    // Cek apakah teks yang dipilih / sekitar kursor sudah dibungkus wrapper.
    // Kalau iya → UNTOGGLE (hapus wrapper), kalau tidak → tambahkan.
    const before = value.substring(start - wlen, start);
    const after = value.substring(end, end + wlen);
    const selected = value.substring(start, end);
    const alreadyWrapped = before === wrapper && after === wrapper;

    let newText: string;
    let newStart: number;
    let newEnd: number;

    if (alreadyWrapped) {
      // Hapus wrapper di kiri & kanan
      newText = value.substring(0, start - wlen) + selected + value.substring(end + wlen);
      newStart = start - wlen;
      newEnd = end - wlen;
    } else {
      // Tambahkan wrapper
      const inner = hasSelection ? selected : 'teks';
      newText = value.substring(0, start) + wrapper + inner + wrapper + value.substring(end);
      newStart = start + wlen;
      newEnd = newStart + inner.length;
    }

    // 1. Update DOM langsung (imperative)
    el.value = newText;

    // 2. Set selection
    updateCursor(el, newStart, newEnd);

    // 3. Sync ke React
    onChange(newText);
  }, [value, onChange]);

  return (
    <Box sx={compact ? {
      display: 'flex', flexDirection: 'column-reverse', overflow: 'hidden',
      border: '1px solid', borderColor: error ? 'error.main' : 'divider', borderRadius: '14px',
      '&:focus-within': { borderColor: 'primary.main', boxShadow: t => `inset 0 0 0 1px ${t.palette.primary.main}` },
      '& .MuiOutlinedInput-root.Mui-focused': { boxShadow: 'none' },
      '& .MuiOutlinedInput-root .MuiOutlinedInput-notchedOutline': { border: 'none' },
      '& .MuiOutlinedInput-root': { py: 1.25, fontSize: '0.9rem' },
      '& [role=toolbar]': { px: .75, py: .5, mb: 0, gap: .25, bgcolor: 'action.hover' },
      '& .MuiToggleButton-root': { border: 0, borderRadius: '50%', color: 'text.secondary', p: .75 },
      '& [role=toolbar] > .MuiButton-root:last-child': { ml: 'auto', py: .5, minHeight: 30, px: 1, fontSize: 12 },
    } : undefined}>
      <Box role="toolbar" aria-label={compact ? `Format ${label}` : "Format pesan"} sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: .5, mb: 1 }}>
        <ToggleButtonGroup size="small" exclusive={false} disabled={disabled}>
          {FORMATS.map(f => (
            <ToggleButton
              key={f.key}
              value={f.key}
              aria-label={f.label}
              onMouseDown={e => e.preventDefault()} // cegah textarea kehilangan fokus
              onClick={() => insertFormat(f.wrapper)}
              sx={{ px: .75, minWidth: 30 }}
            >
              {f.icon}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Tooltip title="Emoji"><span><IconButton size="small" disabled={disabled} aria-label="Pilih emoji" aria-haspopup="dialog" aria-expanded={!!emojiAnchor}
          onMouseDown={e => e.preventDefault()} onClick={event => { captureSelection(); setEmojiAnchor(event.currentTarget); }}><EmojiIcon fontSize="small" /></IconButton></span></Tooltip>
        {spinText && <Button size="small" disabled={disabled} startIcon={<ShuffleIcon fontSize="small" />} aria-label="Sisipkan spin text" aria-haspopup="dialog" aria-expanded={!!spin}
          sx={{ minWidth: 0, px: .75, '& .MuiButton-startIcon': { mr: .5 } }}
          onMouseDown={e => e.preventDefault()} onClick={event => setSpin({ anchor: event.currentTarget, ...spinTextAtSelection(value, captureSelection()) })}>Spin text</Button>}
        {nameVariable && <Button size="small" disabled={disabled} aria-label="Sisipkan nama pelanggan" sx={{ minWidth: 0, px: .75 }}
          onMouseDown={e => e.preventDefault()} onClick={() => insert('{nama}', captureSelection())}>{'{nama}'}</Button>}
        {variables && <Button size="small" disabled={disabled} aria-haspopup="dialog" aria-expanded={!!variableAnchor} onMouseDown={e => e.preventDefault()}
          onClick={event => { captureSelection(); setVariableAnchor(event.currentTarget); }}>Variabel</Button>}
        {showPreviewToggle && <Button
          size="small" disabled={disabled}
          onClick={() => setPreview(!preview)}
          sx={{ cursor: 'pointer', userSelect: 'none', fontWeight: 600 }}
        >
          {preview ? 'Edit' : 'Pratinjau'}
        </Button>}
      </Box>
      {variables && <Box sx={{ mb: 1.5 }} aria-label="Variabel dari data penerima">
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: .75 }}>
          {variables.length ? 'Dari kolom data penerima — klik untuk menyisipkan ke pesan:' : 'Impor data penerima untuk menampilkan variabel tambahan. Contoh: kolom Paket menjadi {paket}.'}
        </Typography>
        {!!variables.length && <Stack direction="row" sx={{ flexWrap: 'wrap', gap: .75 }}>{variables.map(key => <Chip key={key} size="small" variant="outlined" label={`{${key}}`} disabled={disabled}
          onMouseDown={event => event.preventDefault()} onClick={() => insert(`{${key}}`, captureSelection())} />)}</Stack>}
      </Box>}
      {preview && showPreviewToggle ? (
        <Box
          sx={{
            minHeight: rows * 24 + 16,
            maxHeight: 360,
            overflowY: 'auto',
            p: 1.5,
            border: compact ? 0 : '1px solid',
            borderColor: error ? 'error.main' : 'divider',
            borderRadius: 1,
            fontSize: '0.9rem',
            lineHeight: 1.6,
            whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
          }}
        >{value ? <WhatsAppText text={value} /> : <Typography color="text.secondary" variant="body2">Ketik pesan…</Typography>}</Box>
      ) : (
        <TextField
          fullWidth
          multiline
          rows={rows}
          size="small"
          label={compact ? undefined : label}
          slotProps={{ htmlInput: { maxLength, "aria-label": compact ? label : undefined } }}
          disabled={disabled}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder || 'Tulis pesan broadcast…'}
          error={error}
          helperText={helperText}
          inputRef={textareaRef}
        />
      )}
      {variableAnchor && <MessageVariablePopover anchor={variableAnchor} variables={variables || []} onSelect={key => insert(`{${key}}`)} onClose={() => { setVariableAnchor(null); focusEditor(); }} />}
      {!!emojiAnchor && <Popover open anchorEl={emojiAnchor} disableRestoreFocus onClose={() => { setEmojiAnchor(null); focusEditor(); }}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { role: 'dialog', 'aria-label': 'Pilih emoji', sx: { width: 360, maxWidth: 'calc(100vw - 24px)', mt: 1, overflow: 'hidden' } } }}>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, pt: 1 }}><Typography variant="subtitle2">Emoji</Typography>
          <IconButton size="small" aria-label="Tutup emoji" onClick={() => { setEmojiAnchor(null); focusEditor(); }}><CloseIcon fontSize="small" /></IconButton>
        </Stack>
        <Suspense fallback={<Box sx={{ py: 6, textAlign: 'center' }}><CircularProgress size={24} aria-label="Memuat emoji" /></Box>}><EmojiPickerContent onSelect={emoji => insert(emoji)} /></Suspense>
      </Popover>}
      {spin && <SpinTextPopover anchor={spin.anchor} choices={spin.choices} editing={spin.editing} onClose={() => { setSpin(null); focusEditor(); }} onInsert={text => insert(text, spin.selection)} />}
    </Box>
  );
}
