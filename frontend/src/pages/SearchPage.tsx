import {
  ArrowRight,
  ChevronDown,
  Clock,
  MapPin,
  ReceiptText,
  ScanLine,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { api, getErrorMessage } from '../lib/api';
import { cx, formatPrice, formatSqft, timeAgo } from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import {
  DEFAULT_AREA,
  DEFAULT_WASTE,
  parseSearchValues,
  searchValuesToParams,
} from '../lib/search';
import type { Meta, OfferQuote } from '../types';

interface SearchFormState {
  city: string;
  type: string;
  area: string;
  waste: string;
}

const HOW_IT_WORKS = [
  {
    number: '01',
    title: 'Search local stock',
    body: 'Tell us your city, flooring type, project area and how much extra to allow for waste.',
    icon: Search,
  },
  {
    number: '02',
    title: 'Compare real totals',
    body: 'See the whole-box project total from each nearby store, not just the price per square foot.',
    icon: ReceiptText,
  },
  {
    number: '03',
    title: 'Reserve and pick up',
    body: 'Hold the boxes with a 5% deposit, then show your one-time pickup code in store.',
    icon: ScanLine,
  },
];

export function SearchPage() {
  const { demoEpoch } = useAppOutletContext();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [form, setForm] = useState<SearchFormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [featured, setFeatured] = useState<OfferQuote[]>([]);
  const areaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    api
      .getMeta()
      .then((data) => {
        if (cancelled) return;
        setMeta(data);
        setForm((current) => {
          if (current) return current;
          const initial = parseSearchValues(searchParams, data);
          return {
            city: initial.city,
            type: initial.type,
            area: String(initial.area),
            waste: String(initial.waste),
          };
        });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(getErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [demoEpoch, retryToken]);

  useEffect(() => {
    if (!meta) return;
    let cancelled = false;
    const defaults = parseSearchValues(searchParams, meta);
    api
      .searchOffers({
        city: defaults.city,
        flooring_type: defaults.type,
        area_sqft: DEFAULT_AREA,
        waste_percent: DEFAULT_WASTE,
        sort: 'price',
      })
      .then((response) => {
        if (!cancelled) setFeatured(response.offers.slice(0, 3));
      })
      .catch(() => {
        if (!cancelled) setFeatured([]);
      });
    return () => {
      cancelled = true;
    };
    // Search params are only read once for the landing preview.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta, demoEpoch]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;

    const area = Number(form.area);
    if (!Number.isFinite(area) || area <= 0) {
      setFormError('Enter a project area greater than 0 sq. ft.');
      areaRef.current?.focus();
      return;
    }
    if (area > 100000) {
      setFormError('Project area must be 100,000 sq. ft. or less.');
      areaRef.current?.focus();
      return;
    }

    const waste = Number(form.waste);
    setFormError(null);
    navigate(
      `/offers?${searchValuesToParams({ city: form.city, type: form.type, area, waste }).toString()}`,
    );
  }

  const heroOffer = featured[0] ?? null;
  const defaultCity = meta?.cities[0] ?? form?.city ?? '';
  const defaultType = meta?.flooring_types[0] ?? form?.type ?? '';
  const stores = meta?.stores ?? [];

  function browseLink(overrides: { city?: string; type?: string }) {
    const values = {
      city: overrides.city ?? defaultCity,
      type: overrides.type ?? defaultType,
      area: DEFAULT_AREA,
      waste: DEFAULT_WASTE,
    };
    return `/offers?${searchValuesToParams(values).toString()}`;
  }

  return (
    <div className="page page--customer search-page">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__copy">
          <p className="eyebrow">
            <span className="eyebrow__dot" aria-hidden="true" />
            Local flooring. Better prices.
          </p>
          <h1 id="hero-title">
            Find your perfect floor, <em>right around the corner.</em>
          </h1>
          <p className="hero__lede">
            Compare clearance and in-stock flooring from local stores. See the whole-box total up
            front, then hold your favourite with a 5% deposit.
          </p>
          <div className="hero__proof">
            <span>
              <ShieldCheck size={16} aria-hidden="true" />
              Real stock checked by the store
            </span>
            <span>
              <ReceiptText size={16} aria-hidden="true" />
              Whole-box totals before tax
            </span>
            <span>
              <ScanLine size={16} aria-hidden="true" />
              5% deposit holds your boxes
            </span>
            <span>
              <Clock size={16} aria-hidden="true" />
              One-time pickup code at the store
            </span>
          </div>
        </div>

        <div className="hero__visual">
          <div className="hero__photo-frame">
            <img
              src={heroOffer?.image_url ?? '/images/flooring/natural-oak.webp'}
              alt={
                heroOffer
                  ? `${heroOffer.name} flooring from ${heroOffer.store_name}`
                  : 'Warm natural oak flooring in a sunlit living room'
              }
            />
          </div>
          {heroOffer && (
            <div className="hero__floating-card">
              <div className="hero__floating-top">
                <span className="live-dot" aria-hidden="true" />
                Featured lot · Checked {timeAgo(heroOffer.last_stock_checked_at)}
              </div>
              <div className="hero__floating-row">
                <div>
                  <strong>{heroOffer.name}</strong>
                  <span>
                    {heroOffer.store_name} · {heroOffer.city}
                  </span>
                </div>
                <div className="hero__floating-price">
                  <strong>{formatPrice(heroOffer.price_per_sqft)}</strong>
                  <span>/ sq. ft.</span>
                </div>
              </div>
            </div>
          )}
          <div className="hero__accent" aria-hidden="true" />
        </div>
      </section>

      <section className="search-panel" aria-labelledby="search-panel-title">
        <div className="search-panel__head">
          <div>
            <p className="eyebrow">Start your search</p>
            <h2 id="search-panel-title">Tell us about your space.</h2>
          </div>
          <p className="search-panel__note">Browse without an account. Sign in when you reserve.</p>
        </div>

        {loading && (
          <div className="search-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            Loading store options...
          </div>
        )}

        {!loading && loadError && (
          <div className="inline-error" role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setRetryToken((token) => token + 1)}
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !loadError && meta && form && (
          <form className="search-form" onSubmit={handleSubmit} noValidate>
            <label className="field">
              <span className="field__label">
                <MapPin size={14} aria-hidden="true" />
                Pickup city
              </span>
              <span className="select-control">
                <select
                  name="city"
                  value={form.city}
                  onChange={(event) => setForm({ ...form, city: event.target.value })}
                >
                  {meta.cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </label>

            <label className="field">
              <span className="field__label">Flooring type</span>
              <span className="select-control">
                <select
                  name="type"
                  value={form.type}
                  onChange={(event) => setForm({ ...form, type: event.target.value })}
                >
                  {meta.flooring_types.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </label>

            <label className="field">
              <span className="field__label">Area (sq. ft.)</span>
              <input
                ref={areaRef}
                name="area"
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                step={1}
                value={form.area}
                onChange={(event) => {
                  setForm({ ...form, area: event.target.value });
                  if (formError) setFormError(null);
                }}
                aria-invalid={Boolean(formError)}
                aria-describedby={formError ? 'search-area-error' : undefined}
                placeholder="500"
              />
            </label>

            <label className="field">
              <span className="field__label">Extra for waste</span>
              <span className="select-control">
                <select
                  name="waste"
                  value={form.waste}
                  onChange={(event) => setForm({ ...form, waste: event.target.value })}
                >
                  {meta.waste_options.map((waste) => (
                    <option key={waste} value={waste}>
                      {waste}%
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </label>

            <button type="submit" className="btn btn--primary search-form__submit">
              Find flooring
              <ArrowRight size={18} aria-hidden="true" />
            </button>

            {formError && (
              <p id="search-area-error" className="form-error search-form__error" role="alert">
                {formError}
              </p>
            )}
          </form>
        )}
      </section>

      <div className="search-extra">
        {meta && (meta.cities.length > 1 || meta.flooring_types.length > 1) && (
          <section className="browse-section" aria-labelledby="browse-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Quick browse</p>
                <h2 id="browse-title">Browse by city or type</h2>
              </div>
            </div>
            {meta.cities.length > 1 && (
              <div className="browse-group">
                <span className="browse-group__label">Cities</span>
                <div className="browse-chips">
                  {meta.cities.map((city) => (
                    <Link key={city} to={browseLink({ city })} className="browse-chip">
                      <MapPin size={14} aria-hidden="true" />
                      {city}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {meta.flooring_types.length > 1 && (
              <div className="browse-group">
                <span className="browse-group__label">Flooring types</span>
                <div className="browse-chips">
                  {meta.flooring_types.map((type) => (
                    <Link key={type} to={browseLink({ type })} className="browse-chip">
                      {type}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {featured.length > 0 && (
          <section className="featured-section" aria-labelledby="featured-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Clearance near you</p>
                <h2 id="featured-title">In-stock lots ready to reserve</h2>
              </div>
              <Link
                to={browseLink({})}
                className="section-heading__link"
              >
                See all offers
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <div className="featured-grid">
              {featured.map((offer) => (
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
                        <h3>{offer.name}</h3>
                        <p>
                          {offer.store_name} · {offer.city}
                        </p>
                      </div>
                      <div className="price-tag">
                        <strong>{formatPrice(offer.price_per_sqft)}</strong>
                        <span>/ sq. ft.</span>
                      </div>
                    </div>
                    <p className="featured-card__meta">
                      {formatSqft(offer.sqft_per_box)} sq. ft. per box · {offer.flooring_type}
                    </p>
                    <Link
                      to={`/offers/${offer.id}?${searchValuesToParams({
                        city: offer.city,
                        type: offer.flooring_type,
                        area: DEFAULT_AREA,
                        waste: DEFAULT_WASTE,
                      }).toString()}`}
                      className="btn btn--primary btn--block"
                    >
                      View offer
                      <ArrowRight size={17} aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {stores.length > 0 && (
          <section className="stores-teaser" aria-labelledby="stores-teaser-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Local stores</p>
                <h2 id="stores-teaser-title">Stores near you</h2>
              </div>
              <Link to="/stores" className="section-heading__link">
                Browse all stores
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <div className="stores-teaser__grid">
              {stores.slice(0, 3).map((store) => (
                <Link
                  key={store.id}
                  to={`/stores/${store.slug}`}
                  className={cx('store-mini-card')}
                >
                  <span className="store-mini-card__icon" aria-hidden="true">
                    <Store size={18} />
                  </span>
                  <div>
                    <strong>{store.store_name}</strong>
                    <span>{store.city}</span>
                    <small>
                      {store.lot_count} {store.lot_count === 1 ? 'lot' : 'lots'} available
                      {store.hours ? ` · ${store.hours}` : ''}
                    </small>
                  </div>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="for-stores-band" aria-labelledby="for-stores-band-title">
          <div>
            <p className="eyebrow">For stores</p>
            <h2 id="for-stores-band-title">Have clearance stock? List it on FloorFinder.</h2>
            <p>
              No listing fee. A 5% commission applies only when a pickup is completed. Local
              shoppers see the real whole-box total before they reserve.
            </p>
          </div>
          <Link to="/for-stores" className="btn btn--primary">
            For stores
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      </div>

      <section className="how-section" aria-labelledby="how-title">
        <div className="section-intro">
          <p className="eyebrow">How it works</p>
          <h2 id="how-title">From search to pickup in three simple steps.</h2>
        </div>
        <div className="how-grid">
          {HOW_IT_WORKS.map((step) => {
            const Icon = step.icon;
            return (
              <article className="how-step" key={step.number}>
                <div className="how-step__top">
                  <span className="how-step__icon">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <span className="how-step__number">{step.number}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            );
          })}
        </div>
        <div className="how-section__footer">
          <Link to="/how-it-works" className="section-heading__link">
            See how holds, payment and pickup work
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}