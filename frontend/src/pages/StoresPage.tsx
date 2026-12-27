import { ArrowRight, Clock, MapPin, Search, Store } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { api, getErrorMessage } from '../lib/api';
import { cx, formatNumber } from '../lib/format';
import type { StoreSummary } from '../types';

export function StoresPage() {
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [city, setCity] = useState<string>('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getStores()
      .then((list) => {
        if (!cancelled) setStores(list);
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
  }, [retryToken]);

  const cities = Array.from(new Set(stores.map((store) => store.city))).sort();
  const visibleStores =
    city === 'all' ? stores : stores.filter((store) => store.city === city);
  const totalLots = stores.reduce((sum, store) => sum + store.lot_count, 0);

  return (
    <div className="page page--customer stores-page">
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Store directory</p>
          <h1>Stores near you.</h1>
          <p className="lede">
            Browse local stores with clearance and in-stock flooring. Each store keeps its hours,
            address and active lots up to date.
          </p>
        </div>
        <Link to="/for-stores" className="btn btn--ghost">
          <Store size={16} aria-hidden="true" />
          For stores
        </Link>
      </div>

      {loading && <LoadingState label="Loading stores..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load stores."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !error && stores.length === 0 && (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <Store size={26} />
          </span>
          <h2>No stores are listed right now.</h2>
          <p>Check back soon, or search offers directly while stores add their stock.</p>
          <div className="empty-state__actions">
            <Link to="/" className="btn btn--primary">
              Find flooring
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && stores.length > 0 && (
        <>
          <div className="stores-summary" aria-label="Store summary">
            <span className="summary-chip">
              <Store size={14} aria-hidden="true" />
              {formatNumber(stores.length)} {stores.length === 1 ? 'store' : 'stores'}
            </span>
            <span className="summary-chip">
              <Search size={14} aria-hidden="true" />
              {formatNumber(totalLots)} active {totalLots === 1 ? 'lot' : 'lots'}
            </span>
          </div>

          {cities.length > 1 && (
            <div className="filter-chips" role="group" aria-label="Filter stores by city">
              <button
                type="button"
                className={cx('chip-button', city === 'all' && 'is-active')}
                aria-pressed={city === 'all'}
                onClick={() => setCity('all')}
              >
                All cities
              </button>
              {cities.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={cx('chip-button', city === item && 'is-active')}
                  aria-pressed={city === item}
                  onClick={() => setCity(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          )}

          <div className="store-grid">
            {visibleStores.map((store) => (
              <article className="store-card" key={store.id}>
                <div className="store-card__head">
                  <span className="store-card__icon" aria-hidden="true">
                    <Store size={20} />
                  </span>
                  <div>
                    <h2>{store.store_name}</h2>
                    <p>
                      <MapPin size={14} aria-hidden="true" />
                      {store.city}
                    </p>
                  </div>
                </div>
                {store.description && <p className="store-card__desc">{store.description}</p>}
                <dl className="store-card__meta">
                  <div>
                    <dt>Address</dt>
                    <dd>{store.address}</dd>
                  </div>
                  {store.hours && (
                    <div>
                      <dt>
                        <Clock size={13} aria-hidden="true" /> Hours
                      </dt>
                      <dd>{store.hours}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Active lots</dt>
                    <dd>
                      {store.lot_count} {store.lot_count === 1 ? 'lot' : 'lots'}
                    </dd>
                  </div>
                </dl>
                <Link to={`/stores/${store.slug}`} className="btn btn--primary btn--block">
                  View store
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}