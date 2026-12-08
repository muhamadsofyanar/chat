// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import EmojiPicker, { Categories, EmojiStyle, Theme } from 'emoji-picker-react';
import type { EmojiData } from 'emoji-picker-react/dist/types/exposedTypes';
import baseData from 'emoji-picker-react/dist/data/emojis';
import { useTheme } from '@mui/material/styles';
import keywords from './emojiKeywords.id.json';

const terms: Record<string, string[]> = keywords;
const data: EmojiData = { categories: baseData.categories as EmojiData['categories'], emojis: Object.fromEntries(Object.entries(baseData.emojis).map(([category, emojis]) => [category, emojis.map(emoji => {
  const native = String.fromCodePoint(...emoji.u.split('-').map(code => parseInt(code, 16))).replaceAll('\ufe0f', '');
  return { ...emoji, n: [...new Set([...(terms[native] || []), ...emoji.n])] };
})])) };
const categories = [
  { category: Categories.SUGGESTED, name: 'Sering dipakai' },
  { category: Categories.SMILEYS_PEOPLE, name: 'Wajah & orang' },
  { category: Categories.ANIMALS_NATURE, name: 'Hewan & alam' },
  { category: Categories.FOOD_DRINK, name: 'Makanan & minuman' },
  { category: Categories.TRAVEL_PLACES, name: 'Perjalanan & tempat' },
  { category: Categories.ACTIVITIES, name: 'Aktivitas' },
  { category: Categories.OBJECTS, name: 'Benda' },
  { category: Categories.SYMBOLS, name: 'Simbol' },
  { category: Categories.FLAGS, name: 'Bendera' },
];

/** Kept in a lazy chunk: opening a composer does not load the emoji catalogue. */
export default function EmojiPickerContent({ onSelect }: { onSelect: (emoji: string) => void }) {
  const theme = useTheme();
  return <EmojiPicker emojiData={data} categories={categories} emojiStyle={EmojiStyle.NATIVE}
    theme={theme.palette.mode === 'dark' ? Theme.DARK : Theme.LIGHT} width="100%" height="min(420px, 65dvh)"
    searchPlaceholder="Cari emoji…" searchClearButtonLabel="Hapus pencarian" autoFocusSearch
    previewConfig={{ showPreview: false }} onEmojiClick={emoji => onSelect(emoji.emoji)}
    style={{ border: 0, borderRadius: 0 }} />;
}
