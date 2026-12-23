// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

// Artwork belongs to the built-in ChatLoop set. No network calls or user text
// are used to render these SVGs. Uploaded photos go through a separate path.
const designs = [
  ['Siap!', '#ffb750', 'wink', -6],
  ['Makasih!', '#ff91ab', 'love', 5],
  ['Halo!', '#70d2fe', 'happy', -4],
  ['Mantap!', '#82e0be', 'cool', 6],
  ['Maaf ya', '#bdacff', 'sorry', -5],
  ['Oke!', '#ffdb61', 'happy', 5],
  ['Sebentar', '#8cbdff', 'wait', -3],
  ['Sama-sama', '#ffa087', 'love', 4],
] as const;

function artwork([label, color, mood, tilt]: typeof designs[number]) {
  const ink = '#252442';
  const heart = '<path d="M0 30C-66-14 -25-48 0-21 C25-48 66-14 0 30Z" stroke="none" fill="#e62557"/>';
  const eye = '<ellipse rx="13" ry="22"/>';
  const wink = '<path d="M-20 6Q0 -21 20 6" fill="none" stroke-width="13"/>';
  const face = mood === 'cool'
    ? '<path d="M143 163H369L357 204Q317 240 278 201L268 176H244L234 201Q195 240 155 204Z"/><path d="M178 187L200 172M306 187L328 172" stroke="white" stroke-width="8"/>'
    : '<g transform="translate(192 183)">' + (mood === 'love' ? heart : mood === 'happy' ? wink : eye) +
      '</g><g transform="translate(320 183)">' + (mood === 'love' ? heart : mood === 'happy' || mood === 'wink' ? wink : eye) + '</g>';
  const mouth = mood === 'sorry' ? 'M231 260Q256 239 281 260' : mood === 'wait' ? 'M234 251H278' : 'M214 236Q256 292 298 236';
  const shape = 'M104 299Q49 217 95 133L88 66Q90 21 132 39L191 73Q256 50 321 73L380 39Q422 21 424 66L417 133Q463 217 408 299Q361 365 256 365Q151 365 104 299Z';
  const star = '<path d="M0 -36Q4 -5 29 0Q4 5 0 36Q-4 5 -29 0Q-4 -5 0 -36Z" fill="#ffd255" stroke="#ffffff" stroke-width="12" paint-order="stroke"/>';
  const size = Math.min(112, Math.round(715 / label.length));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <g transform="rotate(${tilt} 256 230)" fill="${ink}" stroke="${ink}" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">
      <path d="${shape}" stroke="white" stroke-width="34"/><path d="${shape}" fill="${color}"/>
      <path d="M114 95L111 61L151 84M398 95L401 61L361 84" stroke="none" fill="#fff" opacity=".72"/>
      <g stroke="none" fill="#fff" opacity=".46"><ellipse cx="256" cy="254" rx="76" ry="49"/></g>
      <g stroke="none" fill="#ed4f69" opacity=".58"><ellipse cx="147" cy="237" rx="26" ry="15"/><ellipse cx="365" cy="237" rx="26" ry="15"/></g>
      ${face}<path d="${mouth}" stroke-width="12" fill="none"/>
      <g transform="translate(51 142)">${star}</g><g transform="translate(457 260) scale(.86)">${star}</g>
    </g>
    <g transform="rotate(${-tilt} 256 390)" font-family="Arial, sans-serif" font-weight="900" text-anchor="middle" font-size="${size}" stroke-linejoin="round">
      <text x="256" y="427" stroke="white" stroke-width="42">${label}</text>
      <text x="256" y="427" stroke="${ink}" stroke-width="20" fill="white" paint-order="stroke">${label}</text>
    </g>
  </svg>`;
  return { label, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) };
}

export const stickerPack = designs.map(artwork);

async function encodeSticker(image: CanvasImageSource, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx || !w || !h) throw new Error('Gambar tidak bisa dibaca.');
  const scale = 512 / Math.max(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (512 - w * scale) / 2, (512 - h * scale) / 2, w * scale, h * scale);
  for (const quality of [.94, .8, .64, .48, .28, .12]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (blob?.type !== 'image/webp') throw new Error('Browser ini belum mendukung pembuatan stiker WebP.');
    if (blob.size <= 100 * 1024) return new File([blob], 'stiker.webp', { type: 'image/webp' });
  }
  throw new Error('Gambar terlalu detail. Pilih gambar lain.');
}

export async function presetSticker(src: string) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return encodeSticker(img, 512, 512);
}

export async function createSticker(file: File) {
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(file.type)) throw new Error('Pilih JPG, PNG, atau WebP.');
  if (file.size > 10 * 1024 * 1024) throw new Error('Pilih gambar maksimal 10 MB.');
  const bytes = new Uint8Array(await file.slice(0, 30).arrayBuffer());
  const animated = String.fromCharCode(...bytes.slice(8, 16)) === 'WEBPVP8X' && (bytes[20] & 2) !== 0;
  if (animated && (file.type !== 'image/webp' || file.size > 500 * 1024)) {
    throw new Error('Gunakan animasi WebP maksimal 500 KB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('Gambar tidak bisa dibaca. Pilih file lain.'); });
  try {
    if (animated) {
      if (bitmap.width !== 512 || bitmap.height !== 512) throw new Error('Animasi WebP harus 512 × 512 piksel.');
      // Preserve frames. Canvas would take only the first frame.
      return new File([file], 'stiker.webp', { type: 'image/webp' });
    }
    return await encodeSticker(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}
