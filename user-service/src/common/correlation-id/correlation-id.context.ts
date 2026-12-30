import { AsyncLocalStorage } from 'node:async_hooks';

interface CorrelationStore {
  correlationId: string;
}

const storage = new AsyncLocalStorage<CorrelationStore>();

export function runWithCorrelationId<T>(
  correlationId: string,
  callback: () => T,
): T {
  return storage.run({ correlationId }, callback);
}

// Current request's correlation ID, or undefined outside a request context.
export function getCorrelationId(): string | undefined {
  return storage.getStore()?.correlationId;
}
