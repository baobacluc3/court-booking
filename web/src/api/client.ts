export type Method = 'GET' | 'POST';

export interface RequestOptions {
  query?: Record<string, string | number | undefined>;
  body?: object;
  /** Lets the browser finish the request even when the page is left. */
  keepalive?: boolean;
}

/** Every failed call throws this. `code` comes from the API, for example SLOT_TAKEN. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** No answer, or a server in trouble: nobody knows if the request did its work. */
export const mayHaveWorked = (error: Error | null) =>
  error instanceof ApiError && (error.status === 0 || error.status >= 500);

/** One request to /api/v1. Returns the JSON body, or throws an ApiError. */
export async function send<T>(
  method: Method,
  path: string,
  { query = {}, body, keepalive }: RequestOptions = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}${toQueryString(query)}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      keepalive,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server');
  }

  if (response.status === 204) {
    return undefined as T;
  }
  // A proxy in front of the API may answer with HTML or with nothing.
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { code, message } = (data ?? {}) as {
      code?: string;
      message?: string;
    };
    throw new ApiError(
      response.status,
      code ?? 'UNKNOWN_ERROR',
      message ?? response.statusText,
    );
  }
  return data as T;
}

/** Leaves out undefined values: the API reads `maxPrice=` as 0, not as "no limit". */
function toQueryString(
  query: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) {
      params.set(name, String(value));
    }
  }
  return params.size > 0 ? `?${params}` : '';
}
