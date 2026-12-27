import {
  ArrowRight,
  ChartColumn,
  CircleDollarSign,
  Clock,
  Info,
  ReceiptText,
  Store,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { StatusBadge } from '../components/StatusBadge';
import { api, getErrorMessage } from '../lib/api';
import {
  cx,
  formatDateTime,
  formatMoney,
  percentLabel,
  pluralize,
  timeAgo,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { AdminOverview } from '../types';

export function AdminPage() {
  const { demoEpoch } = useAppOutletContext();
  const [searchParams] = useSearchParams();
  const refParam = searchParams.get('ref');

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getAdminOverview()
      .then((data) => {
        if (!cancelled) setOverview(data);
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
  }, [demoEpoch, retryToken]);

  const metrics = overview?.metrics;
  const referrals = overview?.referrals ?? [];

  return (
    <div className="page page--admin admin-page">
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Owner overview</p>
          <h1>Referral earnings</h1>
          <p className="lede">
            Track every online reservation from deposit held to pickup confirmed. Commission is
            counted once, when the store completes the sale.
          </p>
        </div>
        <Link
          to={`/login?next=${encodeURIComponent('/retailer')}&reason=role`}
          className="btn btn--ghost"
        >
          <Store size={16} aria-hidden="true" />
          Open retailer workspace
        </Link>
      </div>

      {loading && <LoadingState label="Loading referral activity..." />}

      {!loading && error && (
        <ErrorState
          title="Could not load referral earnings."
          message={error}
          onRetry={() => setRetryToken((token) => token + 1)}
        />
      )}

      {!loading && !error && overview && metrics && (
        <>
          <div className="kpi-grid" aria-label="Referral summary">
            <article className="kpi-card">
              <div className="kpi-card__top">
                <span>Reservations</span>
                <span className="kpi-card__icon" aria-hidden="true">
                  <ReceiptText size={18} />
                </span>
              </div>
              <strong className="price">{metrics.total_reservations}</strong>
              <small>
                {metrics.active_reservations} active · {metrics.completed_count} completed
              </small>
            </article>

            <article className="kpi-card">
              <div className="kpi-card__top">
                <span>Completed sales</span>
                <span className="kpi-card__icon" aria-hidden="true">
                  <ChartColumn size={18} />
                </span>
              </div>
              <strong className="price">{formatMoney(metrics.completed_sales_total)}</strong>
              <small>{pluralize(metrics.completed_count, 'confirmed sale')}</small>
            </article>

            <article className="kpi-card kpi-card--accent">
              <div className="kpi-card__top">
                <span>Commission earned</span>
                <span className="kpi-card__icon" aria-hidden="true">
                  <CircleDollarSign size={18} />
                </span>
              </div>
              <strong className="price">{formatMoney(metrics.commission_earned)}</strong>
              <small>{percentLabel(overview.commission_rate * 100)} of completed sales</small>
            </article>

            <article className="kpi-card">
              <div className="kpi-card__top">
                <span>Pending commission</span>
                <span className="kpi-card__icon" aria-hidden="true">
                  <Clock size={18} />
                </span>
              </div>
              <strong className="price">{formatMoney(metrics.pending_commission)}</strong>
              <small>{pluralize(metrics.active_reservations, 'active hold')} awaiting pickup</small>
            </article>
          </div>

          <section className="referral-card" aria-labelledby="referral-activity-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Referral ledger</p>
                <h2 id="referral-activity-title">Referral activity</h2>
              </div>
              {referrals.length > 0 && (
                <span className="section-heading__note">
                  {referrals.length} {referrals.length === 1 ? 'referral' : 'referrals'} recorded
                </span>
              )}
            </div>

            {referrals.length === 0 ? (
              <div className="admin-empty">
                <span className="admin-empty__icon" aria-hidden="true">
                  <ReceiptText size={26} />
                </span>
                <h3>No referrals yet.</h3>
                <p>
                  Reserve flooring in the Customer view, then confirm the pickup in the Retailer
                  view. The referral will appear here with its sale value and commission.
                </p>
                <Link to="/" className="btn btn--primary">
                  Open customer view
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="referral-table">
                  <thead>
                    <tr>
                      <th scope="col">Referral</th>
                      <th scope="col">Store</th>
                      <th scope="col">Sale value</th>
                      <th scope="col">Commission</th>
                      <th scope="col">Status</th>
                      <th scope="col">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {referrals.map((referral) => (
                      <tr
                        key={referral.reference}
                        className={cx(referral.reference === refParam && 'is-highlighted')}
                      >
                        <td data-label="Referral">
                          <strong>{referral.reference}</strong>
                          <span>
                            {referral.offer_name} · {referral.quantity_boxes} boxes
                          </span>
                        </td>
                        <td data-label="Store">
                          <strong>{referral.store_name}</strong>
                          <span>{referral.city}</span>
                        </td>
                        <td data-label="Sale value" className="num">
                          <strong>{formatMoney(referral.project_total)}</strong>
                          <span>{formatMoney(referral.deposit_amount)} deposit</span>
                        </td>
                        <td data-label="Commission" className="num">
                          <strong>{formatMoney(referral.commission_amount)}</strong>
                          <span className={`commission-state commission-state--${referral.commission_state}`}>
                            {referral.commission_state === 'earned'
                              ? 'Earned'
                              : referral.commission_state === 'pending'
                                ? 'Pending'
                                : 'Not earned'}
                          </span>
                        </td>
                        <td data-label="Status">
                          <StatusBadge status={referral.status} />
                        </td>
                        <td data-label="Created">
                          <span>{formatDateTime(referral.created_at)}</span>
                          {referral.completed_at ? (
                            <small>Confirmed {timeAgo(referral.completed_at)}</small>
                          ) : referral.cancelled_at ? (
                            <small>Cancelled {timeAgo(referral.cancelled_at)}</small>
                          ) : (
                            <small>Awaiting pickup</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="commission-card" aria-labelledby="commission-title">
            <div className="commission-card__copy">
              <p className="eyebrow">Commission model</p>
              <h2 id="commission-title">How the 5% works.</h2>
              <p>
                The online deposit becomes FloorFinder&rsquo;s commission only after the store
                confirms pickup. Re-scanning a completed code never earns it twice.
              </p>
            </div>
            <div className="commission-flow">
              <div className="commission-step">
                <span>Sample order · Natural Oak</span>
                <strong className="price">$2,200</strong>
                <small>22 boxes × 25 sq. ft. × $4.00</small>
              </div>
              <span className="commission-arrow" aria-hidden="true">
                <ArrowRight size={18} />
              </span>
              <div className="commission-step">
                <span>Deposit held online</span>
                <strong className="price">$110</strong>
                <small>5% of the sale value</small>
              </div>
              <span className="commission-arrow" aria-hidden="true">
                <ArrowRight size={18} />
              </span>
              <div className="commission-step commission-step--accent">
                <span>Commission earned at pickup</span>
                <strong className="price">$110</strong>
                <small>Counted once on completion</small>
              </div>
            </div>
          </section>

          <div className="notice notice--soft admin-note">
            <Info size={17} aria-hidden="true" />
            <span>
              Reserved means a 5% deposit is held and the commission is still pending. Cancelled
              reservations release the hold and earn nothing.
            </span>
          </div>
        </>
      )}
    </div>
  );
}
