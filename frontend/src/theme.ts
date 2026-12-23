// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { createTheme, alpha, type PaletteMode, type Shadows } from '@mui/material/styles';
import { workspaceColors, workspaceFont } from './theme/workspace';
import { brand, gray } from './theme/primitives';

// MUI Dashboard's neutral surfaces, compact controls and outlined navigation.
// Adapted for ChatLoop's existing forms; see public/third-party-notices.txt.
export function createAppTheme(mode: PaletteMode, workspace = false) {
  const dark = mode === 'dark';
  const ws = workspace ? workspaceColors(mode) : null;
  // Microsoft dark: neutral layered grays (canvas #201f1f → surface #292929
  // → raised #323130), hairline borders, no blue-black tint.
  const surface = ws?.surface ?? (dark ? '#292929' : '#FFFFFF');
  const background = ws?.background ?? (dark ? '#201f1f' : '#FCFCFD');
  const muted = ws?.muted ?? (dark ? '#323130' : gray[50]);
  const text = ws?.text ?? (dark ? '#F5F5F5' : gray[800]);
  const secondary = ws?.secondary ?? (dark ? '#C8C6C4' : gray[600]);
  const border = ws?.border ?? (dark ? '#3D3D3D' : alpha(gray[300], 0.55));
  const primary = ws?.primary ?? (dark ? '#479EF5' : brand[500]);
  const shadow = ws?.shadow ?? (dark
    ? '0 4px 16px rgba(0, 0, 0, .42), 0 8px 16px -5px rgba(0, 0, 0, .38)'
    : '0 4px 16px hsla(220, 30%, 5%, .07), 0 8px 16px -5px hsla(220, 25%, 10%, .07)');
  const semantic = {
    primary: { main: primary, light: brand[200], dark: workspace ? (dark ? '#d3e3fd' : '#0842a0') : brand[700], contrastText: ws?.onPrimary ?? (dark ? gray[900] : '#fff') },
    secondary: { main: dark ? gray[300] : gray[600], light: gray[400], dark: gray[700], contrastText: dark ? gray[900] : '#fff' },
    success: { main: dark ? '#70D6A5' : workspace ? '#137333' : '#188452', light: '#A8E6C6', dark: '#0D643A', contrastText: dark ? '#072418' : '#fff' },
    warning: { main: dark ? '#F5C36B' : '#A35A00', light: '#F5D49B', dark: '#7B4400', contrastText: dark ? '#291A00' : '#fff' },
    error: { main: dark ? '#F58C92' : '#C43742', light: '#F3B3B8', dark: '#9F2630', contrastText: dark ? '#300C10' : '#fff' },
    info: { main: primary, light: brand[200], dark: brand[700], contrastText: dark ? gray[900] : '#fff' },
  };
  return createTheme({
    palette: {
      mode, ...semantic, grey: gray,
      background: { default: background, paper: surface },
      text: { primary: text, secondary },
      divider: border,
      action: {
        hover: alpha(dark ? gray[400] : gray[500], 0.06),
        selected: workspace ? alpha(primary, .1) : alpha(dark ? gray[400] : gray[500], 0.1),
        disabledBackground: muted,
      },
    },
    shape: { borderRadius: 8 },
    shadows: ['none', ...Array.from({ length: 24 }, () => shadow)] as Shadows,
    typography: {
      fontFamily: workspace ? workspaceFont : 'Inter, Roboto, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      h1: { fontSize: '2.5rem', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-.035em' },
      h2: { fontSize: '2rem', fontWeight: 600, lineHeight: 1.2, letterSpacing: '-.03em' },
      h3: { fontSize: '1.75rem', fontWeight: 600, lineHeight: 1.3, letterSpacing: '-.025em' },
      h4: { fontSize: workspace ? '1.75rem' : '1.5rem', fontWeight: workspace ? 400 : 600, lineHeight: 1.3, letterSpacing: workspace ? 0 : '-.02em' },
      h5: { fontSize: workspace ? '1.25rem' : '1.125rem', fontWeight: workspace ? 500 : 600, lineHeight: 1.4, letterSpacing: '-.015em' },
      h6: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.5 },
      subtitle1: { fontSize: workspace ? '1rem' : '.875rem', fontWeight: workspace ? 500 : 600, lineHeight: 1.5 },
      subtitle2: { fontSize: workspace ? '.875rem' : '.8125rem', fontWeight: 600, lineHeight: 1.5 },
      body1: { fontSize: '.875rem', lineHeight: 1.6 },
      body2: { fontSize: workspace ? '.875rem' : '.8125rem', lineHeight: 1.6 },
      caption: { fontSize: '.75rem', lineHeight: 1.5, color: secondary },
      overline: { fontSize: '.6875rem', fontWeight: 600, letterSpacing: '.06em' },
      button: { fontSize: workspace ? '.875rem' : '.8125rem', fontWeight: 500, textTransform: 'none', letterSpacing: 0 },
    },
    components: {
      // Existing forms use palette paths; MUI 9's Typography accepts color names.
      // Keep those paths theme-aware so captions and status text work in both modes.
      MuiTypography: { variants: [
        { props: { color: 'text.primary' }, style: { color: text } },
        { props: { color: 'text.secondary' }, style: { color: secondary } },
        ...Object.entries(semantic).map(([color, tone]) => ({ props: { color: `${color}.main` }, style: { color: tone.main } })),
      ] },
      MuiCssBaseline: {
        styleOverrides: {
          ':root': {
            ...(ws && {
              '--font-sans': workspaceFont, '--workspace-hover': ws.hover, '--workspace-search': ws.search,
              '--workspace-selected': ws.selected, '--workspace-on-selected': ws.onSelected,
              '--workspace-shadow': ws.shadow, '--sidebar-width': '256px',
            }),
            '--color-primary': primary, '--color-primary-light': brand[200],
            '--color-primary-dark': dark ? brand[200] : brand[700],
            '--color-primary-soft': alpha(primary, 0.1),
            '--color-primary-contrast': semantic.primary.contrastText,
            '--color-success': semantic.success.main, '--color-warning': semantic.warning.main,
            '--color-danger': semantic.error.main, '--color-info': semantic.info.main,
            '--color-bg': background, '--color-bg-alt': muted,
            '--color-surface': surface, '--color-surface-muted': muted,
            '--color-text': text, '--color-text-secondary': secondary,
            '--color-text-disabled': gray[400], '--color-border': border, '--color-border-light': border,
          },
          body: { backgroundColor: background, color: text },
          '*, *::before, *::after': { boxSizing: 'border-box' },
          '::selection': { backgroundColor: alpha(primary, 0.2) },
        },
      },
      MuiButtonBase: {
        defaultProps: { disableTouchRipple: true },
        styleOverrides: { root: {
          transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
          '&.Mui-focusVisible': { outline: `3px solid ${alpha(primary, .5)}`, outlineOffset: 2 },
        } },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: workspace ? 100 : 8, minHeight: 40, padding: workspace ? '8px 20px' : '8px 16px', boxShadow: 'none', lineHeight: 1.4, '@media (pointer: coarse)': { minHeight: 44 } },
          sizeSmall: { minHeight: 34, padding: '6px 12px', fontSize: '.8125rem' },
          sizeLarge: { minHeight: 46, padding: '10px 20px', fontSize: '.875rem' },
          contained: { '&.MuiButton-colorPrimary': ws ? {
            color: ws.onPrimary, backgroundColor: primary,
            '&:hover': { backgroundColor: dark ? '#c2dbff' : '#0842a0', boxShadow: '0 1px 2px #3c404340' },
            '&.Mui-disabled': { color: alpha(text, .38), backgroundColor: alpha(text, .12) },
          } : {
            color: dark ? gray[900] : '#fff',
            backgroundColor: dark ? gray[50] : gray[800],
            backgroundImage: `linear-gradient(to bottom, ${dark ? gray[100] : gray[700]}, ${dark ? gray[50] : gray[800]})`,
            border: `1px solid ${dark ? gray[50] : gray[700]}`,
            boxShadow: dark ? `inset 0 -1px 0 ${gray[300]}` : `inset 0 1px 0 ${gray[600]}`,
            '&:hover': { backgroundColor: dark ? gray[200] : gray[700], backgroundImage: 'none', boxShadow: 'none' },
            '&.Mui-disabled': { color: alpha(secondary, .6), backgroundColor: muted, backgroundImage: 'none', borderColor: border, boxShadow: 'none' },
          } },
          outlined: {
            borderColor: workspace ? (dark ? '#8e918f' : '#747775') : border, backgroundColor: surface,
            '&:hover': { borderColor: dark ? gray[500] : gray[300], backgroundColor: muted },
          },
          colorPrimary: { '&.MuiButton-outlined': { color: workspace ? primary : text }, '&.MuiButton-text': { color: primary } },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundImage: 'none' }, outlined: { borderColor: border, boxShadow: 'none', ...(workspace && { borderRadius: 16 }) } },
      },
      MuiCard: {
        defaultProps: { variant: 'outlined' },
        styleOverrides: { root: { borderRadius: workspace ? 16 : 8, backgroundImage: 'none', borderColor: border, boxShadow: 'none' } },
      },
      MuiCardContent: { styleOverrides: { root: { padding: 24, '&:last-child': { paddingBottom: 24 }, '@media (max-width: 599px)': { padding: 16, '&:last-child': { paddingBottom: 16 } } } } },
      MuiDialog: { styleOverrides: { paper: { border: `1px solid ${border}`, borderRadius: workspace ? 24 : 10, boxShadow: shadow, backgroundImage: 'none' } } },
      MuiDialogTitle: { styleOverrides: { root: { padding: '20px 24px', fontSize: workspace ? 21 : 18, fontWeight: workspace ? 400 : 600, borderBottom: `1px solid ${border}` } } },
      MuiDialogContent: { styleOverrides: { root: { padding: '20px 24px' } } },
      MuiDialogActions: { styleOverrides: { root: { padding: '16px 24px', gap: 8, flexWrap: 'wrap', borderTop: `1px solid ${border}`, '& > :not(style) ~ :not(style)': { marginLeft: 0 } } } },
      MuiPopover: { styleOverrides: { paper: { border: `1px solid ${border}`, borderRadius: workspace ? 16 : 8, boxShadow: shadow } } },
      MuiMenu: { styleOverrides: { paper: { border: `1px solid ${border}`, borderRadius: workspace ? 16 : 8, boxShadow: shadow, marginTop: 4 }, list: { padding: 4 } } },
      MuiMenuItem: { styleOverrides: { root: { minHeight: 38, fontSize: 13, margin: 2, borderRadius: 6, '@media (min-width: 600px)': { minHeight: 38 }, '@media (pointer: coarse)': { minHeight: 44 }, '&.Mui-selected': { backgroundColor: alpha(primary, .08), '&:hover': { backgroundColor: alpha(primary, .12) } } } } },
      MuiIconButton: {
        defaultProps: { size: 'small' },
        styleOverrides: { root: { borderRadius: workspace ? '50%' : 8, padding: 8, minWidth: 36, minHeight: 36, '&:hover': { backgroundColor: muted }, '@media (pointer: coarse)': { minWidth: 44, minHeight: 44 } } },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: workspace ? 6 : 8, backgroundColor: surface,
            '& .MuiOutlinedInput-notchedOutline': { borderColor: workspace ? (dark ? '#8e918f' : '#9aa0a6') : border },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: dark ? gray[500] : gray[400] },
            '&.Mui-focused': { boxShadow: `0 0 0 3px ${alpha(primary, .12)}` },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderWidth: 1, borderColor: primary },
          },
          input: { padding: '12px 14px', height: '1.4375em', boxSizing: 'content-box' },
          sizeSmall: { '& .MuiOutlinedInput-input': { padding: '9px 12px' } },
          multiline: { padding: '12px 14px', '& .MuiOutlinedInput-input, &.MuiInputBase-sizeSmall .MuiOutlinedInput-input': { padding: 0 } },
        },
      },
      MuiInputBase: { styleOverrides: { root: { fontSize: 14 } } },
      MuiInputLabel: { styleOverrides: { root: {
        fontSize: 14, lineHeight: 1.4375, maxWidth: 'calc(100% - 24px)',
        '&.MuiInputLabel-outlined:not(.MuiInputLabel-shrink)': { transform: 'translate(14px, 12px) scale(1)' },
        '&.MuiInputLabel-sizeSmall:not(.MuiInputLabel-shrink)': { transform: 'translate(12px, 9px) scale(1)' },
        '&.MuiInputLabel-outlined.MuiInputLabel-shrink': { transform: 'translate(14px, -9px) scale(.75)' },
      } } },
      MuiChip: {
        defaultProps: { size: 'small' },
        styleOverrides: {
          root: { borderRadius: workspace ? 8 : 6, height: 26, fontSize: 12, fontWeight: 500 },
          sizeSmall: { height: 24 },
          label: { paddingInline: 8 },
          colorDefault: { backgroundColor: muted, color: secondary, border: `1px solid ${border}` },
          ...Object.fromEntries(Object.entries(semantic).map(([color, tone]) => [
            `color${color[0].toUpperCase()}${color.slice(1)}`, {
              backgroundColor: alpha(tone.main, dark ? .12 : .08), color: tone.main,
              border: `1px solid ${alpha(tone.main, .22)}`,
            },
          ])),
          icon: { color: 'inherit', fontSize: 16 },
          deleteIcon: { color: 'inherit', opacity: .7, '&:hover': { color: 'inherit', opacity: 1 } },
        },
      },
      MuiBadge: { styleOverrides: { badge: { fontWeight: 600, fontSize: 10, minWidth: 18, height: 18, padding: '0 5px', fontVariantNumeric: 'tabular-nums' } } },
      MuiAvatar: { styleOverrides: { root: { fontSize: 13, fontWeight: 600 } } },
      MuiListItemButton: { styleOverrides: { root: { borderRadius: 6, minHeight: 38, '&.Mui-selected': { backgroundColor: alpha(gray[500], .1), '&:hover': { backgroundColor: alpha(gray[500], .15) } } } } },
      MuiListItemText: { styleOverrides: { primary: { fontSize: 13 }, secondary: { fontSize: 12 } } },
      MuiTableCell: { styleOverrides: { root: { borderColor: border, padding: '14px 16px', fontSize: 13 }, head: { color: secondary, backgroundColor: muted, fontWeight: 500, fontSize: 12 } } },
      MuiTableContainer: { styleOverrides: { root: { borderRadius: 8, border: `1px solid ${border}`, boxShadow: 'none' } } },
      MuiTableRow: { styleOverrides: { root: { '&.MuiTableRow-hover:hover': { backgroundColor: alpha(primary, .035) } } } },
      MuiTablePagination: { styleOverrides: { toolbar: { minHeight: 56 }, selectLabel: { fontSize: 12 }, displayedRows: { fontSize: 12 } } },
      MuiAlert: {
        defaultProps: { variant: workspace ? 'standard' : 'outlined' },
        styleOverrides: { root: { borderRadius: workspace ? 12 : 8, padding: '10px 14px', alignItems: 'flex-start' }, icon: { fontSize: 20, marginRight: 10, padding: '2px 0' }, message: { padding: 0, minWidth: 0, lineHeight: 1.6 }, action: { alignItems: 'center', paddingTop: 0 } },
      },
      MuiLinearProgress: { styleOverrides: { root: { height: 5, borderRadius: 8, backgroundColor: muted }, bar: { borderRadius: 8 } } },
      MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: gray[700], borderRadius: 6, padding: '6px 10px', fontSize: 12, fontWeight: 400 } } },
      MuiAccordion: { defaultProps: { elevation: 0, disableGutters: true }, styleOverrides: { root: { border: `1px solid ${border}`, borderRadius: workspace ? '14px !important' : '8px !important', boxShadow: 'none', '&:before': { display: 'none' }, '&.Mui-expanded': { margin: 0 } } } },
      MuiAccordionSummary: { styleOverrides: { root: { minHeight: 52 }, content: { marginBlock: 14 } } },
      MuiTabs: { defaultProps: { variant: 'scrollable', scrollButtons: 'auto' }, styleOverrides: { root: { minHeight: 44, borderBottom: `1px solid ${border}` }, indicator: { height: workspace ? 3 : 2, borderRadius: '4px 4px 0 0', backgroundColor: workspace ? primary : text } } },
      MuiTab: { styleOverrides: { root: { minHeight: 44, padding: '10px 16px', fontSize: workspace ? 14 : 13, fontWeight: 500, textTransform: 'none', '&.Mui-selected': { color: workspace ? primary : text } } } },
      MuiToggleButton: { styleOverrides: { root: { minHeight: 36, padding: '6px 12px', fontSize: 13, borderColor: border, borderRadius: 6, textTransform: 'none', color: secondary, '&.Mui-selected': { color: text, backgroundColor: muted, '&:hover': { backgroundColor: alpha(gray[400], .18) } } } } },
      MuiSwitch: { styleOverrides: ws ? {
        root: { width: 52, height: 36, padding: 5, flexShrink: 0 },
        switchBase: {
          padding: 11, color: secondary,
          '&.Mui-checked': { transform: 'translateX(16px)', color: ws.onPrimary },
          '&.Mui-checked + .MuiSwitch-track': { opacity: 1, backgroundColor: primary, borderColor: primary },
          '&.Mui-checked .MuiSwitch-thumb': { transform: 'scale(1.28)' },
          '&.Mui-disabled + .MuiSwitch-track': { opacity: .38 },
        },
        thumb: { width: 14, height: 14, boxShadow: 'none', transition: 'transform 160ms ease-out' },
        track: { backgroundColor: muted, border: `2px solid ${dark ? '#8e918f' : '#747775'}`, borderRadius: 20, opacity: 1 },
        sizeSmall: { width: 52, height: 36, padding: 5, '& .MuiSwitch-switchBase': { padding: 11 }, '& .MuiSwitch-thumb': { width: 14, height: 14 } },
      } : { root: { padding: 8 }, track: { borderRadius: 12, opacity: .25 } } },
    },
  });
}

export default createAppTheme('light');
