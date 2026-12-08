#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageMember } from './release/package.mjs';

try {
  if (process.argv.slice(2).some(arg => arg !== '--release')) throw new Error('Argumen yang tersedia: --release');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const result = await packageMember(root, { release: process.argv.includes('--release'), tag: process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : '' });
  console.log(`Paket ChatLoop v${result.manifest.version}: ${result.filename}`);
  console.log(`${result.manifest.files.length} file sumber lolos pemeriksaan isi, manifest, dan checksum. Data runtime tidak disertakan.`);
  if (result.manifest.dirty !== false) console.log('Paket tinjauan lokal. Paket rilis harus dibuat ulang dari commit bersih dengan --release.');
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `archive=${path.relative(root, result.filename).replaceAll('\\', '/')}\nchecksum=${path.relative(root, result.checksumFile).replaceAll('\\', '/')}\n`);
  }
} catch (error) { console.error(`Packaging gagal: ${error.message}`); process.exitCode = 1; }
