// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, ButtonBase, Typography } from '@mui/material';
import PDFIcon from '@mui/icons-material/PictureAsPdfOutlined';
import WebIcon from '@mui/icons-material/LanguageRounded';
import ChatIcon from '@mui/icons-material/ContentPasteRounded';
import WriteIcon from '@mui/icons-material/EditOutlined';
import SelectedIcon from '@mui/icons-material/CheckCircleRounded';

const methods = {
  text: { title: 'Tempel teks', hint: 'Katalog, FAQ, atau TXT', Icon: ChatIcon, color: 'primary.main' },
  web: { title: 'Website', hint: 'Tautan situs bisnis', Icon: WebIcon, color: 'success.main' },
  pdf: { title: 'Unggah PDF', hint: 'Brosur atau daftar harga', Icon: PDFIcon, color: 'error.main' },
  business: { title: 'Isi manual', hint: 'Profil dan aturan bisnis', Icon: WriteIcon, color: 'text.secondary' },
  manual: { title: 'Teks & gambar', hint: 'Tulis jawaban atau FAQ', Icon: WriteIcon, color: 'primary.main' },
};

type Method = keyof typeof methods;
interface Props<T extends Method> {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}

export default function KnowledgeSources<T extends Method>({ options, value, onChange, disabled }: Props<T>) {
  const small = '@container sources (max-width: 540px)';
  return <Box sx={{ containerName: 'sources', containerType: 'inline-size' }}>
    <Box role="group" aria-label="Sumber bahan jawaban" sx={{
      display: 'grid', gap: 1.5, gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))`,
      '@container sources (max-width: 790px)': { gridTemplateColumns: `repeat(${options.length === 4 ? 2 : 3}, minmax(0,1fr))`, gap: 1 },
    }}>
      {options.map(method => {
        const { Icon, title, hint, color } = methods[method];
        const selected = value === method;
        return <ButtonBase key={method} aria-label={title} aria-pressed={selected} onClick={() => onChange(method)} disabled={disabled}
          sx={{
            px: 1.75, py: 1.75, textAlign: 'left', gap: 1.25, minWidth: 0, justifyContent: 'flex-start',
            bgcolor: selected ? 'action.selected' : 'background.paper', border: '1px solid', borderRadius: '16px',
            borderColor: selected ? 'primary.main' : 'divider', color: selected ? 'primary.main' : 'text.primary',
            '&:hover': { bgcolor: 'var(--workspace-hover)' }, '&.Mui-disabled': { opacity: .65 },
            '&.Mui-focusVisible': { outline: '2px solid', outlineOffset: '2px', outlineColor: 'primary.main' },
            [small]: { flexDirection: 'column', textAlign: 'center', px: .75, gap: .75, py: 1.25, justifyContent: 'center' },
          }}>
          <Icon sx={{ color: selected ? 'primary.main' : color, fontSize: 23, flexShrink: 0 }} />
          <Box sx={{ minWidth: 0, flex: 1, [small]: { flex: 'none' } }}>
            <Typography sx={{ fontSize: 14, fontWeight: 500, lineHeight: 1.35, [small]: { fontSize: 13 } }}>{title}</Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.4, mt: .25, [small]: { display: 'none' } }}>{hint}</Typography>
          </Box>
          {selected && <SelectedIcon sx={{ fontSize: 17, color: 'primary.main', position: 'absolute', top: 8, right: 8,
            '@container sources (max-width: 350px)': { fontSize: 14, top: 5, right: 5 } }} />}
        </ButtonBase>;
      })}
    </Box>
  </Box>;
}
