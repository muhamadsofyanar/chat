// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Button, ButtonBase, Checkbox, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlineRounded';
import PDFIcon from '@mui/icons-material/PictureAsPdfOutlined';
import WebIcon from '@mui/icons-material/LanguageRounded';
import TextIcon from '@mui/icons-material/DescriptionOutlined';
import TextAIIcon from '@mui/icons-material/AutoAwesomeOutlined';
import FeedbackIcon from '@mui/icons-material/RateReviewOutlined';
import ImageIcon from '@mui/icons-material/ImageOutlined';
import { knowledgeDate, knowledgeSource, sources, type KnowledgeSource } from '../../services/knowledgeList';
import type { KnowledgeItem } from '../../types';

type Props = {
  item: KnowledgeItem;
  checked: boolean;
  busy: boolean;
  limitReached: boolean;
  onCheck: (checked: boolean) => void;
  onEdit: () => void;
  onReview: () => void;
  onDelete: () => void;
};

const wide = '@container knowledge (min-width: 780px)';
const compact = '@container knowledge (max-width: 529px)';
const glyphs = { pdf: PDFIcon, web: WebIcon, manual: TextIcon, text: TextAIIcon, correction: FeedbackIcon, wizard: TextIcon, import: TextIcon, other: TextIcon };
const sourceColors: Partial<Record<KnowledgeSource, string>> = {
  pdf: 'error.main', web: 'success.main', text: 'secondary.main', correction: 'warning.main',
};
const layout = {
  display: 'grid', alignItems: 'center', columnGap: 1.25, px: 1.5,
  gridTemplateColumns: '38px minmax(0,1fr) 160px',
  [wide]: { gridTemplateColumns: '38px minmax(0,1fr) minmax(115px,16%) 112px 160px' },
  [compact]: { gridTemplateColumns: '36px minmax(0,1fr)', columnGap: .5, px: .75 },
} as const;

export function KnowledgeColumns() {
  return <Box aria-hidden sx={{ ...layout, minHeight: 40, fontSize: 12, fontWeight: 500, color: 'text.secondary',
    borderBottom: '1px solid', borderColor: 'divider', [compact]: { display: 'none' } }}>
    <Box /><Box sx={{ pl: 5 }}>Pertanyaan dan jawaban</Box>
    <Box sx={{ display: 'none', [wide]: { display: 'block' } }}>Sumber</Box>
    <Box sx={{ display: 'none', [wide]: { display: 'block' } }}>Diperbarui</Box>
    <Box sx={{ textAlign: 'center' }}>Tindakan</Box>
  </Box>;
}

export default function KnowledgeRow({ item, checked, busy, limitReached, onCheck, onReview, onEdit, onDelete }: Props) {
  const source = knowledgeSource(item);
  const Icon = glyphs[source];
  const sourceLabel = sources[source];
  const date = knowledgeDate(item);
  const scope = item.scope && item.scope !== 'general' ? item.scope : '';
  const origin = item.source_name || item.source_url || sourceLabel;
  const label = item.review_status === 'draft' ? 'Tinjau' : 'Detail';
  return <Box component="li" sx={{ ...layout, py: .75, borderBottom: '1px solid', borderColor: 'divider', '&:last-child': { borderBottom: 0 },
    bgcolor: checked ? 'action.selected' : 'background.paper', '&:hover': { bgcolor: checked ? 'action.selected' : 'var(--workspace-hover)' } }}>
    <Checkbox checked={checked} disabled={busy || (!checked && limitReached)} onChange={e => onCheck(e.target.checked)}
      slotProps={{ input: { 'aria-label': 'Pilih pengetahuan: ' + item.question } }}
      sx={{ p: 1, [compact]: { alignSelf: 'start', mt: -.25 } }} />
    <ButtonBase aria-label={'Buka ' + item.question} disabled={busy} onClick={onReview}
      sx={{ width: '100%', minWidth: 0, textAlign: 'left', justifyContent: 'flex-start', gap: 1.5, py: .75, borderRadius: '8px',
        '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
      <Box sx={{ width: 28, flexShrink: 0, display: 'grid', placeItems: 'center', [compact]: { display: 'none' } }}>
        {item.image_url ? <Box component="img" alt="Gambar bahan" src={item.image_url} loading="lazy"
          sx={{ width: 32, height: 32, objectFit: 'contain', borderRadius: '6px' }} /> :
          <Icon sx={{ color: sourceColors[source] || 'primary.main', fontSize: 23 }} />}
      </Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography title={item.question} sx={{ fontSize: 14, lineHeight: 1.45, fontWeight: 500, overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.question}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: 13, mt: .25, overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden', [compact]: { WebkitLineClamp: 2 } }}>{item.answer}</Typography>
        <Stack direction="row" sx={{ gap: .75, flexWrap: 'wrap', alignItems: 'center', color: 'text.secondary', fontSize: 12, overflowWrap: 'anywhere' }}>
          <Box component="span" sx={{ mt: .5, [wide]: { display: 'none' } }}>{sourceLabel}{date !== '—' ? ' · ' + date : ''}</Box>
          {scope && <Box component="span" sx={{ mt: .5 }}>{scope}</Box>}
          {item.image_url && <Stack component="span" direction="row" sx={{ alignItems: 'center', gap: .5, mt: .5 }}><ImageIcon sx={{ fontSize: 15 }} />Gambar</Stack>}
          {!!item.supersedes_id && <Box component="span" sx={{ mt: .5, color: 'warning.main', fontWeight: 500 }}>Revisi #{item.supersedes_id}</Box>}
        </Stack>
      </Box>
    </ButtonBase>
    <Typography variant="body2" noWrap title={origin} sx={{ display: 'none', [wide]: { display: 'block' }, fontSize: 13 }}>{sourceLabel}</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ display: 'none', [wide]: { display: 'block' }, fontSize: 13 }}>{date}</Typography>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'flex-end', gap: .25, [compact]: { gridColumn: 2, justifyContent: 'flex-start', gap: 1 } }}>
      <Button size="small" disabled={busy} onClick={onReview} sx={{ minHeight: 38, minWidth: 60 }}>{label}</Button>
      <Tooltip title="Edit"><IconButton disabled={busy} aria-label={'Edit pengetahuan: ' + item.question} onClick={onEdit}>
        <EditIcon fontSize="small" />
      </IconButton></Tooltip>
      <Tooltip title="Hapus"><IconButton disabled={busy} aria-label={'Hapus pengetahuan: ' + item.question} onClick={onDelete} sx={{ '&:hover': { color: 'error.main' } }}>
        <DeleteIcon fontSize="small" />
      </IconButton></Tooltip>
    </Stack>
  </Box>;
}
