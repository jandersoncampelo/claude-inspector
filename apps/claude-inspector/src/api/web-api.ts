import type { InspectorApi, IpcChannelMap } from '../types/ipc';

export const webApi: InspectorApi = {
  async invoke<K extends keyof IpcChannelMap>(channel: K, args?: unknown): Promise<IpcChannelMap[K]> {
    const res = await fetch(`/api/${channel}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ args }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<IpcChannelMap[K]>;
  },
};
