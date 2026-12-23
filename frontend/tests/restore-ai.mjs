import assert from 'node:assert/strict';
import {readAIConfig, aiChanges, afterAISave, chatFields} from '../src/services/aiSettings.ts';

const saved = readAIConfig({api_key:'****', api_model:'original'});
for (const provider of ['codingportal', 'custom']) {
  const [key, model] = chatFields(provider);
  const draft = {...saved, ai_provider:provider, [key]:'example', [model]:'model-1'};
  const updates = aiChanges(saved, draft);
  assert.deepEqual(updates, {ai_provider:provider, [key]:'example', [model]:'model-1'});
  const result = afterAISave(saved, updates);
  assert.equal(result[key], '****');
  assert.equal(result.api_model, 'original');
  assert.equal(readAIConfig(result).ai_provider, provider);
  assert.deepEqual(aiChanges(result, result), {});
}
