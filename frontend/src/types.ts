export type ReservationStatus = 'reserved' | 'completed' | 'cancelled';
export type CommissionState = 'earned' | 'pending' | 'void';
export type SortOption = 'price' | 'availability';
export type UserRole = 'customer' | 'retailer' | 'admin';

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  location: LocationInfo | null;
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

export interface Meta {
  cities: string[];
  flooring_types: string[];
  waste_options: number[];
  box_coverage_sqft: number;
  deposit_rate: number;
  currency: string;
  location_count: number;
  store_count: number;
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
  customer_name: string;
  offer: ReservationOffer;
  area_sqft: number;
  waste_percent: number;
  sqft_with_waste: number;
  quantity_boxes: number;
  project_total: number;
  deposit_amount: number;
  balance_amount: number;
  qr_payload: string;
  qr_code_svg: string;
  created_at: string;
  completed_at: string | null;
  cancelled_at: string | null;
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
  commission_state: CommissionState;
  customer_name: string;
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
