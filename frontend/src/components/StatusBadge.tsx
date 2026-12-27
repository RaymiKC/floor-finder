import type { PaymentStatus, ReservationStatus, UserRole } from '../types';

const RESERVATION_LABELS: Record<ReservationStatus, string> = {
  pending_payment: 'Awaiting payment',
  reserved: 'Reserved',
  completed: 'Picked up',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export function StatusBadge({ status }: { status: ReservationStatus }) {
  return (
    <span className={`status-pill status-pill--${status}`}>
      <span className="status-pill__dot" aria-hidden="true" />
      {RESERVATION_LABELS[status] ?? status}
    </span>
  );
}

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  paid: 'Paid',
  not_required: 'Deposit due in store',
  refund_pending: 'Refund pending',
  refunded: 'Refunded',
  failed: 'Payment failed',
  unpaid: 'Deposit unpaid',
};

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  return (
    <span className={`payment-pill payment-pill--${status}`}>
      <span className="payment-pill__dot" aria-hidden="true" />
      {PAYMENT_LABELS[status] ?? status}
    </span>
  );
}

const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Customer',
  retailer: 'Retailer',
  admin: 'Admin',
};

export function RoleBadge({ role }: { role: UserRole }) {
  return <span className={`role-pill role-pill--${role}`}>{ROLE_LABELS[role]}</span>;
}