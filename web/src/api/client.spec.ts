import { ApiError, mayHaveWorked, send } from './client.ts';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('send', () => {
  it('leaves undefined values out of the query string', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: [] }));

    await send('GET', '/courts', {
      query: { page: 2, sport: undefined, district: 'Bình Thạnh' },
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/v1/courts?page=2&district=B%C3%ACnh+Th%E1%BA%A1nh',
    );
  });

  it('sends a JSON body', async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 'b1' }, { status: 201 }));

    await expect(
      send('POST', '/bookings', { body: { courtId: 'c1' } }),
    ).resolves.toEqual({ id: 'b1' });

    expect(fetchMock.mock.calls[0][1]).toEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"courtId":"c1"}',
    });
  });

  it('returns undefined for 204, which has no body', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(send('POST', '/auth/logout')).resolves.toBeUndefined();
  });

  it('throws the code of the API', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { code: 'SLOT_TAKEN', message: 'Already booked', details: [] },
        { status: 409 },
      ),
    );

    const error = await send('POST', '/bookings').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'SLOT_TAKEN' });
  });

  it('survives an error page that is not JSON', async () => {
    fetchMock.mockResolvedValue(
      new Response('<h1>Bad gateway</h1>', { status: 502 }),
    );

    await expect(send('GET', '/courts')).rejects.toMatchObject({
      status: 502,
      code: 'UNKNOWN_ERROR',
    });
  });

  it('reports a lost connection as NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(send('GET', '/courts')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});

describe('mayHaveWorked', () => {
  const after = (status: number) =>
    mayHaveWorked(new ApiError(status, 'ANY_CODE', 'In English'));

  it('is true without an answer, and for a server in trouble', () => {
    expect([0, 500, 502].map(after)).toEqual([true, true, true]);
  });

  it('is false when the API has refused', () => {
    expect([400, 401, 409].map(after)).toEqual([false, false, false]);
  });
});
