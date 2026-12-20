export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

// Session token is kept strictly in memory (never localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setMemoryAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getMemoryAuthToken(): string | null {
  return memoryToken;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

function isRetryableRequest(method: string, path: string): boolean {
  return method === 'GET' || path === '/auth/demo-session';
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
  }
): Promise<T> {
  const method = options?.method || 'GET';
  const maxAttempts = isRetryableRequest(method, path) ? 3 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    };

    if (memoryToken) {
      headers['Authorization'] = `Bearer ${memoryToken}`;
    }

    let response: Response;
    try {
      response = await fetch(`/api/v1${path}`, {
        method,
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
    } catch (err) {
      if (attempt < maxAttempts) {
        await waitMs(400 * attempt);
        continue;
      }
      throw err instanceof Error
        ? err
        : new ApiClientError(0, 'NETWORK_ERROR', 'Unable to reach KIU portal server.');
    }

    if (TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts) {
      await waitMs(400 * attempt);
      continue;
    }

    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      const errObj = (
        json as { error?: { code?: string; message?: string; details?: Record<string, unknown> }; requestId?: string }
      )?.error;
      const fallbackMessage = TRANSIENT_STATUSES.has(response.status)
        ? `KIU portal service is temporarily restarting (${response.status}). Please retry in a moment.`
        : `Request failed (${response.status})`;
      throw new ApiClientError(
        response.status,
        errObj?.code || 'HTTP_ERROR',
        errObj?.message || fallbackMessage,
        (json as { requestId?: string })?.requestId,
        errObj?.details
      );
    }
    return json as T;
  }

  throw new ApiClientError(502, 'BAD_GATEWAY', 'KIU portal service is temporarily unavailable (502).');
}
