// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Keep the two columns aligned as the sidebar opens and closes.
export const panelInset = { xs: 2, sm: 2.5 };
export const panelFrame = { borderRadius: '16px', overflow: 'hidden', minWidth: 0 };
export const panelHeader = {
  display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 60, px: panelInset, py: 1,
  '& > svg': { fontSize: 22, color: 'primary.main' },
  '& > h2': { flex: 1, minWidth: 0, fontWeight: 500, fontSize: { xs: 16, sm: 18 }, lineHeight: 1.4 },
};
export const activityHeader = {
  display: 'flex', alignItems: 'center', px: panelInset, py: 2, gap: 1.5, minHeight: { xs: 80, sm: 92 },
  '& h2': { fontSize: 16, fontWeight: 500, lineHeight: 1.45 },
  '& h2 + p': { fontSize: 13, lineHeight: 1.5, mt: .25 },
  '& .MuiButton-root': { flexShrink: 0, mr: -1.5, fontSize: 14, minHeight: 40 },
  '@container activity (max-width: 370px)': {
    gap: 1, '& .MuiButton-root': { mr: -.5, px: .5, fontSize: 13 },
  },
};
export const interactiveRow = {
  '&:hover, &.Mui-focusVisible': { bgcolor: 'var(--workspace-hover)' },
  '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: '-2px' },
};
export const settingRow = {
  width: '100%', px: panelInset, display: 'flex', alignItems: 'center', gap: 1.5, minHeight: 52, py: .75,
  '& > svg': { color: 'text.secondary', fontSize: 21 },
};
export const disclosureRow = {
  ...settingRow, ...interactiveRow, fontSize: 14, fontWeight: 500, color: 'primary.main',
  '& > svg': { color: 'inherit', fontSize: 21 },
  // MUI appends a ripple after the chevron on the first pointer interaction.
  '& > svg:last-of-type': { ml: 'auto' },
  '&[aria-expanded="true"] > svg:last-of-type': { transform: 'rotate(180deg)' },
  '@media (prefers-reduced-motion: no-preference)': {
    '& > svg:last-of-type': { transition: 'transform 180ms ease' },
  },
};
