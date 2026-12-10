import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bulkImportStudents, bulkImportTeachers, generateTemporaryPasswords } from './admin';
import { apiClient, setOnUnauthorized } from './client';

describe('admin api timeouts and handling', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
    document.cookie = '';
    setOnUnauthorized(undefined);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setOnUnauthorized(undefined);
  });

  it('passes a 120 s timeout for bulkImportStudents, surviving past 20 s', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    global.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        });
      });
    });

    const file = new File(['full_name,gender\nAlice,F'], 'students.csv', { type: 'text/csv' });
    const promise = bulkImportStudents(file, { full_name: 'full_name', gender: 'gender' });

    // After 25 seconds (past the 20s default timeout):
    vi.advanceTimersByTime(25_000);
    expect(capturedSignal?.aborted).toBe(false);

    // After 120 seconds total (120_001 ms):
    vi.advanceTimersByTime(95_001);
    expect(capturedSignal?.aborted).toBe(true);

    await expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
      status: 0,
    });
    vi.useRealTimers();
  });

  it('passes a 120 s timeout for bulkImportTeachers, surviving past 20 s', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    global.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        });
      });
    });

    const file = new File(['full_name,email\nBob,bob@example.com'], 'teachers.csv', { type: 'text/csv' });
    const promise = bulkImportTeachers(file, { full_name: 'full_name', email: 'email' });

    // After 25 seconds:
    vi.advanceTimersByTime(25_000);
    expect(capturedSignal?.aborted).toBe(false);

    // At 120 seconds:
    vi.advanceTimersByTime(95_001);
    expect(capturedSignal?.aborted).toBe(true);

    await expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
      status: 0,
    });
    vi.useRealTimers();
  });

  it('passes a 120 s timeout for generateTemporaryPasswords and notifies on 401', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    global.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        });
      });
    });

    const promise = generateTemporaryPasswords([1, 2]);

    // After 25 seconds:
    vi.advanceTimersByTime(25_000);
    expect(capturedSignal?.aborted).toBe(false);

    // At 120 seconds:
    vi.advanceTimersByTime(95_001);
    expect(capturedSignal?.aborted).toBe(true);

    await expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
      status: 0,
    });
    vi.useRealTimers();

    // Verify 401 notification handler
    const handler = vi.fn();
    setOnUnauthorized(handler);
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({ code: 'UNAUTHORIZED', message: 'Authentication required' }),
    });

    await expect(generateTemporaryPasswords([1])).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(handler).toHaveBeenCalledWith('/api/v1/users/temporary-passwords/');
  });

  it('sends an optional custom temporary password with the user list', async () => {
    let requestBody: unknown;
    global.fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      requestBody = JSON.parse(String(init?.body));
      return new Response('username,temporary_password\nuser1,custom\n', {
        headers: { 'Content-Disposition': 'attachment; filename="temporary_passwords.csv"' },
      });
    });

    await generateTemporaryPasswords([1, 2], 5, 'Custom-Temporary-Password-928!');

    expect(requestBody).toEqual({
      user_ids: [1, 2],
      school_id: 5,
      custom_password: 'Custom-Temporary-Password-928!',
    });
  });

  it('keeps the 20 s default timeout for ordinary calls', async () => {
    vi.useFakeTimers();
    let capturedSignal: AbortSignal | undefined;
    global.fetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      capturedSignal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out.', 'TimeoutError'));
        });
      });
    });

    const promise = apiClient('/api/v1/ordinary/');

    // After 15 seconds:
    vi.advanceTimersByTime(15_000);
    expect(capturedSignal?.aborted).toBe(false);

    // At 20.001 seconds (past 20s):
    vi.advanceTimersByTime(5_001);
    expect(capturedSignal?.aborted).toBe(true);

    await expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
      status: 0,
    });
    vi.useRealTimers();
  });
});
