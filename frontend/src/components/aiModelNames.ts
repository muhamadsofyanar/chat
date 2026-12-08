// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

const deepSeekNames: Record<string, string> = {
  'deepseek-flash': 'DeepSeek Flash',
  'deepseek-v4-pro': 'DeepSeek V4 Pro',
  // Nama lama masih diterima API, tapi modelnya sudah dipensiunkan (dilayani DeepSeek Flash).
  'deepseek-v4-flash': 'DeepSeek Flash (lama)',
  'deepseek-v4-flash-vision-exp': 'DeepSeek Flash Vision (lama)',
};
export const aiModelName = (id: string) => deepSeekNames[id] || id;

// DeepSeek Flash membaca gambar secara native; alias vision lama masih dilayani model yang sama.
export const usesDeepSeekVision = (provider: string, model: string) => provider === 'deepseek' && (model === 'deepseek-flash' || model === 'deepseek-v4-flash-vision-exp');
