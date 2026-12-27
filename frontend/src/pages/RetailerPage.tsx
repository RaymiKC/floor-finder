import {
  Ban,
  Check,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Store,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { Modal } from '../components/Modal';
import { PaymentBadge, StatusBadge } from '../components/StatusBadge';
import { ApiError, api, getErrorMessage } from '../lib/api';
import { downloadBlob } from '../lib/clipboard';
import {
  cx,
  firstName,
  formatDateTime,
  formatMoney,
  formatPrice,
  normalizePickupCode,
  timeAgo,
  timeLeftLabel,
  todayStamp,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type {
  CompleteSaleResponse,
  LocationInfo,
  LotImportResult,
  LotPayload,
  Meta,
  OfferSummary,
  Reservation,
  RetailerInventory,
  StoreSummary,
} from '../types';

type RetailerTab = 'pickups' | 'catalogue' | 'store';

const TABS: Array<{ id: RetailerTab; label: string }> = [
  { id: 'pickups', label: 'Pickups' },
  { id: 'catalogue', label: 'Catalogue' },
  { id: 'store', label: 'Store profile' },
];

function parseTab(value: string | null): RetailerTab {
  if (value === 'catalogue' || value === 'store') return value;
  return 'pickups';
}

const ACTIVE_HOLD_STATUSES = new Set(['pending_payment', 'reserved']);

interface LotFormState {
  name: string;
  flooring_type: string;
  price_per_sqft: string;
  sqft_per_box: string;
  on_hand_boxes: string;
  deal_tag: string;
  image_url: string;
  description: string;
  sku: string;
  is_active: boolean;
}

type LotFormErrors = Partial<Record<keyof LotFormState, string>>;

const EMPTY_LOT_FORM: LotFormState = {
  name: '',
  flooring_type: '',
  price_per_sqft: '',
  sqft_per_box: '25',
  on_hand_boxes: '0',
  deal_tag: '',
  image_url: '',
  description: '',
  sku: '',
  is_active: true,
};

const LOT_FIELD_IDS: Record<keyof LotFormState, string> = {
  name: 'lot-name',
  flooring_type: 'lot-type',
  price_per_sqft: 'lot-price',
  sqft_per_box: 'lot-sqft',
  on_hand_boxes: 'lot-on-hand',
  deal_tag: 'lot-deal-tag',
  image_url: 'lot-image-url',
  description: 'lot-description',
  sku: 'lot-sku',
  is_active: 'lot-active',
};

const SKU_PATTERN = /^[A-Za-z0-9._-]{1,60}$/;

function isImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  return /^https?:\/\/\S+$/i.test(trimmed);
}

function depositStatusLabel(reservation: Reservation): string {
  if (reservation.payment_status === 'paid') {
    return `${formatMoney(reservation.deposit_amount)} deposit paid online`;
  }
  if (reservation.payment_status === 'not_required') {
    return `${formatMoney(reservation.deposit_amount)} deposit due in store`;
  }
  if (reservation.payment_status === 'failed') {
    return 'Deposit payment failed';
  }
  return `${formatMoney(reservation.deposit_amount)} deposit unpaid`;
}

export function RetailerPage() {
  const { demoEpoch, notify } = useAppOutletContext();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get('tab'));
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

  const [meta, setMeta] = useState<Meta | null>(null);
  const [publicStore, setPublicStore] = useState<StoreSummary | null>(null);

  const [pickupCode, setPickupCode] = useState('');
  const [pickupFieldError, setPickupFieldError] = useState<string | null>(null);
  const [pickupError, setPickupError] = useState<string | null>(null);
  const [pickupBusy, setPickupBusy] = useState(false);
  const [pickupReceipt, setPickupReceipt] = useState<CompleteSaleResponse | null>(null);
  const pickupInputRef = useRef<HTMLInputElement>(null);

  const [editStockTarget, setEditStockTarget] = useState<OfferSummary | null>(null);
  const [editStockValue, setEditStockValue] = useState('');
  const [soldOutTarget, setSoldOutTarget] = useState<OfferSummary | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<OfferSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reactivatingId, setReactivatingId] = useState<number | null>(null);

  const [lotModal, setLotModal] = useState<{ mode: 'add' | 'edit'; lot: OfferSummary | null } | null>(null);
  const [lotForm, setLotForm] = useState<LotFormState>(EMPTY_LOT_FORM);
  const [lotErrors, setLotErrors] = useState<LotFormErrors>({});
  const [lotFormError, setLotFormError] = useState<string | null>(null);
  const [lotSaving, setLotSaving] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const lotFormRef = useRef<HTMLFormElement>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<LotImportResult | null>(null);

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
            // Fall through to the first assigned location.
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
    let cancelled = false;
    api
      .getMeta()
      .then((data) => {
        if (!cancelled) setMeta(data);
      })
      .catch(() => {
        if (!cancelled) setMeta(null);
      });
    api
      .getStores()
      .then((stores) => {
        if (!cancelled) setPublicStore(stores[0] ?? null);
      })
      .catch(() => {
        if (!cancelled) setPublicStore(null);
      });
    return () => {
      cancelled = true;
    };
  }, [demoEpoch]);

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

  useEffect(() => {
    if (!inventory) return;
    let cancelled = false;
    api
      .getStores()
      .then((stores) => {
        if (cancelled) return;
        setPublicStore(stores.find((store) => store.id === inventory.location.id) ?? publicStore);
      })
      .catch(() => {
        // The public store page link is optional.
      });
    return () => {
      cancelled = true;
    };
    // Only resolve the public store when the assigned location changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventory?.location.id]);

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

  function tabPath(nextTab: RetailerTab): string {
    const params = new URLSearchParams(searchParams);
    params.set('tab', nextTab);
    return `/retailer?${params.toString()}`;
  }

  function handleSelectLocation(nextId: number) {
    setSelectedLocationId(nextId);
    setInventory(null);
    const params = new URLSearchParams(searchParams);
    params.set('location', String(nextId));
    setSearchParams(params);
    try {
      window.localStorage.setItem('ff_retailer_location', String(nextId));
    } catch {
      // Storage is optional.
    }
  }

  const storeName = inventory?.location.store_name ?? locations[0]?.store_name ?? 'your store';
  const allReservations = inventory?.reservations ?? [];
  const activeReservations = useMemo(
    () => allReservations.filter((reservation) => ACTIVE_HOLD_STATUSES.has(reservation.status)),
    [allReservations],
  );
  const pastReservations = useMemo(
    () => allReservations.filter((reservation) => !ACTIVE_HOLD_STATUSES.has(reservation.status)),
    [allReservations],
  );
  const orderedActive = refParam
    ? [...activeReservations].sort(
        (a, b) => Number(b.reference === refParam) - Number(a.reference === refParam),
      )
    : activeReservations;
  const lots = inventory?.lots ?? [];
  async function handlePickupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pickupBusy) return;
    const code = normalizePickupCode(pickupCode);
    if (code.length !== 8) {
      setPickupFieldError('Enter the 8-character pickup code from the customer.');
      setPickupError(null);
      pickupInputRef.current?.focus();
      return;
    }
    setPickupBusy(true);
    setPickupFieldError(null);
    setPickupError(null);
    try {
      const result = await api.confirmPickup(code);
      setPickupReceipt(result);
      setPickupCode('');
      notify(`Pickup confirmed for ${result.reservation.reference}.`, 'success');
      await reloadInventory();
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        if (requestError.code === 'payment_pending') {
          setPickupError(
            'This reservation is still awaiting payment. Ask the customer to pay the deposit first, then try again.',
          );
        } else if (
          requestError.code === 'invalid_pickup_code' ||
          requestError.code === 'reservation_not_found' ||
          requestError.status === 403 ||
          requestError.status === 404
        ) {
          setPickupError(
            `That code does not match a reservation at ${storeName}. Check the code and try again.`,
          );
        } else if (requestError.status === 409) {
          setPickupError(requestError.message || 'This reservation cannot be completed yet.');
        } else {
          setPickupError(getErrorMessage(requestError));
        }
      } else {
        setPickupError(getErrorMessage(requestError));
      }
    } finally {
      setPickupBusy(false);
    }
  }

  function handlePickupCodeChange(value: string) {
    setPickupCode(normalizePickupCode(value));
    if (pickupFieldError) setPickupFieldError(null);
    if (pickupError) setPickupError(null);
  }

  function focusPickupEntry() {
    const input = pickupInputRef.current;
    if (!input) return;
    input.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
  }

  function openEditStock(lot: OfferSummary) {
    setEditStockTarget(lot);
    setEditStockValue(String(lot.on_hand_boxes));
    setActionError(null);
  }

  function closeEditStock() {
    if (busy) return;
    setEditStockTarget(null);
    setActionError(null);
  }

  async function handleSaveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editStockTarget || busy) return;
    const parsed = Number(editStockValue);
    if (editStockValue.trim() === '' || !Number.isInteger(parsed) || parsed < 0) {
      setActionError('Enter a whole number of boxes.');
      return;
    }
    if (parsed < editStockTarget.held_boxes) {
      setActionError(
        `${editStockTarget.held_boxes} boxes are held for active reservations and stay protected. Choose ${editStockTarget.held_boxes} or more.`,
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
      const updated = await api.updateStock(editStockTarget.id, parsed);
      setEditStockTarget(null);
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

  function openDeactivate(lot: OfferSummary) {
    setDeactivateTarget(lot);
    setActionError(null);
  }

  function closeDeactivate() {
    if (busy) return;
    setDeactivateTarget(null);
    setActionError(null);
  }

  async function handleDeactivate() {
    if (!deactivateTarget || busy) return;
    if (deactivateTarget.held_boxes > 0) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.deactivateLot(deactivateTarget.id);
      notify(`${deactivateTarget.name} is inactive and hidden from shopper search.`, 'info');
      setDeactivateTarget(null);
      await reloadInventory();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'active_holds') {
        setActionError(
          `${deactivateTarget.held_boxes} boxes are held on this lot. Cancel or complete pickups first.`,
        );
      } else {
        setActionError(getErrorMessage(requestError));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReactivate(lot: OfferSummary) {
    if (reactivatingId) return;
    setReactivatingId(lot.id);
    try {
      await api.updateLot(lot.id, { is_active: true });
      notify(`${lot.name} is active again.`, 'success');
      await reloadInventory();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setReactivatingId(null);
    }
  }

  function openAddLot() {
    setLotForm({ ...EMPTY_LOT_FORM, flooring_type: meta?.flooring_types[0] ?? '' });
    setLotErrors({});
    setLotFormError(null);
    setPreviewError(false);
    setLotModal({ mode: 'add', lot: null });
  }

  function openEditLot(lot: OfferSummary) {
    setLotForm({
      name: lot.name,
      flooring_type: lot.flooring_type,
      price_per_sqft: String(lot.price_per_sqft),
      sqft_per_box: String(lot.sqft_per_box),
      on_hand_boxes: String(lot.on_hand_boxes),
      deal_tag: lot.deal_tag,
      image_url: lot.image_url,
      description: lot.description ?? '',
      sku: lot.sku ?? '',
      is_active: lot.is_active !== false,
    });
    setLotErrors({});
    setLotFormError(null);
    setPreviewError(false);
    setLotModal({ mode: 'edit', lot });
  }

  function closeLotModal() {
    if (lotSaving) return;
    setLotModal(null);
    setLotErrors({});
    setLotFormError(null);
  }

  function setLotField<K extends keyof LotFormState>(key: K, value: LotFormState[K]) {
    setLotForm((current) => ({ ...current, [key]: value }));
    if (lotErrors[key]) {
      setLotErrors((current) => ({ ...current, [key]: undefined }));
    }
    if (key === 'image_url') setPreviewError(false);
  }

  function validateLotForm(): LotFormErrors {
    const errors: LotFormErrors = {};
    if (lotForm.name.trim().length < 2) {
      errors.name = 'Enter a lot name of at least 2 characters.';
    }
    if (lotForm.flooring_type.trim().length < 2) {
      errors.flooring_type = 'Choose or enter a flooring type.';
    }
    const price = Number(lotForm.price_per_sqft);
    if (!lotForm.price_per_sqft.trim() || !Number.isFinite(price) || price <= 0 || price > 100000) {
      errors.price_per_sqft = 'Enter a price per sq. ft. greater than 0.';
    }
    const sqft = Number(lotForm.sqft_per_box);
    if (!Number.isInteger(sqft) || sqft < 1 || sqft > 1000) {
      errors.sqft_per_box = 'Enter a whole number from 1 to 1,000 sq. ft. per box.';
    }
    const onHand = Number(lotForm.on_hand_boxes);
    if (lotForm.on_hand_boxes.trim() === '' || !Number.isInteger(onHand) || onHand < 0 || onHand > 100000) {
      errors.on_hand_boxes = 'Enter a whole number of boxes from 0 to 100,000.';
    } else if (
      lotModal?.mode === 'edit' &&
      lotModal.lot &&
      onHand < lotModal.lot.held_boxes
    ) {
      errors.on_hand_boxes = `${lotModal.lot.held_boxes} boxes are held for active reservations and stay protected. Choose ${lotModal.lot.held_boxes} or more.`;
    }
    if (!lotForm.deal_tag.trim()) {
      errors.deal_tag = 'Enter a deal tag, like Clearance or Overstock.';
    } else if (lotForm.deal_tag.trim().length > 40) {
      errors.deal_tag = 'Keep the deal tag to 40 characters or fewer.';
    }
    const imageUrl = lotForm.image_url.trim();
    if (!imageUrl) {
      errors.image_url = 'Enter an image URL.';
    } else if (imageUrl.length > 200) {
      errors.image_url = 'Image URL must be 200 characters or fewer.';
    } else if (!isImageUrl(imageUrl)) {
      errors.image_url = 'Use an http(s) URL or a site path starting with /.';
    }
    const sku = lotForm.sku.trim();
    if (sku && !SKU_PATTERN.test(sku)) {
      errors.sku = 'SKU can use letters, digits, dots, dashes and underscores (max 60).';
    }
    if (lotForm.description.trim().length > 500) {
      errors.description = 'Keep the description to 500 characters or fewer.';
    }
    return errors;
  }

  async function handleLotSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lotSaving || !lotModal || !selectedLocationId) return;
    const errors = validateLotForm();
    if (Object.keys(errors).length > 0) {
      setLotErrors(errors);
      setLotFormError('Please fix the highlighted fields.');
      const firstKey = (Object.keys(errors) as Array<keyof LotFormState>)[0];
      const fieldId = LOT_FIELD_IDS[firstKey];
      window.setTimeout(() => {
        const element = document.getElementById(fieldId);
        if (element) {
          element.focus();
          element.scrollIntoView({ block: 'center' });
        }
      }, 0);
      return;
    }

    setLotSaving(true);
    setLotFormError(null);
    const payload: LotPayload = {
      name: lotForm.name.trim().replace(/\s+/g, ' '),
      flooring_type: lotForm.flooring_type.trim(),
      price_per_sqft: Number(lotForm.price_per_sqft),
      sqft_per_box: Number(lotForm.sqft_per_box),
      on_hand_boxes: Number(lotForm.on_hand_boxes),
      image_url: lotForm.image_url.trim(),
      deal_tag: lotForm.deal_tag.trim(),
      description: lotForm.description.trim() || null,
      sku: lotForm.sku.trim() || null,
      is_active: lotForm.is_active,
    };

    try {
      if (lotModal.mode === 'add') {
        const created = await api.createLot(selectedLocationId, payload);
        notify(`${created.name} added to your catalogue.`, 'success');
      } else if (lotModal.lot) {
        const updated = await api.updateLot(lotModal.lot.id, payload);
        notify(`${updated.name} saved.`, 'success');
      }
      setLotModal(null);
      await reloadInventory();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.code === 'held_stock_protected') {
        setLotErrors((current) => ({
          ...current,
          on_hand_boxes: 'Stock cannot drop below the boxes held for active reservations.',
        }));
      } else if (requestError instanceof ApiError && requestError.code === 'active_holds') {
        setLotFormError(
          'This lot has boxes held for active reservations. Cancel or complete pickups before making it inactive.',
        );
      } else {
        setLotFormError(getErrorMessage(requestError));
      }
    } finally {
      setLotSaving(false);
    }
  }

  function openImport() {
    setImportFile(null);
    setImportError(null);
    setImportResult(null);
    setImportOpen(true);
  }

  function closeImport() {
    if (importBusy) return;
    setImportOpen(false);
  }

  function downloadTemplate() {
    const header =
      'name,flooring_type,price_per_sqft,sqft_per_box,on_hand_boxes,deal_tag,image_url,description,sku,slug';
    const example =
      'Example Oak,Engineered hardwood,4.00,25,30,Clearance,/images/flooring/natural-oak.webp,Example description,EX-OAK-01,example-oak';
    const blob = new Blob([`${header}\n${example}\n`], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `floorfinder-lot-import-template-${todayStamp()}.csv`);
  }

  function handleImportFileChange(file: File | null) {
    setImportError(null);
    setImportResult(null);
    if (!file) {
      setImportFile(null);
      return;
    }
    if (!/\.csv$/i.test(file.name)) {
      setImportFile(null);
      setImportError('Choose a CSV file ending in .csv.');
      return;
    }
    if (file.size > 1_000_000) {
      setImportFile(null);
      setImportError('CSV must be 1 MB or smaller.');
      return;
    }
    setImportFile(file);
  }

  async function handleImportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (importBusy || !selectedLocationId) return;
    if (!importFile) {
      setImportError('Choose a CSV file to import.');
      return;
    }
    setImportBusy(true);
    setImportError(null);
    try {
      const result = await api.importLots(selectedLocationId, importFile);
      setImportResult(result);
      notify(
        `Import finished: ${result.created} created, ${result.updated} updated, ${result.skipped} skipped.`,
        result.errors.length ? 'info' : 'success',
      );
      await reloadInventory();
    } catch (requestError) {
      setImportError(getErrorMessage(requestError));
    } finally {
      setImportBusy(false);
    }
  }

  const parsedStockValue = editStockValue.trim() === '' ? Number.NaN : Number(editStockValue);
  const stockPreviewAvailable =
    editStockTarget && Number.isFinite(parsedStockValue)
      ? Math.max(0, parsedStockValue - editStockTarget.held_boxes)
      : 0;
  return (
    <div className="page page--retailer retailer-page">
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Retailer workspace</p>
          <h1>{storeName}</h1>
          <p className="lede">
            Confirm pickups by code, manage your catalogue and keep stock accurate.
          </p>
        </div>

        {locations.length > 1 ? (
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
        ) : locations.length === 1 ? (
          <div className="assigned-store">
            <span className="sort-field__label">Assigned store</span>
            <strong>
              {locations[0].store_name} — {locations[0].city}
            </strong>
          </div>
        ) : null}
      </div>

      <nav className="workspace-tabs" aria-label="Retailer workspace">
        {TABS.map((item) => (
          <Link
            key={item.id}
            to={tabPath(item.id)}
            className={cx('workspace-tab', tab === item.id && 'is-active')}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            {item.label}
            {item.id === 'pickups' && activeReservations.length > 0 && (
              <span className="workspace-tab__count">{activeReservations.length}</span>
            )}
          </Link>
        ))}
      </nav>

      {locationsLoading && <LoadingState label="Loading your store..." />}

      {!locationsLoading && locationsError && (
        <ErrorState
          title="Could not load your store."
          message={locationsError}
          onRetry={() => setLocationsRetryToken((token) => token + 1)}
        />
      )}

      {!locationsLoading && !locationsError && locations.length === 0 && (
        <div className="empty-state">
          <span className="empty-state__icon" aria-hidden="true">
            <Store size={26} />
          </span>
          <h2>No store is assigned to this account yet.</h2>
          <p>Contact FloorFinder support to link your retailer account to a store.</p>
          <div className="empty-state__actions">
            <Link to="/contact" className="btn btn--primary">
              Contact support
            </Link>
          </div>
        </div>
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

          {loading && !inventory && <LoadingState label="Loading store inventory..." />}

          {!loading && error && (
            <ErrorState
              title="Could not load this store's inventory."
              message={error}
              onRetry={() => setInventoryRetryToken((token) => token + 1)}
            />
          )}

          {!loading && !error && inventory && (
            <>
              {tab === 'pickups' && (
                <>
                  <section className="pickup-entry-card" aria-labelledby="pickup-entry-title">
                    <div className="pickup-entry-card__copy">
                      <p className="eyebrow">Confirm a pickup</p>
                      <h2 id="pickup-entry-title">Enter the customer&rsquo;s pickup code</h2>
                      <p>
                        Ask the customer for the 8-character code on their pickup pass. Confirming
                        completes the sale and records commission once.
                      </p>
                    </div>
                    <form className="pickup-form" onSubmit={handlePickupSubmit} noValidate>
                      <div className="field">
                        <label className="field__label" htmlFor="pickup-code">
                          Pickup code
                        </label>
                        <input
                          ref={pickupInputRef}
                          id="pickup-code"
                          name="pickupCode"
                          className="pickup-code-input"
                          value={pickupCode}
                          onChange={(event) => handlePickupCodeChange(event.target.value)}
                          autoComplete="off"
                          autoCapitalize="characters"
                          spellCheck={false}
                          inputMode="text"
                          maxLength={12}
                          placeholder="ABCD2345"
                          aria-invalid={Boolean(pickupFieldError || pickupError)}
                          aria-describedby={
                            pickupFieldError
                              ? 'pickup-code-error'
                              : 'pickup-code-hint'
                          }
                        />
                        {pickupFieldError ? (
                          <p className="field__error" id="pickup-code-error">
                            {pickupFieldError}
                          </p>
                        ) : (
                          <p className="field__hint" id="pickup-code-hint">
                            8 letters and numbers. Spaces are ignored.
                          </p>
                        )}
                      </div>
                      <button
                        type="submit"
                        className="btn btn--primary"
                        disabled={pickupBusy}
                      >
                        {pickupBusy ? (
                          <>
                            <span className="spinner spinner--sm" aria-hidden="true" />
                            Checking code...
                          </>
                        ) : (
                          <>
                            <ScanLine size={17} aria-hidden="true" />
                            Confirm pickup
                          </>
                        )}
                      </button>
                    </form>
                    {pickupError && (
                      <div className="inline-error" role="alert">
                        <p>{pickupError}</p>
                      </div>
                    )}
                  </section>

                  {pickupReceipt && (
                    <section className="receipt-card" aria-labelledby="receipt-title">
                      <div className="receipt-card__head">
                        <span className="receipt-card__icon" aria-hidden="true">
                          <Check size={22} />
                        </span>
                        <div>
                          <p className="eyebrow">Pickup confirmed</p>
                          <h2 id="receipt-title">
                            {pickupReceipt.reservation.reference} ·{' '}
                            {pickupReceipt.reservation.quantity_boxes} boxes
                          </h2>
                        </div>
                        <StatusBadge status={pickupReceipt.reservation.status} />
                      </div>
                      <dl className="receipt-rows">
                        <div>
                          <dt>Customer</dt>
                          <dd>{firstName(pickupReceipt.reservation.customer_name)}</dd>
                        </div>
                        <div>
                          <dt>Lot</dt>
                          <dd>{pickupReceipt.reservation.offer.name}</dd>
                        </div>
                        <div>
                          <dt>Sale value</dt>
                          <dd>{formatMoney(pickupReceipt.reservation.project_total)}</dd>
                        </div>
                        <div>
                          <dt>
                            {pickupReceipt.reservation.payment_status === 'paid'
                              ? 'Deposit paid online'
                              : 'Deposit collected in store'}
                          </dt>
                          <dd>{formatMoney(pickupReceipt.reservation.deposit_amount)}</dd>
                        </div>
                        <div>
                          <dt>Balance due in store</dt>
                          <dd>{formatMoney(pickupReceipt.reservation.balance_amount)}</dd>
                        </div>
                        <div>
                          <dt>Stock remaining</dt>
                          <dd>{pickupReceipt.lot.available_boxes} boxes available</dd>
                        </div>
                      </dl>
                      <p className="receipt-card__note">
                        <ShieldCheck size={15} aria-hidden="true" />
                        Sale complete. Commission was recorded once on this pickup.
                      </p>
                      <div className="receipt-card__actions">
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setPickupReceipt(null)}
                        >
                          Close receipt
                        </button>
                      </div>
                    </section>
                  )}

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
                          <ScanLine size={22} />
                        </span>
                        <div className="empty-strip__text">
                          <strong>No reservations waiting at this store.</strong>
                          <p>
                            When a shopper reserves from your store, their hold appears here. Share
                            your store page so local shoppers can find your lots.
                          </p>
                        </div>
                        <Link
                          to={publicStore ? `/stores/${publicStore.slug}` : '/stores'}
                          className="btn btn--ghost"
                        >
                          View store page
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
                                  <ScanLine size={15} aria-hidden="true" />
                                  {reservation.reference}
                                </span>
                                <StatusBadge status={reservation.status} />
                                <PaymentBadge status={reservation.payment_status} />
                              </div>
                              <h3>
                                {reservation.offer.name}{' '}
                                <span>· {reservation.quantity_boxes} boxes held</span>
                              </h3>
                              <p className="hold-card__meta">
                                {reservation.customer_name} · Reserved{' '}
                                {timeAgo(reservation.created_at)} ·{' '}
                                {depositStatusLabel(reservation)}
                              </p>
                              {reservation.status === 'pending_payment' && (
                                <p className="hold-card__status-note hold-card__status-note--pending">
                                  <Clock size={14} aria-hidden="true" />
                                  Awaiting customer deposit
                                  {reservation.expires_at
                                    ? ` · hold ends ${formatDateTime(reservation.expires_at)} (${timeLeftLabel(reservation.expires_at)} left)`
                                    : ''}
                                  . Pickup can be confirmed once payment is complete.
                                </p>
                              )}
                              {reservation.status === 'reserved' &&
                                reservation.payment_status === 'not_required' && (
                                  <p className="hold-card__status-note">
                                    <Check size={14} aria-hidden="true" />
                                    Deposit is collected in store. Confirm pickup once the customer
                                    arrives with their code.
                                  </p>
                                )}
                              <div className="hold-card__numbers">
                                <div>
                                  <span>Sale value</span>
                                  <strong>{formatMoney(reservation.project_total)}</strong>
                                </div>
                                <div>
                                  <span>Deposit</span>
                                  <strong>{formatMoney(reservation.deposit_amount)}</strong>
                                </div>
                                <div>
                                  <span>Balance due in store</span>
                                  <strong>{formatMoney(reservation.balance_amount)}</strong>
                                </div>
                              </div>
                            </div>
                            <div className="hold-card__actions">
                              {reservation.status === 'reserved' && (
                                <button
                                  type="button"
                                  className="btn btn--primary"
                                  onClick={focusPickupEntry}
                                >
                                  <ScanLine size={17} aria-hidden="true" />
                                  Enter pickup code
                                </button>
                              )}
                              <Link
                                to={`/reservation/${reservation.reference}`}
                                className="btn btn--ghost"
                              >
                                View details
                              </Link>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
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
                            <div className="activity-row__status">
                              <StatusBadge status={reservation.status} />
                              <PaymentBadge status={reservation.payment_status} />
                            </div>
                            <div className="activity-row__amount">
                              <span>Sale value</span>
                              <strong>{formatMoney(reservation.project_total)}</strong>
                            </div>
                            <span className="activity-row__time">
                              {reservation.status === 'completed' && reservation.completed_at
                                ? `Picked up ${timeAgo(reservation.completed_at)}`
                                : reservation.cancelled_at
                                  ? `Cancelled ${timeAgo(reservation.cancelled_at)}`
                                  : timeAgo(reservation.created_at)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              )}
              {tab === 'catalogue' && (
                <>
                  <div className="catalogue-toolbar">
                    <div>
                      <p className="eyebrow">Catalogue</p>
                      <h2>Lots at {inventory.location.store_name}</h2>
                      <p className="catalogue-toolbar__note">
                        {lots.length} {lots.length === 1 ? 'lot' : 'lots'} · stock changes are
                        saved immediately
                      </p>
                    </div>
                    <div className="catalogue-toolbar__actions">
                      <button type="button" className="btn btn--primary" onClick={openAddLot}>
                        <Plus size={17} aria-hidden="true" />
                        Add lot
                      </button>
                      <button type="button" className="btn btn--ghost" onClick={openImport}>
                        <Upload size={16} aria-hidden="true" />
                        Import CSV
                      </button>
                    </div>
                  </div>

                  {lots.length === 0 ? (
                    <div className="empty-state">
                      <span className="empty-state__icon" aria-hidden="true">
                        <Plus size={26} />
                      </span>
                      <h2>No lots yet.</h2>
                      <p>
                        Add your first lot or import a CSV file to start showing clearance stock to
                        local shoppers.
                      </p>
                      <div className="empty-state__actions">
                        <button type="button" className="btn btn--primary" onClick={openAddLot}>
                          <Plus size={17} aria-hidden="true" />
                          Add your first lot
                        </button>
                        <button type="button" className="btn btn--ghost" onClick={openImport}>
                          <Upload size={16} aria-hidden="true" />
                          Import CSV
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="lot-grid">
                      {lots.map((lot) => {
                        const inactive = lot.is_active === false;
                        const soldOut = !inactive && lot.available_boxes === 0;
                        const statusLabel = inactive ? 'Inactive' : soldOut ? 'Sold out' : 'Active';
                        const statusClass = inactive
                          ? 'stock-pill--inactive'
                          : soldOut
                            ? 'stock-pill--empty'
                            : 'stock-pill--active';
                        return (
                          <article
                            className={cx(
                              'lot-card',
                              lot.held_boxes > 0 && 'lot-card--has-holds',
                              inactive && 'lot-card--inactive',
                            )}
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
                                <div className="lot-card__badges">
                                  <span className="badge badge--light">{lot.deal_tag}</span>
                                  <span className={cx('stock-pill', statusClass)}>{statusLabel}</span>
                                </div>
                                <h3>{lot.name}</h3>
                                <p>
                                  {lot.flooring_type} · {formatPrice(lot.price_per_sqft)} / sq. ft.
                                </p>
                                {lot.sku && <p className="lot-card__sku">SKU {lot.sku}</p>}
                              </div>
                            </div>

                            {lot.description && (
                              <p className="lot-card__desc">{lot.description}</p>
                            )}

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
                                  lot.available_boxes > 0
                                    ? 'stock-metrics__available'
                                    : 'stock-metrics__empty',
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
                                  className="btn btn--primary btn--sm"
                                  onClick={() => openEditLot(lot)}
                                >
                                  <Pencil size={15} aria-hidden="true" />
                                  Edit lot
                                </button>
                                <button
                                  type="button"
                                  className="btn btn--ghost btn--sm"
                                  onClick={() => openEditStock(lot)}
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
                                {inactive ? (
                                  <button
                                    type="button"
                                    className="btn btn--ghost btn--sm"
                                    onClick={() => handleReactivate(lot)}
                                    disabled={reactivatingId === lot.id}
                                  >
                                    <RefreshCw size={15} aria-hidden="true" />
                                    {reactivatingId === lot.id ? 'Reactivating...' : 'Reactivate'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn--ghost btn--sm btn--danger-ghost"
                                    onClick={() => openDeactivate(lot)}
                                  >
                                    <Ban size={15} aria-hidden="true" />
                                    Deactivate
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {tab === 'store' && (
                <section className="store-profile-card" aria-labelledby="store-profile-title">
                  <div className="section-heading">
                    <div>
                      <p className="eyebrow">Store profile</p>
                      <h2 id="store-profile-title">{inventory.location.store_name}</h2>
                    </div>
                    <Link
                      to={publicStore ? `/stores/${publicStore.slug}` : '/stores'}
                      className="btn btn--ghost"
                    >
                      <Store size={16} aria-hidden="true" />
                      {publicStore ? 'View public store page' : 'Store directory'}
                    </Link>
                  </div>

                  <dl className="store-profile-rows">
                    <div>
                      <dt>Store name</dt>
                      <dd>{inventory.location.store_name}</dd>
                    </div>
                    <div>
                      <dt>City</dt>
                      <dd>{inventory.location.city}</dd>
                    </div>
                    <div>
                      <dt>Address</dt>
                      <dd>{inventory.location.address}</dd>
                    </div>
                    <div>
                      <dt>Phone</dt>
                      <dd>
                        <a
                          className="text-link"
                          href={`tel:${inventory.location.phone.replace(/\s+/g, '')}`}
                        >
                          {inventory.location.phone}
                        </a>
                      </dd>
                    </div>
                    {publicStore?.hours && (
                      <div>
                        <dt>Hours</dt>
                        <dd>{publicStore.hours}</dd>
                      </div>
                    )}
                    {publicStore?.description && (
                      <div>
                        <dt>Description</dt>
                        <dd>{publicStore.description}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Active lots</dt>
                      <dd>{lots.filter((lot) => lot.is_active !== false).length}</dd>
                    </div>
                  </dl>

                  <div className="notice notice--soft">
                    <ShieldCheck size={19} aria-hidden="true" />
                    <div>
                      <strong>Profile details are managed by FloorFinder.</strong>
                      <p>
                        Contact us to update your store hours, description, address or phone. Lot
                        names, prices, stock and deal tags are managed in your Catalogue tab.
                      </p>
                    </div>
                    <Link to="/contact" className="btn btn--ghost btn--sm">
                      Contact support
                    </Link>
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
      <Modal
        open={editStockTarget !== null}
        onClose={closeEditStock}
        labelledBy="edit-stock-title"
        dismissOnBackdrop={false}
      >
        {editStockTarget && (
          <form className="modal-body" onSubmit={handleSaveStock} noValidate>
            <p className="eyebrow">Adjust inventory</p>
            <h2 className="modal-title" id="edit-stock-title">
              Edit quantity
            </h2>
            <p className="modal-lede">
              Set the boxes on hand for <strong>{editStockTarget.name}</strong> at{' '}
              {editStockTarget.store_name}.{' '}
              {editStockTarget.held_boxes > 0
                ? `${editStockTarget.held_boxes} boxes are held for active reservations and stay protected.`
                : 'No boxes are currently held.'}
            </p>

            <div className="field field--modal">
              <label className="field__label" htmlFor="edit-stock-input">
                Boxes on hand
              </label>
              <input
                id="edit-stock-input"
                type="number"
                min={editStockTarget.held_boxes}
                max={100000}
                step={1}
                value={editStockValue}
                onChange={(event) => setEditStockValue(event.target.value)}
                autoFocus
              />
            </div>

            <div className="stock-preview">
              <span>
                Held <strong>{editStockTarget.held_boxes}</strong>
              </span>
              <span>
                Available after saving <strong>{stockPreviewAvailable}</strong>
              </span>
            </div>

            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeEditStock}
                disabled={busy}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Saving...' : 'Save quantity'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={soldOutTarget !== null}
        onClose={closeSoldOut}
        labelledBy="sold-out-title"
        dismissOnBackdrop={false}
      >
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
        open={deactivateTarget !== null}
        onClose={closeDeactivate}
        labelledBy="deactivate-title"
        dismissOnBackdrop={false}
      >
        {deactivateTarget && (
          <div className="modal-body">
            <p className="eyebrow">Hide from shoppers</p>
            <h2 className="modal-title" id="deactivate-title">
              Deactivate {deactivateTarget.name}?
            </h2>
            {deactivateTarget.held_boxes > 0 ? (
              <p className="modal-lede">
                {deactivateTarget.held_boxes}{' '}
                {deactivateTarget.held_boxes === 1 ? 'box is' : 'boxes are'} held on this lot.
                Cancel or complete pickups first, then deactivate it.
              </p>
            ) : (
              <p className="modal-lede">
                This lot will be hidden from shopper search and your public store page. You can
                reactivate it at any time.
              </p>
            )}
            {actionError && (
              <div className="inline-error" role="alert">
                <p>{actionError}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeDeactivate}
                disabled={busy}
              >
                Keep lot active
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleDeactivate}
                disabled={busy || deactivateTarget.held_boxes > 0}
              >
                {busy ? 'Deactivating...' : 'Deactivate lot'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={lotModal !== null}
        onClose={closeLotModal}
        labelledBy="lot-modal-title"
        className="modal--wide"
        dismissOnBackdrop={false}
      >
        {lotModal && (
          <form className="modal-body" onSubmit={handleLotSubmit} noValidate ref={lotFormRef}>
            <p className="eyebrow">{lotModal.mode === 'add' ? 'New lot' : 'Edit lot'}</p>
            <h2 className="modal-title" id="lot-modal-title">
              {lotModal.mode === 'add' ? 'Add a lot' : `Edit ${lotModal.lot?.name ?? 'lot'}`}
            </h2>
            <p className="modal-lede">
              Details appear on your public store page and in shopper search. Held boxes stay
              protected when you change stock.
            </p>

            <div className="lot-form__grid">
              <div className="field">
                <label className="field__label" htmlFor="lot-name">
                  Lot name
                </label>
                <input
                  id="lot-name"
                  value={lotForm.name}
                  onChange={(event) => setLotField('name', event.target.value)}
                  aria-invalid={Boolean(lotErrors.name)}
                  aria-describedby={lotErrors.name ? 'lot-name-error' : undefined}
                />
                {lotErrors.name && (
                  <p className="field__error" id="lot-name-error">
                    {lotErrors.name}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-type">
                  Flooring type
                </label>
                <input
                  id="lot-type"
                  list="lot-type-options"
                  value={lotForm.flooring_type}
                  onChange={(event) => setLotField('flooring_type', event.target.value)}
                  aria-invalid={Boolean(lotErrors.flooring_type)}
                  aria-describedby={lotErrors.flooring_type ? 'lot-type-error' : undefined}
                />
                <datalist id="lot-type-options">
                  {(meta?.flooring_types ?? []).map((type) => (
                    <option key={type} value={type} />
                  ))}
                </datalist>
                {lotErrors.flooring_type && (
                  <p className="field__error" id="lot-type-error">
                    {lotErrors.flooring_type}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-price">
                  Price per sq. ft. (CAD)
                </label>
                <input
                  id="lot-price"
                  type="number"
                  inputMode="decimal"
                  min={0.01}
                  step={0.01}
                  value={lotForm.price_per_sqft}
                  onChange={(event) => setLotField('price_per_sqft', event.target.value)}
                  aria-invalid={Boolean(lotErrors.price_per_sqft)}
                  aria-describedby={lotErrors.price_per_sqft ? 'lot-price-error' : undefined}
                />
                {lotErrors.price_per_sqft && (
                  <p className="field__error" id="lot-price-error">
                    {lotErrors.price_per_sqft}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-sqft">
                  Sq. ft. per box
                </label>
                <input
                  id="lot-sqft"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  step={1}
                  value={lotForm.sqft_per_box}
                  onChange={(event) => setLotField('sqft_per_box', event.target.value)}
                  aria-invalid={Boolean(lotErrors.sqft_per_box)}
                  aria-describedby={lotErrors.sqft_per_box ? 'lot-sqft-error' : undefined}
                />
                {lotErrors.sqft_per_box && (
                  <p className="field__error" id="lot-sqft-error">
                    {lotErrors.sqft_per_box}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-on-hand">
                  Boxes on hand
                </label>
                <input
                  id="lot-on-hand"
                  type="number"
                  inputMode="numeric"
                  min={lotModal.lot?.held_boxes ?? 0}
                  max={100000}
                  step={1}
                  value={lotForm.on_hand_boxes}
                  onChange={(event) => setLotField('on_hand_boxes', event.target.value)}
                  aria-invalid={Boolean(lotErrors.on_hand_boxes)}
                  aria-describedby={lotErrors.on_hand_boxes ? 'lot-on-hand-error' : undefined}
                />
                {lotErrors.on_hand_boxes && (
                  <p className="field__error" id="lot-on-hand-error">
                    {lotErrors.on_hand_boxes}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-deal-tag">
                  Deal tag
                </label>
                <input
                  id="lot-deal-tag"
                  maxLength={40}
                  value={lotForm.deal_tag}
                  onChange={(event) => setLotField('deal_tag', event.target.value)}
                  placeholder="Clearance"
                  aria-invalid={Boolean(lotErrors.deal_tag)}
                  aria-describedby={lotErrors.deal_tag ? 'lot-deal-tag-error' : undefined}
                />
                {lotErrors.deal_tag && (
                  <p className="field__error" id="lot-deal-tag-error">
                    {lotErrors.deal_tag}
                  </p>
                )}
              </div>

              <div className="field field--full">
                <label className="field__label" htmlFor="lot-image-url">
                  Image URL
                </label>
                <input
                  id="lot-image-url"
                  type="url"
                  value={lotForm.image_url}
                  onChange={(event) => setLotField('image_url', event.target.value)}
                  placeholder="https://... or /images/flooring/..."
                  aria-invalid={Boolean(lotErrors.image_url)}
                  aria-describedby={lotErrors.image_url ? 'lot-image-url-error' : undefined}
                />
                {lotErrors.image_url && (
                  <p className="field__error" id="lot-image-url-error">
                    {lotErrors.image_url}
                  </p>
                )}
                {isImageUrl(lotForm.image_url) && !previewError && (
                  <div className="image-preview">
                    <img
                      src={lotForm.image_url.trim()}
                      alt="Lot image preview"
                      onError={() => setPreviewError(true)}
                    />
                  </div>
                )}
              </div>

              <div className="field field--full">
                <label className="field__label" htmlFor="lot-description">
                  Description (optional)
                </label>
                <textarea
                  id="lot-description"
                  rows={3}
                  maxLength={500}
                  value={lotForm.description}
                  onChange={(event) => setLotField('description', event.target.value)}
                  aria-invalid={Boolean(lotErrors.description)}
                  aria-describedby={lotErrors.description ? 'lot-description-error' : undefined}
                />
                {lotErrors.description && (
                  <p className="field__error" id="lot-description-error">
                    {lotErrors.description}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="lot-sku">
                  SKU (optional)
                </label>
                <input
                  id="lot-sku"
                  value={lotForm.sku}
                  onChange={(event) => setLotField('sku', event.target.value)}
                  aria-invalid={Boolean(lotErrors.sku)}
                  aria-describedby={lotErrors.sku ? 'lot-sku-error' : undefined}
                />
                {lotErrors.sku && (
                  <p className="field__error" id="lot-sku-error">
                    {lotErrors.sku}
                  </p>
                )}
              </div>

              <div className="field field--checkbox">
                <label className="checkbox-field" htmlFor="lot-active">
                  <input
                    id="lot-active"
                    type="checkbox"
                    checked={lotForm.is_active}
                    onChange={(event) => setLotField('is_active', event.target.checked)}
                  />
                  <span>Active — visible in shopper search and on your store page</span>
                </label>
              </div>
            </div>

            {lotFormError && (
              <div className="inline-error" role="alert">
                <p>{lotFormError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeLotModal}
                disabled={lotSaving}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={lotSaving}>
                {lotSaving ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    Saving...
                  </>
                ) : lotModal.mode === 'add' ? (
                  'Add lot'
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={importOpen}
        onClose={closeImport}
        labelledBy="import-title"
        className="modal--wide"
        dismissOnBackdrop={false}
      >
        <div className="modal-body">
          <p className="eyebrow">Bulk update</p>
          <h2 className="modal-title" id="import-title">
            Import lots from CSV
          </h2>
          <p className="modal-lede">
            Upload a CSV up to 1 MB. Rows are matched by SKU or slug, so existing lots are updated
            instead of duplicated.
          </p>

          <div className="import-guide">
            <p>
              <strong>Required headers:</strong>{' '}
              <code>name, flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag, image_url</code>
            </p>
            <p>
              <strong>Optional headers:</strong> <code>description, sku, slug</code>
            </p>
            <button type="button" className="btn btn--ghost btn--sm" onClick={downloadTemplate}>
              <Download size={15} aria-hidden="true" />
              Download template
            </button>
          </div>

          {importResult ? (
            <div className="import-result" role="status">
              <h3>Import finished</h3>
              <div className="import-result__counts">
                <div>
                  <span>Created</span>
                  <strong>{importResult.created}</strong>
                </div>
                <div>
                  <span>Updated</span>
                  <strong>{importResult.updated}</strong>
                </div>
                <div>
                  <span>Skipped</span>
                  <strong>{importResult.skipped}</strong>
                </div>
                <div>
                  <span>Errors</span>
                  <strong>{importResult.errors.length}</strong>
                </div>
              </div>
              {importResult.errors.length > 0 ? (
                <>
                  <p className="import-result__note">
                    Fix these rows and upload the file again. Other valid rows were saved.
                  </p>
                  <ul className="import-errors">
                    {importResult.errors.map((error) => (
                      <li key={`${error.row}-${error.message}`}>
                        <strong>Row {error.row}</strong>
                        <span>{error.message}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="import-result__note">All rows imported without errors.</p>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setImportResult(null);
                    setImportFile(null);
                    setImportError(null);
                  }}
                >
                  {importResult.errors.length > 0 ? 'Fix and re-upload' : 'Import another file'}
                </button>
                <button type="button" className="btn btn--primary" onClick={closeImport}>
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form className="import-form" onSubmit={handleImportSubmit} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="import-file">
                  CSV file
                </label>
                <input
                  id="import-file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => handleImportFileChange(event.target.files?.[0] ?? null)}
                  aria-invalid={Boolean(importError)}
                  aria-describedby={importError ? 'import-file-error' : 'import-file-hint'}
                />
                {importError ? (
                  <p className="field__error" id="import-file-error">
                    {importError}
                  </p>
                ) : (
                  <p className="field__hint" id="import-file-hint">
                    Max 1 MB. The file name and size are shown before upload.
                  </p>
                )}
                {importFile && (
                  <p className="import-file-name">
                    <FileSpreadsheet size={15} aria-hidden="true" />
                    {importFile.name} · {(importFile.size / 1024).toFixed(1)} KB
                  </p>
                )}
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={closeImport}
                  disabled={importBusy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn--primary"
                  disabled={importBusy || !importFile}
                >
                  {importBusy ? (
                    <>
                      <span className="spinner spinner--sm" aria-hidden="true" />
                      Importing...
                    </>
                  ) : (
                    <>
                      <Upload size={16} aria-hidden="true" />
                      Import lots
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </div>
  );
}