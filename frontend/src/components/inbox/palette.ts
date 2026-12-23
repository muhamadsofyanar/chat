// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useTheme } from '@mui/material/styles';

// Scoped to the Inbox so the dashboard keeps its own theme.
export type InboxPalette = {
  panel: string;
  panelAlt: string;
  panelHeader: string;
  listHover: string;
  listActive: string;
  chipActive: string;
  onGreen: string;
  chatBg: string;
  bubbleIn: string;
  bubbleOut: string;
  quoteSelf: string;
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
  panelAlt: '#f6f7f7',
  panelHeader: '#ffffff',
  listHover: '#f6f7f7',
  listActive: '#eef0f0',
  chipActive: '#d9fdd3',
  chatBg: '#efeae2',
  bubbleIn: '#ffffff',
  bubbleOut: '#d9fdd3',
  quoteSelf: '#6850ae',
  bubbleBorderIn: '#e8e9e8',
  bubbleBorderOut: '#caedc6',
  green: '#008069',
  greenDark: '#007255',
  onGreen: '#ffffff',
  meta: '#54656f',
  border: '#e2e6e7',
  searchBg: '#f2f4f4',
  tick: '#1d86be',
  text: '#111b21',
  link: '#0275a1',
  composerBg: '#ffffff',
  dayChipBg: '#ffffff',
};

// Fluent dark neutrals with a blue accent. Semantic WhatsApp labels keep their colours.
const dark: InboxPalette = {
  panel: '#1f1f1f',
  panelAlt: '#292929',
  panelHeader: '#1f1f1f',
  listHover: '#333333',
  listActive: '#263d52',
  chipActive: '#193957',
  chatBg: '#141414',
  bubbleIn: '#292929',
  bubbleOut: '#193957',
  quoteSelf: '#b39aff',
  bubbleBorderIn: '#383838',
  bubbleBorderOut: '#254c70',
  green: '#60abf5',
  greenDark: '#86c4ff',
  onGreen: '#071d32',
  meta: '#bdbdbd',
  border: '#3d3d3d',
  searchBg: '#292929',
  tick: '#75ceff',
  text: '#f5f5f5',
  link: '#96d3ff',
  composerBg: '#292929',
  dayChipBg: '#292929',
};

// Persist the WhatsApp color index unchanged across the list, filters and picker.
export const WA_LABEL_COLORS = [
  '#ff887e', '#56adff', '#f4cd46', '#ce86e9', '#60ce92',
  '#ff9e4d', '#37cac2', '#f895bb', '#bb98fa', '#ef7776',
  '#64b5f6', '#ffb44b', '#f4de79', '#c2d65a', '#88dcaa',
  '#4cc4b4', '#70cde2', '#97bffe', '#ad91ff', '#d4a88c',
];
export function waLabelColor(index = 0) {
  return WA_LABEL_COLORS[index] ?? WA_LABEL_COLORS[0];
}

export const inboxPalette = (mode: 'light' | 'dark'): InboxPalette => (mode === 'dark' ? dark : light);
export const useInboxPalette = (): InboxPalette => inboxPalette(useTheme().palette.mode);
