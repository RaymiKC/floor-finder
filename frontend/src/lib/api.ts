import type {
  AdminOverview,
  AuthResponse,
  CompleteSaleResponse,
  LocationInfo,
  Meta,
  OfferQuote,
  OfferSummary,
  RegisterPayload,
  Reservation,
  RetailerInventory,
  SearchResponse,
  SortOption,
  User,
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';
export const AUTH_UNAUTHORIZED_EVENT = 'floorfinder:unauthorized';

let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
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
  return { detail: 'Something went wrong. Please try again.' };
}

interface RequestOptions {
  skipAuthHandling?: boolean;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (accessToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      'Could not reach the FloorFinder API. Make sure the backend is running and try again.',
      0,
    );
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // The response was not JSON; fall back to a generic message below.
    }
    if (response.status === 401 && accessToken && !options.skipAuthHandling) {
      window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    }
    const { detail, code } = extractError(payload);
    throw new ApiError(detail, response.status, code);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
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

  getMe: () => request<User>('/auth/me', undefined, { skipAuthHandling: true }),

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

  createReservation: (payload: ReservationRequest) =>
    request<Reservation>('/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReservation: (reference: string) =>
    request<Reservation>(`/reservations/${encodeURIComponent(reference)}`),

  cancelReservation: (reference: string) =>
    request<Reservation>(`/reservations/${encodeURIComponent(reference)}/cancel`, {
      method: 'POST',
    }),

  getLocations: () => request<LocationInfo[]>('/retailer/locations'),

  getInventory: (locationId: number) =>
    request<RetailerInventory>(`/retailer/locations/${locationId}/inventory`),

  updateStock: (lotId: number, onHandBoxes: number) =>
    request<OfferSummary>(`/retailer/lots/${lotId}/stock`, {
      method: 'PUT',
      body: JSON.stringify({ on_hand_boxes: onHandBoxes }),
    }),

  markSoldOut: (lotId: number) =>
    request<OfferSummary>(`/retailer/lots/${lotId}/sold-out`, { method: 'POST' }),

  confirmSale: (reference: string) =>
    request<CompleteSaleResponse>(
      `/retailer/reservations/${encodeURIComponent(reference)}/confirm`,
      { method: 'POST' },
    ),

  getAdminOverview: () => request<AdminOverview>('/admin/overview'),

  resetDemo: () => request<{ ok: boolean }>('/demo/reset', { method: 'POST' }),
};
