import {
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  Check,
  CheckCircle2,
  MapPin,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { LogoMark } from '../components/Logo';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  cx,
  formatMoney,
  formatPrice,
  formatSqft,
  percentLabel,
  timeAgo,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { Reservation } from '../types';

interface StepState {
  title: string;
  detail: string;
  state: 'done' | 'active' | 'pending' | 'cancelled';
}

function getSteps(reservation: Reservation): StepState[] {
  if (reservation.status === 'completed') {
    return [
      {
        title: 'Reserved online',
        detail: `Deposit ${formatMoney(reservation.deposit_amount)} applied`,
        state: 'done',
      },
      {
        title: 'Picked up and paid in store',
        detail: `Balance ${formatMoney(reservation.balance_amount)} paid`,
        state: 'done',
      },
      {
        title: 'Sale complete',
        detail: reservation.completed_at
          ? `Confirmed ${timeAgo(reservation.completed_at)}`
          : 'Confirmed by the store',
        state: 'done',
      },
    ];
  }

  if (reservation.status === 'cancelled') {
    return [
      {
        title: 'Reserved online',
        detail: `Created ${timeAgo(reservation.created_at)}`,
        state: 'done',
      },
      {
        title: 'Reservation cancelled',
        detail: reservation.cancelled_at
          ? `${timeAgo(reservation.cancelled_at)} · hold released`
          : 'Hold released',
        state: 'cancelled',
      },
      {
        title: 'Sale complete',
        detail: 'Not applicable',
        state: 'pending',
      },
    ];
  }

  return [
    {
      title: 'Reserved online',
      detail: `${timeAgo(reservation.created_at)} · ${reservation.quantity_boxes} boxes held`,
      state: 'done',
    },
    {
      title: 'Pay balance and pick up',
      detail: `${formatMoney(reservation.balance_amount)} due in store`,
      state: 'active',
    },
    {
      title: 'Sale complete',
      detail: 'Confirmed when the store scans your code',
      state: 'pending',
    },
  ];
}

export function ReservationPage() {
  const { demoEpoch, notify } = useAppOutletContext();
  const { user } = useAuth();
  const { reference = '' } = useParams();
  const location = useLocation();
  const justReserved = Boolean(
    (location.state as { justReserved?: boolean } | null)?.justReserved,
  );

  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getReservation(reference)
      .then((response) => {
        if (!cancelled) setReservation(response);
      })
      .catch((requestError) => {
        if (!cancelled) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reference, demoEpoch, retryToken]);

  async function handleCancel() {
    if (cancelling || !reservation) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await api.cancelReservation(reservation.reference);
      setReservation(updated);
      setCancelOpen(false);
      notify(`Reservation ${updated.reference} cancelled. The ${updated.quantity_boxes} held boxes were released.`, 'info');
    } catch (requestError) {
      setCancelError(getErrorMessage(requestError));
    } finally {
      setCancelling(false);
    }
  }

  const statusCopy = reservation
    ? reservation.status === 'reserved'
      ? {
          icon: <Check size={26} aria-hidden="true" />,
          eyebrow: justReserved ? 'Reservation confirmed' : 'Reservation active',
          title: 'Your flooring is on hold.',
          lede: `We are holding ${reservation.quantity_boxes} boxes at ${reservation.offer.store_name}. Show the QR code at pickup and pay the remaining ${formatMoney(reservation.balance_amount)} in store.`,
        }
      : reservation.status === 'completed'
        ? {
            icon: <CheckCircle2 size={26} aria-hidden="true" />,
            eyebrow: 'Pickup complete',
            title: 'Sale complete. Enjoy your new floor.',
            lede: `${reservation.offer.store_name} confirmed pickup for ${reservation.reference}. Keep this reference for your records.`,
          }
        : {
            icon: <X size={26} aria-hidden="true" />,
            eyebrow: 'Reservation cancelled',
            title: 'This reservation was cancelled.',
            lede: `The hold on ${reservation.quantity_boxes} boxes has been released back to ${reservation.offer.store_name}. You can start a new search at any time.`,
          }
    : null;

  return (
    <div className="page page--customer reservation-page">
      <Link to="/" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to flooring
      </Link>

      {loading && <LoadingState label="Loading your reservation..." />}

      {!loading && error && (
        <ErrorState
          title="We couldn't find that reservation."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !error && reservation && statusCopy && (
        <>
          <header className="confirmation-head">
            <span className={`confirmation-mark confirmation-mark--${reservation.status}`}>
              {statusCopy.icon}
            </span>
            <p className="eyebrow">Step 3 of 3 · {statusCopy.eyebrow}</p>
            <h1>{statusCopy.title}</h1>
            <p className="lede">{statusCopy.lede}</p>
          </header>

          <div className="reservation-layout">
            <section
              className={`pickup-pass pickup-pass--${reservation.status}`}
              aria-labelledby="pickup-pass-title"
            >
              <div className="pickup-pass__top">
                <div className="pickup-pass__brand">
                  <span className="pickup-pass__brand-mark">
                    <LogoMark size={18} />
                  </span>
                  <span>FloorFinder pickup pass</span>
                </div>
                <StatusBadge status={reservation.status} />
              </div>

              <div className="pickup-pass__body">
                <div className="pickup-pass__qr-wrap">
                  <img
                    src={reservation.qr_code_svg}
                    alt={`QR code for reservation ${reservation.reference}`}
                    className="pickup-pass__qr"
                    width={280}
                    height={280}
                  />
                  {reservation.status !== 'reserved' && (
                    <span className={`pickup-pass__stamp pickup-pass__stamp--${reservation.status}`}>
                      {reservation.status === 'completed' ? 'Completed' : 'Cancelled'}
                    </span>
                  )}
                </div>
                <div className="pickup-pass__code">
                  <span>Pickup reference</span>
                  <strong id="pickup-pass-title">{reservation.reference}</strong>
                  <p>
                    {reservation.status === 'reserved'
                      ? `Show this code at ${reservation.offer.store_name}.`
                      : reservation.status === 'completed'
                        ? 'This pickup was confirmed by the store.'
                        : 'This pickup pass is no longer active.'}
                  </p>
                </div>
              </div>

              <div className="pickup-pass__perf" aria-hidden="true" />

              <div className="pickup-pass__store">
                <MapPin size={18} aria-hidden="true" />
                <div>
                  <strong>{reservation.offer.store_name}</strong>
                  <span>{reservation.offer.address}</span>
                </div>
              </div>
            </section>

            <aside className="reservation-summary" aria-labelledby="reservation-summary-title">
              <div className="reservation-summary__head">
                <p className="eyebrow">Order summary</p>
                <h2 id="reservation-summary-title">{reservation.offer.name}</h2>
              </div>

              <div className="reserve-item">
                <img
                  src={reservation.offer.image_url}
                  alt=""
                  aria-hidden="true"
                  width={900}
                  height={900}
                />
                <div>
                  <strong>{reservation.offer.name}</strong>
                  <span>
                    {reservation.offer.store_name} · {reservation.offer.city}
                  </span>
                </div>
              </div>

              <dl className="summary-rows">
                <div>
                  <dt>Reservation</dt>
                  <dd>{reservation.reference}</dd>
                </div>
                <div>
                  <dt>Quantity</dt>
                  <dd>
                    {reservation.quantity_boxes} boxes · {formatSqft(reservation.sqft_with_waste)} sq.
                    ft.
                  </dd>
                </div>
                <div>
                  <dt>Project area</dt>
                  <dd>
                    {formatSqft(reservation.area_sqft)} sq. ft. + {percentLabel(reservation.waste_percent)}{' '}
                    waste
                  </dd>
                </div>
                <div>
                  <dt>Price calculation</dt>
                  <dd>
                    {reservation.quantity_boxes} × {reservation.offer.sqft_per_box} sq. ft. ×{' '}
                    {formatPrice(reservation.offer.price_per_sqft)}
                  </dd>
                </div>
                <div>
                  <dt>Whole-box total</dt>
                  <dd>{formatMoney(reservation.project_total)}</dd>
                </div>
                <div className="summary-rows__highlight">
                  <dt>{reservation.status === 'reserved' ? 'Deposit held today' : 'Deposit applied'}</dt>
                  <dd>{formatMoney(reservation.deposit_amount)}</dd>
                </div>
                <div>
                  <dt>{reservation.status === 'completed' ? 'Paid in store' : 'Balance due in store'}</dt>
                  <dd>{formatMoney(reservation.balance_amount)}</dd>
                </div>
              </dl>

              <ol className="status-steps" aria-label="Reservation progress">
                {getSteps(reservation).map((step) => (
                  <li className={cx('status-step', `status-step--${step.state}`)} key={step.title}>
                    <span className="status-step__marker" aria-hidden="true">
                      {step.state === 'done' ? (
                        <Check size={13} strokeWidth={3} />
                      ) : step.state === 'cancelled' ? (
                        <X size={13} strokeWidth={3} />
                      ) : null}
                    </span>
                    <div>
                      <strong>{step.title}</strong>
                      <span>{step.detail}</span>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="reservation-actions">
                {reservation.status === 'reserved' && user?.role === 'customer' && (
                  <>
                    <Link
                      to={`/login?next=${encodeURIComponent(
                        `/retailer?location=${reservation.offer.location_id}&ref=${reservation.reference}`,
                      )}&reason=role`}
                      className="btn btn--primary btn--block"
                    >
                      <Store size={17} aria-hidden="true" />
                      Continue as retailer
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      className="btn btn--ghost btn--block"
                      onClick={() => {
                        setCancelError(null);
                        setCancelOpen(true);
                      }}
                    >
                      Cancel reservation
                    </button>
                    <p className="reservation-note">
                      Sign in with the retailer account to simulate scanning this QR code and
                      confirming pickup. Your customer session will be replaced.
                    </p>
                  </>
                )}

                {reservation.status === 'reserved' && user?.role === 'retailer' && (
                  <>
                    <Link
                      to={`/retailer?location=${reservation.offer.location_id}&ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <Store size={17} aria-hidden="true" />
                      Open retailer workspace
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/" className="btn btn--ghost btn--block">
                      Browse more flooring
                    </Link>
                  </>
                )}

                {reservation.status === 'reserved' && user?.role === 'admin' && (
                  <>
                    <Link
                      to={`/admin?ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <ChartColumn size={17} aria-hidden="true" />
                      Open admin overview
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/" className="btn btn--ghost btn--block">
                      Browse more flooring
                    </Link>
                  </>
                )}

                {reservation.status === 'completed' && user?.role === 'customer' && (
                  <>
                    <Link
                      to={`/login?next=${encodeURIComponent(
                        `/admin?ref=${reservation.reference}`,
                      )}&reason=role`}
                      className="btn btn--primary btn--block"
                    >
                      <ChartColumn size={17} aria-hidden="true" />
                      Continue as admin
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/" className="btn btn--ghost btn--block">
                      Browse more flooring
                    </Link>
                  </>
                )}

                {reservation.status === 'completed' && user?.role === 'retailer' && (
                  <>
                    <Link
                      to={`/retailer?location=${reservation.offer.location_id}&ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <Store size={17} aria-hidden="true" />
                      Open retailer workspace
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/" className="btn btn--ghost btn--block">
                      Browse more flooring
                    </Link>
                  </>
                )}

                {reservation.status === 'completed' && user?.role === 'admin' && (
                  <>
                    <Link
                      to={`/admin?ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <ChartColumn size={17} aria-hidden="true" />
                      Open admin overview
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/" className="btn btn--ghost btn--block">
                      Browse more flooring
                    </Link>
                  </>
                )}

                {reservation.status === 'cancelled' && (
                  <Link to="/" className="btn btn--primary btn--block">
                    Start a new search
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                )}
              </div>
            </aside>
          </div>

          <Modal
            open={cancelOpen}
            onClose={() => {
              if (!cancelling) setCancelOpen(false);
            }}
            labelledBy="cancel-reservation-title"
          >
            <div className="modal-body">
              <p className="eyebrow">Release hold</p>
              <h2 className="modal-title" id="cancel-reservation-title">
                Cancel reservation {reservation.reference}?
              </h2>
              <p className="modal-lede">
                This releases the {reservation.quantity_boxes} held boxes back to{' '}
                {reservation.offer.store_name}. For this demo, no real deposit or refund is
                involved.
              </p>
              {cancelError && (
                <div className="inline-error" role="alert">
                  <p>{cancelError}</p>
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setCancelOpen(false)}
                  disabled={cancelling}
                >
                  Keep reservation
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={handleCancel}
                  disabled={cancelling}
                >
                  {cancelling ? 'Cancelling...' : 'Cancel reservation'}
                </button>
              </div>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}
