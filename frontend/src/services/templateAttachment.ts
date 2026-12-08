// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import api from './api';
import type { Template } from '../types';

export async function loadTemplateAttachment(agentId: number, template: Template, signal?: AbortSignal) {
  if (!template.file_name) return undefined;
  const response = await api.get<Blob>(`/agents/${agentId}/templates/${template.id}/media`, {
    responseType: 'blob',
    signal,
  });
  return new File([response.data], template.file_name, {
    type: template.mimetype || response.data.type || 'application/octet-stream',
  });
}
