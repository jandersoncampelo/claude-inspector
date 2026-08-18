// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { webApi } from './web-api';

afterEach(() => vi.restoreAllMocks());

describe('webApi.invoke', () => {
  it('POSTs to /api/:channel with args and returns parsed json', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ name: 'p' }],
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await webApi.invoke('get-projects', { days: 7 });

    expect(fetchMock).toHaveBeenCalledWith('/api/get-projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ args: { days: 7 } }),
    });
    expect(result).toEqual([{ name: 'p' }]);
  });

  it('throws with the server error message on non-ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'boom' }),
    }));
    await expect(webApi.invoke('get-stats')).rejects.toThrow('boom');
  });
});
