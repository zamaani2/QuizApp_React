import type { MouseEventHandler, ReactNode } from 'react';
import { getCsrfToken } from '../api/csrf';
import { clearAllQuizDrafts } from '../utils/quizDraft';

interface SignOutFormProps {
  action?: string;
  ariaLabel?: string;
  children: ReactNode;
  className?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  title?: string;
}

export function SignOutForm({
  action = '/logout/',
  ariaLabel,
  children,
  className,
  onClick,
  title,
}: SignOutFormProps) {
  return (
    <form
      method="post"
      action={action}
      onSubmit={() => {
        clearAllQuizDrafts();
      }}
    >
      <input type="hidden" name="csrfmiddlewaretoken" value={getCsrfToken() ?? ''} />
      <button
        type="submit"
        className={className}
        aria-label={ariaLabel}
        title={title}
        onClick={(e) => {
          clearAllQuizDrafts();
          onClick?.(e);
        }}
      >
        {children}
      </button>
    </form>
  );
}
