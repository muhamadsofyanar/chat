#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyArchive } from './release/archive.mjs';
import { ARCHIVE_NAME, sha256 } from './release/policy.mjs';

try {
  const filename = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', ARCHIVE_NAME));
  const { manifest } = await verifyArchive(filename);
  const expected = fs.readFileSync(`${filename}.sha256`, 'utf8').trim().split(/\s+/);
  if (expected.length !== 2 || expected[1] !== path.basename(filename) || expected[0] !== sha256(fs.readFileSync(filename))) throw new Error('Checksum ZIP tidak cocok.');
  console.log(`Verifikasi paket v${manifest.version} lulus: ${manifest.files.length} file sumber dan checksum ZIP cocok.`);
} catch (error) { console.error(`Verifikasi paket gagal: ${error.message}`); process.exitCode = 1; }
