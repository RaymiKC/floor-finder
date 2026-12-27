import {
  ArrowRight,
  Clock,
  CreditCard,
  LogOut,
  ReceiptText,
  UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { PaymentBadge, RoleBadge, StatusBadge } from '../components/StatusBadge';
import { ApiError, api, getErrorMessage } from '../lib/api';
import { homeForRole, useAuth } from '../lib/auth';
import {
  cx,
  formatDateTime,
  formatLongDate,
  formatMoney,
  timeLeftLabel,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { Reservation } from '../types';

type ReservationFilter = 'all' | 'active' | 'past';

const ACTIVE_STATUSES = new Set(['pending_payment', 'reserved']);
const PHONE_PATTERN = /^[0-9+()\-.\s]{5,40}$/;

interface ProfileErrors {
  fullName?: string;
  phone?: string;
}

function isActiveReservation(reservation: Reservation): boolean {
  return ACTIVE_STATUSES.has(reservation.status);
}

export function AccountPage() {
  const { user, logout, updateProfile } = useAuth();
  const { notify, demoEpoch } = useAppOutletContext();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const reservationsView = location.pathname.endsWith('/reservations');
  const isCustomer = user?.role === 'customer';
  const canViewReservations = Boolean(isCustomer);

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [profileErrors, setProfileErrors] = useState<ProfileErrors>({});
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(canViewReservations);
  const [reservationsError, setReservationsError] = useState<string | null>(null);
  const [reservationsRetry, setReservationsRetry] = useState(0);
  const [reservationFilter, setReservationFilter] = useState<ReservationFilter>('all');
  const [payingRef, setPayingRef] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const initialFilter = searchParams.get('filter');
  useEffect(() => {
    if (initialFilter === 'active' || initialFilter === 'past' || initialFilter === 'all') {
      setReservationFilter(initialFilter);
    }
  }, [initialFilter]);

  useEffect(() => {
    setFullName(user?.full_name ?? '');
    setPhone(user?.phone ?? '');
  }, [user?.id, user?.full_name, user?.phone]);

  useEffect(() => {
    if (!canViewReservations) {
      setReservations([]);
      setReservationsLoading(false);
      return;
    }
    let cancelled = false;
    setReservationsLoading(true);
    setReservationsError(null);
    api
      .listMyReservations()
      .then((list) => {
        if (!cancelled) setReservations(list);
      })
      .catch((error) => {
        if (!cancelled) setReservationsError(getErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setReservationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewReservations, demoEpoch, reservationsRetry]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) return;

    const nextErrors: ProfileErrors = {};
    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const cleanPhone = phone.trim().replace(/\s+/g, ' ');
    if (cleanName.length < 2) {
      nextErrors.fullName = 'Enter your full name (at least 2 characters).';
    }
    if (cleanPhone && !PHONE_PATTERN.test(cleanPhone)) {
      nextErrors.phone = 'Enter a valid phone number using digits and phone symbols.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setProfileErrors(nextErrors);
      setProfileError('Please fix the highlighted fields.');
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else phoneRef.current?.focus();
      return;
    }

    setSavingProfile(true);
    setProfileErrors({});
    setProfileError(null);
    setProfileSaved(false);
    try {
      await updateProfile({ full_name: cleanName, phone: cleanPhone || null });
      setProfileSaved(true);
      notify('Profile saved.', 'success');
    } catch (error) {
      setProfileError(getErrorMessage(error));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSignOut() {
    await logout();
    notify('Signed out.', 'info');
    navigate('/');
  }

  async function handlePay(reservation: Reservation) {
    if (payingRef) return;
    setPayingRef(reservation.reference);
    setActionError(null);
    try {
      const response = await api.payReservation(reservation.reference);
      if (response.checkout_url) {
        window.location.assign(response.checkout_url);
        return;
      }
      setActionError('We could not start the payment. Please try again.');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'manual_payment') {
        setActionError(
          'This reservation collects the deposit in store, so no online payment is needed.',
        );
      } else {
        setActionError(getErrorMessage(error));
      }
    } finally {
      setPayingRef(null);
    }
  }

  if (!user) {
    return (
      <div className="page page--customer account-page">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  const roleClass =
    user.role === 'retailer' ? 'page--retailer' : user.role === 'admin' ? 'page--admin' : 'page--customer';
  const activeCount = reservations.filter(isActiveReservation).length;
  const pastCount = reservations.length - activeCount;
  const filteredReservations = reservations.filter((reservation) => {
    if (reservationFilter === 'active') return isActiveReservation(reservation);
    if (reservationFilter === 'past') return !isActiveReservation(reservation);
    return true;
  });

  const heading = reservationsView ? 'My reservations' : 'Account settings';

  return (
    <div className={cx('page account-page', roleClass)}>
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Your account</p>
          <h1>{heading}</h1>
          <p className="lede">
            {reservationsView
              ? 'Track your holds, pay a deposit, and open your pickup code.'
              : 'Keep your contact details up to date and review your reservations.'}
          </p>
        </div>
        {user.role !== 'customer' && (
          <Link to={homeForRole(user.role)} className="btn btn--ghost">
            Back to workspace
          </Link>
        )}
      </div>

      <div className="account-identity">
        <span className="user-chip__avatar user-chip__avatar--lg" aria-hidden="true">
          {user.full_name
            .split(/\s+/)
            .filter(Boolean)
            .map((part) => part[0])
            .slice(0, 2)
            .join('')
            .toUpperCase()}
        </span>
        <div>
          <strong>{user.full_name}</strong>
          <span>{user.email}</span>
          {user.location && <span>{user.location.store_name} · {user.location.city}</span>}
        </div>
        <RoleBadge role={user.role} />
      </div>

      <nav className="workspace-tabs account-tabs" aria-label="Account sections">
        <NavLink
          to="/account"
          end
          className={({ isActive }) => cx('workspace-tab', isActive && 'is-active')}
        >
          <UserRound size={16} aria-hidden="true" />
          Profile
        </NavLink>
        {canViewReservations && (
          <NavLink
            to="/account/reservations"
            className={({ isActive }) => cx('workspace-tab', isActive && 'is-active')}
          >
            <ReceiptText size={16} aria-hidden="true" />
            My reservations
            {activeCount > 0 && <span className="workspace-tab__count">{activeCount}</span>}
          </NavLink>
        )}
      </nav>
      <div className="account-layout">
        {!reservationsView && (
          <section className="profile-card" aria-labelledby="profile-title">
            <div className="profile-card__head">
              <p className="eyebrow">Profile</p>
              <h2 id="profile-title">Your details</h2>
            </div>
            <form className="profile-form" onSubmit={handleSaveProfile} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="account-full-name">
                  Full name
                </label>
                <input
                  ref={fullNameRef}
                  id="account-full-name"
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    setProfileSaved(false);
                    setProfileErrors((current) => ({ ...current, fullName: undefined }));
                  }}
                  aria-invalid={Boolean(profileErrors.fullName)}
                  aria-describedby={profileErrors.fullName ? 'account-full-name-error' : undefined}
                />
                {profileErrors.fullName && (
                  <p className="field__error" id="account-full-name-error">
                    {profileErrors.fullName}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="account-email">
                  Email
                </label>
                <input
                  id="account-email"
                  type="email"
                  value={user.email}
                  readOnly
                  aria-describedby="account-email-hint"
                />
                <p className="field__hint" id="account-email-hint">
                  Contact FloorFinder support to change the email on your account.
                </p>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="account-phone">
                  Phone (optional)
                </label>
                <input
                  ref={phoneRef}
                  id="account-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    setProfileSaved(false);
                    setProfileErrors((current) => ({ ...current, phone: undefined }));
                  }}
                  aria-invalid={Boolean(profileErrors.phone)}
                  aria-describedby={profileErrors.phone ? 'account-phone-error' : 'account-phone-hint'}
                  placeholder="(416) 555-0123"
                />
                {profileErrors.phone ? (
                  <p className="field__error" id="account-phone-error">
                    {profileErrors.phone}
                  </p>
                ) : (
                  <p className="field__hint" id="account-phone-hint">
                    Used by the store if there is a question about your pickup.
                  </p>
                )}
              </div>

              {profileError && (
                <div className="inline-error" role="alert">
                  <p>{profileError}</p>
                </div>
              )}

              {profileSaved && !profileError && (
                <p className="form-success" role="status">
                  Profile saved.
                </p>
              )}

              <div className="profile-actions">
                <button type="submit" className="btn btn--primary" disabled={savingProfile}>
                  {savingProfile ? (
                    <>
                      <span className="spinner spinner--sm" aria-hidden="true" />
                      Saving...
                    </>
                  ) : (
                    'Save changes'
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--danger-ghost"
                  onClick={handleSignOut}
                >
                  <LogOut size={16} aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </form>
            <p className="profile-note">
              Need to change your password?{' '}
              <Link to="/forgot-password" className="text-link">
                Reset it by email
              </Link>
              .
            </p>
          </section>
        )}

        {canViewReservations && (
          <section className="account-reservations" aria-labelledby="account-reservations-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Your holds and pickups</p>
                <h2 id="account-reservations-title">My reservations</h2>
              </div>
              <Link to="/" className="section-heading__link">
                Find flooring
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            <div className="filter-chips" role="group" aria-label="Filter reservations">
              <button
                type="button"
                className={cx('chip-button', reservationFilter === 'all' && 'is-active')}
                aria-pressed={reservationFilter === 'all'}
                onClick={() => setReservationFilter('all')}
              >
                All <span className="chip-button__count">{reservations.length}</span>
              </button>
              <button
                type="button"
                className={cx('chip-button', reservationFilter === 'active' && 'is-active')}
                aria-pressed={reservationFilter === 'active'}
                onClick={() => setReservationFilter('active')}
              >
                Active <span className="chip-button__count">{activeCount}</span>
              </button>
              <button
                type="button"
                className={cx('chip-button', reservationFilter === 'past' && 'is-active')}
                aria-pressed={reservationFilter === 'past'}
                onClick={() => setReservationFilter('past')}
              >
                Past <span className="chip-button__count">{pastCount}</span>
              </button>
            </div>

            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}

            {reservationsLoading && <LoadingState label="Loading your reservations..." />}

            {!reservationsLoading && reservationsError && (
              <ErrorState
                title="Could not load your reservations."
                message={reservationsError}
                onRetry={() => setReservationsRetry((token) => token + 1)}
              />
            )}

            {!reservationsLoading && !reservationsError && reservations.length === 0 && (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <ReceiptText size={26} />
                </span>
                <h2>No reservations yet.</h2>
                <p>
                  When you reserve flooring, it will appear here with your pickup code and payment
                  status.
                </p>
                <div className="empty-state__actions">
                  <Link to="/" className="btn btn--primary">
                    Find flooring
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}

            {!reservationsLoading &&
              !reservationsError &&
              reservations.length > 0 &&
              filteredReservations.length === 0 && (
                <div className="empty-state">
                  <h2>No {reservationFilter} reservations.</h2>
                  <p>Try another filter to see the rest of your reservations.</p>
                  <div className="empty-state__actions">
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={() => setReservationFilter('all')}
                    >
                      Show all reservations
                    </button>
                  </div>
                </div>
              )}

            {!reservationsLoading &&
              !reservationsError &&
              filteredReservations.length > 0 && (
                <div className="reservation-card-list">
                  {filteredReservations.map((reservation) => {
                    const paying = payingRef === reservation.reference;
                    return (
                      <article className="reservation-card" key={reservation.reference}>
                        <div className="reservation-card__media">
                          <img
                            src={reservation.offer.image_url}
                            alt={`${reservation.offer.name} flooring`}
                            width={900}
                            height={900}
                          />
                        </div>
                        <div className="reservation-card__body">
                          <div className="reservation-card__top">
                            <div className="reservation-card__ident">
                              <span className="reservation-card__ref">{reservation.reference}</span>
                              <h3>{reservation.offer.name}</h3>
                              <p>
                                {reservation.offer.store_name} · {reservation.offer.city}
                              </p>
                            </div>
                            <div className="reservation-card__badges">
                              <StatusBadge status={reservation.status} />
                              <PaymentBadge status={reservation.payment_status} />
                            </div>
                          </div>

                          <dl className="reservation-card__meta">
                            <div>
                              <dt>Boxes</dt>
                              <dd>{reservation.quantity_boxes}</dd>
                            </div>
                            <div>
                              <dt>Whole-box total</dt>
                              <dd>{formatMoney(reservation.project_total)}</dd>
                            </div>
                            <div>
                              <dt>Deposit</dt>
                              <dd>{formatMoney(reservation.deposit_amount)}</dd>
                            </div>
                            <div>
                              <dt>Created</dt>
                              <dd>{formatLongDate(reservation.created_at)}</dd>
                            </div>
                          </dl>

                          {reservation.status === 'pending_payment' && reservation.expires_at && (
                            <p className="reservation-card__note">
                              <Clock size={14} aria-hidden="true" />
                              Hold ends {formatDateTime(reservation.expires_at)} (
                              {timeLeftLabel(reservation.expires_at)} left).
                            </p>
                          )}
                          {reservation.status === 'pending_payment' &&
                            reservation.payment_status === 'failed' && (
                              <p className="reservation-card__note reservation-card__note--danger">
                                Payment was not completed. No charge was kept on this hold.
                              </p>
                            )}
                          {reservation.status === 'reserved' &&
                            reservation.payment_status === 'not_required' && (
                              <p className="reservation-card__note">
                                Deposit {formatMoney(reservation.deposit_amount)} is collected in
                                store at pickup.
                              </p>
                            )}
                          {reservation.status === 'expired' &&
                            (reservation.payment_status === 'paid' ||
                              reservation.payment_status === 'refund_pending') && (
                              <p className="reservation-card__note reservation-card__note--danger">
                                Payment arrived after the hold expired. Refund your{' '}
                                {formatMoney(reservation.deposit_amount)} deposit from the
                                reservation page.
                              </p>
                            )}
                          {reservation.status === 'expired' &&
                            reservation.payment_status === 'refunded' && (
                              <p className="reservation-card__note">
                                The hold expired and {formatMoney(reservation.deposit_amount)} was
                                refunded.
                              </p>
                            )}
                          {reservation.status === 'expired' &&
                            reservation.payment_status !== 'paid' &&
                            reservation.payment_status !== 'refund_pending' &&
                            reservation.payment_status !== 'refunded' && (
                              <p className="reservation-card__note">
                                The hold expired because the deposit was not paid. The boxes were
                                released.
                              </p>
                            )}
                          {reservation.status === 'cancelled' &&
                            reservation.payment_status === 'paid' && (
                              <p className="reservation-card__note reservation-card__note--danger">
                                Payment arrived after cancellation. Refund your{' '}
                                {formatMoney(reservation.deposit_amount)} deposit from the
                                reservation page.
                              </p>
                            )}
                          {reservation.status === 'cancelled' &&
                            reservation.payment_status === 'refund_pending' && (
                              <p className="reservation-card__note">
                                Cancelled. Your {formatMoney(reservation.deposit_amount)} refund is
                                being processed (3-5 business days).
                              </p>
                            )}
                          {reservation.status === 'cancelled' &&
                            reservation.payment_status === 'refunded' && (
                              <p className="reservation-card__note">
                                Cancelled and refunded {formatMoney(reservation.deposit_amount)}
                                {reservation.refunded_at
                                  ? ` on ${formatLongDate(reservation.refunded_at)}`
                                  : ''}
                                .
                              </p>
                            )}

                          <div className="reservation-card__actions">
                            {reservation.status === 'pending_payment' ? (
                              <button
                                type="button"
                                className="btn btn--primary"
                                onClick={() => handlePay(reservation)}
                                disabled={paying}
                              >
                                {paying ? (
                                  <>
                                    <span className="spinner spinner--sm" aria-hidden="true" />
                                    Starting payment...
                                  </>
                                ) : (
                                  <>
                                    <CreditCard size={16} aria-hidden="true" />
                                    {reservation.payment_status === 'failed'
                                      ? 'Try payment again'
                                      : `Pay ${formatMoney(reservation.deposit_amount)} deposit`}
                                  </>
                                )}
                              </button>
                            ) : reservation.status === 'reserved' ? (
                              <Link
                                to={`/reservation/${reservation.reference}`}
                                className="btn btn--primary"
                              >
                                Show pickup code
                                <ArrowRight size={16} aria-hidden="true" />
                              </Link>
                            ) : (
                              <Link
                                to={`/reservation/${reservation.reference}`}
                                className="btn btn--ghost"
                              >
                                View details
                              </Link>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
          </section>
        )}
      </div>
    </div>
  );
}