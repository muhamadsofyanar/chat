#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
const result = spawnSync('go', ['test', './backend/...'], { stdio: 'inherit', env: { ...process.env, JWT_SECRET: randomBytes(32).toString('hex') } });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
