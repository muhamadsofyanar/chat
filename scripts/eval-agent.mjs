#!/usr/bin/env node
// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

// Run from any working directory. Default checks the rubric without paid calls.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const env = { ...process.env, CHATLOOP_RUN_LIVE_EVAL: '0' };
let live = false;
for (const arg of args) {
  if (arg === '--live') live = true;
  else if (arg === '--require-semantic') env.CHATLOOP_EVAL_REQUIRE_SEMANTIC = '1';
  else if (arg.startsWith('--suite=')) env.CHATLOOP_EVAL_SUITE = resolve(arg.slice(8));
  else if (/^--repeat=[1-3]$/.test(arg)) env.CHATLOOP_EVAL_REPEATS = arg.slice(-1);
  else {
    console.error('Usage: node scripts/eval-agent.mjs [--live] [--require-semantic] [--repeat=1..3] [--suite=/absolute/path.json]');
    process.exit(2);
  }
}
env.CHATLOOP_RUN_LIVE_EVAL = live ? '1' : '0';
console.log(live
  ? 'Evaluasi berbayar dengan DeepSeek dan konfigurasi embedding tersimpan; eksekusi di database uji, tanpa pesan WhatsApp.'
  : 'Memeriksa dataset dan penilai otomatis secara offline, tanpa panggilan AI.');
const result = spawnSync('go', [
  'test', './backend/services', '-run', live ? '^TestLiveAgentEvaluationSuite$' : '^TestAgentEvaluation',
  '-count=1', '-timeout=30m', '-v',
], { cwd: root, env, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
