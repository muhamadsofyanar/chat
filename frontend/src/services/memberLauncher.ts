// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// A launcher link may suggest the username, but never carries a password/token.
export function readLocalLauncherUsername(search: string, hostname: string): string {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(hostname)) return '';
  const params = new URLSearchParams(search);
  const username = params.get('username') || '';
  return params.get('local') === '1' && /^[A-Za-z0-9_.-]{3,64}$/.test(username) ? username : '';
}
