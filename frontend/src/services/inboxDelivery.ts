// NKSC1-e157734b31e7f1b65def53f52938bcbd-47bdfe91e49c5eb13d8047741c4f675cdbf6df9d71278caf6373cc32b305b24d

import type { InboxAttempts } from './inboxRecovery';

export function createInboxDeliveryGuard(receipts?: InboxAttempts) {
  const pending = new Map<string, { key: string; task?: Promise<unknown> }>();
  const files = new WeakMap<object, number>();
  let nextFile = 0;
  return async function deliver<T>(body: object, headers: { 'Idempotency-Key': string; 'X-WhatsApp-Account'?: string },
    send: (requestHeaders: typeof headers) => Promise<T>): Promise<T> {
    const file = (body as { file?: object }).file;
    if (file && !files.has(file)) files.set(file, ++nextFile);
    const identity = JSON.stringify([headers['X-WhatsApp-Account'], body, file && files.get(file)]);
    const previous = pending.get(identity);
    if (previous?.task) return previous.task as Promise<T>;
    const receipt = receipts?.begin(body, headers['Idempotency-Key']);
    const attempt = { key: receipt?.key || previous?.key || headers['Idempotency-Key'], task: undefined as Promise<unknown> | undefined };
    const requestHeaders = { ...headers, 'Idempotency-Key': attempt.key };
    const task = Promise.resolve().then(() => send(requestHeaders));
    attempt.task = task;
    pending.set(identity, attempt);
    try {
      const result = await task;
      pending.delete(identity);
      receipts?.update(attempt.key, 'done');
      return result;
    } catch (error) {
      const response = (error as { response?: { status?: number; headers?: Record<string, string> } })?.response;
      // A retry blocked by a disconnected device cannot tell us whether the
      // original send succeeded. Keep its key until the gateway confirms.
      const rejected = response?.headers?.['x-inbox-delivery'] === 'failed';
      const refusedBeforeSend = !receipt?.reuse && !previous && response?.status && response.status < 500 && response.status !== 408;
      receipts?.update(attempt.key, rejected || refusedBeforeSend ? 'failed' : 'unknown');
      if (receipts || rejected || refusedBeforeSend) pending.delete(identity);
      else {
        delete attempt.task;
        if (pending.size > 32) {
          for (const [id, entry] of pending) {
            if (!entry.task) { pending.delete(id); break; }
          }
        }
      }
      throw error;
    }
  };
}
