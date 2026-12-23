// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { PaletteMode } from '@mui/material';

// Shared Workspace surfaces for the dashboard, drawers and portal menus.
export const workspaceFont = '"Google Sans", Roboto, Arial, sans-serif';

export function workspaceColors(mode: PaletteMode) {
  return mode === 'dark' ? {
    surface: '#202124', background: '#131314', muted: '#282a2c',
    text: '#e3e3e3', secondary: '#c4c7c5', border: '#444746',
    primary: '#a8c7fa', onPrimary: '#062e6f', hover: '#292c2f',
    selected: '#004a77', onSelected: '#c2e7ff', search: '#282a2c',
    shadow: '0 2px 6px 2px rgb(0 0 0 / 30%), 0 1px 2px rgb(0 0 0 / 40%)',
  } : {
    surface: '#ffffff', background: '#f8fafd', muted: '#f0f4f9',
    text: '#1f1f1f', secondary: '#444746', border: '#dfe3e7',
    primary: '#0b57d0', onPrimary: '#ffffff', hover: '#e9eef6',
    selected: '#c2e7ff', onSelected: '#001d35', search: '#e9eef6',
    shadow: '0 2px 6px 2px rgb(60 64 67 / 12%), 0 1px 2px rgb(60 64 67 / 28%)',
  };
}
