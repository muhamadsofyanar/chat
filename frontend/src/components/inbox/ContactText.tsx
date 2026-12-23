// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useRef, useState, type ReactNode } from 'react';
import { Tooltip, Typography, type TypographyProps } from '@mui/material';
import type { Contact } from '../../types';
import { useFullPreview } from '../../hooks';
import { useInboxPalette } from './palette';

function FullPreview({ agentId, contact }: { agentId: number; contact: Contact }) {
  const { data, isPending } = useFullPreview(agentId, contact);
  if (isPending) return <>{contact.last_msg}</>;
  return <>{data || 'Pratinjau belum tersedia.'}</>;
}

// Measure only on hover, after the action button has taken its space. The
// tooltip lives in a portal outside the row, so it needs its own privacy guard.
export default function ContactText({ value, hidden, full, children, ...typography }: {
  value: string;
  hidden?: boolean;
  full?: { agentId: number; contact: Contact };
  children?: ReactNode;
} & Pick<TypographyProps, 'sx' | 'className'>) {
  const WA = useInboxPalette();
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const visible = open && !hidden;
  return <Tooltip describeChild placement="right" enterDelay={380} enterNextDelay={250} leaveDelay={100}
    disableTouchListener disableFocusListener disableHoverListener={hidden}
    open={visible} onClose={() => setOpen(false)}
    onOpen={() => {
      const node = ref.current;
      if (!hidden && node && (full || node.scrollWidth > node.clientWidth)) setOpen(true);
    }}
    title={visible ? (full ? <FullPreview {...full} /> : <>{value}</>) : <></>}
    slotProps={{ tooltip: { sx: {
      maxWidth: 'min(400px, calc(100vw - 32px))', maxHeight: 'min(320px, 50dvh)', overflowY: 'auto',
      whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', overscrollBehavior: 'contain', fontSize: 14, lineHeight: 1.5,
      bgcolor: WA.panelAlt, color: WA.text, border: '1px solid ' + WA.border, boxShadow: 4, borderRadius: '12px', px: 1.75, py: 1.25,
    } } }}>
    <Typography ref={ref} component="span" noWrap {...typography} onMouseDown={() => setOpen(false)}>
      {children ?? value}
    </Typography>
  </Tooltip>;
}
