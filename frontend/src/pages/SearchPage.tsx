import {
  ArrowRight,
  ChevronDown,
  MapPin,
  ReceiptText,
  ScanLine,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { api, getErrorMessage } from '../lib/api';
import { useAppOutletContext } from '../lib/outlet';
import { parseSearchValues, searchValuesToParams } from '../lib/search';
import type { Meta } from '../types';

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
    body: 'Hold the boxes you need with a 5% demo deposit, then show your pickup code in store.',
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;

    const area = Number(form.area);
    if (!Number.isFinite(area) || area <= 0) {
      setFormError('Enter a project area greater than 0 sq. ft.');
      return;
    }
    if (area > 100000) {
      setFormError('Project area must be 100,000 sq. ft. or less.');
      return;
    }

    const waste = Number(form.waste);
    setFormError(null);
    navigate(
      `/offers?${searchValuesToParams({ city: form.city, type: form.type, area, waste }).toString()}`,
    );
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
              Verified local stock
            </span>
            <span>
              <ReceiptText size={16} aria-hidden="true" />
              Whole-box totals
            </span>
            <span>
              <ScanLine size={16} aria-hidden="true" />
              Reserve, then pick up
            </span>
          </div>
        </div>

        <div className="hero__visual">
          <div className="hero__photo-frame">
            <img
              src="/images/flooring/natural-oak.webp"
              alt="Warm natural oak flooring in a sunlit living room"
            />
          </div>
          <div className="hero__floating-card">
            <div className="hero__floating-top">
              <span className="live-dot" aria-hidden="true" />
              Sample lot · Verified today
            </div>
            <div className="hero__floating-row">
              <div>
                <strong>Natural Oak</strong>
                <span>Westside Floors · Mississauga</span>
              </div>
              <div className="hero__floating-price">
                <strong>$4.00</strong>
                <span>/ sq. ft.</span>
              </div>
            </div>
          </div>
          <div className="hero__accent" aria-hidden="true" />
        </div>
      </section>

      <section className="search-panel" aria-labelledby="search-panel-title">
        <div className="search-panel__head">
          <div>
            <p className="eyebrow">Start your search</p>
            <h2 id="search-panel-title">Tell us about your space.</h2>
          </div>
          <p className="search-panel__note">No account needed</p>
        </div>

        {loading && (
          <div className="search-loading" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            Loading sample stores...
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
                name="area"
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                step={1}
                value={form.area}
                onChange={(event) => setForm({ ...form, area: event.target.value })}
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
              <p className="form-error search-form__error" role="alert">
                {formError}
              </p>
            )}
          </form>
        )}
      </section>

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
      </section>
    </div>
  );
}
