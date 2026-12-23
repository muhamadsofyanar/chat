// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useContext, useEffect, useRef, useState } from 'react';
import { Box, CircularProgress, IconButton, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/CloseRounded';
import LinkIcon from '@mui/icons-material/LinkRounded';
import PlaceIcon from '@mui/icons-material/PlaceRounded';
import { useLinkPreview } from '../../hooks';
import { useInboxPalette } from './palette';
import GroupsRounded from '@mui/icons-material/GroupsRounded';
import { Button } from '@mui/material';
import { MessageTools } from './messageTools';
import { firstGroupInvite, firstInboxLink } from './messagePresentation';

type PreviewProps = { agentId: number; url: string; onDismiss?: () => void };

function Preview({ agentId, url, onDismiss }: PreviewProps) {
  const WA = useInboxPalette();
  const { data, isPending } = useLinkPreview(agentId, url, true);
  if (!data && !(onDismiss && isPending)) return null;
  const domain = new URL(url).hostname.replace(/^www\./i, '');
  const location = data?.kind === 'location';
  const Icon = location ? PlaceIcon : LinkIcon;
  const image = data?.image && /^data:image\/(jpeg|png|webp);base64,/.test(data.image) ? data.image : '';
  return (
    <Stack direction="row" data-link-preview={onDismiss ? 'draft' : 'message'}
      sx={{ minWidth: 0, overflow: 'hidden', borderRadius: '10px', whiteSpace: 'normal',
        bgcolor: onDismiss ? WA.panelAlt : alpha(WA.text, .065),
        ...(onDismiss ? { mx: 'auto', width: 'calc(100% - 24px)', maxWidth: 780, mb: .5,
          border: '1px solid ' + WA.border } : { mb: .65, width: '100%', minWidth: 'min(310px, 100%)' }) }}>
      <Stack component="a" href={url} target="_blank" rel="noopener noreferrer" direction="row"
        onClick={event => event.stopPropagation()} aria-label={'Buka tautan ' + domain}
        sx={{ minWidth: 0, flex: 1, alignItems: 'stretch', color: WA.text, textDecoration: 'none',
          '&:hover': { bgcolor: alpha(WA.text, .045) }, '&:focus-visible': { outlineOffset: -2 } }}>
        <Box sx={{ width: { xs: 60, sm: 78 }, minHeight: 66, position: 'relative', flexShrink: 0,
          bgcolor: alpha(WA.link, .105), color: WA.link, display: 'grid', placeItems: 'center' }}>
          {isPending ? <CircularProgress color="inherit" size={19} /> : image ?
            <Box component="img" src={image} alt="" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> :
            <Icon sx={{ fontSize: 29 }} />}
        </Box>
        <Stack sx={{ minWidth: 0, maxWidth: onDismiss ? '100%' : 345, py: .95, px: 1.35, justifyContent: 'center', gap: .35 }}>
          <Typography noWrap title={data?.title} sx={{ color: WA.text, fontWeight: 600, fontSize: 14, lineHeight: 1.3 }}>
            {data?.title || 'Memuat pratinjau…'}
          </Typography>
          {data?.description && data.description !== data.title &&
            <Typography title={data.description} sx={{ color: WA.meta, fontSize: 12.5, lineHeight: 1.32,
              display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere' }}>
              {data.description}
            </Typography>}
          <Typography noWrap dir="ltr" sx={{ fontSize: 11.5, lineHeight: 1.3, color: WA.link }}>{domain}</Typography>
        </Stack>
      </Stack>
      {onDismiss && <IconButton size="small" aria-label="Hapus pratinjau tautan" onClick={onDismiss}
        sx={{ m: .6, color: WA.meta, alignSelf: 'flex-start' }}><CloseIcon fontSize="small" /></IconButton>}
    </Stack>
  );
}

export function DraftPreview(props: PreviewProps & { onDismiss: () => void }) {
  return <Preview {...props} />;
}

function VisiblePreview({ agentId, url }: PreviewProps) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (visible || !host.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { root: host.current.closest('[data-inbox-timeline]'), rootMargin: '160px 0px' });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [visible]);
  return <Box ref={host}>{visible && <Preview agentId={agentId} url={url} />}</Box>;
}

function InvitationCard({ code }: { code: string }) {
  const tools = useContext(MessageTools);
  const WA = useInboxPalette();
  return <Box sx={{ mb: .75, p: 1.25, bgcolor: alpha(WA.text, .065), borderRadius: '12px', minWidth: 'min(285px, 100%)' }}>
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
      <GroupsRounded sx={{ fontSize: 33, color: WA.link }} />
      <Box>
        <Typography sx={{ fontSize: 14, fontWeight: 600 }}>Undangan grup WhatsApp</Typography>
        <Typography sx={{ fontSize: 12, color: WA.meta }}>chat.whatsapp.com</Typography>
      </Box>
    </Stack>
    {tools?.openInvite && !tools.selection && <Button fullWidth size="small"
      onClick={event => { event.stopPropagation(); tools.openInvite?.(code); }}
      sx={{ mt: 1, borderRadius: '18px', color: WA.link, bgcolor: alpha(WA.link, .1) }}>Lihat undangan</Button>}
  </Box>;
}

export function LinkPreviewCard({ agentId, text }: { agentId: number; text: string }) {
  const invite = firstGroupInvite(text);
  if (invite) return <InvitationCard code={invite} />;
  const url = firstInboxLink(text);
  return url ? <VisiblePreview key={url} agentId={agentId} url={url} /> : null;
}
