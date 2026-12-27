import {
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  Navigation,
  Package,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { ApiError, api, getErrorMessage } from '../lib/api';
import {
  formatPrice,
  formatSqft,
  timeAgo,
} from '../lib/format';
import { DEFAULT_AREA, DEFAULT_WASTE, searchValuesToParams } from '../lib/search';
import type { StoreDetail } from '../types';

function getDirectionsUrl(store: StoreDetail): string {
  const query = encodeURIComponent(`${store.store_name}, ${store.address}, ${store.city}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function StorePage() {
  const { slug = '' } = useParams();
  const [store, setStore] = useState<StoreDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!slug) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotFound(false);

    api
      .getStore(slug)
      .then((response) => {
        if (!cancelled) setStore(response);
      })
      .catch((requestError) => {
        if (cancelled) return;
        if (requestError instanceof ApiError && requestError.status === 404) {
          setNotFound(true);
        } else {
          setError(getErrorMessage(requestError));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug, retryToken]);

  return (
    <div className="page page--customer store-page">
      <Link to="/stores" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        All stores
      </Link>

      {loading && <LoadingState label="Loading store..." />}

      {!loading && notFound && (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <MapPin size={26} />
          </span>
          <h2>We could not find that store.</h2>
          <p>It may have closed or moved. Browse the store directory to find another local store.</p>
          <div className="empty-state__actions">
            <Link to="/stores" className="btn btn--primary">
              Browse stores
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {!loading && !notFound && error && (
        <ErrorState
          title="Could not load this store."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !notFound && !error && store && (
        <>
          <header className="store-hero">
            <div className="store-hero__copy">
              <p className="eyebrow">Store · {store.city}</p>
              <h1>{store.store_name}</h1>
              <p className="lede">
                {store.description ||
                  `Shop clearance and in-stock flooring at ${store.store_name} in ${store.city}. Reserve online and pick up in store.`}
              </p>
              <div className="store-hero__actions">
                <a
                  className="btn btn--primary"
                  href={getDirectionsUrl(store)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Navigation size={17} aria-hidden="true" />
                  Get directions
                </a>
                <a className="btn btn--ghost" href={`tel:${store.phone.replace(/\s+/g, '')}`}>
                  <Phone size={16} aria-hidden="true" />
                  {store.phone}
                </a>
              </div>
            </div>
            <dl className="store-hero__facts">
              <div>
                <dt>
                  <MapPin size={15} aria-hidden="true" /> Address
                </dt>
                <dd>
                  {store.address}
                  <span>{store.city}</span>
                </dd>
              </div>
              {store.hours && (
                <div>
                  <dt>
                    <Clock size={15} aria-hidden="true" /> Hours
                  </dt>
                  <dd>{store.hours}</dd>
                </div>
              )}
              <div>
                <dt>
                  <Package size={15} aria-hidden="true" /> Active lots
                </dt>
                <dd>
                  {store.lots.length} {store.lots.length === 1 ? 'lot' : 'lots'} available for
                  pickup
                </dd>
              </div>
            </dl>
          </header>

          <section className="store-lots" aria-labelledby="store-lots-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Shop this store</p>
                <h2 id="store-lots-title">Available lots</h2>
              </div>
              <Link to="/" className="section-heading__link">
                Search by project size
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>

            {store.lots.length === 0 ? (
              <div className="empty-state">
                <span className="empty-state__icon" aria-hidden="true">
                  <Package size={26} />
                </span>
                <h2>No active lots at this store right now.</h2>
                <p>Check back soon, or browse other stores in the directory.</p>
                <div className="empty-state__actions">
                  <Link to="/stores" className="btn btn--primary">
                    Browse stores
                  </Link>
                </div>
              </div>
            ) : (
              <div className="offers-grid">
                {store.lots.map((lot) => {
                  const offerPath = `/offers/${lot.id}?${searchValuesToParams({
                    city: store.city,
                    type: lot.flooring_type,
                    area: DEFAULT_AREA,
                    waste: DEFAULT_WASTE,
                  }).toString()}`;
                  return (
                    <article className="offer-card" key={lot.id}>
                      <div className="offer-card__media">
                        <img
                          src={lot.image_url}
                          alt={`${lot.name} flooring`}
                          width={900}
                          height={900}
                        />
                        <div className="offer-card__badges">
                          {lot.deal_tag && <span className="badge badge--light">{lot.deal_tag}</span>}
                        </div>
                        <span className="offer-card__availability">
                          <span className="live-dot" aria-hidden="true" />
                          {lot.available_boxes} boxes available
                        </span>
                      </div>
                      <div className="offer-card__body">
                        <div className="offer-card__title-row">
                          <div>
                            <h3>{lot.name}</h3>
                            <p>{lot.flooring_type}</p>
                          </div>
                          <div className="price-tag">
                            <strong>{formatPrice(lot.price_per_sqft)}</strong>
                            <span>/ sq. ft.</span>
                          </div>
                        </div>
                        {lot.description && <p className="store-lot__desc">{lot.description}</p>}
                        <div className="offer-card__calc">
                          {formatSqft(lot.sqft_per_box)} sq. ft. per box
                          {lot.sku ? ` · SKU ${lot.sku}` : ''}
                        </div>
                        <div className="offer-card__total-row">
                          <div>
                            <span>Available</span>
                            <strong className="price">{lot.available_boxes}</strong>
                          </div>
                          <span className="offer-card__checked">
                            <Clock size={14} aria-hidden="true" />
                            Checked {timeAgo(lot.last_stock_checked_at)}
                          </span>
                        </div>
                        <Link to={offerPath} className="btn btn--primary btn--block">
                          View offer
                          <ArrowRight size={17} aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className="notice notice--soft store-note">
            <ShieldCheck size={19} aria-hidden="true" />
            <div>
              <strong>Whole-box totals, before tax.</strong>
              <p>
                Every lot is sold in whole boxes. Reserve with a 5% deposit, then pay the balance
                in store when you pick up with your one-time pickup code.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}