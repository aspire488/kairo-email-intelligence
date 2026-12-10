import { afterEach, describe, expect, it, vi } from 'vitest';
import { batchModifyGmailMessages } from '../src/lib/gmail.ts';

afterEach(() => vi.unstubAllGlobals());

describe('batchModifyGmailMessages', () => {
  it('splits into requests of at most 1000 ids and only adds the given label', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const ids = Array.from({ length: 1500 }, (_, i) => `m${i}`);
    await batchModifyGmailMessages('ya29.synthetic', ids, ['Label_1']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies.map((b) => b.ids.length)).toEqual([1000, 500]);
    expect(bodies[0]).toMatchObject({ addLabelIds: ['Label_1'], removeLabelIds: [] });
  });

  it('throws on a Gmail error instead of reporting success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
    await expect(batchModifyGmailMessages('t', ['m1'], ['L'])).rejects.toThrow('(403)');
  });
});
