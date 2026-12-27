import type {
  AdminOverview,
  AdminReferral,
  AdminReservationFilters,
  AdminUserCreatePayload,
  AdminUserOut,
  AdminUserUpdatePayload,
  AuthResponse,
  CompleteSaleResponse,
  LocationInfo,
  LotImportResult,
  LotPayload,
  MessageResponse,
  Meta,
  OfferQuote,
  OfferSummary,
  PayReservationResponse,
  PlatformSettings,
  PlatformSettingsUpdatePayload,
  ProfileUpdatePayload,
  RegisterPayload,
  Reservation,
  RetailerInventory,
  SearchResponse,
  SortOption,
  StoreCreatePayload,
  StoreDetail,
  StoreOut,
  StoreSummary,
  StoreUpdatePayload,
  User,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api';
export const AUTH_UNAUTHORIZED_EVENT = 'floorfinder:unauthorized';
export const AUTH_REFRESHED_EVENT = 'floorfinder:refreshed';

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}

function extractError(payload: unknown): { detail: string; code?: string } {
  if (payload && typeof payload === 'object') {
    const body = payload as { detail?: unknown; code?: string };
    if (typeof body.detail === 'string') {
      return { detail: body.detail, code: body.code };
    }
    if (Array.isArray(body.detail)) {
      const messages = body.detail
        .map((item) => {
          if (item && typeof item === 'object' && 'msg' in item) {
            return String((item as { msg: unknown }).msg);
          }
          return 'Invalid input';
        })
        .filter(Boolean);
      return {
        detail: messages.length ? messages.join('. ') : 'Please check your inputs.',
        code: body.code,
      };
    }
  }
  return { detail: '', code: undefined };
}

function fallbackMessage(status: number): string {
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do that.';
  if (status === 404) return 'We could not find that. It may have been removed.';
  if (status === 409) return 'That action conflicts with the current state. Please refresh and try again.';
  if (status === 429) return 'Too many requests. Please wait a minute and try again.';
  if (status >= 500) return 'The server had a problem. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}

interface RequestOptions {
  skipAuthHandling?: boolean;
  retryOn401?: boolean;
}

let refreshPromise: Promise<AuthResponse | null> | null = null;

async function performRefresh(): Promise<AuthResponse | null> {
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!response.ok) {
      setAccessToken(null);
      return null;
    }
    const data = (await response.json()) as AuthResponse;
    setAccessToken(data.access_token);
    window.dispatchEvent(
      new CustomEvent(AUTH_REFRESHED_EVENT, { detail: { user: data.user } }),
    );
    return data;
  } catch {
    return null;
  }
}

export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function buildHeaders(init: RequestInit | undefined, token: string | null): Record<string, string> {
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(init?.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options: RequestOptions = {},
): Promise<T> {
  const headers = buildHeaders(init, accessToken);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'We could not connect to FloorFinder. Check your connection and try again.',
      0,
    );
  }

  if (response.status === 401 && !options.skipAuthHandling && options.retryOn401 !== false) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return request<T>(path, init, { ...options, retryOn401: false });
    }
    setAccessToken(null);
    window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // The response was not JSON; fall back to a generic message below.
    }
    const { detail, code } = extractError(payload);
    throw new ApiError(detail || fallbackMessage(response.status), response.status, code);
  }

  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    return undefined as T;
  }
}

async function requestBlob(
  path: string,
  options: RequestOptions = {},
): Promise<{ blob: Blob; filename: string | null }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: 'GET',
      headers: buildHeaders(undefined, accessToken),
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'We could not connect to FloorFinder. Check your connection and try again.',
      0,
    );
  }

  if (response.status === 401 && !options.skipAuthHandling && options.retryOn401 !== false) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return requestBlob(path, { ...options, retryOn401: false });
    }
    setAccessToken(null);
    window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError('Your session has expired. Please sign in again.', 401);
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Not JSON; use the status fallback.
    }
    const { detail, code } = extractError(payload);
    throw new ApiError(detail || fallbackMessage(response.status), response.status, code);
  }

  const disposition = response.headers.get('Content-Disposition');
  let filename: string | null = null;
  if (disposition) {
    const match = /filename\*?=(?:UTF-8'')?["']?([^"';]+)/i.exec(disposition);
    if (match?.[1]) {
      try {
        filename = decodeURIComponent(match[1].trim());
      } catch {
        filename = match[1].trim();
      }
    }
  }

  return { blob: await response.blob(), filename };
}

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

function normalizeList<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    for (const key of keys) {
      const value = (data as Record<string, unknown>)[key];
      if (Array.isArray(value)) return value as T[];
    }
  }
  return [];
}

export interface SearchRequest {
  city: string;
  flooring_type: string;
  area_sqft: number;
  waste_percent: number;
  sort?: SortOption;
}

export interface ReservationRequest {
  offer_id: number;
  area_sqft: number;
  waste_percent: number;
}

function reservationFilters(
  filters: AdminReservationFilters,
): Record<string, string | number | undefined> {
  return {
    status: filters.status || undefined,
    payment_status: filters.payment_status || undefined,
    location_id: filters.location_id || undefined,
  };
}

export const api = {
  login: (email: string, password: string) =>
    request<AuthResponse>(
      '/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ username: email, password }).toString(),
      },
      { skipAuthHandling: true },
    ),

  register: (payload: RegisterPayload) =>
    request<AuthResponse>(
      '/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
      { skipAuthHandling: true },
    ),

  refresh: () => refreshSession(),

  logout: () =>
    request<void>('/auth/logout', { method: 'POST' }, { skipAuthHandling: true }),

  forgotPassword: (email: string) =>
    request<MessageResponse>(
      '/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) },
      { skipAuthHandling: true },
    ),

  resetPassword: (token: string, newPassword: string) =>
    request<MessageResponse>(
      '/auth/reset-password',
      { method: 'POST', body: JSON.stringify({ token, new_password: newPassword }) },
      { skipAuthHandling: true },
    ),

  getMe: () => request<User>('/auth/me'),

  updateMe: (payload: ProfileUpdatePayload) =>
    request<User>('/auth/me', { method: 'PATCH', body: JSON.stringify(payload) }),

  getMeta: () => request<Meta>('/meta'),

  searchOffers: (params: SearchRequest) =>
    request<SearchResponse>(
      `/offers/search${queryString({
        city: params.city,
        flooring_type: params.flooring_type,
        area_sqft: params.area_sqft,
        waste_percent: params.waste_percent,
        sort: params.sort,
      })}`,
    ),

  getOffer: (offerId: number, areaSqft: number, wastePercent: number) =>
    request<OfferQuote>(
      `/offers/${offerId}${queryString({
        area_sqft: areaSqft,
        waste_percent: wastePercent,
      })}`,
    ),

  getStores: () =>
    request<StoreSummary[] | { stores?: StoreSummary[] }>('/stores').then((data) =>
      normalizeList<StoreSummary>(data, ['stores', 'locations', 'items']),
    ),

  getStore: (slug: string) => request<StoreDetail>(`/stores/${encodeURIComponent(slug)}`),

  createReservation: (payload: ReservationRequest) =>
    request<Reservation>('/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listMyReservations: () =>
    request<Reservation[] | { reservations?: Reservation[] }>('/reservations').then((data) =>
      normalizeList<Reservation>(data, ['reservations', 'items', 'results']),
    ),

  getReservation: (reference: string) =>
    request<Reservation>(`/reservations/${encodeURIComponent(reference)}`),

  payReservation: (reference: string) =>
    request<PayReservationResponse>(
      `/reservations/${encodeURIComponent(reference)}/pay`,
      { method: 'POST' },
    ),

  cancelReservation: (reference: string) =>
    request<Reservation>(`/reservations/${encodeURIComponent(reference)}/cancel`, {
      method: 'POST',
    }),

  getLocations: () => request<LocationInfo[]>('/retailer/locations'),

  getInventory: (locationId: number) =>
    request<RetailerInventory>(`/retailer/locations/${locationId}/inventory`),

  createLot: (locationId: number, payload: LotPayload) =>
    request<OfferSummary>(`/retailer/locations/${locationId}/lots`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateLot: (lotId: number, payload: Partial<LotPayload>) =>
    request<OfferSummary>(`/retailer/lots/${lotId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deactivateLot: (lotId: number) =>
    request<OfferSummary | undefined>(`/retailer/lots/${lotId}`, { method: 'DELETE' }),

  importLots: (locationId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<LotImportResult>(`/retailer/locations/${locationId}/lots/import`, {
      method: 'POST',
      body: form,
    });
  },

  updateStock: (lotId: number, onHandBoxes: number) =>
    request<OfferSummary>(`/retailer/lots/${lotId}/stock`, {
      method: 'PUT',
      body: JSON.stringify({ on_hand_boxes: onHandBoxes }),
    }),

  markSoldOut: (lotId: number) =>
    request<OfferSummary>(`/retailer/lots/${lotId}/sold-out`, { method: 'POST' }),

  confirmPickup: (pickupCode: string) =>
    request<CompleteSaleResponse>('/retailer/pickups/confirm', {
      method: 'POST',
      body: JSON.stringify({ pickup_code: pickupCode }),
    }),

  getAdminOverview: () => request<AdminOverview>('/admin/overview'),

  getPlatformSettings: () => request<PlatformSettings>('/admin/platform-settings'),

  updatePlatformSettings: (payload: PlatformSettingsUpdatePayload) =>
    request<PlatformSettings>('/admin/platform-settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminStores: () =>
    request<StoreOut[] | { stores?: StoreOut[] }>('/admin/stores').then((data) =>
      normalizeList<StoreOut>(data, ['stores', 'items']),
    ),

  createAdminStore: (payload: StoreCreatePayload) =>
    request<StoreOut>('/admin/stores', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminStore: (storeId: number, payload: StoreUpdatePayload) =>
    request<StoreOut>(`/admin/stores/${storeId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminUsers: () =>
    request<AdminUserOut[] | { users?: AdminUserOut[] }>('/admin/users').then((data) =>
      normalizeList<AdminUserOut>(data, ['users', 'items']),
    ),

  createAdminUser: (payload: AdminUserCreatePayload) =>
    request<AdminUserOut>('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateAdminUser: (userId: number, payload: AdminUserUpdatePayload) =>
    request<AdminUserOut>(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  listAdminReservations: (filters: AdminReservationFilters = {}) =>
    request<AdminReferral[] | { referrals?: AdminReferral[]; reservations?: AdminReferral[] }>(
      `/admin/reservations${queryString(reservationFilters(filters))}`,
    ).then((data) => normalizeList<AdminReferral>(data, ['referrals', 'reservations', 'items', 'results'])),

  exportAdminReservations: (filters: AdminReservationFilters = {}) =>
    requestBlob(`/admin/reservations/export${queryString(reservationFilters(filters))}`),

  refundReservation: (reference: string) =>
    request<Reservation>(`/admin/reservations/${encodeURIComponent(reference)}/refund`, {
      method: 'POST',
    }),

  resetDemo: () => request<{ ok: boolean }>('/demo/reset', { method: 'POST' }),
};