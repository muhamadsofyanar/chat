// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { AutoConfig, AutoModel, AutoTokenizer, env } from '@huggingface/transformers';

const modelID = 'google/embeddinggemma-2';
const repository = 'onnx-community/embeddinggemma-2-ONNX';
const revision = 'daa72c51243991dfcaf9f9137d2c573d8f7790c0';
const token = process.env.CHATLOOP_EMBEDDING_TOKEN;
if (!token || !process.env.CHATLOOP_EMBEDDING_CACHE) process.exit(1);
env.cacheDir = process.env.CHATLOOP_EMBEDDING_CACHE;
env.allowLocalModels = false;
const report = state => process.stdout.write(JSON.stringify({ state }) + '\n');
// Closing the backend's pipe also stops the worker after an abrupt backend exit.
process.stdin.resume();
process.stdin.on('end', () => process.exit(0));
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));

try {
  report('loading');
  const config = await AutoConfig.from_pretrained(repository, { revision });
  config.vision_config = null;
  config.audio_config = null;
  const model = await AutoModel.from_pretrained(repository, {
    revision, config, device: 'cpu', dtype: 'q8',
    session_options: { intraOpNumThreads: Math.min(2, Math.max(1, availableParallelism() - 1)), interOpNumThreads: 1 },
  });
  const tokenizer = await AutoTokenizer.from_pretrained(repository, { revision });
  const encode = async input => {
    const encoded = await tokenizer(input, { padding: true, truncation: true, max_length: 8192 });
    const output = await model(encoded);
    const rows = output.sentence_embedding.normalize(2, -1).tolist();
    if (rows.some(row => row.length !== 768 || row.some(value => !Number.isFinite(value)))) throw new Error('invalid_vector');
    return rows;
  };
  await encode(['task: search result | query: Halo']);
  let busy = false;
  const server = http.createServer(async (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const supplied = Buffer.from(req.headers.authorization || '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return reply(401, { error: { message: 'Unauthorized' } });
    if (req.method !== 'POST' || req.url !== '/v1/embeddings') return reply(404, { error: { message: 'Not found' } });
    if (busy) return reply(429, { error: { message: 'Embedding sedang digunakan' } });
    busy = true;
    try {
      const chunks = [];
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 256 * 1024) { reply(413, { error: { message: 'Input terlalu besar' } }); return; }
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const input = typeof body.input === 'string' ? [body.input] : body.input;
      if (body.model !== modelID || !Array.isArray(input) || input.length !== 1 || input.some(text => typeof text !== 'string' || !text.trim())
        || (body.dimensions !== undefined && body.dimensions !== 768)) return reply(400, { error: { message: 'Input embedding tidak valid' } });
      if (res.destroyed) return;
      const rows = await encode(input);
      reply(200, { object: 'list', model: modelID, data: rows.map((embedding, index) => ({ object: 'embedding', index, embedding })), usage: { prompt_tokens: 0, total_tokens: 0 } });
    } catch {
      reply(500, { error: { message: 'Embedding lokal belum berhasil' } });
    } finally { busy = false; }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.listen(0, '127.0.0.1', () => {
    process.stdout.write(JSON.stringify({ state: 'ready', port: server.address().port, model: modelID, dimensions: 768 }) + '\n');
  });
} catch (error) {
  process.stderr.write(`Embedding model startup failed: ${error.message}\n`);
  report('error');
  process.exit(1);
}
