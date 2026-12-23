// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { Box, Typography } from '@mui/material';
import { linkHref, whatsappTextParts, type TextPart } from './messagePresentation';

function renderParts(parts: TextPart[], mentions?: Record<string, string>): React.ReactNode {
  return parts.map((part, key) => {
    if (part.kind === 'text') {
      if (!mentions || !part.text.includes('@')) return part.text;
      return part.text.split(/((?<![^\s([{,;:])@\d{1,32}(?![\p{L}\p{N}_]))/u).map((token, i) => {
        const name = i % 2 ? mentions[token.slice(1)] : undefined;
        return name ? <Box component="span" data-group-mention key={i}
          sx={{ fontWeight: 600, color: theme => theme.palette.mode === 'dark' ? '#45d693' : '#087756' }}>@{name}</Box> : token;
      });
    }
    if (part.kind === 'link') return <Box key={key} component="a" href={linkHref(part.text)} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()} sx={{ color: theme => theme.palette.mode === 'dark' ? '#62abf5' : '#0f6cbd', textDecoration: 'underline', overflowWrap: 'anywhere' }}>{part.text}</Box>;
    if (part.kind === 'code') return <Box key={key} component="code" sx={{ display: 'inline', p: 0, border: 0, borderRadius: 0, bgcolor: 'transparent', color: 'inherit', fontSize: '0.94em', whiteSpace: 'pre-wrap' }}>{part.text}</Box>;
    const component = part.kind === 'bold' ? 'strong' : part.kind === 'italic' ? 'em' : 's';
    return <Box component={component} key={key}>{renderParts(part.children, mentions)}</Box>;
  });
}

export default function WhatsAppText({ text, sx, mentions }: { text: string; sx?: object; mentions?: Record<string, string> }) {
  return <Typography component="span" sx={{ fontSize: 'inherit', lineHeight: 'inherit', ...sx }}>{renderParts(whatsappTextParts(text), mentions)}</Typography>;
}
