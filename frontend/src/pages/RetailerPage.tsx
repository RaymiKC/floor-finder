import {
  Ban,
  Check,
  ChevronDown,
  Clock,
  MapPin,
  Pencil,
  QrCode,
  ScanLine,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { api, getErrorMessage } from '../lib/api';
import { cx, formatMoney, formatPrice, timeAgo } from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { LocationInfo, OfferSummary, Reservation, RetailerInventory } from '../types';

export function RetailerPage() {
  const { demoEpoch, notify } = useAppOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const locationParam = Number(searchParams.get('location'));
  const refParam = searchParams.get('ref');

  const [locations, setLocations] = useState<LocationInfo[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<number | null>(null);
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [locationsRetryToken, setLocationsRetryToken] = useState(0);

  const [inventory, setInventory] = useState<RetailerInventory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inventoryRetryToken, setInventoryRetryToken] = useState(0);

  const [editTarget, setEditTarget] = useState<OfferSummary | null>(null);
  const [editValue, setEditValue] = useState('');
  const [soldOutTarget, setSoldOutTarget] = useState<OfferSummary | null>(null);
  const [scanTarget, setScanTarget] = useState<Reservation | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLocationsLoading(true);
    setLocationsError(null);

    api
      .getLocations()
      .then((list) => {
        if (cancelled) return;
        setLocations(list);
        setSelectedLocationId((current) => {
          if (current && list.some((location) => location.id === current)) return current;
          if (Number.isInteger(locationParam) && list.some((location) => location.id === locationParam)) {
            return locationParam;
          }
          try {
            const stored = Number(window.localStorage.getItem('ff_retailer_location'));
            if (Number.isInteger(stored) && list.some((location) => location.id === stored)) {
              return stored;
            }
          } catch {
            // Fall through to the first sample location.
          }
          return list[0]?.id ?? null;
        });
      })
      .catch((requestError) => {
        if (!cancelled) setLocationsError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLocationsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [demoEpoch, locationsRetryToken]);

  useEffect(() => {
    if (!selectedLocationId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getInventory(selectedLocationId)
      .then((data) => {
        if (!cancelled) setInventory(data);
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
  }, [selectedLocationId, demoEpoch, inventoryRetryToken]);

  async function reloadInventory(locationId = selectedLocationId) {
    if (!locationId) return;
    try {
      const data = await api.getInventory(locationId);
      setInventory(data);
      setError(null);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  function handleSelectLocation(nextId: number) {
    setSelectedLocationId(nextId);
    setInventory(null);
    setSearchParams({ location: String(nextId) });
    try {
      window.localStorage.setItem('ff_retailer_location', String(nextId));
    } catch {
      // Storage is optional.
    }
  }

  function openEdit(lot: OfferSummary) {
    setEditTarget(lot);
    setEditValue(String(lot.on_hand_boxes));
    setActionError(null);
  }

  function closeEdit() {
    if (busy) return;
    setEditTarget(null);
    setActionError(null);
  }

  async function handleSaveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget || busy) return;

    const parsed = Number(editValue);
    if (editValue.trim() === '' || !Number.isInteger(parsed) || parsed < 0) {
      setActionError('Enter a whole number of boxes.');
      return;
    }
    if (parsed < editTarget.held_boxes) {
      setActionError(
        `${editTarget.held_boxes} boxes are held for active reservations and stay protected. Choose ${editTarget.held_boxes} or more.`,
      );
      return;
    }
    if (parsed > 100000) {
      setActionError('Enter 100,000 boxes or fewer.');
      return;
    }

    setBusy(true);
    setActionError(null);
    try {
      const updated = await api.updateStock(editTarget.id, parsed);
      setEditTarget(null);
      notify(
        `Stock updated for ${updated.name}: ${updated.on_hand_boxes} on hand, ${updated.held_boxes} held, ${updated.available_boxes} available.`,
      );
      await reloadInventory();
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function openSoldOut(lot: OfferSummary) {
    setSoldOutTarget(lot);
    setActionError(null);
  }

  function closeSoldOut() {
    if (busy) return;
    setSoldOutTarget(null);
    setActionError(null);
  }

  async function handleMarkSoldOut() {
    if (!soldOutTarget || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await api.markSoldOut(soldOutTarget.id);
      setSoldOutTarget(null);
      notify(
        updated.held_boxes > 0
          ? `${updated.name} marked sold out. ${updated.held_boxes} held boxes stay protected.`
          : `${updated.name} marked sold out.`,
      );
      await reloadInventory();
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  function openScan(reservation: Reservation) {
    setScanTarget(reservation);
    setActionError(null);
  }

  function closeScan() {
    if (busy) return;
    setScanTarget(null);
    setActionError(null);
  }

  async function handleConfirmSale() {
    if (!scanTarget || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const result = await api.confirmSale(scanTarget.reference);
      setScanTarget(null);
      notify(
        `Sale confirmed: ${result.reservation.quantity_boxes} boxes sold, ${result.lot.available_boxes} remaining. The hold was released.`,
      );
      await reloadInventory();
    } catch (requestError) {
      setActionError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  const allReservations = inventory?.reservations ?? [];
  const activeReservations = allReservations.filter((reservation) => reservation.status === 'reserved');
  const pastReservations = allReservations.filter((reservation) => reservation.status !== 'reserved');
  const orderedActive = refParam
    ? [...activeReservations].sort(
        (a, b) => Number(b.reference === refParam) - Number(a.reference === refParam),
      )
    : activeReservations;

  const parsedEditValue = editValue.trim() === '' ? Number.NaN : Number(editValue);
  const editPreviewAvailable =
    editTarget && Number.isFinite(parsedEditValue)
      ? Math.max(0, parsedEditValue - editTarget.held_boxes)
      : 0;

  return (
    <div className="page page--retailer retailer-page">
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Retailer workspace</p>
          <h1>Store inventory</h1>
          <p className="lede">
            Manage the boxes on hand and confirm online holds as shoppers arrive to collect.
          </p>
        </div>

        {locations.length === 1 ? (
          <div className="assigned-store">
            <span className="sort-field__label">Assigned store</span>
            <strong>
              {locations[0].store_name} — {locations[0].city}
            </strong>
          </div>
        ) : locations.length > 1 ? (
          <label className="sort-field location-field">
            <span className="sort-field__label">Store location</span>
            <span className="select-control select-control--md">
              <select
                aria-label="Store location"
                value={selectedLocationId ?? ''}
                onChange={(event) => handleSelectLocation(Number(event.target.value))}
              >
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.store_name} — {location.city}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </span>
          </label>
        ) : null}
      </div>

      {locationsLoading && <LoadingState label="Loading sample store locations..." />}

      {!locationsLoading && locationsError && (
        <ErrorState
          title="Could not load store locations."
          message={locationsError}
          onRetry={() => setLocationsRetryToken((token) => token + 1)}
        />
      )}

      {!locationsLoading && !locationsError && locations.length > 0 && (
        <>
          {inventory && (
            <div className="location-bar">
              <div className="location-bar__info">
                <span className="location-bar__icon" aria-hidden="true">
                  <MapPin size={18} />
                </span>
                <div>
                  <strong>{inventory.location.store_name}</strong>
                  <span>
                    {inventory.location.address} · {inventory.location.phone}
                  </span>
                </div>
              </div>
              <span className="location-bar__pill">
                <ShieldCheck size={15} aria-hidden="true" />
                Held stock stays protected
              </span>
            </div>
          )}

          {loading && <LoadingState label="Loading store inventory..." />}

          {!loading && error && (
            <ErrorState
              title="Could not load this store's inventory."
              message={error}
              onRetry={() => setInventoryRetryToken((token) => token + 1)}
            />
          )}

          {!loading && !error && inventory && (
            <>
              <section className="retailer-section" aria-labelledby="holds-title">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Online reservations</p>
                    <h2 id="holds-title">Waiting for pickup</h2>
                  </div>
                  {orderedActive.length > 0 && (
                    <span className="count-pill">
                      {orderedActive.length} active {orderedActive.length === 1 ? 'hold' : 'holds'}
                    </span>
                  )}
                </div>

                {orderedActive.length === 0 ? (
                  <div className="empty-strip">
                    <span className="empty-strip__icon" aria-hidden="true">
                      <QrCode size={22} />
                    </span>
                    <div className="empty-strip__text">
                      <strong>No reservations waiting at this store.</strong>
                      <p>
                        Reserve a lot in the Customer demo, then come back here to simulate scanning
                        its pickup code.
                      </p>
                    </div>
                    <Link to="/" className="btn btn--ghost">
                      Open customer view
                    </Link>
                  </div>
                ) : (
                  <div className="hold-list">
                    {orderedActive.map((reservation) => (
                      <article
                        className={cx(
                          'hold-card',
                          reservation.reference === refParam && 'is-highlighted',
                        )}
                        key={reservation.reference}
                      >
                        <div className="hold-card__main">
                          <div className="hold-card__ref-row">
                            <span className="hold-card__ref">
                              <QrCode size={15} aria-hidden="true" />
                              {reservation.reference}
                            </span>
                            <StatusBadge status={reservation.status} />
                          </div>
                          <h3>
                            {reservation.offer.name}{' '}
                            <span>· {reservation.quantity_boxes} boxes held</span>
                          </h3>
                          <p className="hold-card__meta">
                            {reservation.customer_name} · Reserved {timeAgo(reservation.created_at)}{' '}
                            · {formatMoney(reservation.deposit_amount)} deposit held
                          </p>
                          <div className="hold-card__numbers">
                            <div>
                              <span>Sale value</span>
                              <strong>{formatMoney(reservation.project_total)}</strong>
                            </div>
                            <div>
                              <span>Deposit held</span>
                              <strong>{formatMoney(reservation.deposit_amount)}</strong>
                            </div>
                            <div>
                              <span>Balance due in store</span>
                              <strong>{formatMoney(reservation.balance_amount)}</strong>
                            </div>
                          </div>
                        </div>
                        <div className="hold-card__actions">
                          <button
                            type="button"
                            className="btn btn--primary"
                            onClick={() => openScan(reservation)}
                          >
                            <ScanLine size={17} aria-hidden="true" />
                            Simulate QR scan
                          </button>
                          <Link
                            to={`/reservation/${reservation.reference}`}
                            className="btn btn--ghost"
                          >
                            View pickup pass
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section className="retailer-section" aria-labelledby="stock-title">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Live lot counts</p>
                    <h2 id="stock-title">Stock by lot</h2>
                  </div>
                  <span className="section-heading__note">
                    {inventory.lots.length} lots at {inventory.location.city}
                  </span>
                </div>

                <div className="lot-grid">
                  {inventory.lots.map((lot) => (
                    <article
                      className={cx('lot-card', lot.held_boxes > 0 && 'lot-card--has-holds')}
                      key={lot.id}
                    >
                      <div className="lot-card__top">
                        <img
                          src={lot.image_url}
                          alt={`${lot.name} flooring`}
                          width={900}
                          height={900}
                        />
                        <div className="lot-card__ident">
                          <span className="badge badge--light">{lot.deal_tag}</span>
                          <h3>{lot.name}</h3>
                          <p>
                            {lot.flooring_type} · {formatPrice(lot.price_per_sqft)} / sq. ft.
                          </p>
                        </div>
                        <span
                          className={cx(
                            'stock-pill',
                            lot.available_boxes === 0 && 'stock-pill--empty',
                          )}
                        >
                          {lot.available_boxes === 0 ? 'Sold out' : `${lot.available_boxes} available`}
                        </span>
                      </div>

                      <div className="stock-metrics" aria-label={`${lot.name} stock`}>
                        <div>
                          <span>On hand</span>
                          <strong>{lot.on_hand_boxes}</strong>
                          <small>boxes</small>
                        </div>
                        <div className={cx(lot.held_boxes > 0 && 'stock-metrics__held')}>
                          <span>Held</span>
                          <strong>{lot.held_boxes}</strong>
                          <small>boxes</small>
                        </div>
                        <div
                          className={cx(
                            lot.available_boxes > 0 ? 'stock-metrics__available' : 'stock-metrics__empty',
                          )}
                        >
                          <span>Available</span>
                          <strong>{lot.available_boxes}</strong>
                          <small>boxes</small>
                        </div>
                      </div>

                      {lot.held_boxes > 0 && (
                        <p className="lot-card__hold-note">
                          <ShieldCheck size={14} aria-hidden="true" />
                          {lot.held_boxes} boxes are held for active reservations.
                        </p>
                      )}

                      <div className="lot-card__footer">
                        <span className="lot-card__checked">
                          <Clock size={14} aria-hidden="true" />
                          Checked {timeAgo(lot.last_stock_checked_at)}
                        </span>
                        <div className="lot-card__actions">
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            onClick={() => openEdit(lot)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                            Edit quantity
                          </button>
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm btn--danger-ghost"
                            onClick={() => openSoldOut(lot)}
                            disabled={lot.available_boxes === 0}
                          >
                            <Ban size={15} aria-hidden="true" />
                            Mark sold out
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              {pastReservations.length > 0 && (
                <section className="retailer-section" aria-labelledby="activity-title">
                  <div className="section-heading">
                    <div>
                      <p className="eyebrow">Store history</p>
                      <h2 id="activity-title">Recent activity</h2>
                    </div>
                  </div>
                  <div className="activity-list">
                    {pastReservations.map((reservation) => (
                      <div
                        className={cx(
                          'activity-row',
                          reservation.reference === refParam && 'is-highlighted',
                        )}
                        key={reservation.reference}
                      >
                        <div className="activity-row__main">
                          <strong>{reservation.reference}</strong>
                          <span>
                            {reservation.offer.name} · {reservation.quantity_boxes} boxes
                          </span>
                        </div>
                        <StatusBadge status={reservation.status} />
                        <div className="activity-row__amount">
                          <span>Sale value</span>
                          <strong>{formatMoney(reservation.project_total)}</strong>
                        </div>
                        <span className="activity-row__time">
                          {reservation.status === 'completed' && reservation.completed_at
                            ? `Confirmed ${timeAgo(reservation.completed_at)}`
                            : reservation.cancelled_at
                              ? `Cancelled ${timeAgo(reservation.cancelled_at)}`
                              : timeAgo(reservation.created_at)}
                        </span>
                        {reservation.status === 'completed' && (
                          <Link
                            to={`/login?next=${encodeURIComponent(
                              `/admin?ref=${reservation.reference}`,
                            )}&reason=role`}
                            className="btn btn--ghost btn--sm"
                          >
                            View commission
                          </Link>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      <Modal open={editTarget !== null} onClose={closeEdit} labelledBy="edit-stock-title">
        {editTarget && (
          <form className="modal-body" onSubmit={handleSaveStock} noValidate>
            <p className="eyebrow">Adjust inventory</p>
            <h2 className="modal-title" id="edit-stock-title">
              Edit quantity
            </h2>
            <p className="modal-lede">
              Set the boxes on hand for <strong>{editTarget.name}</strong> at{' '}
              {editTarget.store_name}.{' '}
              {editTarget.held_boxes > 0
                ? `${editTarget.held_boxes} boxes are held for active reservations and stay protected.`
                : 'No boxes are currently held.'}
            </p>

            <label className="field field--modal">
              <span className="field__label">Boxes on hand</span>
              <input
                type="number"
                min={editTarget.held_boxes}
                max={100000}
                step={1}
                value={editValue}
                onChange={(event) => setEditValue(event.target.value)}
                autoFocus
              />
            </label>

            <div className="stock-preview">
              <span>
                Held <strong>{editTarget.held_boxes}</strong>
              </span>
              <span>
                Available after saving <strong>{editPreviewAvailable}</strong>
              </span>
            </div>

            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={closeEdit} disabled={busy}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save quantity'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={soldOutTarget !== null} onClose={closeSoldOut} labelledBy="sold-out-title">
        {soldOutTarget && (
          <div className="modal-body">
            <p className="eyebrow">Update availability</p>
            <h2 className="modal-title" id="sold-out-title">
              Mark {soldOutTarget.name} as sold out?
            </h2>
            <p className="modal-lede">
              {soldOutTarget.held_boxes > 0
                ? `Available stock will drop to 0 boxes. The ${soldOutTarget.held_boxes} held boxes stay protected for active reservations.`
                : `All ${soldOutTarget.on_hand_boxes} boxes will be marked unavailable in shopper search.`}
            </p>
            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeSoldOut}
                disabled={busy}
              >
                Keep stock
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleMarkSoldOut}
                disabled={busy}
              >
                {busy ? 'Updating...' : 'Mark sold out'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={scanTarget !== null}
        onClose={closeScan}
        labelledBy="scan-title"
        className="modal--scan"
      >
        {scanTarget && (
          <div className="modal-body">
            <p className="eyebrow">Simulated QR scan</p>
            <h2 className="modal-title" id="scan-title">
              Reservation found
            </h2>

            <div className="scan-ticket">
              <div className="scan-ticket__qr">
                <img
                  src={scanTarget.qr_code_svg}
                  alt={`QR code for ${scanTarget.reference}`}
                  width={220}
                  height={220}
                />
              </div>
              <div className="scan-ticket__info">
                <div className="scan-ticket__ref-row">
                  <strong>{scanTarget.reference}</strong>
                  <StatusBadge status={scanTarget.status} />
                </div>
                <h3>
                  {scanTarget.offer.name} · {scanTarget.quantity_boxes} boxes
                </h3>
                <p>
                  {scanTarget.customer_name} · {scanTarget.offer.store_name} ·{' '}
                  {scanTarget.offer.city}
                </p>
                <dl className="summary-rows summary-rows--compact">
                  <div>
                    <dt>Sale value</dt>
                    <dd>{formatMoney(scanTarget.project_total)}</dd>
                  </div>
                  <div>
                    <dt>Deposit held</dt>
                    <dd>{formatMoney(scanTarget.deposit_amount)}</dd>
                  </div>
                  <div>
                    <dt>Balance due in store</dt>
                    <dd>{formatMoney(scanTarget.balance_amount)}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="notice notice--info">
              <ShieldCheck size={17} aria-hidden="true" />
              <span>
                Confirming marks the sale complete, releases the hold, and records a{' '}
                {formatMoney(scanTarget.deposit_amount)} commission for FloorFinder once.
              </span>
            </div>

            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn--ghost" onClick={closeScan} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleConfirmSale}
                disabled={busy || scanTarget.status !== 'reserved'}
              >
                {busy ? (
                  'Confirming...'
                ) : (
                  <>
                    <Check size={17} aria-hidden="true" />
                    Confirm sale
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
