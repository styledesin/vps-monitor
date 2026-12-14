import type { Reading, ServerConfig } from "../types/server";

interface Transport {
  sample(server: ServerConfig): Promise<Reading>;
  close(): Promise<unknown>;
}

export function createSampler(transport: Transport) {
  let pending: Promise<unknown> = Promise.resolve();
  function serialize<T>(request: () => Promise<T>): Promise<T> {
    const result = pending.then(request);
    pending = result.catch(() => undefined);
    return result;
  }
  return {
    sample: (server: ServerConfig, active: () => boolean) =>
      serialize(() => active() ? transport.sample(server) : Promise.resolve(null)),
    close: () => serialize(() => transport.close()),
  };
}

export function nextDelay(intervalMs: number, failures: number) {
  return failures === 0 ? intervalMs : Math.max(intervalMs, Math.min(30_000, 2000 * 2 ** (failures - 1)));
}