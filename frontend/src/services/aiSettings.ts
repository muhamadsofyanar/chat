// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

export interface AIConfig {
  ai_provider: 'openrouter' | 'deepseek' | 'codingportal' | 'custom';
  codingportal_api_key: string;
  codingportal_model: string;
  custom_api_key: string;
  custom_model: string;
  api_key: string;
  api_model: string;
  deepseek_api_key: string;
  deepseek_model: string;
  vision_model: string;
  embedding_enabled: 'true' | 'false';
}

export function readAIConfig(data: Partial<AIConfig> = {}): AIConfig {
  return {
    ai_provider: data.ai_provider === 'codingportal' || data.ai_provider === 'custom' || data.ai_provider === 'deepseek' ? data.ai_provider : 'openrouter',
    codingportal_api_key: data.codingportal_api_key || '',
    codingportal_model: data.codingportal_model || '',
    custom_api_key: data.custom_api_key || '',
    custom_model: data.custom_model || '',
    api_key: data.api_key || '',
    api_model: data.api_model || '',
    deepseek_api_key: data.deepseek_api_key || '',
    deepseek_model: data.deepseek_model || '',
    vision_model: data.vision_model || '',
    embedding_enabled: data.embedding_enabled === 'false' ? 'false' : 'true',
  };
}

export function chatFields(provider: AIConfig['ai_provider']) {
  if (provider === 'codingportal') return ['codingportal_api_key','codingportal_model'] as const;
  if (provider === 'custom') return ['custom_api_key','custom_model'] as const;
  if (provider === 'deepseek') return ['deepseek_api_key','deepseek_model'] as const;
  return ['api_key','api_model'] as const;
}

// The server treats an omitted field as unchanged. Keep unrelated settings and
// masked credentials out of writes, even when another admin edits them.
export function aiChanges(saved: AIConfig, draft: AIConfig, includeVision = false) {
  const changes: Partial<AIConfig> = {};
  const fields: (keyof AIConfig)[] = [...chatFields(draft.ai_provider)];
  if (includeVision) {
    if (draft.ai_provider !== 'openrouter') fields.push('api_key');
    fields.push('vision_model');
  }
  for (const name of fields) {
    const value = draft[name].trim();
    if (!value || value === saved[name].trim() || (name.endsWith('api_key') && value.includes('*'))) continue;
    Object.assign(changes, { [name]: value });
  }
  if (saved.ai_provider !== draft.ai_provider || Object.keys(changes).length) changes.ai_provider = draft.ai_provider;
  if (draft.embedding_enabled !== saved.embedding_enabled) changes.embedding_enabled = draft.embedding_enabled;
  return changes;
}

export function afterAISave(saved: AIConfig, changes: Partial<AIConfig>): AIConfig {
  const result = { ...saved, ...changes };
  if (changes.api_key) result.api_key = '****';
  if (changes.deepseek_api_key) result.deepseek_api_key = '****';
  if (changes.codingportal_api_key) result.codingportal_api_key = '****';
  if (changes.custom_api_key) result.custom_api_key = '****';
  return result;
}
