// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// Regresi: deteksi port terpakai harus menangkap listener wildcard (kasus
// macOS: bind uji ke 127.0.0.1 tetap sukses saat proses lain memegang *:3030,
// sehingga server Go gagal bind dengan "address already in use").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';

import { isPortBusy, portFree, waitPortFree } from '../lib/dev-ports.mjs';

function listen(port, host) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

async function randomFreePort() {
  const server = await listen(0, '127.0.0.1');
  const { port } = server.address();
  await close(server);
  return port;
}

test('port bebas terdeteksi bebas', async () => {
  const port = await randomFreePort();
  assert.equal(await isPortBusy(port), false);
  assert.equal(await portFree(port), true);
});

test('listener wildcard IPv6 (*:port) terdeteksi terpakai', async () => {
  const server = await listen(0, '::');
  const { port } = server.address();
  try {
    assert.equal(await isPortBusy(port), true, 'port wildcard harus terdeteksi terpakai');
    assert.equal(await portFree(port), false);
  } finally {
    await close(server);
  }
  assert.equal(await waitPortFree(port, 3000), true, 'setelah ditutup harus bebas lagi');
});

test('listener IPv4 loopback (127.0.0.1:port) terdeteksi terpakai', async () => {
  const server = await listen(0, '127.0.0.1');
  const { port } = server.address();
  try {
    assert.equal(await isPortBusy(port), true);
  } finally {
    await close(server);
  }
});
