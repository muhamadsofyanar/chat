// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { ReactNode } from 'react';
import { Box } from '@mui/material';

export type IllustrationKind = 'message' | 'phone' | 'schedule' | 'people' | 'knowledge' | 'package' | 'search' | 'campaign' | 'automation' | 'activity' | 'done' | 'api';

const blue = '#4285f4';
const ink = '#174ea6';
const green = '#34a853';
const yellow = '#fbbc04';
const red = '#ea4335';
const cloud = '#d3e3fd';

function Sheet() {
  return <>
    <rect x="73" y="22" width="78" height="96" rx="8" fill={blue} transform="rotate(10 112 70)" />
    <g transform="rotate(-7 104 70)">
      <rect x="65" y="20" width="78" height="96" rx="8" fill="white" stroke={ink} strokeWidth="2.5" />
      <path d="M80 69h48m-48 12h40m-40 12h25" fill="none" stroke="#a8c7fa" strokeWidth="5" />
      <rect x="78" y="35" width="51" height="21" rx="4" fill={cloud} />
      <path d="m81 53 11-11 10 8 8-6 14 9" fill={blue} />
      <circle cx="120" cy="42" r="4" fill={yellow} />
    </g>
  </>;
}

function Bubble() {
  return <g transform="rotate(5 152 48)">
    <path d="M136 29h31a11 11 0 0 1 11 11v14a11 11 0 0 1-11 11h-16l-12 10 1-10h-4a11 11 0 0 1-11-11V40a11 11 0 0 1 11-11Z" fill={green} />
    <path d="M138 43h27m-27 9h17" stroke="white" strokeWidth="3.5" />
  </g>;
}

function Check() {
  return <g>
    <circle cx="152" cy="97" r="23" fill={green} />
    <path d="m141 97 7 7 15-16" fill="none" stroke="white" strokeWidth="5" />
  </g>;
}

function Art({ kind }: { kind: IllustrationKind }) {
  switch (kind) {
    case 'api': return <>
      <g transform="rotate(-7 103 64)">
        <rect x="47" y="25" width="111" height="83" rx="9" fill="white" stroke={ink} strokeWidth="2.5" />
        <path d="M48 46V34q0-8 8-8h93q8 0 8 8v12Z" fill={blue} />
        <path d="M59 36h.5m8 0h.5m8 0h.5" stroke="white" strokeWidth="4" />
        <path d="m79 65-11 10 11 10m22-20 11 10-11 10M94 60l-8 30" stroke={blue} strokeWidth="5" fill="none" />
      </g>
      <g transform="rotate(32 146 81)">
        <path d="M137 65h18v43l-9 9-9-9 6-7-6-7Z" fill={yellow} stroke="#f9ab00" strokeWidth="2" />
        <circle cx="146" cy="59" r="23" fill={green} />
        <circle cx="146" cy="53" r="7" fill="white" />
      </g>
    </>;
    case 'phone': return <>
      <g transform="rotate(-8 101 69)">
        <rect x="72" y="13" width="60" height="111" rx="12" fill={ink} />
        <rect x="76" y="17" width="52" height="103" rx="9" fill="white" />
        <path d="M94 22h16" stroke={ink} strokeWidth="4" />
        <path d="M95 113h14" stroke="#aecbfa" strokeWidth="3" />
        <circle cx="102" cy="68" r="20" fill={blue} />
        <path d="M92 56h6l3 7-4 4 8 8 4-4 7 3v6q-13 6-26-18Z" fill="white" />
      </g>
      <Bubble />
    </>;
    case 'schedule': return <>
      <g transform="rotate(-6 101 70)">
        <rect x="58" y="30" width="91" height="81" rx="8" fill="white" stroke={ink} strokeWidth="2.5" />
        <path d="M57 51V38q0-9 9-9h75q9 0 9 9v13Z" fill={blue} />
        <path d="M77 22v16m52-16v16" stroke={ink} strokeWidth="6" />
        <path d="M76 68h54M76 84h54" stroke={cloud} strokeWidth="8" strokeDasharray="2 14" />
        <circle cx="92" cy="84" r="6" fill={red} />
      </g>
      <circle cx="147" cy="93" r="27" fill={yellow} />
      <circle cx="147" cy="93" r="21" fill="white" />
      <path d="M147 79v14l10 6" stroke={ink} strokeWidth="4" fill="none" />
    </>;
    case 'people': return <>
      <rect x="63" y="27" width="109" height="76" rx="10" fill={green} transform="rotate(9 117 65)" />
      <g transform="rotate(-6 104 75)">
        <rect x="49" y="36" width="112" height="75" rx="10" fill="white" stroke={ink} strokeWidth="2.5" />
        <circle cx="81" cy="65" r="12" fill={blue} />
        <path d="M61 94q1-15 20-15t20 15Z" fill={blue} />
        <path d="M113 63h32m-32 12h23" stroke="#a8c7fa" strokeWidth="5" />
      </g>
      <circle cx="156" cy="96" r="19" fill={yellow} />
      <path d="M148 96h16m-8-8v16" stroke="white" strokeWidth="4" />
    </>;
    case 'package': return <>
      <path d="m54 46 52-23 56 20v55l-51 24-57-23Z" fill="#fdd663" />
      <path d="m54 46 57 22 51-25-56-20Z" fill="#feefc3" />
      <path d="M111 68v54l51-24V43Z" fill={yellow} />
      <path d="m76 36 13-6 57 21v21l-12 6V57Z" fill={blue} />
      <path d="m67 81 17 7" stroke="white" strokeWidth="6" />
      <Check />
    </>;
    case 'search': return <>
      <Sheet />
      <path d="m148 91 20 22" stroke={ink} strokeWidth="12" />
      <circle cx="133" cy="75" r="26" fill="#e8f0fe" fillOpacity=".88" stroke={blue} strokeWidth="7" />
      <path d="M119 74q1-11 12-13" stroke="white" strokeWidth="5" fill="none" />
    </>;
    case 'campaign': return <>
      <path d="m82 78 11 35q3 10 14 4l6-4-13-36Z" fill={ink} />
      <g transform="rotate(-15 104 64)">
        <path d="M78 43h18l54-22v85L96 85H78Z" fill="white" stroke={ink} strokeWidth="2.5" />
        <path d="M78 42H63q-12 0-12 13v18q0 13 12 13h24V42Z" fill={blue} />
        <path d="M147 19v89" stroke={red} strokeWidth="11" />
        <path d="m164 52 12-6m-11 18h16m-17 12 12 7" stroke={yellow} strokeWidth="5" />
      </g>
    </>;
    case 'automation': return <>
      <path d="M68 49h71q15 0 15 15v16q0 15-15 15H81" stroke={ink} strokeWidth="3" strokeDasharray="5 6" fill="none" />
      <rect x="49" y="25" width="48" height="48" rx="14" fill={blue} />
      <path d="M73 31q2 16 17 18-15 2-17 18-2-16-17-18 15-2 17-18Z" fill="white" />
      <circle cx="77" cy="95" r="11" fill={yellow} />
      <Check />
    </>;
    case 'knowledge': return <Sheet />;
    case 'activity': return <><Sheet /><Check /></>;
    case 'done':
    case 'message': return <>
      <path d="M39 91q8-39 30-19t-20 22" stroke="#669df6" fill="none" strokeWidth="2" strokeDasharray="3 5" />
      <g transform="rotate(-7 113 68)">
        <path d="M53 58 173 22 126 111 95 81Z" fill="white" stroke={ink} strokeWidth="2.5" />
        <path d="m95 81 78-59-65 69-13 16Z" fill="#a8c7fa" stroke={ink} strokeWidth="2.5" />
        <path d="m108 91 65-69-47 89Z" fill={blue} stroke={ink} strokeWidth="2.5" />
      </g>
      {kind === 'done' && <Check />}
    </>;
  }
}

/** The adjacent heading and copy describe the state for screen readers. */
export default function WorkspaceIllustration({ kind = 'message', size = 200, children }: {
  kind?: IllustrationKind; size?: number; children?: ReactNode;
}) {
  return <Box component="span" className="workspace-illustration" aria-hidden="true"
    sx={{ display: 'inline-grid', position: 'relative', width: size, maxWidth: '100%', verticalAlign: 'middle', '& > svg': { display: 'block', width: '100%', height: 'auto' } }}>
    <svg viewBox="0 0 220 140" focusable="false" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 83c-4-27 20-48 51-42 21 4 36-20 64-20 40-1 63 29 59 60-4 30-41 44-86 39C68 115 26 126 21 83Z" fill={blue} opacity=".12" />
      <ellipse cx="111" cy="123" rx="57" ry="4" fill={blue} opacity=".12" />
      <path d="m39 24 2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" fill={yellow} />
      <path d="M187 88v10m-5-5h10" stroke={blue} strokeWidth="3" />
      <circle cx="46" cy="111" r="4" fill={green} />
      <circle cx="183" cy="22" r="3.5" fill={red} />
      <Art kind={kind} />
    </svg>
    {children && <Box sx={{ position: 'absolute', bottom: '9%', right: '14%', display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: 'primary.contrastText', width: '23%', aspectRatio: 1, borderRadius: '50%', '& svg': { fontSize: 24 } }}>{children}</Box>}
  </Box>;
}
