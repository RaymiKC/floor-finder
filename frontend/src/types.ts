export type ReservationStatus =
  | 'pending_payment'
  | 'reserved'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type PaymentStatus =
  | 'unpaid'
  | 'paid'
  | 'refund_pending'
  | 'refunded'
  | 'not_required'
  | 'failed';

export type PaymentProviderName = 'manual' | 'stripe';
export type CommissionState = 'earned' | 'pending' | 'void';
export type SortOption = 'price' | 'availability';
export type UserRole = 'customer' | 'retailer' | 'admin';
export type AdminCreatableRole = 'retailer' | 'admin';

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  location: LocationInfo | null;
  phone?: string | null;
  is_platform_admin?: boolean;
}

export interface AdminUserOut extends User {
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface RegisterPayload {
  email: string;
  full_name: string;
  password: string;
}

export interface ProfileUpdatePayload {
  full_name?: string;
  phone?: string | null;
}

export interface MessageResponse {
  detail: string;
}

export interface Meta {
  cities: string[];
  flooring_types: string[];
  waste_options: number[];
  box_coverage_sqft: number;
  deposit_rate: number;
  currency: string;
  location_count: number;
  store_count: number;
  stores?: StoreSummary[];
}

export interface SearchCriteria {
  city: string;
  flooring_type: string;
  area_sqft: number;
  waste_percent: number;
  required_boxes: number;
  sqft_with_waste: number;
  sqft_per_box: number;
}

export interface OfferSummary {
  id: number;
  name: string;
  flooring_type: string;
  image_url: string;
  deal_tag: string;
  price_per_sqft: number;
  sqft_per_box: number;
  store_name: string;
  city: string;
  address: string;
  location_id: number;
  on_hand_boxes: number;
  held_boxes: number;
  available_boxes: number;
  last_stock_checked_at: string;
  description?: string | null;
  sku?: string | null;
  is_active?: boolean;
}

export interface OfferQuote extends OfferSummary {
  required_boxes: number;
  sqft_with_waste: number;
  project_total: number;
  deposit_amount: number;
  balance_amount: number;
  lowest_total: boolean;
  can_reserve: boolean;
}

export interface SearchResponse {
  criteria: SearchCriteria;
  offers: OfferQuote[];
  result_count: number;
}

export interface StoreSummary {
  id: number;
  slug: string;
  store_name: string;
  city: string;
  address: string;
  phone: string;
  description: string | null;
  hours: string | null;
  lot_count: number;
}

export interface StoreDetail extends StoreSummary {
  lots: OfferSummary[];
}

export interface StoreOut {
  id: number;
  slug: string;
  store_name: string;
  city: string;
  address: string;
  phone: string;
  description: string | null;
  hours: string | null;
  is_active: boolean;
  updated_at: string | null;
  lot_count: number;
}

export interface StoreCreatePayload {
  store_name: string;
  city: string;
  address: string;
  phone: string;
  slug?: string | null;
  description?: string | null;
  hours?: string | null;
  is_active?: boolean;
}

export interface StoreUpdatePayload {
  store_name?: string;
  city?: string;
  address?: string;
  phone?: string;
  description?: string | null;
  hours?: string | null;
  is_active?: boolean;
}

export interface ReservationOffer {
  id: number;
  name: string;
  flooring_type: string;
  image_url: string;
  price_per_sqft: number;
  sqft_per_box: number;
  store_name: string;
  city: string;
  address: string;
  location_id: number;
}

export interface Reservation {
  reference: string;
  status: ReservationStatus;
  payment_status: PaymentStatus;
  payment_provider: PaymentProviderName;
  customer_name: string;
  offer: ReservationOffer;
  area_sqft: number;
  waste_percent: number;
  sqft_with_waste: number;
  quantity_boxes: number;
  project_total: number;
  deposit_amount: number;
  balance_amount: number;
  pickup_code: string | null;
  checkout_url: string | null;
  qr_payload: string | null;
  qr_code_svg: string | null;
  expires_at: string | null;
  paid_at: string | null;
  refunded_at: string | null;
  pickup_verified_at: string | null;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface PayReservationResponse {
  checkout_url: string;
  expires_at: string;
}

export interface LocationInfo {
  id: number;
  store_name: string;
  city: string;
  address: string;
  phone: string;
}

export interface RetailerInventory {
  location: LocationInfo;
  lots: OfferSummary[];
  reservations: Reservation[];
}

export interface CompleteSaleResponse {
  reservation: Reservation;
  lot: OfferSummary;
}

export interface LotPayload {
  name: string;
  flooring_type: string;
  price_per_sqft: number;
  sqft_per_box: number;
  on_hand_boxes: number;
  image_url: string;
  deal_tag: string;
  description?: string | null;
  sku?: string | null;
  is_active?: boolean;
}

export interface LotImportRowError {
  row: number;
  message: string;
}

export interface LotImportResult {
  created: number;
  updated: number;
  skipped: number;
  errors: LotImportRowError[];
}

export interface AdminMetrics {
  total_reservations: number;
  active_reservations: number;
  completed_count: number;
  cancelled_count: number;
  completed_sales_total: number;
  commission_earned: number;
  pending_commission: number;
}

export interface AdminReferral {
  reference: string;
  status: ReservationStatus;
  payment_status: PaymentStatus;
  commission_state: CommissionState;
  customer_name: string;
  customer_email: string | null;
  offer_id: number;
  offer_name: string;
  store_name: string;
  city: string;
  location_id: number;
  quantity_boxes: number;
  project_total: number;
  deposit_amount: number;
  balance_amount: number;
  commission_amount: number;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
}

export interface AdminOverview {
  metrics: AdminMetrics;
  referrals: AdminReferral[];
  commission_rate: number;
  currency: string;
}

export interface AdminUserCreatePayload {
  email: string;
  full_name: string;
  phone?: string | null;
  password: string;
  role: AdminCreatableRole;
  location_id?: number | null;
  is_platform_admin?: boolean;
}

export interface AdminUserUpdatePayload {
  full_name?: string;
  phone?: string | null;
  role?: UserRole;
  location_id?: number | null;
  is_active?: boolean;
  password?: string;
  is_platform_admin?: boolean;
}

export type SecretSettingKey =
  | 'stripe_secret_key'
  | 'stripe_webhook_secret'
  | 'smtp_password';

export interface SecretSettingState {
  configured: boolean;
  overridden: boolean;
}

export interface PlatformSettingsValues {
  payments_provider: PaymentProviderName;
  frontend_url: string;
  reservation_hold_minutes: number;
  smtp_host: string;
  smtp_port: number;
  smtp_username: string;
  smtp_from: string;
  smtp_starttls: boolean;
  login_max_attempts: number;
  login_ip_max_attempts: number;
  login_window_seconds: number;
  register_max_attempts: number;
  register_window_seconds: number;
  password_reset_max_attempts: number;
  password_reset_window_seconds: number;
  log_level: string;
}

export interface PlatformSecrets {
  stripe_secret_key: SecretSettingState;
  stripe_webhook_secret: SecretSettingState;
  smtp_password: SecretSettingState;
}

export interface PlatformSettingAudit {
  id: number;
  key: string;
  action: string;
  changed_by_email: string | null;
  changed_at: string;
}

export interface PlatformSettings {
  values: PlatformSettingsValues;
  secrets: PlatformSecrets;
  overridden_keys: string[];
  ignored_keys: string[];
  history: PlatformSettingAudit[];
}

export type PlatformSettingsUpdatePayload = Partial<PlatformSettingsValues> & {
  stripe_secret_key?: string;
  stripe_webhook_secret?: string;
  smtp_password?: string;
  clear_secrets?: SecretSettingKey[];
};

export interface AdminReservationFilters {
  status?: string;
  payment_status?: string;
  location_id?: number | string;
}