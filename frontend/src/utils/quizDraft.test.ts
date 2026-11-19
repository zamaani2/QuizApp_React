import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { removeQuizDraft, clearAllQuizDrafts } from './quizDraft';

describe('quizDraft utilities', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    const mockLocalStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
      get length() {
        return store.size;
      },
      key: (index: number) => Array.from(store.keys())[index] ?? null,
    };
    vi.stubGlobal('localStorage', mockLocalStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('removes draft and flags for a specific attempt', () => {
    localStorage.setItem('quiz_draft_123', '{"answers":{}}');
    localStorage.setItem('quiz_flags_123', '[1, 2]');
    localStorage.setItem('quiz_draft_456', '{"answers":{}}');

    removeQuizDraft('123');

    expect(localStorage.getItem('quiz_draft_123')).toBeNull();
    expect(localStorage.getItem('quiz_flags_123')).toBeNull();
    expect(localStorage.getItem('quiz_draft_456')).not.toBeNull();
  });

  it('removes all quiz drafts and flags on logout', () => {
    localStorage.setItem('quiz_draft_101', '{"answers":{}}');
    localStorage.setItem('quiz_draft_102', '{"answers":{}}');
    localStorage.setItem('quiz_flags_101', '[1]');
    localStorage.setItem('other_user_setting', 'theme-dark');

    clearAllQuizDrafts();

    expect(localStorage.getItem('quiz_draft_101')).toBeNull();
    expect(localStorage.getItem('quiz_draft_102')).toBeNull();
    expect(localStorage.getItem('quiz_flags_101')).toBeNull();
    expect(localStorage.getItem('other_user_setting')).toBe('theme-dark');
  });
});
