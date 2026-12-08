// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export type TextSelection = { start: number; end: number };

export function insertAtSelection(value: string, text: string, selection: TextSelection) {
  const start = Math.max(0, Math.min(value.length, selection.start));
  const end = Math.max(start, Math.min(value.length, selection.end));
  return { value: value.slice(0, start) + text + value.slice(end), cursor: start + text.length };
}

export function spinTextChoices(choices: string[]) {
  return [...new Set(choices.map(choice => choice.trim()).filter(Boolean))];
}

export function buildSpinText(choices: string[]) {
  const clean = spinTextChoices(choices);
  if (clean.some(choice => /[{}|]/.test(choice.replaceAll('{nama}', '')))) return { error: 'Pilihan tidak boleh berisi tanda {, }, atau |. Variabel {nama} boleh digunakan.' };
  if (clean.length < 2) return { error: 'Tambahkan minimal 2 pilihan berbeda.' };
  return { text: `{${clean.join('|')}}` };
}

/** Edit an existing simple group at the cursor, or use selected text as the first choice. */
export function spinTextAtSelection(value: string, selection: TextSelection) {
  const groups = value.matchAll(/\{(?:[^{}]|\{nama\})*\|(?:[^{}]|\{nama\})*\}/g);
  for (const group of groups) {
    const start = group.index, end = start + group[0].length;
    if (selection.start >= start && selection.end <= end) {
      return { selection: { start, end }, choices: spinTextChoices(group[0].slice(1, -1).split('|')), editing: true };
    }
  }
  const selected = value.slice(selection.start, selection.end).trim();
  return { selection, choices: selected ? [selected] : [], editing: false };
}
