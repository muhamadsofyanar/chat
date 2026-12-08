// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, ButtonBase, Stack, Typography } from '@mui/material';
import { flowUsesButtons, type FlowDraft } from './flowDraft';
import WhatsAppText from '../inbox/WhatsAppText';

export default function FlowDraftPreview({ draft, nodeId, selected, imageBaseURL, onSelect }: {
  draft: FlowDraft; nodeId: string; selected: number | null; imageBaseURL: string; onSelect: (index: number | null) => void;
}) {
  const node = draft.nodes[nodeId];
  const option = selected === null ? undefined : node.options[selected];
  const splitCaption = !!option?.image && Array.from(option.reply?.trim() || '').length > 1000;
  const bubble = { p: 1.75, bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' };
  const buttonMode = flowUsesButtons(draft.displayMode, node);
  return <Box component="aside" aria-label="Pratinjau balasan" sx={{ p: 2.5, bgcolor: 'action.hover', minWidth: 0, height: '100%' }}>
    <Box sx={{ position: 'sticky', top: 24 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="subtitle2">Pratinjau</Typography>
        <Typography variant="caption" color="text.secondary">{buttonMode ? 'Tombol WhatsApp' : 'Teks bernomor'}</Typography>
      </Stack>
      <Stack spacing={1.5}>
        <Box sx={{ ...bubble, bgcolor: 'action.selected', alignSelf: 'flex-end', py: 1, maxWidth: '90%' }}><Typography variant="body2">{draft.trigger || 'menu'}</Typography></Box>
        <Box sx={bubble}>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><WhatsAppText text={node.message || 'Pesan pembuka'} /></Typography>
          {!buttonMode && node.options.length > 0 && <Stack sx={{ mt: 1.5 }}>
            {node.options.map((item, i) => <ButtonBase key={i} onClick={() => onSelect(i)} sx={{ py: 0.5, justifyContent: 'flex-start', textAlign: 'left', fontSize: 14, overflowWrap: 'anywhere' }}>{item.key}. {item.label || 'Pilihan baru'}</ButtonBase>)}
          </Stack>}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>{nodeId === draft.root ? 'Ketik keluar untuk menutup menu.' : 'Ketik 0 untuk kembali · keluar untuk menutup menu.'}</Typography>
        </Box>
        {buttonMode && <Stack spacing={0.75}>{node.options.map((item, i) => <ButtonBase key={i} onClick={() => onSelect(i)} sx={{ ...bubble, p: 1.1, fontSize: 13, color: 'primary.main', fontWeight: 500 }}>{item.label}</ButtonBase>)}</Stack>}
        {option && <>
          <Box sx={{ ...bubble, bgcolor: 'action.selected', alignSelf: 'flex-end', maxWidth: '90%', py: 1 }}><Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{option.label || option.key}</Typography></Box>
          {option.action === 'goto' ? <Typography variant="caption" color="text.secondary">Membuka submenu “{option.label}”.</Typography> : <>
            <Box sx={bubble}>
              {option.image && <Box component="img" alt="Gambar balasan" src={imageBaseURL + option.image} sx={{ width: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 0.5, mb: option.reply ? 1 : 0, display: 'block' }} />}
              {!splitCaption && <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><WhatsAppText text={option.reply || (option.image ? '' : 'Teks balasan')} /></Typography>}
            </Box>
            {splitCaption && <Box sx={bubble}><Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><WhatsAppText text={option.reply || ''} /></Typography></Box>}
            {option.action === 'reply_menu' && <Typography variant="caption" color="text.secondary">Menu ditampilkan kembali.</Typography>}
            {option.action === 'handoff' && <Typography variant="caption" color="text.secondary">Percakapan diteruskan ke CS.</Typography>}
          </>}
        </>}
      </Stack>
    </Box>
  </Box>;
}
