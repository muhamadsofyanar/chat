// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { Box, Typography } from '@mui/material';
import { whatsappTextParts, type TextPart } from './messagePresentation';

function renderParts(parts: TextPart[]): React.ReactNode {
  return parts.map((part, key) => {
    if (part.kind === 'text') return part.text;
    if (part.kind === 'link') return <Box key={key} component="a" href={part.text} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()} sx={{ color: theme => theme.palette.mode === 'dark' ? '#62abf5' : '#0f6cbd', textDecoration: 'underline', overflowWrap: 'anywhere' }}>{part.text}</Box>;
    if (part.kind === 'code') return <Box key={key} component="code" sx={{ display: 'inline', p: 0, border: 0, borderRadius: 0, bgcolor: 'transparent', color: 'inherit', fontSize: '0.94em', whiteSpace: 'pre-wrap' }}>{part.text}</Box>;
    const component = part.kind === 'bold' ? 'strong' : part.kind === 'italic' ? 'em' : 's';
    return <Box component={component} key={key}>{renderParts(part.children)}</Box>;
  });
}

export default function WhatsAppText({ text, sx }: { text: string; sx?: object }) {
  return <Typography component="span" sx={{ fontSize: 'inherit', lineHeight: 'inherit', ...sx }}>{renderParts(whatsappTextParts(text))}</Typography>;
}
