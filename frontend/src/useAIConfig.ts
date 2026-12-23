// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from './services/api';
import { afterAISave, readAIConfig, type AIConfig } from './services/aiSettings';
import { swalToast } from './services/swal';

const queryKey = ['ai-config'] as const;
const errorMessage = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { error?: string } } }).response?.data?.error || fallback;

// Setup and AI & Model share one saved configuration. Drafts and unmasked
// credentials stay local to the form, including while a save is in flight.
export function useAIConfig(active: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey, enabled: active, retry: false,
    queryFn: async ({ signal }) => readAIConfig((await api.get<AIConfig>('/settings/api-config', { signal })).data),
  });
  const saved = query.isError ? undefined : query.data;
  const [edits, setEdits] = useState<Partial<AIConfig>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const clearSaveError = () => setSaveError('');
  const reset = () => { setEdits({}); clearSaveError(); };
  const update = (patch: Partial<AIConfig>) => {
    setEdits(previous => {
      const next = { ...previous, ...patch };
      for (const key of Object.keys(patch) as (keyof AIConfig)[]) {
        if (next[key] === saved?.[key]) delete next[key];
      }
      return next;
    });
    clearSaveError();
  };
  const save = async (changes: Partial<AIConfig>) => {
    if (!saved || saving || !Object.keys(changes).length) return false;
    setSaving(true);
    clearSaveError();
    try {
      await api.put('/settings/api-config', changes);
      // Do not let an earlier read replace the freshly saved settings.
      await client.cancelQueries({ queryKey });
      client.setQueryData<AIConfig>(queryKey, latest => afterAISave(latest ?? saved, changes));
      // These checks depend on the shared settings, even for other assistants.
      void client.invalidateQueries({
        predicate: ({ queryKey: [scope, , name] }) => scope === 'agent' &&
          (name === 'ai-readiness' || (name === 'knowledge-usage' && changes.embedding_enabled !== undefined)),
      });
      reset();
      swalToast('Pengaturan AI disimpan.', 'success');
      return true;
    } catch (error) {
      setSaveError(errorMessage(error, 'Pengaturan belum tersimpan. Coba lagi.'));
      return false;
    } finally {
      setSaving(false);
    }
  };
  return {
    saved, draft: { ...(saved ?? readAIConfig()), ...edits }, update, reset,
    save, saving, saveError, clearSaveError,
    loadError: query.isError && !query.isFetching ? errorMessage(query.error, 'Pengaturan AI belum dapat dimuat.') : '',
    reload: query.refetch,
  };
}
