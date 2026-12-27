import type { ReservationStatus } from '../types';

const LABELS: Record<ReservationStatus, string> = {
  reserved: 'Reserved',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function StatusBadge({ status }: { status: ReservationStatus }) {
  return (
    <span className={`status-pill status-pill--${status}`}>
      <span className="status-pill__dot" aria-hidden="true" />
      {LABELS[status]}
    </span>
  );
}
