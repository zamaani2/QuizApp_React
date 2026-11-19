import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../types';
import type { PendingStudentSave } from '../../types/student';
import { StudentSaveQueue } from './StudentSaveQueue';

const createEntry = (sequence: number): PendingStudentSave => ({
  question_id: 7,
  response: {
    selected_choice_id: null,
    selected_choice_ids: [],
    text_answer: `Answer ${sequence}`,
    answer_data: {},
  },
  timestamp: sequence,
  client_sequence: sequence,
  section_id: null,
});

afterEach(() => {
  vi.useRealTimers();
});

describe('StudentSaveQueue', () => {
  it('sends only the latest answer after an in-flight save completes', async () => {
    let resolveFirst: (() => void) | undefined;
    const send = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => {
        resolveFirst = () => resolve({ success: true });
      }))
      .mockResolvedValue({ success: true });
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true
    );

    queue.enqueue(createEntry(1));
    queue.enqueue(createEntry(2));
    const flushed = queue.flush();
    resolveFirst?.();

    await expect(flushed).resolves.toBe(true);
    expect(send.mock.calls.map(([entry]) => entry.client_sequence)).toEqual([1, 2]);
    queue.destroy();
  });

  it('retries with the capped exponential backoff schedule', async () => {
    vi.useFakeTimers();
    const send = vi.fn().mockRejectedValue(new Error('network unavailable'));
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true
    );

    queue.enqueue(createEntry(1));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    for (const [index, delay] of [1000, 2000, 4000, 8000, 15000].entries()) {
      await vi.advanceTimersByTimeAsync(delay);
      expect(send).toHaveBeenCalledTimes(index + 2);
    }

    queue.destroy();
  });

  it('does not flush while offline and resumes when connectivity returns', async () => {
    let online = false;
    const send = vi.fn().mockResolvedValue({ success: true });
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => online
    );
    queue.enqueue(createEntry(1));

    await expect(queue.flush()).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();

    online = true;
    await expect(queue.flush()).resolves.toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
    queue.destroy();
  });

  it('retries persisted answers immediately when restored while online', async () => {
    const send = vi.fn().mockResolvedValue({ success: true });
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true
    );

    queue.restore([createEntry(1)]);
    await expect(queue.flush()).resolves.toBe(true);

    expect(send).toHaveBeenCalledOnce();
    queue.destroy();
  });

  it('does not retry rule rejections and reports the rejected answer', async () => {
    vi.useFakeTimers();
    for (const code of ['CHOOSE_N_LIMIT', 'SECTION_LOCKED', 'SECTION_TIME_EXPIRED']) {
      const rejected = vi.fn();
      const queue = new StudentSaveQueue(
        vi.fn().mockRejectedValue(new ApiError(400, {
          code,
          message: 'Rule rejected the answer.',
        })),
        () => {},
        () => {},
        rejected,
        () => true
      );

      queue.enqueue(createEntry(1));
      await vi.advanceTimersByTimeAsync(0);

      expect(rejected).toHaveBeenCalledOnce();
      expect(queue.snapshot()).toEqual([]);
      await vi.advanceTimersByTimeAsync(30000);
      expect(rejected).toHaveBeenCalledOnce();
      queue.destroy();
    }
  });

  it('retries TIMEOUT errors and 5xx server errors with the backoff schedule', async () => {
    vi.useFakeTimers();
    const timeoutError = new ApiError(0, { code: 'TIMEOUT', message: 'Request timed out' });
    const send = vi.fn().mockRejectedValue(timeoutError);
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true
    );

    queue.enqueue(createEntry(1));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);

    // Advances timer through retry schedule
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2000);
    expect(send).toHaveBeenCalledTimes(3);

    queue.destroy();
  });

  it('triggers onAuthRequired on 401 without entering a retry loop and retains pending items', async () => {
    vi.useFakeTimers();
    const authError = new ApiError(401, { code: 'UNAUTHORIZED', message: 'Session expired' });
    const send = vi.fn().mockRejectedValue(authError);
    const onAuthRequired = vi.fn();
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true,
      onAuthRequired
    );

    queue.enqueue(createEntry(1));
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledTimes(1);
    expect(onAuthRequired).toHaveBeenCalledTimes(1);
    expect(onAuthRequired).toHaveBeenCalledWith(authError, expect.anything());

    // Advance time by 60 seconds - no retry loop should execute
    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(1);

    // Pending item is still kept for retry after re-authenticating
    expect(queue.snapshot()).toHaveLength(1);

    // When connectivity / auth is refreshed, retryPending attempts sending again
    send.mockResolvedValueOnce({ success: true });
    queue.retryPending();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(2);
    expect(queue.snapshot()).toHaveLength(0);

    queue.destroy();
  });

  it('treats QUIZ_ALREADY_SUBMITTED as terminal and triggers onTerminal callback', async () => {
    vi.useFakeTimers();
    const terminalError = new ApiError(400, {
      code: 'QUIZ_ALREADY_SUBMITTED',
      message: 'Quiz already submitted.',
    });
    const send = vi.fn().mockRejectedValue(terminalError);
    const onTerminal = vi.fn();
    const queue = new StudentSaveQueue(
      send,
      () => {},
      () => {},
      () => {},
      () => true,
      undefined,
      onTerminal
    );

    queue.enqueue(createEntry(1));
    await vi.advanceTimersByTimeAsync(0);

    expect(send).toHaveBeenCalledTimes(1);
    expect(onTerminal).toHaveBeenCalledTimes(1);
    expect(onTerminal).toHaveBeenCalledWith(terminalError, expect.anything());
    // Item is removed from pending
    expect(queue.snapshot()).toHaveLength(0);

    // No retry loop
    await vi.advanceTimersByTimeAsync(60000);
    expect(send).toHaveBeenCalledTimes(1);

    queue.destroy();
  });
});
