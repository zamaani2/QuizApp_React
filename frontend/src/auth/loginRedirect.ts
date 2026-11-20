export function getCurrentPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export function getLoginUrl(nextPath: string): string {
  return `/login/?next=${encodeURIComponent(nextPath)}`;
}

export function redirectToLogin(nextPath: string): void {
  window.location.assign(getLoginUrl(nextPath));
}
