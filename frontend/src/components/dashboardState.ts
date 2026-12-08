// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { Agent } from '../types';

export type LoadState = 'loading' | 'error' | 'ready';

export function queryLoadState(query: { isPending: boolean; isError: boolean }): LoadState {
  return query.isError ? 'error' : query.isPending ? 'loading' : 'ready';
}

// Use persisted settings: enabling AI does not save an unfinished persona draft.
export function aiSetupIssues(agent?: Pick<Agent, 'system_prompt' | 'tone'>): string[] {
  const issues: string[] = [];
  if (!agent?.system_prompt?.trim()) issues.push('Persona');
  if (!agent?.tone?.trim()) issues.push('Gaya bahasa');
  return issues;
}
