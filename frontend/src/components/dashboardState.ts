// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { Agent } from '../types';

export type LoadState = 'loading' | 'error' | 'ready';

export function queryLoadState(query: { isPending: boolean; isError: boolean; isPaused?: boolean }): LoadState {
  return query.isError || query.isPaused ? 'error' : query.isPending ? 'loading' : 'ready';
}

// Use persisted settings: enabling AI does not save an unfinished persona draft.
export function aiSetupIssues(agent?: Pick<Agent, 'system_prompt' | 'tone'>): string[] {
  const issues: string[] = [];
  if (!agent?.system_prompt?.trim()) issues.push('Persona');
  if (!agent?.tone?.trim()) issues.push('Gaya bahasa');
  return issues;
}
