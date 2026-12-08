// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { useTheme } from '@mui/material/styles';

/**
 * Inbox palette — Microsoft Fluent 2.
 * Light: white / #faf9f8 neutral surfaces, Fluent brand blue accent.
 * Dark:  Microsoft dark (Teams / Outlook) — neutral layered grays
 *        #201f1f canvas → #292929 surface → #323130 raised, hairline
 *        borders, no blue-black tint. Easier on the eyes for long shifts.
 */
export type InboxPalette = {
  panel: string;
  panelAlt: string;
  panelHeader: string;
  listHover: string;
  listActive: string;
  listActiveBar: string;
  chatBg: string;
  bubbleIn: string;
  bubbleOut: string;
  bubbleBorderIn: string;
  bubbleBorderOut: string;
  green: string;
  greenDark: string;
  meta: string;
  border: string;
  searchBg: string;
  tick: string;
  text: string;
  link: string;
  composerBg: string;
  dayChipBg: string;
};

const light: InboxPalette = {
  panel: '#ffffff',
  panelAlt: '#faf9f8',
  panelHeader: '#ffffff',
  listHover: '#f5f5f5',
  listActive: '#ebf3fc',
  listActiveBar: '#0f6cbd',
  chatBg: '#f5f5f5',
  bubbleIn: '#ffffff',
  bubbleOut: '#e8f0fe',
  bubbleBorderIn: '#e1dfdd',
  bubbleBorderOut: '#c7ddf5',
  green: '#0f6cbd',
  greenDark: '#115ea3',
  meta: '#616161',
  border: '#e1dfdd',
  searchBg: '#f5f5f5',
  tick: '#0f6cbd',
  text: '#242424',
  link: '#0f6cbd',
  composerBg: '#ffffff',
  dayChipBg: '#ffffff',
};

const dark: InboxPalette = {
  panel: '#292929',
  panelAlt: '#242424',
  panelHeader: '#292929',
  listHover: '#323232',
  listActive: '#3a3a3a',
  listActiveBar: '#479ef5',
  chatBg: '#1f1f1f',
  bubbleIn: '#292929',
  bubbleOut: '#0e2a47',
  bubbleBorderIn: '#3d3d3d',
  bubbleBorderOut: '#1c4a73',
  green: '#479ef5',
  greenDark: '#62abf5',
  meta: '#adadad',
  border: '#3d3d3d',
  searchBg: '#3b3b3b',
  tick: '#62abf5',
  text: '#f5f5f5',
  link: '#62abf5',
  composerBg: '#292929',
  dayChipBg: '#292929',
};

export const inboxPalette = (mode: 'light' | 'dark'): InboxPalette => (mode === 'dark' ? dark : light);
export const useInboxPalette = (): InboxPalette => inboxPalette(useTheme().palette.mode);
