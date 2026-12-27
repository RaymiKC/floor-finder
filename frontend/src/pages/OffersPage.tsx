import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Clock,
  Info,
  MapPin,
  Package,
  Store,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ErrorState } from '../components/AsyncState';
import { api, getErrorMessage } from '../lib/api';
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
import type { SearchResponse, SortOption } from '../types';

function OffersSkeleton() {
  return (
    <div className="offers-grid" aria-hidden="true">
      {[0, 1, 2].map((item) => (
        <div className="offer-card offer-card--skeleton" key={item}>
          <div className="skeleton skeleton--media" />
          <div className="offer-card__body">
            <div className="skeleton skeleton--line skeleton--w60" />
            <div className="skeleton skeleton--line skeleton--w40" />
            <div className="skeleton skeleton--line skeleton--w80" />
            <div className="skeleton skeleton--button" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function OffersPage() {
  const { demoEpoch } = useAppOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const values = parseSearchValues(searchParams);
  const sort = parseSortParam(searchParams);
  const requestKey = searchParams.toString();
  const editSearchPath = `/?${searchValuesToParams(values).toString()}`;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .searchOffers({
        city: values.city,
        flooring_type: values.type,
        area_sqft: values.area,
        waste_percent: values.waste,
        sort,
      })
      .then((response) => {
        if (!cancelled) setData(response);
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
  }, [requestKey, demoEpoch, retryToken]);

  function handleSortChange(nextSort: SortOption) {
    setSearchParams(searchValuesToParams(values, nextSort), { replace: true });
  }

  const criteria = data?.criteria;
  const resultCount = data?.result_count ?? 0;
  const requiredBoxes =
    criteria?.required_boxes ??
    Math.max(1, Math.ceil((values.area * (100 + values.waste)) / 100 / 25));
  const sqftWithWaste = criteria?.sqft_with_waste ?? (values.area * (100 + values.waste)) / 100;

  const heading = loading
    ? 'Finding lots for your project...'
    : error
      ? 'We could not load offers.'
      : resultCount > 0
        ? `${resultCount} ${resultCount === 1 ? 'lot is' : 'lots are'} ready for your project.`
        : 'No single lot covers this project yet.';

  const liveMessage = loading
    ? 'Loading offers...'
    : error
      ? 'We could not load offers.'
      : resultCount > 0
        ? `${resultCount} ${resultCount === 1 ? 'offer' : 'offers'} found.`
        : 'No offers found for this project.';

  return (
    <div className="page page--customer offers-page">
      <Link to={editSearchPath} className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        Edit search
      </Link>

      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Step 2 of 3 · Compare offers</p>
          <h1>{heading}</h1>
          <p className="lede">
            {requiredBoxes} {requiredBoxes === 1 ? 'box' : 'boxes'} ·{' '}
            {formatSqft(sqftWithWaste)} sq. ft. with {percentLabel(values.waste)} extra ·{' '}
            {values.city}
          </p>
        </div>

        <label className="sort-field">
          <span className="sort-field__label">Sort by</span>
          <span className="select-control select-control--sm">
            <select
              aria-label="Sort offers"
              value={sort}
              onChange={(event) => handleSortChange(event.target.value as SortOption)}
            >
              <option value="price">Lowest total</option>
              <option value="availability">Most stock available</option>
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
      </div>

      <div className="search-summary" aria-label="Current search criteria">
        <span className="summary-chip">
          <MapPin size={14} aria-hidden="true" />
          {values.city}
        </span>
        <span className="summary-chip">{values.type}</span>
        <span className="summary-chip">{formatNumber(values.area)} sq. ft. project</span>
        <span className="summary-chip">{percentLabel(values.waste)} waste extra</span>
        <span className="summary-chip summary-chip--accent">{requiredBoxes} boxes needed</span>
      </div>

      <div className="helper-links">
        <Link to="/stores" className="helper-link">
          <Store size={15} aria-hidden="true" />
          Browse by store
        </Link>
        <Link to="/how-it-works" className="helper-link">
          <Info size={15} aria-hidden="true" />
          How reservations work
        </Link>
      </div>

      <div className="sr-only" role="status" aria-live="polite">
        {liveMessage}
      </div>

      {loading && <OffersSkeleton />}

      {!loading && error && (
        <ErrorState
          title="Offers are taking a moment."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !error && data && resultCount === 0 && (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <Package size={26} />
          </span>
          <h2>No single lot has enough boxes for this project.</h2>
          <p>
            Try a smaller project area, another flooring type, or a nearby pickup city. We only
            show lots that can cover the full order from one store.
          </p>
          <div className="empty-state__actions">
            <Link to={editSearchPath} className="btn btn--primary">
              Adjust search
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link to="/stores" className="btn btn--ghost">
              Browse stores
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && data && resultCount > 0 && (
        <div className="offers-grid">
          {data.offers.map((offer) => (
            <article className="offer-card" key={offer.id}>
              <div className="offer-card__media">
                <img
                  src={offer.image_url}
                  alt={`${offer.name} flooring`}
                  width={900}
                  height={900}
                />
                <div className="offer-card__badges">
                  {offer.lowest_total && <span className="badge badge--forest">Lowest total</span>}
                  <span className="badge badge--light">{offer.deal_tag}</span>
                </div>
                <span className="offer-card__availability">
                  <span className="live-dot" aria-hidden="true" />
                  {offer.available_boxes} boxes available
                </span>
              </div>

              <div className="offer-card__body">
                <div className="offer-card__title-row">
                  <div>
                    <h2>{offer.name}</h2>
                    <p>
                      {offer.store_name} · {offer.city}
                    </p>
                  </div>
                  <div className="price-tag">
                    <strong>{formatPrice(offer.price_per_sqft)}</strong>
                    <span>/ sq. ft.</span>
                  </div>
                </div>

                <div className="offer-card__calc">
                  {offer.required_boxes} boxes × {offer.sqft_per_box} sq. ft. ×{' '}
                  {formatPrice(offer.price_per_sqft)}
                </div>

                <div className="offer-card__total-row">
                  <div>
                    <span>Whole-box total</span>
                    <strong className="price">{formatMoney(offer.project_total)}</strong>
                  </div>
                  <span className="offer-card__checked">
                    <Clock size={14} aria-hidden="true" />
                    Checked {timeAgo(offer.last_stock_checked_at)}
                  </span>
                </div>

                <Link
                  to={`/offers/${offer.id}?${searchValuesToParams(values, sort).toString()}`}
                  className="btn btn--primary btn--block"
                >
                  View deal
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <p className="offer-card__deposit">
                  Reserve today for {formatMoney(offer.deposit_amount)} · balance{' '}
                  {formatMoney(offer.balance_amount)} in store
                </p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}