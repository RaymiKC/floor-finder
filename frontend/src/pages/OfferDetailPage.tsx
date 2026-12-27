import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Layers,
  LogIn,
  MapPin,
  Package,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { ApiError, api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  formatMoney,
  formatNumber,
  formatPrice,
  formatSqft,
  percentLabel,
  timeAgo,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import {
  parseSearchValues,
  parseSortParam,
  searchValuesToParams,
} from '../lib/search';
import type { OfferQuote } from '../types';

export function OfferDetailPage() {
  const { demoEpoch } = useAppOutletContext();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { offerId: offerIdParam } = useParams();
  const [searchParams] = useSearchParams();
  const offerId = Number(offerIdParam);

  const values = parseSearchValues(searchParams);
  const sort = parseSortParam(searchParams);
  const backPath = `/offers?${searchValuesToParams(values, sort).toString()}`;
  const loginNext = encodeURIComponent(`/offers/${offerIdParam}?${searchValuesToParams(values, sort).toString()}`);

  const [offer, setOffer] = useState<OfferQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!Number.isInteger(offerId) || offerId <= 0) {
      setLoading(false);
      setError('That offer link is not valid.');
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setSubmitError(null);

    api
      .getOffer(offerId, values.area, values.waste)
      .then((response) => {
        if (!cancelled) setOffer(response);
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
  }, [offerId, values.area, values.waste, demoEpoch, retryToken]);

  async function handleReserve() {
    if (!offer || !offer.can_reserve || submitting) return;
    if (!user) {
      navigate(`/login?next=${loginNext}`);
      return;
    }
    if (user.role !== 'customer') {
      logout();
      navigate(`/login?next=${loginNext}&reason=role`);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);

    try {
      const reservation = await api.createReservation({
        offer_id: offer.id,
        area_sqft: values.area,
        waste_percent: values.waste,
      });
      try {
        window.localStorage.setItem('ff_retailer_location', String(offer.location_id));
        window.localStorage.setItem('ff_last_reservation', reservation.reference);
      } catch {
        // Storage is a convenience only; the reservation itself lives on the server.
      }
      navigate(`/reservation/${reservation.reference}`, { state: { justReserved: true } });
    } catch (requestError) {
      setSubmitError(getErrorMessage(requestError));
      if (requestError instanceof ApiError && requestError.status === 409) {
        try {
          const refreshed = await api.getOffer(offer.id, values.area, values.waste);
          setOffer(refreshed);
        } catch {
          // Keep the original quote visible; the inline error explains the conflict.
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  const extraSqft = offer ? Math.max(0, offer.sqft_with_waste - values.area) : 0;

  return (
    <div className="page page--customer detail-page">
      <Link to={backPath} className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to offers
      </Link>

      {loading && <LoadingState label="Loading your offer..." />}

      {!loading && error && (
        <ErrorState
          title="We couldn't open that offer."
          message={error}
          onRetry={Number.isInteger(offerId) && offerId > 0 ? () => setRetryToken((t) => t + 1) : undefined}
        />
      )}

      {!loading && !error && offer && (
        <>
          <div className="detail-head">
            <div>
              <p className="eyebrow">Step 3 of 3 · Reserve flooring</p>
              <h1>{offer.name}</h1>
              <p className="lede">
                {offer.store_name} · {offer.city}
              </p>
            </div>
            <div className="detail-head__price">
              <span>Price per sq. ft.</span>
              <strong>{formatPrice(offer.price_per_sqft)}</strong>
            </div>
          </div>

          <div className="detail-layout">
            <div className="detail-main">
              <div className="detail-photo">
                <img src={offer.image_url} alt={`${offer.name} flooring`} width={900} height={900} />
                <div className="offer-card__badges">
                  <span className="badge badge--forest">{offer.deal_tag}</span>
                  <span className="badge badge--light">{offer.flooring_type}</span>
                </div>
                <span className="offer-card__availability">
                  <span className="live-dot" aria-hidden="true" />
                  {offer.available_boxes} boxes available
                </span>
              </div>

              <div className="detail-info-grid">
                <div className="info-tile">
                  <span className="info-tile__icon" aria-hidden="true">
                    <MapPin size={18} />
                  </span>
                  <div>
                    <span>Pickup at</span>
                    <strong>{offer.store_name}</strong>
                    <p>{offer.address}</p>
                  </div>
                </div>
                <div className="info-tile">
                  <span className="info-tile__icon" aria-hidden="true">
                    <Package size={18} />
                  </span>
                  <div>
                    <span>Available now</span>
                    <strong>{offer.available_boxes} boxes</strong>
                    <p>
                      {offer.held_boxes > 0
                        ? `${offer.held_boxes} boxes held for active reservations`
                        : 'No boxes currently on hold'}
                    </p>
                  </div>
                </div>
                <div className="info-tile">
                  <span className="info-tile__icon" aria-hidden="true">
                    <Clock size={18} />
                  </span>
                  <div>
                    <span>Last stock check</span>
                    <strong>{timeAgo(offer.last_stock_checked_at)}</strong>
                    <p>Checked by {offer.store_name}</p>
                  </div>
                </div>
                <div className="info-tile">
                  <span className="info-tile__icon" aria-hidden="true">
                    <Layers size={18} />
                  </span>
                  <div>
                    <span>Box coverage</span>
                    <strong>{offer.sqft_per_box} sq. ft. / box</strong>
                    <p>{offer.flooring_type}</p>
                  </div>
                </div>
              </div>

              <div className="notice notice--soft">
                <ShieldCheck size={19} aria-hidden="true" />
                <div>
                  <strong>Held stock is protected.</strong>
                  <p>
                    Reserving keeps these boxes at the store until pickup or cancellation. The
                    balance is paid in store when you collect your order.
                  </p>
                </div>
              </div>
            </div>

            <aside className="reserve-card" aria-labelledby="reserve-title">
              <div className="reserve-card__head">
                <p className="eyebrow">Order summary</p>
                <h2 id="reserve-title">Reserve your flooring</h2>
              </div>

              <div className="reserve-item">
                <img src={offer.image_url} alt="" aria-hidden="true" width={900} height={900} />
                <div>
                  <strong>{offer.name}</strong>
                  <span>
                    {offer.store_name} · {offer.city}
                  </span>
                </div>
              </div>

              <dl className="summary-rows">
                <div>
                  <dt>Project area</dt>
                  <dd>{formatNumber(values.area)} sq. ft.</dd>
                </div>
                <div>
                  <dt>Extra for waste</dt>
                  <dd>
                    {percentLabel(values.waste)}
                    {extraSqft > 0 ? ` (+${formatSqft(extraSqft)} sq. ft.)` : ''}
                  </dd>
                </div>
                <div>
                  <dt>Total coverage</dt>
                  <dd>{formatSqft(offer.sqft_with_waste)} sq. ft.</dd>
                </div>
                <div>
                  <dt>Whole boxes needed</dt>
                  <dd>
                    {offer.required_boxes} boxes ({offer.sqft_per_box} sq. ft. each)
                  </dd>
                </div>
                <div>
                  <dt>Price per sq. ft.</dt>
                  <dd>{formatPrice(offer.price_per_sqft)}</dd>
                </div>
              </dl>

              <div className="price-breakdown">
                <div className="price-breakdown__row price-breakdown__row--total">
                  <span>Whole-box total</span>
                  <strong className="price">{formatMoney(offer.project_total)}</strong>
                </div>
                <div className="price-breakdown__row price-breakdown__row--deposit">
                  <span>
                    5% deposit today
                    <small>Holds your boxes</small>
                  </span>
                  <strong>{formatMoney(offer.deposit_amount)}</strong>
                </div>
                <div className="price-breakdown__row">
                  <span>Balance due in store</span>
                  <strong>{formatMoney(offer.balance_amount)}</strong>
                </div>
              </div>

              {submitError && (
                <div className="inline-error" role="alert">
                  <p>{submitError}</p>
                </div>
              )}

              {!submitError && !offer.can_reserve && (
                <div className="notice notice--warning" role="status">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>
                    Only {offer.available_boxes} {offer.available_boxes === 1 ? 'box is' : 'boxes are'}{' '}
                    available; this project needs {offer.required_boxes}. Update your search or pick
                    another lot.
                  </span>
                </div>
              )}

              {user && user.role !== 'customer' && offer.can_reserve && (
                <div className="notice notice--info" role="status">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span>
                    You are signed in as {user.role === 'admin' ? 'an admin' : 'a retailer'}.
                    Reserving uses a customer account; your current session will be replaced.
                  </span>
                </div>
              )}

              <button
                type="button"
                className="btn btn--primary btn--lg btn--block"
                onClick={handleReserve}
                disabled={!offer.can_reserve || submitting}
              >
                {submitting ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    Reserving...
                  </>
                ) : !offer.can_reserve ? (
                  'Not enough boxes for this project'
                ) : !user ? (
                  <>
                    <LogIn size={18} aria-hidden="true" />
                    Sign in to reserve {formatMoney(offer.deposit_amount)}
                  </>
                ) : user.role !== 'customer' ? (
                  <>
                    Switch to a customer account
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Reserve {offer.required_boxes} boxes for {formatMoney(offer.deposit_amount)}
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>

              <p className="reserve-card__fine">
                <ShieldCheck size={14} aria-hidden="true" />
                Demo reservation · no payment is taken today
              </p>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
