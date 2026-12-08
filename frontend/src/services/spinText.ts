// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export const HAS_SPIN = /\{[^{}]*\|/;

export function spinPreview(input: string): string {
  let s = input.replaceAll('{nama}', '\u0000nama\u0001');
  for (let i = 0; i < 200; i++) {
    const open = s.lastIndexOf('{'); if (open < 0) break;
    const close = s.indexOf('}', open);
    if (close < 0) { s = s.slice(0, open) + '\u0000' + s.slice(open + 1); continue; }
    const body = s.slice(open + 1, close);
    if (!body.includes('|')) { s = s.slice(0, open) + '\u0000' + body + '\u0001' + s.slice(close + 1); continue; }
    const options = body.split('|');
    s = s.slice(0, open) + options[Math.floor(Math.random() * options.length)] + s.slice(close + 1);
  }
  return s.replaceAll('\u0000', '{').replaceAll('\u0001', '}');
}
