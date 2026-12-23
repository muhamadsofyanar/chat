// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useId } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import EditSquareIcon from '@mui/icons-material/EditSquare';
import SearchIcon from '@mui/icons-material/Search';
import { useInboxPalette } from './palette';

export default function InboxWelcome({ onNewChat, onSearch }: {
  onNewChat: () => void;
  onSearch: () => void;
}) {
  const id = useId();
  const dark = useTheme().palette.mode === 'dark';
  const WA = useInboxPalette();
  const ink = dark ? '#91d3ff' : '#007a65';
  const glass = dark ? '#223b58' : '#e8faf6';
  const tone = dark ? '#397ccf' : '#14af98';
  return (
    <Stack component="section" aria-label="Mulai percakapan" sx={{
      flex: 1, alignItems: 'center', justifyContent: 'safe center', minHeight: 0,
      overflow: 'auto', p: 2, textAlign: 'center', color: WA.text, bgcolor: dark ? '#1b1c1e' : '#f8fbfa',
      backgroundImage: `radial-gradient(ellipse 365px 290px at 50% 42%, ${alpha(tone, dark ? .14 : .09)}, transparent)`,
      '& .welcome-art': { flexShrink: 0, width: 'min(100%, 338px, 53vh)', height: 'auto', mb: .5 },
      '@media (prefers-reduced-motion: no-preference)': {
        '& .welcome-art g, & button': { transition: 'transform .36s cubic-bezier(.2,.8,.2,1), background-color .18s' },
        '&:has(button:hover,button:focus-visible) .back': { transform: 'translate(6px, -4px)' },
        '&:has(button:hover,button:focus-visible) .front': { transform: 'translate(-5px, 2px)' },
        '& button:hover': { transform: 'translateY(-2px)' },
        '& .welcome-art:hover .typing': { animation: 'chatloopTyping .85s ease-in-out 2' },
        '@keyframes chatloopTyping': { '50%': { transform: 'translateY(-5px)' } },
      },
    }}>
      <svg className="welcome-art" viewBox="0 0 340 190" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={id+'-a'} x1="0" y1="0" x2=".75" y2="1">
            <stop stopColor={dark ? '#a5eeff' : '#67e3d0'} />
            <stop offset=".48" stopColor={dark ? '#63b6ff' : '#1ab69d'} />
            <stop offset="1" stopColor={dark ? '#366cda' : '#007c72'} />
          </linearGradient>
          <linearGradient id={id+'-b'} x1=".1" y1="0" x2=".75" y2="1">
            <stop stopColor={dark ? '#506f95' : '#fff'} />
            <stop offset="1" stopColor={glass} />
          </linearGradient>
          <linearGradient id={id+'-c'} x1="0" y1="0" x2=".8" y2="1">
            <stop stopColor="#fff" stopOpacity=".94" /><stop offset="1" stopColor={ink} stopOpacity=".23" />
          </linearGradient>
          <radialGradient id={id+'-shadow'}>
            <stop stopColor={dark ? '#080d18' : '#387866'} stopOpacity=".28" /><stop offset="1" stopColor={tone} stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="170" cy="168" rx="88" ry="10" fill={`url(#${id}-shadow)`} />
        <g fill="none" stroke={ink}>
          <ellipse cx="170" cy="94" rx="149" ry="48" transform="rotate(-13 170 94)" opacity=".21"/>
          <ellipse cx="170" cy="94" rx="130" ry="61" transform="rotate(15 170 94)" strokeDasharray="2 6" opacity=".26"/>
        </g>
        <g fill={ink}>
          <circle cx="49" cy="144" r="3"/><circle cx="284" cy="124" r="2.5"/>
          <path d="M87 36q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11m174-10q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8"/>
        </g>
        <g className="back">
          <g transform="rotate(9 196 83)">
            <path d="M169 35h51q26 0 26 26v24q0 17-14 23l3 13q1 5-4 3l-24-13h-38q-25 0-25-25V60q0-25 25-25Z"
              fill={`url(#${id}-a)`} stroke={`url(#${id}-c)`} strokeWidth="1.4" />
            <path d="m183 72 10 10 20-22m-10 20 3 3 20-22" stroke="white" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </g>
        </g>
        <g className="front">
          <g transform="rotate(-8 141 108)">
            <path d="M117 69h48q27 0 27 26v21q0 26-27 26h-31l-24 13q-5 2-4-3l3-13q-17-5-17-25V95q0-26 25-26Z"
              fill={`url(#${id}-b)`} stroke={`url(#${id}-c)`} strokeWidth="1.6" />
            {[124,142,160].map((x,i) => <circle className="typing" key={x} cx={x} cy="105" r="5.2"
              fill={dark ? '#d4f0ff' : WA.green} style={{ animationDelay: `${i * 120}ms` }} />)}
          </g>
        </g>
      </svg>
      <Typography component="h2" sx={{ fontSize: 'clamp(28px, 2.15vw, 36px)', lineHeight: 1.2, fontWeight: 600, letterSpacing: '-.04em' }}>
        ChatLoop
      </Typography>
      <Typography sx={{ mt: 1, mb: 3, color: WA.meta, fontSize: 14.5 }}>
        Pilih percakapan atau mulai chat baru.
      </Typography>
      <Stack direction="row" sx={{ gap: 1.25, justifyContent: 'center', flexWrap: 'wrap',
        '& button': { px: 2.25, minHeight: 43, fontSize: 14, borderRadius: '24px', fontWeight: 500, gap: .25 },
        '& button:focus-visible': { outline: `2px solid ${WA.greenDark}`, outlineOffset: 4 } }}>
        <Button aria-label="Mulai chat baru" startIcon={<EditSquareIcon />} onClick={onNewChat}
          sx={{ color: WA.onGreen, bgcolor: WA.green, boxShadow: `0 5px 20px ${alpha(WA.green, .12)}`,
            '&:hover': { bgcolor: WA.greenDark } }}>Chat baru</Button>
        <Button onClick={onSearch} startIcon={<SearchIcon />} aria-keyshortcuts="/" aria-label="Cari chat"
          sx={{ color: WA.text, bgcolor: alpha(WA.panel, .5), border: `1px solid ${alpha(WA.text,.16)}`,
            '&:hover': { bgcolor: WA.listHover } }}>
          Cari chat
          <Box component="kbd" aria-hidden sx={{ ml: 1, border: `1px solid ${alpha(WA.text,.2)}`,
            color: WA.meta, font: 'inherit', fontSize: 12, lineHeight: '18px', width: 19, borderRadius: '5px' }}>/</Box>
        </Button>
      </Stack>
    </Stack>
  );
}
