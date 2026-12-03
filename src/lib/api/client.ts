import type { Envelope, ErrorData, ErrorDetail } from "@/types/api";

const RAW_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "").replace(/\/$/, "");
// Accept either the API origin or the full `/api/v1` base in the env var.
const API_BASE = RAW_BASE.endsWith("/api/v1") ? RAW_BASE : `${RAW_BASE}/api/v1`;

const RAW_AUTH_BASE = ((import.meta.env.VITE_AUTH_BASE_URL as string | undefined) ?? "").replace(
  /\/$/,
  "",
);
/**
 * Auth calls belong on the app's own origin (`/api/v1`, proxied to the API) so the
 * refresh cookie is set first-party. Browsers discard `Set-Cookie` from a response on
 * another site, which silently breaks every session that outlives the in-memory token.
 * Other calls keep using `API_BASE` so large uploads go straight to the API.
 */
const AUTH_BASE = !RAW_AUTH_BASE
  ? "/api/v1"
  : RAW_AUTH_BASE.endsWith("/api/v1")
    ? RAW_AUTH_BASE
    : `${RAW_AUTH_BASE}/api/v1`;

function isAuthPath(path: string): boolean {
  return path.startsWith("/auth/");
}

/**
 * Result of a silent refresh: a new access token, an explicitly rejected
 * session, or a failure that says nothing about the session (offline, 5xx).
 */
interface RefreshOutcome {
  token: string | null;
  rejected: boolean;
}

/** Access token lives in memory only (guide §12): never localStorage. */
let accessToken: string | null = null;
let refreshInFlight: Promise<RefreshOutcome> | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: ErrorDetail[];
  readonly requestId?: string;
  readonly data?: ErrorData;

  constructor(
    status: number,
    message: string,
    code = "request_failed",
    fields: ErrorDetail[] = [],
    data?: ErrorData,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.requestId = data?.request_id;
    this.data = data;
  }

  get isConflict(): boolean {
    return this.status === 412;
  }
  get isForbidden(): boolean {
    return this.status === 403;
  }
  get isNotFound(): boolean {
    return this.status === 404;
  }
  get isNetwork(): boolean {
    return this.status === 0;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Skip the silent-refresh retry (used by auth endpoints themselves). */
  skipRefresh?: boolean;
  /**
   * Use this bearer token instead of the session token, and never refresh it.
   * Used by the platform console, which lives in a separate token realm.
   */
  token?: string | null;
}

export interface ApiResult<T> {
  data: T;
  message: string;
  status: number;
  etag: string | null;
}

export function apiUrl(path: string, query?: RequestOptions["query"]): string {
  return buildUrl(path, query);
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const url = `${isAuthPath(path) ? AUTH_BASE : API_BASE}${path}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const search = params.toString();
  return search ? `${url}?${search}` : url;
}

async function attemptRefresh(): Promise<RefreshOutcome> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async (): Promise<RefreshOutcome> => {
    let response: Response;
    try {
      response = await fetch(`${AUTH_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // Offline or a dropped connection is not a dead session.
      return { token: null, rejected: false };
    }
    // Only the auth service saying no means the session is over.
    if (response.status === 401 || response.status === 403) {
      return { token: null, rejected: true };
    }
    if (!response.ok) return { token: null, rejected: false };
    try {
      const payload = (await response.json()) as Envelope<{ access_token: string }>;
      const token = payload?.data?.access_token ?? null;
      if (!token) return { token: null, rejected: false };
      accessToken = token;
      return { token, rejected: false };
    } catch {
      return { token: null, rejected: false };
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

function isEnvelope(value: unknown): value is Envelope<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "data" in value &&
    "status_code" in value
  );
}

async function parseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text().catch(() => "");
  return text ? { message: text } : null;
}

/** Send an authenticated request: bearer header, one silent refresh on `401`. */
async function authorizedFetch(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", query, body, formData, headers = {}, signal } = options;
  const requestHeaders: Record<string, string> = { Accept: "application/json", ...headers };
  const bearer = options.token === undefined ? accessToken : options.token;
  if (bearer) requestHeaders.Authorization = `Bearer ${bearer}`;
  if (body !== undefined && !formData) requestHeaders["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      credentials: "include",
      headers: requestHeaders,
      body: formData ?? (body === undefined ? undefined : JSON.stringify(body)),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "We could not reach the server. Check your connection and try again.",
      "network_error",
    );
  }

  // An explicit token belongs to another realm (the platform console), so a 401
  // there must never refresh or clear the hospital session.
  const usesSession = options.token === undefined;
  if (response.status === 401 && usesSession) {
    const isLoginOrRefresh =
      path.startsWith("/auth/login") || path.startsWith("/auth/refresh");
    if (!options.skipRefresh) {
      const outcome = await attemptRefresh();
      if (outcome.token) return authorizedFetch(path, { ...options, skipRefresh: true });
      // Keep the session when the renewal never reached the server; signing the
      // user out here would lose their work on a flaky connection.
      if (!outcome.rejected && !isLoginOrRefresh) {
        throw new ApiError(
          0,
          "We could not renew your session. Check your connection and try again.",
          "network_error",
        );
      }
    }
    // A failed login is a normal form error, not an expired session.
    if (!isLoginOrRefresh) {
      onUnauthorized?.();
    }
  }

  return response;
}

function errorFromResponse(response: Response, payload: unknown): ApiError {
  const envelope = isEnvelope(payload) ? payload : null;
  const data = (envelope?.data ?? {}) as ErrorData;
  const messageFromText =
    !envelope && payload && typeof payload === "object" && "message" in payload
      ? String((payload as { message?: unknown }).message ?? "")
      : "";
  return new ApiError(
    response.status,
    envelope?.message || messageFromText || fallbackMessage(response.status),
    typeof data.code === "string" ? data.code : "request_failed",
    Array.isArray(data.errors) ? (data.errors as ErrorDetail[]) : [],
    data,
  );
}

async function send<T>(path: string, options: RequestOptions): Promise<ApiResult<T>> {
  const response = await authorizedFetch(path, options);
  const payload = await parseBody(response);

  if (!response.ok || (isEnvelope(payload) && payload.status === "error")) {
    throw errorFromResponse(response, payload);
  }

  const data = isEnvelope(payload) ? (payload.data as T) : (payload as T);
  return {
    data,
    message: isEnvelope(payload) ? payload.message : "",
    status: response.status,
    etag: response.headers.get("ETag"),
  };
}

/**
 * Fetch a binary resource (an image) with the session bearer token and return an
 * object URL. A browser cannot attach `Authorization` to an `<img>` request, so an
 * authenticated image has to be fetched and swapped in rather than pointed at.
 */
export async function fetchObjectUrl(
  path: string,
  query?: RequestOptions["query"],
): Promise<string> {
  const response = await authorizedFetch(path, { query, headers: { Accept: "image/*" } });
  if (!response.ok) throw errorFromResponse(response, await parseBody(response));
  return URL.createObjectURL(await response.blob());
}

function fallbackMessage(status: number): string {
  if (status === 403) return "You do not have access to this action.";
  if (status === 404) return "We could not find that record.";
  if (status === 409) return "This record is no longer in a state that allows that change.";
  if (status === 412) return "This record was updated by someone else.";
  if (status === 413) return "That file is too large.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "The server ran into a problem. Please try again.";
  return "Something went wrong. Please try again.";
}

export const api = {
  request: send,

  get<T>(path: string, options: Omit<RequestOptions, "method" | "body" | "formData"> = {}) {
    return send<T>(path, { ...options, method: "GET" });
  },
  post<T>(path: string, body?: unknown, options: RequestOptions = {}) {
    return send<T>(path, { ...options, method: "POST", body: body ?? {} });
  },
  patch<T>(path: string, body: unknown, options: RequestOptions = {}) {
    return send<T>(path, { ...options, method: "PATCH", body });
  },
  upload<T>(path: string, formData: FormData, options: RequestOptions = {}) {
    return send<T>(path, { ...options, method: "POST", formData });
  },
};

/** `If-Match` accepts a quoted integer version, e.g. `"4"`. */
export function ifMatch(etag: string | null, fallbackVersion?: number): string | undefined {
  if (etag) return etag;
  if (typeof fallbackVersion === "number") return `"${fallbackVersion}"`;
  return undefined;
}

export function messageOf(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
