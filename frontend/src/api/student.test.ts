import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setOnUnauthorized } from './client';
import { studentApi } from './student';

describe('student exam API requests', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setOnUnauthorized(undefined);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setOnUnauthorized(undefined);
  });

  it('lets an exam request surface 401 without triggering the global redirect', async () => {
    const handler = vi.fn();
    setOnUnauthorized(handler);
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ code: 'UNAUTHORIZED', message: 'Authentication required' }),
    });

    await expect(studentApi.getStudentQuizTake(42, {
      skipUnauthorizedRedirect: true,
    })).rejects.toMatchObject({ status: 401 });

    expect(handler).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/v1/student/attempts/42/take/',
      expect.not.objectContaining({ skipUnauthorizedRedirect: true })
    );
  });
});
