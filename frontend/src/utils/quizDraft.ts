/**
 * Utility functions for managing local quiz draft and flag state in localStorage.
 */

export function removeQuizDraft(attemptId: string | number): void {
  try {
    localStorage.removeItem(`quiz_draft_${attemptId}`);
    localStorage.removeItem(`quiz_flags_${attemptId}`);
  } catch {
    // Ignore storage errors on restricted environments
  }
}

export function clearAllQuizDrafts(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('quiz_draft_') || key.startsWith('quiz_flags_'))) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors on restricted environments
  }
}
