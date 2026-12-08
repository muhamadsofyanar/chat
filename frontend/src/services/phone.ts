// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

export const PHONE_INPUT_HINT = 'Nomor luar: +kode negara, mis. +65 8123 4567 atau +81 90 1234 5678. Indonesia boleh 08….';

// Keep this contract in sync with backend/phone; both use the same test fixtures.
// Bare digits already include a country code. Never prefix 62 to bare 8…:
// it overlaps Japan, Korea, China, Vietnam and other international numbers.
export function normalizePhone(value: string): string {
  const raw = value.trim();
  if (raw.includes('@')) {
    const jid = raw.match(/^([1-9][0-9]*)(?::[0-9]+)?@(?:s\.whatsapp\.net|c\.us)$/);
    return jid?.[1] || '';
  }
  if (!/^\+?[0-9\s().-]*$/.test(raw)) return '';
  let explicit = raw.startsWith('+');
  let digits = raw.replace(/\D/g, '');
  if (!explicit && digits.startsWith('00')) {
    digits = digits.slice(2);
    explicit = true;
  }
  if (!digits) return '';
  if (explicit) return digits.startsWith('0') ? '' : digits;
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

export function isValidPhone(number: string): boolean {
  return /^[1-9][0-9]{6,14}$/.test(number);
}
