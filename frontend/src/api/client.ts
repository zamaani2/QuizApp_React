import { getCsrfToken } from './csrf';
import { ApiError, type ApiErrorPayload } from '../types';

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  timeout?: number;
  timeoutMs?: number;
  skipUnauthorizedRedirect?: boolean;
}

export interface DownloadedFile {
  blob: Blob;
  filename: string;
  headers?: Headers;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
export const IMPORT_TIMEOUT_MS = 120_000;
export const EXPORT_TIMEOUT_MS = 120_000;
export const TEMPORARY_PASSWORDS_TIMEOUT_MS = 120_000;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE']);
let onUnauthorized: ((url: string) => void) | undefined;

export function setOnUnauthorized(handler?: (url: string) => void): void {
  onUnauthorized = handler;
}

function notifyUnauthorized(url: string, options: RequestOptions): void {
  if (!options.skipUnauthorizedRedirect) {
    onUnauthorized?.(url);
  }
}

function createTimeoutSignal(ms: number): { signal: AbortSignal; cleanup: () => void } {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return {
      signal: AbortSignal.timeout(ms),
      cleanup: () => {},
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
  }, ms);
  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timer),
  };
}

function resolveSignal(
  options: RequestOptions,
  defaultTimeoutMs: number
): { signal: AbortSignal; cleanup: () => void } {
  const timeoutMs = options.timeout ?? options.timeoutMs ?? defaultTimeoutMs;
  if (!options.signal) {
    return createTimeoutSignal(timeoutMs);
  }

  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function') {
    const timeoutObj = createTimeoutSignal(timeoutMs);
    const combinedSignal = AbortSignal.any([options.signal, timeoutObj.signal]);
    return {
      signal: combinedSignal,
      cleanup: timeoutObj.cleanup,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort(options.signal?.reason);
  };

  if (options.signal.aborted) {
    controller.abort(options.signal.reason);
  } else {
    options.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    },
  };
}

function isAbortOrTimeoutError(error: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return true;
  }
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    return true;
  }
  return false;
}

export async function downloadAuthenticatedFile(
  url: string,
  options: RequestOptions = {}
): Promise<DownloadedFile> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!headers.has('Accept')) {
    headers.set(
      'Accept',
      'application/octet-stream, text/csv, application/json, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
  }

  if (!SAFE_METHODS.has(method)) {
    const csrfToken = getCsrfToken();
    if (csrfToken && !headers.has('X-CSRFToken')) {
      headers.set('X-CSRFToken', csrfToken);
    }
  }

  let body: BodyInit | undefined = undefined;
  if (options.body !== undefined) {
    if (
      typeof options.body === 'string' ||
      options.body instanceof FormData ||
      options.body instanceof Blob ||
      options.body instanceof URLSearchParams
    ) {
      body = options.body as BodyInit;
    } else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.body);
    }
  }

  const defaultTimeout = (url.includes('/export/') || url.includes('export'))
    ? EXPORT_TIMEOUT_MS
    : DEFAULT_TIMEOUT_MS;
  const { signal, cleanup } = resolveSignal(options, defaultTimeout);
  const {
    body: _body,
    timeout: _timeout,
    timeoutMs: _timeoutMs,
    skipUnauthorizedRedirect: _skipUnauthorizedRedirect,
    headers: _headers,
    method: _method,
    credentials: _credentials,
    ...fetchOptions
  } = options;
  void [
    _body,
    _timeout,
    _timeoutMs,
    _skipUnauthorizedRedirect,
    _headers,
    _method,
    _credentials,
  ];
  try {
    const response = await fetch(url, {
      ...fetchOptions,
      method,
      headers,
      body,
      credentials: options.credentials || 'same-origin',
      signal,
    });
    if (!response.ok) {
      let payload: ApiErrorPayload;
      try {
        payload = await response.json();
      } catch {
        payload = {
          code: response.status === 401 ? 'UNAUTHORIZED' : response.status === 403 ? 'FORBIDDEN' : 'HTTP_ERROR',
          message: response.statusText || `Request failed with status ${response.status}`,
        };
      }
      if (response.status === 401) notifyUnauthorized(url, options);
      throw new ApiError(response.status, payload);
    }

    const disposition = response.headers.get('Content-Disposition') || '';
    const filenameMatch = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
    const filename = filenameMatch?.[1]?.replace(/["']/g, '').trim() || 'download';
    return { blob: await response.blob(), filename, headers: response.headers };
  } catch (error) {
    if (isAbortOrTimeoutError(error, signal)) {
      throw new ApiError(0, {
        code: 'TIMEOUT',
        message: 'The download timed out. Please check your connection.',
      });
    }
    throw error;
  } finally {
    cleanup();
  }
}

export function saveDownloadedFile(file: DownloadedFile): void {
  const objectUrl = URL.createObjectURL(file.blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = file.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

export async function apiClient<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});

  // Standard JSON accept
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Attach CSRF header for state-modifying requests
  if (!SAFE_METHODS.has(method)) {
    const csrfToken = getCsrfToken();
    if (csrfToken && !headers.has('X-CSRFToken')) {
      headers.set('X-CSRFToken', csrfToken);
    }
  }

  let body: BodyInit | undefined = undefined;
  if (options.body !== undefined) {
    if (
      typeof options.body === 'string' ||
      options.body instanceof FormData ||
      options.body instanceof Blob ||
      options.body instanceof URLSearchParams
    ) {
      body = options.body as BodyInit;
    } else {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.body);
    }
  }

  const { signal, cleanup } = resolveSignal(options, DEFAULT_TIMEOUT_MS);
  const {
    body: _body,
    timeout: _timeout,
    timeoutMs: _timeoutMs,
    skipUnauthorizedRedirect: _skipUnauthorizedRedirect,
    headers: _headers,
    method: _method,
    credentials: _credentials,
    ...fetchOptions
  } = options;
  void [
    _body,
    _timeout,
    _timeoutMs,
    _skipUnauthorizedRedirect,
    _headers,
    _method,
    _credentials,
  ];

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      method,
      headers,
      body,
      credentials: options.credentials || 'same-origin',
      signal,
    });

    if (!response.ok) {
      let payload: ApiErrorPayload;
      try {
        payload = await response.json();
      } catch {
        payload = {
          code: response.status === 401 ? 'UNAUTHORIZED' : response.status === 403 ? 'FORBIDDEN' : 'HTTP_ERROR',
          message: response.statusText || `Request failed with status ${response.status}`,
        };
      }
      if (response.status === 401) notifyUnauthorized(url, options);
      throw new ApiError(response.status, payload);
    }

    // Empty 204 or 205
    if (response.status === 204 || response.status === 205) {
      return {} as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    if (isAbortOrTimeoutError(error, signal)) {
      throw new ApiError(0, {
        code: 'TIMEOUT',
        message: 'The request timed out. Please check your connection.',
      });
    }
    throw error;
  } finally {
    cleanup();
  }
}
