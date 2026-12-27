import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { LogoMark } from '../components/Logo';
import { Modal } from '../components/Modal';
import { PaymentBadge, StatusBadge } from '../components/StatusBadge';
import { ApiError, api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { copyToClipboard } from '../lib/clipboard';
import {
  cx,
  formatDateTime,
  formatLongDate,
  formatMoney,
  formatPickupCode,
  formatPrice,
  formatSqft,
  formatTime,
  percentLabel,
  timeAgo,
  timeLeftLabel,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { Reservation } from '../types';

interface StepState {
  title: string;
  detail: string;
  state: 'done' | 'active' | 'pending' | 'cancelled';
}

interface Headline {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  lede: string;
}

function directionsUrl(reservation: Reservation): string {
  const query = encodeURIComponent(
    `${reservation.offer.store_name}, ${reservation.offer.address}, ${reservation.offer.city}`,
  );
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function getHeadline(reservation: Reservation, paymentSuccess: boolean): Headline {
  if (reservation.status === 'pending_payment') {
    if (reservation.payment_status === 'failed') {
      return {
        icon: <AlertTriangle size={26} aria-hidden="true" />,
        eyebrow: 'Payment not completed',
        title: 'Payment was not completed.',
        lede: `No charge was kept on this hold. Try the payment again to keep your ${reservation.quantity_boxes} boxes at ${reservation.offer.store_name}.`,
      };
    }
    return {
      icon: <Clock size={26} aria-hidden="true" />,
      eyebrow: paymentSuccess ? 'Confirming payment' : 'Awaiting payment',
      title: reservation.expires_at
        ? `We're holding your boxes until ${formatTime(reservation.expires_at)}.`
        : "We're holding your boxes.",
      lede: `We are holding ${reservation.quantity_boxes} boxes at ${reservation.offer.store_name}. Pay the ${formatMoney(reservation.deposit_amount)} deposit to confirm your reservation and unlock your pickup code.`,
    };
  }

  if (reservation.status === 'reserved') {
    if (reservation.payment_status === 'refund_pending') {
      return {
        icon: <AlertTriangle size={26} aria-hidden="true" />,
        eyebrow: 'Refund needs attention',
        title: 'Your refund is still pending.',
        lede: `We could not finish your refund of ${formatMoney(reservation.deposit_amount)}. Cancelling again retries it, or contact FloorFinder support.`,
      };
    }
    if (reservation.payment_status === 'paid') {
      return {
        icon: <Check size={26} aria-hidden="true" />,
        eyebrow: paymentSuccess ? 'Deposit paid' : 'Reservation active',
        title: 'Deposit paid. Your boxes are held.',
        lede: `Your ${formatMoney(reservation.deposit_amount)} deposit is paid. Show your pickup code at ${reservation.offer.store_name} and pay the ${formatMoney(reservation.balance_amount)} balance in store.`,
      };
    }
    return {
      icon: <Check size={26} aria-hidden="true" />,
      eyebrow: 'Reservation active',
      title: 'Your flooring is on hold.',
      lede: `Your ${formatMoney(reservation.deposit_amount)} deposit is collected in store at pickup. Show your pickup code at ${reservation.offer.store_name} and pay the ${formatMoney(reservation.balance_amount)} balance when you collect.`,
    };
  }

  if (reservation.status === 'completed') {
    return {
      icon: <CheckCircle2 size={26} aria-hidden="true" />,
      eyebrow: 'Pickup complete',
      title: 'Sale complete. Enjoy your new floor.',
      lede: `${reservation.offer.store_name} confirmed pickup for ${reservation.reference}. Keep this receipt for your records.`,
    };
  }

  if (reservation.status === 'expired') {
    if (reservation.payment_status === 'paid' || reservation.payment_status === 'refund_pending') {
      return {
        icon: <AlertTriangle size={26} aria-hidden="true" />,
        eyebrow: 'Payment received after expiry',
        title: 'We received a payment for an expired hold.',
        lede: `The ${reservation.quantity_boxes} boxes were already released, so we could not keep this hold. Refund your ${formatMoney(reservation.deposit_amount)} deposit below, or contact FloorFinder support.`,
      };
    }
    if (reservation.payment_status === 'refunded') {
      return {
        icon: <Clock size={26} aria-hidden="true" />,
        eyebrow: 'Hold expired',
        title: 'This hold expired and was refunded.',
        lede: `The ${reservation.quantity_boxes} boxes were released and ${formatMoney(reservation.deposit_amount)} was refunded${reservation.refunded_at ? ` on ${formatLongDate(reservation.refunded_at)}` : ''}. Start a new search to check current stock.`,
      };
    }
    return {
      icon: <Clock size={26} aria-hidden="true" />,
      eyebrow: 'Hold expired',
      title: 'This hold expired.',
      lede: `The deposit was not paid in time, so the ${reservation.quantity_boxes} boxes were released back to ${reservation.offer.store_name}. Start a new search, or try paying again if the stock is still available.`,
    };
  }

  if (reservation.payment_status === 'refunded') {
    return {
      icon: <X size={26} aria-hidden="true" />,
      eyebrow: 'Reservation cancelled',
      title: 'Cancelled and refunded.',
      lede: `The hold on ${reservation.quantity_boxes} boxes was released and ${formatMoney(reservation.deposit_amount)} was refunded${reservation.refunded_at ? ` on ${formatLongDate(reservation.refunded_at)}` : ''}.`,
    };
  }
  if (reservation.payment_status === 'refund_pending') {
    return {
      icon: <X size={26} aria-hidden="true" />,
      eyebrow: 'Reservation cancelled',
      title: 'Cancelled. Refund pending.',
      lede: `The hold on ${reservation.quantity_boxes} boxes was released. Your ${formatMoney(reservation.deposit_amount)} refund is being processed and usually arrives within 3-5 business days.`,
    };
  }
  if (reservation.payment_status === 'paid') {
    return {
      icon: <AlertTriangle size={26} aria-hidden="true" />,
      eyebrow: 'Payment received after cancellation',
      title: 'We received a payment for a cancelled reservation.',
      lede: `This reservation was already cancelled, so no boxes are held. Refund your ${formatMoney(reservation.deposit_amount)} deposit below, or contact FloorFinder support.`,
    };
  }
  return {
    icon: <X size={26} aria-hidden="true" />,
    eyebrow: 'Reservation cancelled',
    title: 'This reservation was cancelled.',
    lede: `The hold on ${reservation.quantity_boxes} boxes has been released back to ${reservation.offer.store_name}. No online payment was taken.`,
  };
}

function getSteps(reservation: Reservation): StepState[] {
  const { status, payment_status: paymentStatus } = reservation;
  if (status === 'completed') {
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
        detail: reservation.pickup_verified_at
          ? `Confirmed ${timeAgo(reservation.pickup_verified_at)}`
          : reservation.completed_at
            ? `Confirmed ${timeAgo(reservation.completed_at)}`
            : 'Confirmed by the store',
        state: 'done',
      },
    ];
  }

  if (status === 'cancelled') {
    const refundDetail =
      paymentStatus === 'refunded'
        ? `Refunded ${formatMoney(reservation.deposit_amount)}`
        : paymentStatus === 'refund_pending'
          ? `Refund of ${formatMoney(reservation.deposit_amount)} is being processed`
          : 'Hold released';
    return [
      {
        title: 'Reserved online',
        detail: `Created ${timeAgo(reservation.created_at)}`,
        state: 'done',
      },
      {
        title: 'Reservation cancelled',
        detail: reservation.cancelled_at
          ? `${timeAgo(reservation.cancelled_at)} · ${refundDetail}`
          : refundDetail,
        state: 'cancelled',
      },
      {
        title: 'Sale complete',
        detail: 'Not applicable',
        state: 'pending',
      },
    ];
  }

  if (status === 'expired') {
    return [
      {
        title: 'Reservation started',
        detail: `Created ${timeAgo(reservation.created_at)} · ${reservation.quantity_boxes} boxes held`,
        state: 'done',
      },
      {
        title: 'Hold expired',
        detail: 'Deposit not paid in time · boxes released',
        state: 'cancelled',
      },
      {
        title: 'Sale complete',
        detail: 'Not applicable',
        state: 'pending',
      },
    ];
  }

  if (status === 'pending_payment') {
    return [
      {
        title: 'Reservation started',
        detail: `${timeAgo(reservation.created_at)} · ${reservation.quantity_boxes} boxes held`,
        state: 'done',
      },
      {
        title: 'Pay deposit',
        detail: `${formatMoney(reservation.deposit_amount)}${
          reservation.expires_at ? ` · hold ends ${formatDateTime(reservation.expires_at)}` : ''
        }`,
        state: 'active',
      },
      {
        title: 'Pick up in store',
        detail: `Balance ${formatMoney(reservation.balance_amount)} due in store`,
        state: 'pending',
      },
    ];
  }

  const depositDetail =
    paymentStatus === 'paid'
      ? `Deposit ${formatMoney(reservation.deposit_amount)} paid`
      : `Deposit ${formatMoney(reservation.deposit_amount)} collected in store`;

  return [
    {
      title: 'Reserved online',
      detail: `${timeAgo(reservation.created_at)} · ${reservation.quantity_boxes} boxes held`,
      state: 'done',
    },
    {
      title: 'Pay balance and pick up',
      detail: `${formatMoney(reservation.balance_amount)} due in store · ${depositDetail}`,
      state: 'active',
    },
    {
      title: 'Sale complete',
      detail: 'Confirmed when the store checks your pickup code',
      state: 'pending',
    },
  ];
}

function cancelCopy(reservation: Reservation): { body: string; confirmLabel: string } {
  if (reservation.payment_status === 'paid') {
    if (reservation.status === 'cancelled' || reservation.status === 'expired') {
      return {
        body: `This reservation is already cancelled. We will refund your ${formatMoney(reservation.deposit_amount)} deposit to your original payment method. Refunds usually take 3-5 business days.`,
        confirmLabel: `Refund ${formatMoney(reservation.deposit_amount)} deposit`,
      };
    }
    return {
      body: `This releases the ${reservation.quantity_boxes} held boxes back to ${reservation.offer.store_name} and starts a refund of ${formatMoney(reservation.deposit_amount)} to your original payment method. Refunds usually take 3-5 business days.`,
      confirmLabel: `Cancel reservation and refund ${formatMoney(reservation.deposit_amount)}`,
    };
  }
  if (reservation.payment_status === 'refund_pending') {
    if (reservation.status === 'cancelled' || reservation.status === 'expired') {
      return {
        body: `This retries the ${formatMoney(reservation.deposit_amount)} refund to your original payment method. Refunds usually take 3-5 business days.`,
        confirmLabel: `Retry ${formatMoney(reservation.deposit_amount)} refund`,
      };
    }
    return {
      body: `This releases the ${reservation.quantity_boxes} held boxes back to ${reservation.offer.store_name} and retries the ${formatMoney(reservation.deposit_amount)} refund to your original payment method.`,
      confirmLabel: 'Cancel and retry refund',
    };
  }
  if (reservation.payment_status === 'not_required') {
    return {
      body: `This releases the ${reservation.quantity_boxes} held boxes back to ${reservation.offer.store_name}. The ${formatMoney(reservation.deposit_amount)} deposit is collected in store, so no online refund is needed.`,
      confirmLabel: 'Cancel reservation',
    };
  }
  return {
    body: `This releases the ${reservation.quantity_boxes} held boxes back to ${reservation.offer.store_name}. No payment was taken, so no refund is needed.`,
    confirmLabel: 'Cancel reservation',
  };
}
export function ReservationPage() {
  const { demoEpoch, notify } = useAppOutletContext();
  const { user } = useAuth();
  const { reference = '' } = useParams();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const paymentParam = searchParams.get('payment');
  const paymentSuccess = paymentParam === 'success';
  const paymentCancelled = paymentParam === 'cancel' || paymentParam === 'cancelled';
  const justReserved = Boolean(
    (location.state as { justReserved?: boolean } | null)?.justReserved,
  );

  const [reservation, setReservation] = useState<Reservation | null>(null);
  const reservationRef = useRef<Reservation | null>(null);
  reservationRef.current = reservation;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const hasReservation = reservation !== null;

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

  useEffect(() => {
    if (!hasReservation) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [hasReservation]);

  useEffect(() => {
    if (paymentParam !== 'success' || !hasReservation) return;
    const current = reservationRef.current;
    if (!current || current.status !== 'pending_payment' || current.payment_status === 'paid') {
      setCheckingPayment(false);
      return;
    }

    let cancelled = false;
    let attempts = 0;
    setCheckingPayment(true);
    setPollTimedOut(false);

    const poll = async (): Promise<boolean> => {
      attempts += 1;
      try {
        const updated = await api.getReservation(reference);
        if (cancelled) return true;
        reservationRef.current = updated;
        setReservation(updated);
        if (updated.payment_status === 'paid' || updated.status !== 'pending_payment') {
          setCheckingPayment(false);
          setPollTimedOut(false);
          if (updated.status === 'reserved') {
            notify('Deposit paid. Your boxes are held.', 'success');
          }
          return true;
        }
      } catch {
        // Transient errors are retried until the timeout.
      }
      if (attempts >= 15) {
        setCheckingPayment(false);
        setPollTimedOut(true);
        return true;
      }
      return false;
    };

    void poll();
    const interval = window.setInterval(() => {
      void poll().then((done) => {
        if (done) window.clearInterval(interval);
      });
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [paymentParam, reference, hasReservation, notify]);

  async function handleCheckPayment() {
    if (!reservation || checkingPayment) return;
    setCheckingPayment(true);
    setPollTimedOut(false);
    try {
      const updated = await api.getReservation(reservation.reference);
      setReservation(updated);
      if (updated.payment_status === 'paid' || updated.status === 'reserved') {
        notify('Deposit paid. Your boxes are held.', 'success');
      } else {
        notify('We have not received the payment yet. Wait a moment and check again.', 'info');
      }
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setCheckingPayment(false);
    }
  }

  async function handlePay() {
    if (!reservation || paying) return;
    setPaying(true);
    setPayError(null);
    try {
      const response = await api.payReservation(reservation.reference);
      if (response.checkout_url) {
        window.location.assign(response.checkout_url);
        return;
      }
      setPayError('We could not start the payment. Please try again.');
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'manual_payment') {
        setPayError(
          'This reservation collects the deposit in store, so no online payment is needed.',
        );
      } else {
        setPayError(getErrorMessage(requestError));
      }
    } finally {
      setPaying(false);
    }
  }

  async function handleCancel() {
    if (cancelling || !reservation) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await api.cancelReservation(reservation.reference);
      setReservation(updated);
      setCancelOpen(false);
      if (updated.payment_status === 'refunded') {
        notify(
          `Reservation ${updated.reference} cancelled and ${formatMoney(updated.deposit_amount)} refunded.`,
          'success',
        );
      } else if (updated.payment_status === 'refund_pending') {
        notify(
          `Reservation ${updated.reference} cancelled. Your ${formatMoney(updated.deposit_amount)} refund is being processed.`,
          'info',
        );
      } else {
        notify(
          `Reservation ${updated.reference} cancelled. The ${updated.quantity_boxes} held boxes were released.`,
          'info',
        );
      }
    } catch (requestError) {
      setCancelError(getErrorMessage(requestError));
      try {
        const fresh = await api.getReservation(reservation.reference);
        setReservation(fresh);
      } catch {
        // Keep the existing view; the error message explains what happened.
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleCopyCode() {
    if (!reservation?.pickup_code) return;
    const ok = await copyToClipboard(reservation.pickup_code);
    if (ok) {
      setCopied(true);
      notify('Pickup code copied.', 'success');
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      notify('Could not copy automatically. Select the code to copy.', 'error');
    }
  }

  const headline = reservation ? getHeadline(reservation, paymentSuccess) : null;
  const isCustomer = user?.role === 'customer';
  const isRetailer = user?.role === 'retailer';
  const isAdmin = user?.role === 'admin';
  const canCancel =
    reservation !== null &&
    isCustomer &&
    (reservation.status === 'pending_payment' ||
      reservation.status === 'reserved' ||
      ((reservation.status === 'cancelled' || reservation.status === 'expired') &&
        reservation.payment_provider === 'stripe' &&
        (reservation.payment_status === 'paid' ||
          reservation.payment_status === 'refund_pending')));
  const showPayButton =
    reservation !== null && isCustomer && reservation.status === 'pending_payment';
  const showExpiredRetry =
    reservation !== null &&
    isCustomer &&
    reservation.status === 'expired' &&
    reservation.payment_status === 'unpaid';
  const codeVisible =
    Boolean(reservation?.pickup_code) &&
    reservation !== null &&
    (reservation.status === 'reserved' || reservation.status === 'completed');
  const passGreyed =
    reservation !== null &&
    (reservation.status === 'cancelled' || reservation.status === 'expired');
  const stampLabel = reservation
    ? reservation.status === 'completed'
      ? 'Picked up'
      : reservation.status === 'cancelled'
        ? 'Cancelled'
        : reservation.status === 'expired'
          ? 'Expired'
          : null
    : null;
  const stickyAction =
    reservation && isCustomer ? (
      reservation.status === 'pending_payment' ? (
        <button
          type="button"
          className="btn btn--primary"
          onClick={handlePay}
          disabled={paying}
        >
          {paying ? 'Starting payment...' : `Pay ${formatMoney(reservation.deposit_amount)} deposit`}
        </button>
      ) : reservation.status === 'reserved' && codeVisible ? (
        <button type="button" className="btn btn--primary" onClick={handleCopyCode}>
          <Copy size={17} aria-hidden="true" />
          {copied ? 'Copied' : 'Copy pickup code'}
        </button>
      ) : reservation.status === 'reserved' || reservation.status === 'completed' ? (
        <a
          className="btn btn--primary"
          href={directionsUrl(reservation)}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation size={17} aria-hidden="true" />
          Get directions
        </a>
      ) : (
        <Link to="/" className="btn btn--primary">
          Search again
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      )
    ) : null;

  return (
    <div className={cx('page page--customer reservation-page', stickyAction && 'page--has-sticky')}>
      <Link to={isCustomer ? '/account/reservations' : '/'} className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        {isCustomer ? 'My reservations' : 'Back to FloorFinder'}
      </Link>

      {loading && <LoadingState label="Loading your reservation..." />}

      {!loading && error && (
        <ErrorState
          title="We couldn't find that reservation."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !error && reservation && headline && (
        <>
          <header className="confirmation-head">
            <span className={`confirmation-mark confirmation-mark--${reservation.status}`}>
              {headline.icon}
            </span>
            <p className="eyebrow">
              Step 3 of 3 · {justReserved ? 'Reservation created' : headline.eyebrow}
            </p>
            <h1>{headline.title}</h1>
            <p className="lede">{headline.lede}</p>
          </header>

          {reservation.status === 'pending_payment' && paymentSuccess && (
            <div className="payment-banner payment-banner--info" role="status">
              {checkingPayment ? (
                <>
                  <span className="spinner spinner--sm spinner--dark" aria-hidden="true" />
                  <span>Confirming your deposit... This usually takes a few seconds.</span>
                </>
              ) : pollTimedOut ? (
                <>
                  <AlertTriangle size={18} aria-hidden="true" />
                  <span>
                    We have not received the payment confirmation yet. If you completed payment,
                    check again in a moment.
                  </span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={handleCheckPayment}
                    disabled={checkingPayment}
                  >
                    Check payment
                  </button>
                </>
              ) : (
                <>
                  <span className="spinner spinner--sm spinner--dark" aria-hidden="true" />
                  <span>Confirming your deposit...</span>
                </>
              )}
            </div>
          )}

          {reservation.status === 'pending_payment' && paymentCancelled && (
            <div className="payment-banner payment-banner--warning" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>
                Payment was not completed. No charge was kept on this hold. Pay the deposit to keep
                your boxes.
              </span>
            </div>
          )}

          {reservation.status === 'pending_payment' && reservation.payment_status === 'failed' && (
            <div className="payment-banner payment-banner--error" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>
                Payment was not completed. No charge was kept on this hold. Try payment again to
                keep your boxes.
              </span>
            </div>
          )}

          {reservation.status === 'pending_payment' && reservation.expires_at && (
            <div className="payment-banner payment-banner--neutral" role="status">
              <Clock size={18} aria-hidden="true" />
              <span>
                Holding your {reservation.quantity_boxes} boxes until{' '}
                {formatDateTime(reservation.expires_at)} ({timeLeftLabel(reservation.expires_at, now)}{' '}
                left).
              </span>
            </div>
          )}

          {reservation.status === 'reserved' && reservation.payment_status === 'refund_pending' && (
            <div className="payment-banner payment-banner--warning" role="alert">
              <AlertTriangle size={18} aria-hidden="true" />
              <span>
                We could not process your refund yet. Cancelling again retries the refund of{' '}
                {formatMoney(reservation.deposit_amount)}. Contact support if it keeps failing.
              </span>
            </div>
          )}

          {payError && (
            <div className="inline-error payment-error" role="alert">
              <p>{payError}</p>
            </div>
          )}

          <div className="reservation-layout">
            <section
              className={cx(
                'pickup-pass',
                `pickup-pass--${reservation.status}`,
                passGreyed && 'pickup-pass--inactive',
              )}
              aria-labelledby="pickup-pass-title"
            >
              <div className="pickup-pass__top">
                <div className="pickup-pass__brand">
                  <span className="pickup-pass__brand-mark">
                    <LogoMark size={18} />
                  </span>
                  <span>FloorFinder pickup pass</span>
                </div>
                <div className="pickup-pass__badges">
                  <StatusBadge status={reservation.status} />
                  <PaymentBadge status={reservation.payment_status} />
                </div>
              </div>

              {isRetailer ? (
                <div className="pickup-pass__retailer-note">
                  <ShieldCheck size={20} aria-hidden="true" />
                  <div>
                    <strong>Pickup codes are shown to the customer only.</strong>
                    <p>
                      Ask the customer for their 8-character pickup code, then confirm it in the
                      Pickups tab of your retailer workspace.
                    </p>
                    <Link
                      to={`/retailer?tab=pickups&location=${reservation.offer.location_id}&ref=${reservation.reference}`}
                      className="btn btn--primary"
                    >
                      <Store size={17} aria-hidden="true" />
                      Open retailer workspace
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="pickup-pass__body">
                  {reservation.status === 'pending_payment' ? (
                    <div className="pickup-code-block pickup-code-block--locked">
                      <span className="pickup-code-block__label">Pickup code</span>
                      <strong className="pickup-code pickup-code--locked" id="pickup-pass-title">
                        •••• ••••
                      </strong>
                      <p>
                        Pay the deposit to activate your pickup code. Once paid, this pass shows
                        the code you share with store staff at pickup.
                      </p>
                    </div>
                  ) : codeVisible && reservation.pickup_code ? (
                    <div className="pickup-code-block">
                      <span className="pickup-code-block__label">Pickup code</span>
                      <strong className="pickup-code" id="pickup-pass-title">
                        {formatPickupCode(reservation.pickup_code)}
                      </strong>
                      <div className="pickup-code-block__actions">
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={handleCopyCode}
                        >
                          <Copy size={16} aria-hidden="true" />
                          {copied ? 'Copied' : 'Copy code'}
                        </button>
                      </div>
                      <p>
                        {reservation.status === 'completed'
                          ? 'This pickup was confirmed by the store.'
                          : 'Show this code to store staff at pickup. Do not share it before pickup.'}
                      </p>
                    </div>
                  ) : (
                    <div className="pickup-code-block pickup-code-block--inactive">
                      <span className="pickup-code-block__label">Pickup code</span>
                      <strong className="pickup-code pickup-code--locked" id="pickup-pass-title">
                        {reservation.status === 'expired' ? 'Expired' : 'Unavailable'}
                      </strong>
                      <p>
                        {reservation.status === 'expired'
                          ? 'This hold expired and its pickup code is no longer active.'
                          : 'This pickup pass is no longer active.'}
                      </p>
                    </div>
                  )}

                  <div className="pickup-pass__qr-wrap">
                    {reservation.qr_code_svg &&
                    reservation.status !== 'cancelled' &&
                    reservation.status !== 'expired' ? (
                      <img
                        src={reservation.qr_code_svg}
                        alt={`QR code for reservation ${reservation.reference}`}
                        className="pickup-pass__qr"
                        width={280}
                        height={280}
                      />
                    ) : (
                      <div
                        className="pickup-pass__qr pickup-pass__qr--placeholder"
                        aria-hidden="true"
                      >
                        <Clock size={36} />
                      </div>
                    )}
                    {stampLabel && (
                      <span className={`pickup-pass__stamp pickup-pass__stamp--${reservation.status}`}>
                        {stampLabel}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="pickup-pass__perf" aria-hidden="true" />

              <div className="pickup-pass__store">
                <MapPin size={18} aria-hidden="true" />
                <div>
                  <strong>{reservation.offer.store_name}</strong>
                  <span>
                    {reservation.offer.address} · {reservation.offer.city}
                  </span>
                  <span className="pickup-pass__ref">Reference {reservation.reference}</span>
                </div>
                <a
                  className="btn btn--ghost btn--sm pickup-pass__directions"
                  href={directionsUrl(reservation)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Navigation size={15} aria-hidden="true" />
                  Get directions
                </a>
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
                    {reservation.quantity_boxes} boxes · {formatSqft(reservation.sqft_with_waste)}{' '}
                    sq. ft.
                  </dd>
                </div>
                <div>
                  <dt>Project area</dt>
                  <dd>
                    {formatSqft(reservation.area_sqft)} sq. ft. +{' '}
                    {percentLabel(reservation.waste_percent)} waste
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
                  <dt>
                    {reservation.payment_status === 'paid'
                      ? 'Deposit paid'
                      : reservation.payment_status === 'refunded'
                        ? 'Deposit refunded'
                        : reservation.payment_status === 'refund_pending'
                          ? 'Refund pending'
                          : reservation.payment_status === 'not_required'
                            ? 'Deposit due in store'
                            : 'Deposit due'}
                  </dt>
                  <dd>{formatMoney(reservation.deposit_amount)}</dd>
                </div>
                {reservation.paid_at && (
                  <div>
                    <dt>Paid on</dt>
                    <dd>{formatLongDate(reservation.paid_at)}</dd>
                  </div>
                )}
                {reservation.refunded_at && (
                  <div>
                    <dt>Refunded on</dt>
                    <dd>{formatLongDate(reservation.refunded_at)}</dd>
                  </div>
                )}
                {reservation.pickup_verified_at && (
                  <div>
                    <dt>Picked up on</dt>
                    <dd>{formatLongDate(reservation.pickup_verified_at)}</dd>
                  </div>
                )}
                <div>
                  <dt>
                    {reservation.status === 'completed' ? 'Paid in store' : 'Balance due in store'}
                  </dt>
                  <dd>{formatMoney(reservation.balance_amount)}</dd>
                </div>
              </dl>

              {reservation.payment_provider === 'manual' &&
                reservation.payment_status === 'not_required' && (
                  <p className="reservation-manual-note">
                    <ShieldCheck size={15} aria-hidden="true" />
                    Deposit is collected in store at pickup. No online payment is needed for this
                    reservation.
                  </p>
                )}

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
                {isCustomer && showPayButton && (
                  <>
                    <button
                      type="button"
                      className="btn btn--primary btn--lg btn--block"
                      onClick={handlePay}
                      disabled={paying}
                    >
                      {paying ? (
                        <>
                          <span className="spinner spinner--sm" aria-hidden="true" />
                          Starting payment...
                        </>
                      ) : (
                        <>
                          Pay {formatMoney(reservation.deposit_amount)} deposit
                          <ArrowRight size={17} aria-hidden="true" />
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--block"
                      onClick={handleCheckPayment}
                      disabled={checkingPayment}
                    >
                      <RefreshCw size={16} aria-hidden="true" />
                      {checkingPayment ? 'Checking payment...' : 'Check payment'}
                    </button>
                  </>
                )}

                {isCustomer && showExpiredRetry && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--block"
                    onClick={handlePay}
                    disabled={paying}
                  >
                    {paying ? (
                      'Starting payment...'
                    ) : (
                      <>
                        <RefreshCw size={16} aria-hidden="true" />
                        Try paying {formatMoney(reservation.deposit_amount)} again
                      </>
                    )}
                  </button>
                )}

                {isCustomer && reservation.status === 'reserved' && (
                  <a
                    className="btn btn--ghost btn--block"
                    href={directionsUrl(reservation)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Navigation size={16} aria-hidden="true" />
                    Get directions
                  </a>
                )}

                {canCancel && (
                  <button
                    type="button"
                    className="btn btn--ghost btn--danger-ghost btn--block"
                    onClick={() => {
                      setCancelError(null);
                      setCancelOpen(true);
                    }}
                  >
                    Cancel reservation
                  </button>
                )}

                {isRetailer && (
                  <>
                    <Link
                      to={`/retailer?tab=pickups&location=${reservation.offer.location_id}&ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <Store size={17} aria-hidden="true" />
                      Open retailer workspace
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/retailer?tab=pickups" className="btn btn--ghost btn--block">
                      Enter a pickup code
                    </Link>
                  </>
                )}

                {isAdmin && (
                  <>
                    <Link
                      to={`/admin?tab=ledger&ref=${reservation.reference}`}
                      className="btn btn--primary btn--block"
                    >
                      <ChartColumn size={17} aria-hidden="true" />
                      Open admin ledger
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                    <Link to="/admin" className="btn btn--ghost btn--block">
                      Admin overview
                    </Link>
                  </>
                )}

                {isCustomer &&
                  (reservation.status === 'completed' ||
                    reservation.status === 'cancelled' ||
                    reservation.status === 'expired') && (
                    <Link to="/" className="btn btn--primary btn--block">
                      Start a new search
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  )}

                {isCustomer && (
                  <Link to="/account/reservations" className="btn btn--ghost btn--block">
                    View in My reservations
                  </Link>
                )}
              </div>
            </aside>
          </div>

          {stickyAction && (
            <div className="sticky-bar" role="group" aria-label="Reservation actions">
              <div className="sticky-bar__inner">
                <div className="sticky-bar__info">
                  <span>{reservation.reference}</span>
                  <strong>
                    {reservation.status === 'pending_payment'
                      ? `Deposit ${formatMoney(reservation.deposit_amount)}`
                      : reservation.status === 'reserved' && codeVisible
                        ? 'Pickup code ready'
                        : reservation.status === 'reserved' || reservation.status === 'completed'
                          ? reservation.offer.store_name
                          : 'Hold released'}
                  </strong>
                </div>
                {stickyAction}
              </div>
            </div>
          )}

          <Modal
            open={cancelOpen}
            onClose={() => {
              if (!cancelling) setCancelOpen(false);
            }}
            labelledBy="cancel-reservation-title"
            describedBy="cancel-reservation-desc"
            dismissOnBackdrop={false}
          >
            <div className="modal-body">
              <p className="eyebrow">Release hold</p>
              <h2 className="modal-title" id="cancel-reservation-title">
                Cancel reservation {reservation.reference}?
              </h2>
              <p className="modal-lede" id="cancel-reservation-desc">
                {cancelCopy(reservation).body}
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
                  {cancelling ? 'Cancelling...' : cancelCopy(reservation).confirmLabel}
                </button>
              </div>
            </div>
          </Modal>
        </>
      )}
    </div>
  );
}