import type { ApiErrorEnvelope, ApiResponse, AuthTokensDto } from './contracts';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly isNetworkError: boolean;

  constructor(
    message: string,
    options: { status: number; code: string; requestId?: string; isNetworkError?: boolean }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.requestId = options.requestId;
    this.isNetworkError = Boolean(options.isNetworkError);
  }
}

export interface TokenStorage {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  setTokens(accessToken: string, refreshToken: string): void;
  clear(): void;
}

export function createBrowserTokenStorage(
  storageKeyPrefix: string,
  kind: 'localStorage' | 'sessionStorage' = 'sessionStorage'
): TokenStorage {
  const store = kind === 'sessionStorage' ? window.sessionStorage : window.localStorage;
  return {
    getAccessToken: () => store.getItem(`${storageKeyPrefix}:access_token`),
    getRefreshToken: () => store.getItem(`${storageKeyPrefix}:refresh_token`),
    setTokens: (accessToken, refreshToken) => {
      store.setItem(`${storageKeyPrefix}:access_token`, accessToken);
      store.setItem(`${storageKeyPrefix}:refresh_token`, refreshToken);
    },
    clear: () => {
      store.removeItem(`${storageKeyPrefix}:access_token`);
      store.removeItem(`${storageKeyPrefix}:refresh_token`);
    },
  };
}

export class KalasApiClient {
  private baseUrl: string;
  private readonly panelId: string;
  private readonly tokenStorage: TokenStorage;
  private refreshPromise: Promise<boolean> | null = null;
  private onUnauthorized?: () => void;

  constructor(options: {
    baseUrl?: string;
    panelId?: string;
    tokenStorage: TokenStorage;
    onUnauthorized?: () => void;
  }) {
    this.baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
    this.panelId = options.panelId ?? 'web';
    this.tokenStorage = options.tokenStorage;
    this.onUnauthorized = options.onUnauthorized;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/$/, '');
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  public async request<T>(
    path: string,
    init: RequestInit & { idempotencyKey?: string; skipAuthRefresh?: boolean } = {}
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = new Headers(init.headers ?? {});
    headers.set('X-Panel-Id', this.panelId);
    if (!headers.has('Content-Type') && init.body !== undefined) {
      headers.set('Content-Type', 'application/json');
    }
    if (init.idempotencyKey) {
      headers.set('Idempotency-Key', init.idempotencyKey);
    }
    const token = this.tokenStorage.getAccessToken();
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch (err) {
      throw new ApiClientError(
        err instanceof Error ? err.message : 'Network unavailable',
        { status: 0, code: 'NETWORK_UNAVAILABLE', isNetworkError: true }
      );
    }

    if (response.status === 401 && !init.skipAuthRefresh && this.tokenStorage.getRefreshToken()) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        return this.request<T>(path, { ...init, skipAuthRefresh: true });
      }
      this.tokenStorage.clear();
      this.onUnauthorized?.();
    }

    if (!response.ok) {
      let envelope: ApiErrorEnvelope | null = null;
      try {
        envelope = (await response.json()) as ApiErrorEnvelope;
      } catch {
        // non-json error body
      }
      throw new ApiClientError(
        envelope?.error?.message ?? `Request failed with HTTP ${response.status}`,
        {
          status: response.status,
          code: envelope?.error?.code ?? `HTTP_${response.status}`,
          requestId: envelope?.error?.requestId,
        }
      );
    }

    return (await response.json()) as ApiResponse<T>;
  }

  public async get<T>(path: string): Promise<T> {
    const res = await this.request<T>(path, { method: 'GET' });
    return res.data;
  }

  public async getEnvelope<T>(path: string): Promise<ApiResponse<T>> {
    return this.request<T>(path, { method: 'GET' });
  }

  public async post<T>(path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await this.request<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      idempotencyKey,
    });
    return res.data;
  }

  public async patch<T>(path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await this.request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      idempotencyKey,
    });
    return res.data;
  }

  public async put<T>(path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await this.request<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      idempotencyKey,
    });
    return res.data;
  }

  public async delete<T>(path: string, idempotencyKey?: string): Promise<T> {
    const res = await this.request<T>(path, {
      method: 'DELETE',
      idempotencyKey,
    });
    return res.data;
  }

  /** Multipart upload — do not set Content-Type so the browser adds the boundary. */
  public async uploadFormData<T>(path: string, formData: FormData): Promise<T> {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = new Headers();
    headers.set('X-Panel-Id', this.panelId);
    const token = this.tokenStorage.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    let response: Response;
    try {
      response = await fetch(url, { method: 'POST', headers, body: formData });
    } catch (err) {
      throw new ApiClientError(
        err instanceof Error ? err.message : 'Network unavailable',
        { status: 0, code: 'NETWORK_UNAVAILABLE', isNetworkError: true }
      );
    }

    if (response.status === 401 && this.tokenStorage.getRefreshToken()) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        const retryHeaders = new Headers();
        retryHeaders.set('X-Panel-Id', this.panelId);
        const nextToken = this.tokenStorage.getAccessToken();
        if (nextToken) retryHeaders.set('Authorization', `Bearer ${nextToken}`);
        response = await fetch(url, { method: 'POST', headers: retryHeaders, body: formData });
      } else {
        this.tokenStorage.clear();
        this.onUnauthorized?.();
      }
    }

    if (!response.ok) {
      let envelope: ApiErrorEnvelope | null = null;
      try {
        envelope = (await response.json()) as ApiErrorEnvelope;
      } catch {
        // non-json error body
      }
      throw new ApiClientError(
        envelope?.error?.message ?? `Request failed with HTTP ${response.status}`,
        {
          status: response.status,
          code: envelope?.error?.code ?? `HTTP_${response.status}`,
          requestId: envelope?.error?.requestId,
        }
      );
    }

    const json = (await response.json()) as ApiResponse<T>;
    return json.data;
  }

  private async tryRefreshToken(): Promise<boolean> {
    if (this.refreshPromise) return this.refreshPromise;
    this.refreshPromise = (async () => {
      const refreshToken = this.tokenStorage.getRefreshToken();
      if (!refreshToken) return false;
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Panel-Id': this.panelId },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        const json = (await res.json()) as ApiResponse<AuthTokensDto>;
        this.tokenStorage.setTokens(json.data.accessToken, json.data.refreshToken);
        return true;
      } catch {
        return false;
      } finally {
        this.refreshPromise = null;
      }
    })();
    return this.refreshPromise;
  }
}
