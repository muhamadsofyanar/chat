// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, ButtonBase, Typography } from '@mui/material';
import InventoryIcon from '@mui/icons-material/Inventory2Outlined';
import DownloadIcon from '@mui/icons-material/CloudDownloadOutlined';
import ServiceIcon from '@mui/icons-material/HandshakeOutlined';
import FAQIcon from '@mui/icons-material/QuestionAnswerOutlined';
import SelectedIcon from '@mui/icons-material/CheckCircleRounded';
import ArrowIcon from '@mui/icons-material/ArrowForwardRounded';
import type { ProductType } from '../../types';
import { setupKinds, setupKindsInfo, type SetupKind } from './productConfig';

const icons = {
  physical: { Icon: InventoryIcon, color: 'primary.main' },
  digital: { Icon: DownloadIcon, color: 'success.main' },
  service: { Icon: ServiceIcon, color: 'warning.main' },
  knowledge: { Icon: FAQIcon, color: 'secondary.main' },
};
type Props = {
  value?: ProductType;
  onChange: (kind: SetupKind) => void;
  onKnowledge?: () => void;
  disabled?: boolean;
};

export default function ProductChoices({ value, onChange, onKnowledge, disabled }: Props) {
  const options = onKnowledge ? [...setupKinds, 'knowledge' as const] : setupKinds;
  const narrow = '@container choices (max-width: 520px)';
  return <Box sx={{ containerName: 'choices', containerType: 'inline-size' }}>
    <Box role="group" aria-label={onKnowledge ? 'Sumber jawaban' : 'Jenis produk'} sx={{
      display: 'grid', gap: { xs: 1, sm: 1.5 }, gridTemplateColumns: 'repeat(' + options.length + ',minmax(0,1fr))',
      ...(onKnowledge && { '@container choices (max-width: 825px)': { gridTemplateColumns: 'repeat(2,minmax(0,1fr))' } }),
      [narrow]: { gridTemplateColumns: 'minmax(0,1fr)' },
    }}>
      {options.map(kind => {
        const selected = value === kind;
        const { Icon, color } = icons[kind];
        const { label, hint } = kind === 'knowledge' ? { label: 'Tanya jawab', hint: 'Teks, website atau PDF' } : setupKindsInfo[kind];
        return <ButtonBase key={kind} disabled={disabled} aria-label={label} aria-pressed={onKnowledge ? undefined : selected}
          onClick={() => kind === 'knowledge' ? onKnowledge?.() : onChange(kind)}
          sx={{
            flexDirection: 'column', gap: 1.5, alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left',
            bgcolor: selected ? 'action.selected' : 'background.paper', color: selected ? 'primary.main' : 'text.primary',
            p: onKnowledge ? 2.5 : 1.75, borderRadius: '18px', border: '1px solid', borderColor: selected ? 'primary.main' : 'divider',
            '&:hover': { borderColor: 'primary.main', bgcolor: 'action.hover' },
            '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
            [narrow]: { flexDirection: 'row', p: 1.5, alignItems: 'center', gap: 1.5 },
          }}>
          <Box sx={{ display: 'grid', placeItems: 'center', color, flexShrink: 0, bgcolor: 'var(--color-surface-muted)', width: 42, height: 42, borderRadius: '14px',
            [narrow]: { width: 36, height: 36, borderRadius: '12px' } }}>
            <Icon sx={{ fontSize: 23 }} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 500, fontSize: onKnowledge ? 17 : 15, lineHeight: 1.4, [narrow]: { fontSize: 15 } }}>{label}</Typography>
            <Typography color="text.secondary" sx={{ fontSize: 13, mt: .25, lineHeight: 1.4, [narrow]: { fontSize: 12 } }}>{hint}</Typography>
          </Box>
          {onKnowledge && <ArrowIcon sx={{ color: 'text.secondary', position: 'absolute', top: 20, right: 18, fontSize: 19, [narrow]: { position: 'static', fontSize: 17 } }} />}
          {selected && <SelectedIcon color="primary" sx={{ position: 'absolute', top: 14, right: 14, fontSize: 18, [narrow]: { position: 'static' } }} />}
        </ButtonBase>;
      })}
    </Box>
  </Box>;
}
