import {
  ArrowRight,
  ChartColumn,
  CircleDollarSign,
  Clock,
  Download,
  Info,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings2,
  Store,
  UserRound,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { ErrorState, LoadingState } from '../components/AsyncState';
import { Modal } from '../components/Modal';
import { PasswordChecklist, passwordIsValid } from '../components/PasswordChecklist';
import { PlatformSettingsPanel } from '../components/PlatformSettingsPanel';
import { PaymentBadge, RoleBadge, StatusBadge } from '../components/StatusBadge';
import { api, getErrorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { downloadBlob } from '../lib/clipboard';
import {
  cx,
  formatDateTime,
  formatMoney,
  percentLabel,
  pluralize,
  timeAgo,
  todayStamp,
} from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type {
  AdminCreatableRole,
  AdminOverview,
  AdminReferral,
  AdminUserCreatePayload,
  AdminUserOut,
  AdminUserUpdatePayload,
  StoreCreatePayload,
  StoreOut,
  StoreUpdatePayload,
  UserRole,
} from '../types';

type AdminTab = 'overview' | 'stores' | 'accounts' | 'ledger' | 'settings';

const TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'stores', label: 'Stores' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'ledger', label: 'Ledger' },
];

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All statuses' },
  { value: 'pending_payment', label: 'Awaiting payment' },
  { value: 'reserved', label: 'Reserved' },
  { value: 'completed', label: 'Picked up' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: 'Expired' },
];

const PAYMENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'All payments' },
  { value: 'unpaid', label: 'Deposit unpaid' },
  { value: 'paid', label: 'Paid' },
  { value: 'not_required', label: 'Deposit due in store' },
  { value: 'refund_pending', label: 'Refund pending' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'failed', label: 'Payment failed' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+()\-.\s]{5,40}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface StoreFormState {
  store_name: string;
  city: string;
  address: string;
  phone: string;
  slug: string;
  description: string;
  hours: string;
  is_active: boolean;
}

type StoreFormErrors = Partial<Record<keyof StoreFormState, string>>;

const EMPTY_STORE_FORM: StoreFormState = {
  store_name: '',
  city: '',
  address: '',
  phone: '',
  slug: '',
  description: '',
  hours: '',
  is_active: true,
};

const STORE_FIELD_IDS: Record<keyof StoreFormState, string> = {
  store_name: 'store-name',
  city: 'store-city',
  address: 'store-address',
  phone: 'store-phone',
  slug: 'store-slug',
  description: 'store-description',
  hours: 'store-hours',
  is_active: 'store-active',
};

interface UserFormState {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  role: UserRole;
  location_id: string;
  is_active: boolean;
  is_platform_admin: boolean;
}

type UserFormErrors = Partial<Record<keyof UserFormState, string>>;

const EMPTY_USER_FORM: UserFormState = {
  full_name: '',
  email: '',
  phone: '',
  password: '',
  role: 'retailer',
  location_id: '',
  is_active: true,
  is_platform_admin: false,
};

const USER_FIELD_IDS: Record<keyof UserFormState, string> = {
  full_name: 'admin-user-name',
  email: 'admin-user-email',
  phone: 'admin-user-phone',
  password: 'admin-user-password',
  role: 'admin-user-role',
  location_id: 'admin-user-location',
  is_active: 'admin-user-active',
  is_platform_admin: 'admin-user-platform',
};

function parseAdminTab(value: string | null, hasRef: boolean): AdminTab {
  if (
    value === 'stores' ||
    value === 'accounts' ||
    value === 'ledger' ||
    value === 'overview' ||
    value === 'settings'
  ) {
    return value;
  }
  return hasRef ? 'ledger' : 'overview';
}

function canRefund(referral: AdminReferral): boolean {
  return (
    (referral.payment_status === 'paid' || referral.payment_status === 'refund_pending') &&
    referral.status !== 'completed'
  );
}

export function AdminPage() {
  const { demoEpoch, notify } = useAppOutletContext();
  const { user: currentUser, refreshUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const refParam = searchParams.get('ref');
  const requestedTab = parseAdminTab(searchParams.get('tab'), Boolean(refParam));
  const tab: AdminTab =
    requestedTab === 'settings' && !currentUser?.is_platform_admin
      ? refParam
        ? 'ledger'
        : 'overview'
      : requestedTab;
  const tabs: Array<{ id: AdminTab; label: string }> = currentUser?.is_platform_admin
    ? [...TABS, { id: 'settings', label: 'Platform settings' }]
    : TABS;
  const statusFilter = searchParams.get('status') ?? '';
  const paymentFilter = searchParams.get('payment_status') ?? '';
  const locationFilter = searchParams.get('location_id') ?? '';

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewRetry, setOverviewRetry] = useState(0);

  const [stores, setStores] = useState<StoreOut[]>([]);
  const [storesLoading, setStoresLoading] = useState(true);
  const [storesError, setStoresError] = useState<string | null>(null);
  const [storesRetry, setStoresRetry] = useState(0);

  const [users, setUsers] = useState<AdminUserOut[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersRetry, setUsersRetry] = useState(0);

  const [ledger, setLedger] = useState<AdminReferral[]>([]);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [ledgerRetry, setLedgerRetry] = useState(0);
  const [exporting, setExporting] = useState(false);

  const [refundTarget, setRefundTarget] = useState<AdminReferral | null>(null);
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);

  const [storeModal, setStoreModal] = useState<{ mode: 'add' | 'edit'; store: StoreOut | null } | null>(null);
  const [storeForm, setStoreForm] = useState<StoreFormState>(EMPTY_STORE_FORM);
  const [storeErrors, setStoreErrors] = useState<StoreFormErrors>({});
  const [storeFormError, setStoreFormError] = useState<string | null>(null);
  const [storeSaving, setStoreSaving] = useState(false);
  const [storeToggleBusy, setStoreToggleBusy] = useState<number | null>(null);

  const [userModal, setUserModal] = useState<{ mode: 'create' | 'edit'; user: AdminUserOut | null } | null>(null);
  const [userForm, setUserForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [userErrors, setUserErrors] = useState<UserFormErrors>({});
  const [userFormError, setUserFormError] = useState<string | null>(null);
  const [userSaving, setUserSaving] = useState(false);

  const [passwordTarget, setPasswordTarget] = useState<AdminUserOut | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOverviewLoading(true);
    setOverviewError(null);
    api
      .getAdminOverview()
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch((requestError) => {
        if (!cancelled) setOverviewError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setOverviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demoEpoch, overviewRetry]);

  useEffect(() => {
    let cancelled = false;
    setStoresLoading(true);
    setStoresError(null);
    api
      .listAdminStores()
      .then((list) => {
        if (!cancelled) setStores(list);
      })
      .catch((requestError) => {
        if (!cancelled) setStoresError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setStoresLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demoEpoch, storesRetry]);

  useEffect(() => {
    let cancelled = false;
    setUsersLoading(true);
    setUsersError(null);
    api
      .listAdminUsers()
      .then((list) => {
        if (!cancelled) setUsers(list);
      })
      .catch((requestError) => {
        if (!cancelled) setUsersError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setUsersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [demoEpoch, usersRetry]);

  useEffect(() => {
    if (tab !== 'ledger') return;
    let cancelled = false;
    setLedgerLoading(true);
    setLedgerError(null);
    api
      .listAdminReservations({
        status: statusFilter || undefined,
        payment_status: paymentFilter || undefined,
        location_id: locationFilter || undefined,
      })
      .then((list) => {
        if (!cancelled) setLedger(list);
      })
      .catch((requestError) => {
        if (!cancelled) setLedgerError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (!cancelled) setLedgerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, statusFilter, paymentFilter, locationFilter, demoEpoch, ledgerRetry]);

  async function reloadOverview() {
    try {
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch {
      // Leave the previous overview visible.
    }
  }

  async function reloadStores() {
    try {
      const list = await api.listAdminStores();
      setStores(list);
    } catch (requestError) {
      setStoresError(getErrorMessage(requestError));
    }
  }

  async function reloadUsers() {
    try {
      const list = await api.listAdminUsers();
      setUsers(list);
    } catch (requestError) {
      setUsersError(getErrorMessage(requestError));
    }
  }

  async function reloadLedger() {
    try {
      const list = await api.listAdminReservations({
        status: statusFilter || undefined,
        payment_status: paymentFilter || undefined,
        location_id: locationFilter || undefined,
      });
      setLedger(list);
    } catch (requestError) {
      setLedgerError(getErrorMessage(requestError));
    }
  }

  function tabPath(nextTab: AdminTab): string {
    const params = new URLSearchParams(searchParams);
    params.set('tab', nextTab);
    return `/admin?${params.toString()}`;
  }

  function setLedgerFilter(name: string, value: string) {
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'ledger');
    if (value) params.set(name, value);
    else params.delete(name);
    setSearchParams(params, { replace: true });
  }

  function clearLedgerFilters() {
    const params = new URLSearchParams();
    params.set('tab', 'ledger');
    setSearchParams(params, { replace: true });
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const { blob, filename } = await api.exportAdminReservations({
        status: statusFilter || undefined,
        payment_status: paymentFilter || undefined,
        location_id: locationFilter || undefined,
      });
      downloadBlob(blob, filename || `floorfinder-reservations-${todayStamp()}.csv`);
      notify('Ledger CSV downloaded.', 'success');
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setExporting(false);
    }
  }

  function openRefund(referral: AdminReferral) {
    setRefundTarget(referral);
    setRefundError(null);
  }

  function closeRefund() {
    if (refundBusy) return;
    setRefundTarget(null);
    setRefundError(null);
  }

  async function handleRefund() {
    if (!refundTarget || refundBusy) return;
    setRefundBusy(true);
    setRefundError(null);
    try {
      await api.refundReservation(refundTarget.reference);
      notify(
        `Reservation ${refundTarget.reference} refunded and cancelled. ${formatMoney(refundTarget.deposit_amount)} is being returned to the customer.`,
        'success',
      );
      setRefundTarget(null);
      await Promise.all([reloadLedger(), reloadOverview()]);
    } catch (requestError) {
      setRefundError(getErrorMessage(requestError));
      await Promise.all([reloadLedger(), reloadOverview()]);
    } finally {
      setRefundBusy(false);
    }
  }

  const activeFilterCount =
    (statusFilter ? 1 : 0) + (paymentFilter ? 1 : 0) + (locationFilter ? 1 : 0);
  const activeAdmins = users.filter((item) => item.role === 'admin' && item.is_active);
  const visibleLedger = useMemo(() => {
    if (!refParam) return ledger;
    return [...ledger].sort(
      (a, b) => Number(b.reference === refParam) - Number(a.reference === refParam),
    );
  }, [ledger, refParam]);
  const [storeDeactivateTarget, setStoreDeactivateTarget] = useState<StoreOut | null>(null);
  const [storeActionError, setStoreActionError] = useState<string | null>(null);

  function openAddStore() {
    setStoreForm(EMPTY_STORE_FORM);
    setStoreErrors({});
    setStoreFormError(null);
    setStoreModal({ mode: 'add', store: null });
  }

  function openEditStore(store: StoreOut) {
    setStoreForm({
      store_name: store.store_name,
      city: store.city,
      address: store.address,
      phone: store.phone,
      slug: store.slug,
      description: store.description ?? '',
      hours: store.hours ?? '',
      is_active: store.is_active,
    });
    setStoreErrors({});
    setStoreFormError(null);
    setStoreModal({ mode: 'edit', store });
  }

  function closeStoreModal() {
    if (storeSaving) return;
    setStoreModal(null);
    setStoreErrors({});
    setStoreFormError(null);
  }

  function setStoreField<K extends keyof StoreFormState>(key: K, value: StoreFormState[K]) {
    setStoreForm((current) => ({ ...current, [key]: value }));
    if (storeErrors[key]) {
      setStoreErrors((current) => ({ ...current, [key]: undefined }));
    }
  }

  function validateStoreForm(): StoreFormErrors {
    const errors: StoreFormErrors = {};
    if (storeForm.store_name.trim().length < 2) {
      errors.store_name = 'Enter a store name of at least 2 characters.';
    }
    if (storeForm.city.trim().length < 2) {
      errors.city = 'Enter a city.';
    }
    if (storeForm.address.trim().length < 5) {
      errors.address = 'Enter the street address.';
    }
    if (!storeForm.phone.trim() || !PHONE_PATTERN.test(storeForm.phone.trim())) {
      errors.phone = 'Enter a phone number using digits and phone symbols.';
    }
    if (storeModal?.mode === 'add') {
      const slug = storeForm.slug.trim().toLowerCase();
      if (slug && (slug.length < 3 || !SLUG_PATTERN.test(slug))) {
        errors.slug = 'Use 3+ lowercase letters, digits and single dashes.';
      }
    }
    if (storeForm.description.trim().length > 500) {
      errors.description = 'Keep the description to 500 characters or fewer.';
    }
    if (storeForm.hours.trim().length > 200) {
      errors.hours = 'Keep the hours to 200 characters or fewer.';
    }
    return errors;
  }

  async function handleStoreSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (storeSaving || !storeModal) return;
    const errors = validateStoreForm();
    if (Object.keys(errors).length > 0) {
      setStoreErrors(errors);
      setStoreFormError('Please fix the highlighted fields.');
      const firstKey = (Object.keys(errors) as Array<keyof StoreFormState>)[0];
      const fieldId = STORE_FIELD_IDS[firstKey];
      window.setTimeout(() => {
        const element = document.getElementById(fieldId);
        if (element) {
          element.focus();
          element.scrollIntoView({ block: 'center' });
        }
      }, 0);
      return;
    }

    setStoreSaving(true);
    setStoreFormError(null);
    const base = {
      store_name: storeForm.store_name.trim().replace(/\s+/g, ' '),
      city: storeForm.city.trim().replace(/\s+/g, ' '),
      address: storeForm.address.trim().replace(/\s+/g, ' '),
      phone: storeForm.phone.trim().replace(/\s+/g, ' '),
      description: storeForm.description.trim() || null,
      hours: storeForm.hours.trim() || null,
      is_active: storeForm.is_active,
    };

    try {
      if (storeModal.mode === 'add') {
        const payload: StoreCreatePayload = {
          ...base,
          ...(storeForm.slug.trim() ? { slug: storeForm.slug.trim().toLowerCase() } : {}),
        };
        const created = await api.createAdminStore(payload);
        notify(`${created.store_name} added.`, 'success');
      } else if (storeModal.store) {
        const payload: StoreUpdatePayload = base;
        const updated = await api.updateAdminStore(storeModal.store.id, payload);
        notify(`${updated.store_name} saved.`, 'success');
      }
      setStoreModal(null);
      await reloadStores();
    } catch (requestError) {
      setStoreFormError(getErrorMessage(requestError));
    } finally {
      setStoreSaving(false);
    }
  }

  async function handleDeactivateStore() {
    if (!storeDeactivateTarget || storeToggleBusy !== null) return;
    const target = storeDeactivateTarget;
    setStoreToggleBusy(target.id);
    setStoreActionError(null);
    try {
      await api.updateAdminStore(target.id, { is_active: false });
      notify(`${target.store_name} is now inactive and hidden from shopper pages.`, 'info');
      setStoreDeactivateTarget(null);
      await reloadStores();
    } catch (requestError) {
      setStoreActionError(getErrorMessage(requestError));
    } finally {
      setStoreToggleBusy(null);
    }
  }

  async function handleReactivateStore(store: StoreOut) {
    if (storeToggleBusy !== null) return;
    setStoreToggleBusy(store.id);
    try {
      await api.updateAdminStore(store.id, { is_active: true });
      notify(`${store.store_name} is active again.`, 'success');
      await reloadStores();
    } catch (requestError) {
      notify(getErrorMessage(requestError), 'error');
    } finally {
      setStoreToggleBusy(null);
    }
  }

  function openCreateUser() {
    setUserForm({
      ...EMPTY_USER_FORM,
      role: 'retailer',
      location_id: stores[0] ? String(stores[0].id) : '',
      is_platform_admin: false,
    });
    setUserErrors({});
    setUserFormError(null);
    setUserModal({ mode: 'create', user: null });
  }

  function openEditUser(target: AdminUserOut) {
    setUserForm({
      full_name: target.full_name,
      email: target.email,
      phone: target.phone ?? '',
      password: '',
      role: target.role,
      location_id: target.location?.id ? String(target.location.id) : '',
      is_active: target.is_active,
      is_platform_admin: Boolean(target.is_platform_admin),
    });
    setUserErrors({});
    setUserFormError(null);
    setUserModal({ mode: 'edit', user: target });
  }

  function closeUserModal() {
    if (userSaving) return;
    setUserModal(null);
    setUserErrors({});
    setUserFormError(null);
  }

  function setUserField<K extends keyof UserFormState>(key: K, value: UserFormState[K]) {
    setUserForm((current) => ({ ...current, [key]: value }));
    if (userErrors[key]) {
      setUserErrors((current) => ({ ...current, [key]: undefined }));
    }
  }

  function validateUserForm(): UserFormErrors {
    const errors: UserFormErrors = {};
    if (userForm.full_name.trim().length < 2) {
      errors.full_name = 'Enter a full name of at least 2 characters.';
    }
    if (userForm.phone.trim() && !PHONE_PATTERN.test(userForm.phone.trim())) {
      errors.phone = 'Enter a valid phone number using digits and phone symbols.';
    }
    if (userModal?.mode === 'create') {
      if (!userForm.email.trim() || !EMAIL_PATTERN.test(userForm.email.trim())) {
        errors.email = 'Enter a valid email address.';
      }
      if (!passwordIsValid(userForm.password)) {
        errors.password = 'Use 10+ characters with uppercase, lowercase, a number, and a symbol.';
      }
      if (userForm.role !== 'retailer' && userForm.role !== 'admin') {
        errors.role = 'Choose retailer or admin.';
      }
    }
    if (userForm.role === 'retailer' && !userForm.location_id) {
      errors.location_id = 'Choose the store this retailer is assigned to.';
    }
    if (userForm.is_platform_admin && userForm.role !== 'admin') {
      errors.role = 'Platform administrator access requires the admin role.';
    }
    return errors;
  }

  async function handleUserSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (userSaving || !userModal) return;
    const errors = validateUserForm();
    if (Object.keys(errors).length > 0) {
      setUserErrors(errors);
      setUserFormError('Please fix the highlighted fields.');
      const firstKey = (Object.keys(errors) as Array<keyof UserFormState>)[0];
      const fieldId = USER_FIELD_IDS[firstKey];
      window.setTimeout(() => {
        const element = document.getElementById(fieldId);
        if (element) {
          element.focus();
          element.scrollIntoView({ block: 'center' });
        }
      }, 0);
      return;
    }

    setUserSaving(true);
    setUserFormError(null);
    try {
      if (userModal.mode === 'create') {
        const payload: AdminUserCreatePayload = {
          email: userForm.email.trim().toLowerCase(),
          full_name: userForm.full_name.trim().replace(/\s+/g, ' '),
          phone: userForm.phone.trim() || null,
          password: userForm.password,
          role: userForm.role as AdminCreatableRole,
          location_id: userForm.role === 'retailer' ? Number(userForm.location_id) : null,
          is_platform_admin:
            userForm.role === 'admin' && userForm.is_platform_admin,
        };
        const created = await api.createAdminUser(payload);
        notify(`${created.full_name} added as ${created.role}.`, 'success');
      } else if (userModal.user) {
        const original = userModal.user;
        const editingSelf = original.id === currentUser?.id;
        const lastActiveAdmin =
          original.role === 'admin' && original.is_active && activeAdmins.length <= 1;
        const protectRoleAndActive = editingSelf || lastActiveAdmin;
        const nextRole = protectRoleAndActive ? original.role : userForm.role;
        const nextActive = protectRoleAndActive ? original.is_active : userForm.is_active;
        const payload: AdminUserUpdatePayload = {
          full_name: userForm.full_name.trim().replace(/\s+/g, ' '),
          phone: userForm.phone.trim() || null,
          role: nextRole,
          is_active: nextActive,
          location_id: nextRole === 'retailer' ? Number(userForm.location_id) : null,
        };
        if (currentUser?.is_platform_admin && !editingSelf) {
          payload.is_platform_admin =
            nextRole === 'admin' && userForm.is_platform_admin;
        }
        const updated = await api.updateAdminUser(original.id, payload);
        notify(`${updated.full_name} saved.`, 'success');
        if (editingSelf) await refreshUser();
      }
      setUserModal(null);
      await reloadUsers();
    } catch (requestError) {
      setUserFormError(getErrorMessage(requestError));
    } finally {
      setUserSaving(false);
    }
  }

  function openPasswordReset(target: AdminUserOut) {
    setPasswordTarget(target);
    setNewPassword('');
    setPasswordError(null);
    setPasswordFormError(null);
  }

  function closePasswordReset() {
    if (passwordBusy) return;
    setPasswordTarget(null);
    setNewPassword('');
    setPasswordError(null);
    setPasswordFormError(null);
  }

  async function handlePasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!passwordTarget || passwordBusy) return;
    if (!passwordIsValid(newPassword)) {
      setPasswordError('Use 10+ characters with uppercase, lowercase, a number, and a symbol.');
      setPasswordFormError('Please fix the highlighted field.');
      return;
    }
    setPasswordBusy(true);
    setPasswordFormError(null);
    try {
      await api.updateAdminUser(passwordTarget.id, { password: newPassword });
      notify(`Password reset for ${passwordTarget.full_name}. Their other sessions were signed out.`, 'success');
      setPasswordTarget(null);
      await reloadUsers();
    } catch (requestError) {
      setPasswordFormError(getErrorMessage(requestError));
    } finally {
      setPasswordBusy(false);
    }
  }

  const metrics = overview?.metrics;
  const referrals = overview?.referrals ?? [];
  const activeFilterCountLabel =
    activeFilterCount > 0
      ? `${activeFilterCount} ${pluralize(activeFilterCount, 'filter')} active`
      : null;
  const selfId = currentUser?.id;

  function isProtectedUser(target: AdminUserOut): boolean {
    return (
      target.id === selfId ||
      (target.role === 'admin' && target.is_active && activeAdmins.length <= 1)
    );
  }
  function commissionLabel(state: AdminReferral['commission_state']): string {
    if (state === 'earned') return 'Earned';
    if (state === 'pending') return 'Pending';
    return 'Not earned';
  }

  return (
    <div className="page page--admin admin-page">
      <div className="page-head">
        <div className="page-head__main">
          <p className="eyebrow">Admin workspace</p>
          <h1>Marketplace overview</h1>
          <p className="lede">
            Run stores, manage accounts, track referrals and payment status, and export the ledger.
          </p>
        </div>
        {tab === 'ledger' && (
          <button
            type="button"
            className="btn btn--ghost page-head__export"
            onClick={handleExport}
            disabled={exporting}
          >
            <Download size={16} aria-hidden="true" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        )}
      </div>

      <nav className="workspace-tabs" aria-label="Admin workspace">
        {tabs.map((item) => (
          <Link
            key={item.id}
            to={tabPath(item.id)}
            className={cx('workspace-tab', tab === item.id && 'is-active')}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            {item.id === 'settings' && <Settings2 size={15} aria-hidden="true" />}
            {item.label}
            {item.id === 'stores' && stores.length > 0 && (
              <span className="workspace-tab__count">{stores.length}</span>
            )}
            {item.id === 'accounts' && users.length > 0 && (
              <span className="workspace-tab__count">{users.length}</span>
            )}
          </Link>
        ))}
      </nav>

      {tab === 'overview' && (
        <>
          {overviewLoading && <LoadingState label="Loading marketplace overview..." />}

          {!overviewLoading && overviewError && (
            <ErrorState
              title="Could not load the overview."
              message={overviewError}
              onRetry={() => setOverviewRetry((token) => token + 1)}
            />
          )}

          {!overviewLoading && !overviewError && overview && metrics && (
            <>
              <div className="kpi-grid" aria-label="Marketplace summary">
                <article className="kpi-card">
                  <div className="kpi-card__top">
                    <span>Reservations</span>
                    <span className="kpi-card__icon" aria-hidden="true">
                      <ReceiptText size={18} />
                    </span>
                  </div>
                  <strong className="price">{metrics.total_reservations}</strong>
                  <small>
                    {metrics.active_reservations} active · {metrics.completed_count} picked up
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
                  <small>{pluralize(metrics.completed_count, 'confirmed pickup')}</small>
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
                  <small>
                    {pluralize(metrics.active_reservations, 'active hold')} awaiting pickup
                  </small>
                </article>
              </div>

              <section className="referral-card" aria-labelledby="overview-recent-title">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">Referral ledger</p>
                    <h2 id="overview-recent-title">Latest reservations</h2>
                  </div>
                  <Link to={tabPath('ledger')} className="section-heading__link">
                    Open ledger
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>

                {referrals.length === 0 ? (
                  <div className="admin-empty">
                    <span className="admin-empty__icon" aria-hidden="true">
                      <ReceiptText size={26} />
                    </span>
                    <h3>No reservations yet.</h3>
                    <p>
                      When a shopper reserves flooring and the store confirms pickup, the referral
                      appears here with its sale value, payment status and commission.
                    </p>
                    <div className="empty-state__actions">
                      <Link to={tabPath('stores')} className="btn btn--primary">
                        <Store size={16} aria-hidden="true" />
                        Manage stores
                      </Link>
                    </div>
                  </div>
                ) : (
                  <ul className="overview-recent">
                    {referrals.slice(0, 5).map((referral) => (
                      <li className="overview-recent__item" key={referral.reference}>
                        <div className="overview-recent__main">
                          <strong>{referral.reference}</strong>
                          <span>
                            {referral.offer_name} · {referral.store_name} ·{' '}
                            {referral.customer_name}
                          </span>
                        </div>
                        <div className="status-stack">
                          <StatusBadge status={referral.status} />
                          <PaymentBadge status={referral.payment_status} />
                        </div>
                        <span className="overview-recent__amount">
                          {formatMoney(referral.project_total)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="commission-card" aria-labelledby="commission-title">
                <div className="commission-card__copy">
                  <p className="eyebrow">Commission model</p>
                  <h2 id="commission-title">How the 5% works.</h2>
                  <p>
                    The online deposit becomes FloorFinder&rsquo;s commission only after the store
                    confirms the pickup code. Confirming the same pickup again never earns it
                    twice.
                  </p>
                </div>
                <div className="commission-flow">
                  <div className="commission-step">
                    <span>Example order</span>
                    <strong className="price">$2,200</strong>
                    <small>22 boxes × 25 sq. ft. × $4.00</small>
                  </div>
                  <span className="commission-arrow" aria-hidden="true">
                    <ArrowRight size={18} />
                  </span>
                  <div className="commission-step">
                    <span>5% deposit held</span>
                    <strong className="price">$110</strong>
                    <small>Paid online or collected in store</small>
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
                  Awaiting payment and Reserved reservations keep commission pending. Cancelled and
                  expired holds release stock and earn nothing. Refund a paid reservation from the
                  Ledger when needed.
                </span>
              </div>
            </>
          )}
        </>
      )}

      {tab === 'ledger' && (
        <>
          <div className="ledger-toolbar">
            <div>
              <p className="eyebrow">Ledger</p>
              <h2>Referrals and payments</h2>
              <p className="ledger-toolbar__note">
                {activeFilterCountLabel ?? 'All reservations'}
                {!ledgerLoading && !ledgerError
                  ? ` · ${visibleLedger.length} shown`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--primary ledger-export-mobile"
              onClick={handleExport}
              disabled={exporting}
            >
              <Download size={16} aria-hidden="true" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </div>

          <div className="ledger-filters">
            <label className="field field--filter">
              <span className="field__label">Status</span>
              <select
                aria-label="Filter by reservation status"
                value={statusFilter}
                onChange={(event) => setLedgerFilter('status', event.target.value)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field--filter">
              <span className="field__label">Payment</span>
              <select
                aria-label="Filter by payment status"
                value={paymentFilter}
                onChange={(event) => setLedgerFilter('payment_status', event.target.value)}
              >
                {PAYMENT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field field--filter">
              <span className="field__label">Store</span>
              <select
                aria-label="Filter by store"
                value={locationFilter}
                onChange={(event) => setLedgerFilter('location_id', event.target.value)}
              >
                <option value="">All stores</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.store_name} — {store.city}
                  </option>
                ))}
              </select>
            </label>
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="btn btn--ghost btn--sm ledger-clear"
                onClick={clearLedgerFilters}
              >
                Clear filters
              </button>
            )}
          </div>

          {ledgerLoading && <LoadingState label="Loading the ledger..." />}

          {!ledgerLoading && ledgerError && (
            <ErrorState
              title="Could not load the ledger."
              message={ledgerError}
              onRetry={() => setLedgerRetry((token) => token + 1)}
            />
          )}

          {!ledgerLoading && !ledgerError && visibleLedger.length === 0 && (
            <div className="admin-empty">
              <span className="admin-empty__icon" aria-hidden="true">
                <ReceiptText size={26} />
              </span>
              <h3>{activeFilterCount > 0 ? 'No reservations match these filters.' : 'No reservations yet.'}</h3>
              <p>
                {activeFilterCount > 0
                  ? 'Try removing a filter or widening the payment or status selection.'
                  : 'Reservations will appear here as soon as shoppers start holding flooring.'}
              </p>
              <div className="empty-state__actions">
                {activeFilterCount > 0 ? (
                  <button type="button" className="btn btn--primary" onClick={clearLedgerFilters}>
                    Clear filters
                  </button>
                ) : (
                  <Link to={tabPath('stores')} className="btn btn--primary">
                    Manage stores
                  </Link>
                )}
              </div>
            </div>
          )}

          {!ledgerLoading && !ledgerError && visibleLedger.length > 0 && (
            <>
              <div className="table-wrap ledger-table-wrap">
                <table className="referral-table ledger-table">
                  <thead>
                    <tr>
                      <th scope="col">Referral</th>
                      <th scope="col">Store</th>
                      <th scope="col">Sale value</th>
                      <th scope="col">Commission</th>
                      <th scope="col">Status</th>
                      <th scope="col">Created</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLedger.map((referral) => (
                      <tr
                        key={referral.reference}
                        className={cx(referral.reference === refParam && 'is-highlighted')}
                      >
                        <td data-label="Referral">
                          <strong>{referral.reference}</strong>
                          <span>
                            {referral.offer_name} · {referral.quantity_boxes} boxes
                          </span>
                          <small>
                            {referral.customer_name}
                            {referral.customer_email ? ` · ${referral.customer_email}` : ''}
                          </small>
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
                          <span
                            className={`commission-state commission-state--${referral.commission_state}`}
                          >
                            {commissionLabel(referral.commission_state)}
                          </span>
                        </td>
                        <td data-label="Status">
                          <div className="status-stack">
                            <StatusBadge status={referral.status} />
                            <PaymentBadge status={referral.payment_status} />
                          </div>
                        </td>
                        <td data-label="Created">
                          <span>{formatDateTime(referral.created_at)}</span>
                          {referral.completed_at ? (
                            <small>Picked up {timeAgo(referral.completed_at)}</small>
                          ) : referral.cancelled_at ? (
                            <small>Cancelled {timeAgo(referral.cancelled_at)}</small>
                          ) : (
                            <small>Awaiting pickup</small>
                          )}
                        </td>
                        <td data-label="Actions">
                          <div className="ledger-actions">
                            {canRefund(referral) && (
                              <button
                                type="button"
                                className="btn btn--ghost btn--sm btn--danger-ghost"
                                onClick={() => openRefund(referral)}
                              >
                                <RefreshCw size={14} aria-hidden="true" />
                                Refund
                              </button>
                            )}
                            <Link
                              to={`/reservation/${referral.reference}`}
                              className="btn btn--ghost btn--sm"
                            >
                              View
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="ledger-cards">
                {visibleLedger.map((referral) => (
                  <article
                    key={referral.reference}
                    className={cx('ledger-card', referral.reference === refParam && 'is-highlighted')}
                  >
                    <div className="ledger-card__top">
                      <div className="ledger-card__ident">
                        <span className="ledger-card__ref">{referral.reference}</span>
                        <h3>{referral.offer_name}</h3>
                        <p>
                          {referral.customer_name}
                          {referral.customer_email ? ` · ${referral.customer_email}` : ''}
                        </p>
                      </div>
                      <div className="status-stack">
                        <StatusBadge status={referral.status} />
                        <PaymentBadge status={referral.payment_status} />
                      </div>
                    </div>
                    <dl className="ledger-card__meta">
                      <div>
                        <dt>Store</dt>
                        <dd>
                          {referral.store_name} · {referral.city}
                        </dd>
                      </div>
                      <div>
                        <dt>Boxes</dt>
                        <dd>{referral.quantity_boxes}</dd>
                      </div>
                      <div>
                        <dt>Sale value</dt>
                        <dd>{formatMoney(referral.project_total)}</dd>
                      </div>
                      <div>
                        <dt>Deposit</dt>
                        <dd>{formatMoney(referral.deposit_amount)}</dd>
                      </div>
                      <div>
                        <dt>Commission</dt>
                        <dd>
                          {formatMoney(referral.commission_amount)} ·{' '}
                          {commissionLabel(referral.commission_state)}
                        </dd>
                      </div>
                      <div>
                        <dt>Created</dt>
                        <dd>{formatDateTime(referral.created_at)}</dd>
                      </div>
                    </dl>
                    <div className="ledger-card__actions">
                      {canRefund(referral) && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--danger-ghost"
                          onClick={() => openRefund(referral)}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          Refund {formatMoney(referral.deposit_amount)}
                        </button>
                      )}
                      <Link
                        to={`/reservation/${referral.reference}`}
                        className="btn btn--ghost"
                      >
                        View details
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {tab === 'stores' && (
        <>
          <div className="catalogue-toolbar">
            <div>
              <p className="eyebrow">Store network</p>
              <h2>Stores</h2>
              <p className="catalogue-toolbar__note">
                {pluralize(stores.length, 'store')} · active stores appear in shopper search and
                the directory
              </p>
            </div>
            <div className="catalogue-toolbar__actions">
              <button type="button" className="btn btn--primary" onClick={openAddStore}>
                <Plus size={17} aria-hidden="true" />
                Add store
              </button>
            </div>
          </div>

          {storesLoading && <LoadingState label="Loading stores..." />}

          {!storesLoading && storesError && (
            <ErrorState
              title="Could not load stores."
              message={storesError}
              onRetry={() => setStoresRetry((token) => token + 1)}
            />
          )}

          {!storesLoading && !storesError && stores.length === 0 && (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <Store size={26} />
              </span>
              <h2>No stores yet.</h2>
              <p>Create your first store so shoppers can find local lots.</p>
              <div className="empty-state__actions">
                <button type="button" className="btn btn--primary" onClick={openAddStore}>
                  <Plus size={17} aria-hidden="true" />
                  Create your first store
                </button>
              </div>
            </div>
          )}

          {!storesLoading && !storesError && stores.length > 0 && (
            <div className="admin-card-grid">
              {stores.map((store) => (
                <article
                  className={cx(
                    'admin-item-card',
                    !store.is_active && 'admin-item-card--inactive',
                  )}
                  key={store.id}
                >
                  <div className="admin-item-card__top">
                    <div className="admin-item-card__ident">
                      <span className="admin-item-card__icon" aria-hidden="true">
                        <Store size={18} />
                      </span>
                      <div>
                        <h3>{store.store_name}</h3>
                        <p>
                          {store.city} · /{store.slug}
                        </p>
                      </div>
                    </div>
                    <span
                      className={cx(
                        'account-status',
                        store.is_active ? 'account-status--active' : 'account-status--suspended',
                      )}
                    >
                      {store.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <dl className="admin-item-card__meta">
                    <div>
                      <dt>Address</dt>
                      <dd>{store.address}</dd>
                    </div>
                    <div>
                      <dt>Phone</dt>
                      <dd>{store.phone}</dd>
                    </div>
                    {store.hours && (
                      <div>
                        <dt>Hours</dt>
                        <dd>{store.hours}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Active lots</dt>
                      <dd>{store.lot_count}</dd>
                    </div>
                  </dl>
                  <div className="admin-item-card__actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => openEditStore(store)}
                    >
                      <Pencil size={15} aria-hidden="true" />
                      Edit store
                    </button>
                    {store.is_active ? (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm btn--danger-ghost"
                        onClick={() => {
                          setStoreActionError(null);
                          setStoreDeactivateTarget(store);
                        }}
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => handleReactivateStore(store)}
                        disabled={storeToggleBusy === store.id}
                      >
                        <RefreshCw size={15} aria-hidden="true" />
                        {storeToggleBusy === store.id ? 'Reactivating...' : 'Reactivate'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'settings' && currentUser?.is_platform_admin && (
        <PlatformSettingsPanel notify={notify} />
      )}

      {tab === 'accounts' && (
        <>
          <div className="catalogue-toolbar">
            <div>
              <p className="eyebrow">Accounts</p>
              <h2>Retailer and admin accounts</h2>
              <p className="catalogue-toolbar__note">
                {pluralize(users.length, 'account')} · retailer accounts see only their assigned
                store
              </p>
            </div>
            <div className="catalogue-toolbar__actions">
              <button type="button" className="btn btn--primary" onClick={openCreateUser}>
                <Plus size={17} aria-hidden="true" />
                Create account
              </button>
            </div>
          </div>

          {usersLoading && <LoadingState label="Loading accounts..." />}

          {!usersLoading && usersError && (
            <ErrorState
              title="Could not load accounts."
              message={usersError}
              onRetry={() => setUsersRetry((token) => token + 1)}
            />
          )}

          {!usersLoading && !usersError && users.length === 0 && (
            <div className="empty-state">
              <span className="empty-state__icon" aria-hidden="true">
                <UserRound size={26} />
              </span>
              <h2>No accounts yet.</h2>
              <p>Create a retailer or admin account to help run FloorFinder.</p>
              <div className="empty-state__actions">
                <button type="button" className="btn btn--primary" onClick={openCreateUser}>
                  <Plus size={17} aria-hidden="true" />
                  Create account
                </button>
              </div>
            </div>
          )}

          {!usersLoading && !usersError && users.length > 0 && (
            <div className="admin-card-grid">
              {users.map((account) => (
                <article
                  className={cx(
                    'admin-item-card',
                    !account.is_active && 'admin-item-card--inactive',
                  )}
                  key={account.id}
                >
                  <div className="admin-item-card__top">
                    <div className="admin-item-card__ident">
                      <span className="admin-item-card__icon" aria-hidden="true">
                        <UserRound size={18} />
                      </span>
                      <div>
                        <h3>
                          {account.full_name}
                          {account.id === selfId && <span className="you-tag">You</span>}
                        </h3>
                        <p>{account.email}</p>
                      </div>
                    </div>
                    <div className="admin-item-card__badges">
                      <RoleBadge role={account.role} />
                      {account.is_platform_admin && (
                        <span className="platform-badge">Platform admin</span>
                      )}
                      <span
                        className={cx(
                          'account-status',
                          account.is_active
                            ? 'account-status--active'
                            : 'account-status--suspended',
                        )}
                      >
                        {account.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </div>
                  </div>
                  <dl className="admin-item-card__meta">
                    {account.location && (
                      <div>
                        <dt>Store</dt>
                        <dd>
                          {account.location.store_name} · {account.location.city}
                        </dd>
                      </div>
                    )}
                    {account.phone && (
                      <div>
                        <dt>Phone</dt>
                        <dd>{account.phone}</dd>
                      </div>
                    )}
                    <div>
                      <dt>Created</dt>
                      <dd>{formatDateTime(account.created_at)}</dd>
                    </div>
                  </dl>
                  <div className="admin-item-card__actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => openEditUser(account)}
                      disabled={
                        account.role === 'admin' &&
                        Boolean(account.is_platform_admin) &&
                        account.id !== selfId &&
                        !currentUser?.is_platform_admin
                      }
                    >
                      <Pencil size={15} aria-hidden="true" />
                      Edit account
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => openPasswordReset(account)}
                      disabled={
                        account.role === 'admin' &&
                        Boolean(account.is_platform_admin) &&
                        account.id !== selfId &&
                        !currentUser?.is_platform_admin
                      }
                    >
                      Reset password
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
      <Modal
        open={storeModal !== null}
        onClose={closeStoreModal}
        labelledBy="store-modal-title"
        className="modal--wide"
        dismissOnBackdrop={false}
      >
        {storeModal && (
          <form className="modal-body" onSubmit={handleStoreSubmit} noValidate>
            <p className="eyebrow">{storeModal.mode === 'add' ? 'New store' : 'Edit store'}</p>
            <h2 className="modal-title" id="store-modal-title">
              {storeModal.mode === 'add' ? 'Add a store' : `Edit ${storeModal.store?.store_name ?? 'store'}`}
            </h2>
            <p className="modal-lede">
              Active stores appear in shopper search, the store directory and public store pages.
            </p>

            <div className="lot-form__grid">
              <div className="field">
                <label className="field__label" htmlFor="store-name">
                  Store name
                </label>
                <input
                  id="store-name"
                  value={storeForm.store_name}
                  onChange={(event) => setStoreField('store_name', event.target.value)}
                  aria-invalid={Boolean(storeErrors.store_name)}
                  aria-describedby={storeErrors.store_name ? 'store-name-error' : undefined}
                />
                {storeErrors.store_name && (
                  <p className="field__error" id="store-name-error">
                    {storeErrors.store_name}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="store-city">
                  City
                </label>
                <input
                  id="store-city"
                  value={storeForm.city}
                  onChange={(event) => setStoreField('city', event.target.value)}
                  aria-invalid={Boolean(storeErrors.city)}
                  aria-describedby={storeErrors.city ? 'store-city-error' : undefined}
                />
                {storeErrors.city && (
                  <p className="field__error" id="store-city-error">
                    {storeErrors.city}
                  </p>
                )}
              </div>

              <div className="field field--full">
                <label className="field__label" htmlFor="store-address">
                  Address
                </label>
                <input
                  id="store-address"
                  value={storeForm.address}
                  onChange={(event) => setStoreField('address', event.target.value)}
                  aria-invalid={Boolean(storeErrors.address)}
                  aria-describedby={storeErrors.address ? 'store-address-error' : undefined}
                />
                {storeErrors.address && (
                  <p className="field__error" id="store-address-error">
                    {storeErrors.address}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="store-phone">
                  Phone
                </label>
                <input
                  id="store-phone"
                  type="tel"
                  value={storeForm.phone}
                  onChange={(event) => setStoreField('phone', event.target.value)}
                  aria-invalid={Boolean(storeErrors.phone)}
                  aria-describedby={storeErrors.phone ? 'store-phone-error' : undefined}
                />
                {storeErrors.phone && (
                  <p className="field__error" id="store-phone-error">
                    {storeErrors.phone}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="store-slug">
                  Store link slug {storeModal.mode === 'edit' ? '' : '(optional)'}
                </label>
                <input
                  id="store-slug"
                  value={storeForm.slug}
                  onChange={(event) => setStoreField('slug', event.target.value)}
                  readOnly={storeModal.mode === 'edit'}
                  aria-invalid={Boolean(storeErrors.slug)}
                  aria-describedby={storeErrors.slug ? 'store-slug-error' : 'store-slug-hint'}
                  placeholder="westside-mississauga"
                />
                {storeErrors.slug ? (
                  <p className="field__error" id="store-slug-error">
                    {storeErrors.slug}
                  </p>
                ) : (
                  <p className="field__hint" id="store-slug-hint">
                    {storeModal.mode === 'edit'
                      ? 'The public store link stays the same after creation.'
                      : 'Leave blank to generate one from the store details.'}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="store-hours">
                  Hours (optional)
                </label>
                <input
                  id="store-hours"
                  value={storeForm.hours}
                  onChange={(event) => setStoreField('hours', event.target.value)}
                  placeholder="Mon-Sat 8am-6pm, Sun 10am-4pm"
                  aria-invalid={Boolean(storeErrors.hours)}
                  aria-describedby={storeErrors.hours ? 'store-hours-error' : undefined}
                />
                {storeErrors.hours && (
                  <p className="field__error" id="store-hours-error">
                    {storeErrors.hours}
                  </p>
                )}
              </div>

              <div className="field field--full">
                <label className="field__label" htmlFor="store-description">
                  Description (optional)
                </label>
                <textarea
                  id="store-description"
                  rows={3}
                  maxLength={500}
                  value={storeForm.description}
                  onChange={(event) => setStoreField('description', event.target.value)}
                  aria-invalid={Boolean(storeErrors.description)}
                  aria-describedby={storeErrors.description ? 'store-description-error' : undefined}
                />
                {storeErrors.description && (
                  <p className="field__error" id="store-description-error">
                    {storeErrors.description}
                  </p>
                )}
              </div>

              <div className="field field--checkbox">
                <label className="checkbox-field" htmlFor="store-active">
                  <input
                    id="store-active"
                    type="checkbox"
                    checked={storeForm.is_active}
                    onChange={(event) => setStoreField('is_active', event.target.checked)}
                  />
                  <span>Active — visible to shoppers in search and the store directory</span>
                </label>
              </div>
            </div>

            {storeFormError && (
              <div className="inline-error" role="alert">
                <p>{storeFormError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeStoreModal}
                disabled={storeSaving}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={storeSaving}>
                {storeSaving ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    Saving...
                  </>
                ) : storeModal.mode === 'add' ? (
                  'Add store'
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={storeDeactivateTarget !== null}
        onClose={() => {
          if (storeToggleBusy === null) {
            setStoreDeactivateTarget(null);
            setStoreActionError(null);
          }
        }}
        labelledBy="deactivate-store-title"
        dismissOnBackdrop={false}
      >
        {storeDeactivateTarget && (
          <div className="modal-body">
            <p className="eyebrow">Hide from shoppers</p>
            <h2 className="modal-title" id="deactivate-store-title">
              Deactivate {storeDeactivateTarget.store_name}?
            </h2>
            <p className="modal-lede">
              Shoppers will no longer see this store or its{' '}
              {pluralize(storeDeactivateTarget.lot_count, 'active lot')} in search, the directory
              or store pages. Existing reservations and accounts stay safe, and you can reactivate
              the store at any time.
            </p>
            {storeActionError && (
              <div className="inline-error" role="alert">
                <p>{storeActionError}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setStoreDeactivateTarget(null);
                  setStoreActionError(null);
                }}
                disabled={storeToggleBusy !== null}
              >
                Keep store active
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleDeactivateStore}
                disabled={storeToggleBusy !== null}
              >
                {storeToggleBusy !== null ? 'Deactivating...' : 'Deactivate store'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={userModal !== null}
        onClose={closeUserModal}
        labelledBy="user-modal-title"
        className="modal--wide"
        dismissOnBackdrop={false}
      >
        {userModal && (
          <form className="modal-body" onSubmit={handleUserSubmit} noValidate>
            <p className="eyebrow">{userModal.mode === 'create' ? 'New account' : 'Edit account'}</p>
            <h2 className="modal-title" id="user-modal-title">
              {userModal.mode === 'create'
                ? 'Create an account'
                : `Edit ${userModal.user?.full_name ?? 'account'}`}
            </h2>
            <p className="modal-lede">
              {userModal.mode === 'create'
                ? 'Create a retailer or admin account. Retailer accounts need an assigned store.'
                : 'Update role, store, contact details and active status. Use Reset password to change a password.'}
            </p>

            <div className="lot-form__grid">
              <div className="field">
                <label className="field__label" htmlFor="admin-user-name">
                  Full name
                </label>
                <input
                  id="admin-user-name"
                  value={userForm.full_name}
                  onChange={(event) => setUserField('full_name', event.target.value)}
                  aria-invalid={Boolean(userErrors.full_name)}
                  aria-describedby={userErrors.full_name ? 'admin-user-name-error' : undefined}
                />
                {userErrors.full_name && (
                  <p className="field__error" id="admin-user-name-error">
                    {userErrors.full_name}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="admin-user-email">
                  Email
                </label>
                <input
                  id="admin-user-email"
                  type="email"
                  autoComplete="off"
                  value={userForm.email}
                  onChange={(event) => setUserField('email', event.target.value)}
                  readOnly={userModal.mode === 'edit'}
                  aria-invalid={Boolean(userErrors.email)}
                  aria-describedby={
                    userErrors.email
                      ? 'admin-user-email-error'
                      : userModal.mode === 'edit'
                        ? 'admin-user-email-hint'
                        : undefined
                  }
                />
                {userErrors.email ? (
                  <p className="field__error" id="admin-user-email-error">
                    {userErrors.email}
                  </p>
                ) : userModal.mode === 'edit' ? (
                  <p className="field__hint" id="admin-user-email-hint">
                    The sign-in email stays the same for an existing account.
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="admin-user-phone">
                  Phone (optional)
                </label>
                <input
                  id="admin-user-phone"
                  type="tel"
                  value={userForm.phone}
                  onChange={(event) => setUserField('phone', event.target.value)}
                  aria-invalid={Boolean(userErrors.phone)}
                  aria-describedby={userErrors.phone ? 'admin-user-phone-error' : undefined}
                />
                {userErrors.phone && (
                  <p className="field__error" id="admin-user-phone-error">
                    {userErrors.phone}
                  </p>
                )}
              </div>

              <div className="field">
                <label className="field__label" htmlFor="admin-user-role">
                  Role
                </label>
                <select
                  id="admin-user-role"
                  value={userForm.role}
                  onChange={(event) => {
                    const nextRole = event.target.value as UserRole;
                    setUserForm((current) => ({
                      ...current,
                      role: nextRole,
                      is_platform_admin:
                        nextRole === 'admin' ? current.is_platform_admin : false,
                    }));
                    if (userErrors.role) {
                      setUserErrors((current) => ({ ...current, role: undefined }));
                    }
                  }}
                  disabled={
                    userModal.mode === 'edit' &&
                    Boolean(userModal.user && isProtectedUser(userModal.user))
                  }
                  aria-invalid={Boolean(userErrors.role)}
                  aria-describedby={
                    userErrors.role
                      ? 'admin-user-role-error'
                      : userModal.mode === 'edit' && userModal.user && isProtectedUser(userModal.user)
                        ? 'admin-user-role-hint'
                        : undefined
                  }
                >
                  {userModal.mode === 'edit' && userForm.role === 'customer' && (
                    <option value="customer">Customer</option>
                  )}
                  <option value="retailer">Retailer</option>
                  <option value="admin">Admin</option>
                </select>
                {userErrors.role ? (
                  <p className="field__error" id="admin-user-role-error">
                    {userErrors.role}
                  </p>
                ) : userModal.mode === 'edit' &&
                  userModal.user &&
                  isProtectedUser(userModal.user) ? (
                  <p className="field__hint" id="admin-user-role-hint">
                    {userModal.user.id === selfId
                      ? 'You cannot change your own role or suspend your own account.'
                      : 'At least one active admin is required.'}
                  </p>
                ) : null}
              </div>

              {currentUser?.is_platform_admin && userForm.role === 'admin' && (
                <div className="field field--checkbox">
                  <label className="checkbox-field" htmlFor="admin-user-platform">
                    <input
                      id="admin-user-platform"
                      type="checkbox"
                      checked={userForm.is_platform_admin}
                      onChange={(event) =>
                        setUserField('is_platform_admin', event.target.checked)
                      }
                      disabled={
                        userModal.mode === 'edit' &&
                        Boolean(userModal.user && userModal.user.id === selfId)
                      }
                    />
                    <span>Platform administrator (can change platform settings)</span>
                  </label>
                  <p className="field__hint">
                    {userModal.mode === 'edit' &&
                    userModal.user?.id === selfId
                      ? 'You cannot remove your own platform administrator access.'
                      : 'Only platform administrators can change payment, email, hold and limit settings.'}
                  </p>
                </div>
              )}

              {userForm.role === 'retailer' && (
                <div className="field">
                  <label className="field__label" htmlFor="admin-user-location">
                    Assigned store
                  </label>
                  <select
                    id="admin-user-location"
                    value={userForm.location_id}
                    onChange={(event) => setUserField('location_id', event.target.value)}
                    aria-invalid={Boolean(userErrors.location_id)}
                    aria-describedby={
                      userErrors.location_id
                        ? 'admin-user-location-error'
                        : 'admin-user-location-hint'
                    }
                  >
                    <option value="">Choose a store</option>
                    {stores.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.store_name} — {store.city}
                      </option>
                    ))}
                  </select>
                  {userErrors.location_id ? (
                    <p className="field__error" id="admin-user-location-error">
                      {userErrors.location_id}
                    </p>
                  ) : (
                    <p className="field__hint" id="admin-user-location-hint">
                      {stores.length === 0
                        ? 'Create a store first from the Stores tab.'
                        : 'Retailer accounts can only manage this store.'}
                    </p>
                  )}
                </div>
              )}

              {userModal.mode === 'create' && (
                <div className="field field--full">
                  <label className="field__label" htmlFor="admin-user-password">
                    Temporary password
                  </label>
                  <input
                    id="admin-user-password"
                    type="password"
                    autoComplete="new-password"
                    value={userForm.password}
                    onChange={(event) => setUserField('password', event.target.value)}
                    aria-invalid={Boolean(userErrors.password)}
                    aria-describedby={
                      userErrors.password ? 'admin-user-password-error' : 'admin-user-password-hint'
                    }
                  />
                  {userErrors.password && (
                    <p className="field__error" id="admin-user-password-error">
                      {userErrors.password}
                    </p>
                  )}
                  <div id="admin-user-password-hint">
                    {userForm.password ? (
                      <PasswordChecklist value={userForm.password} />
                    ) : (
                      <p className="field__hint">
                        Use 10+ characters with uppercase, lowercase, a number, and a symbol.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {userModal.mode === 'edit' && (
                <div className="field field--checkbox">
                  <label className="checkbox-field" htmlFor="admin-user-active">
                    <input
                      id="admin-user-active"
                      type="checkbox"
                      checked={userForm.is_active}
                      onChange={(event) => setUserField('is_active', event.target.checked)}
                      disabled={Boolean(userModal.user && isProtectedUser(userModal.user))}
                    />
                    <span>Account is active and can sign in</span>
                  </label>
                </div>
              )}
            </div>

            {userFormError && (
              <div className="inline-error" role="alert">
                <p>{userFormError}</p>
              </div>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeUserModal}
                disabled={userSaving}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={userSaving}>
                {userSaving ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    Saving...
                  </>
                ) : userModal.mode === 'create' ? (
                  'Create account'
                ) : (
                  'Save changes'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={passwordTarget !== null}
        onClose={closePasswordReset}
        labelledBy="password-modal-title"
        dismissOnBackdrop={false}
      >
        {passwordTarget && (
          <form className="modal-body" onSubmit={handlePasswordReset} noValidate>
            <p className="eyebrow">Account security</p>
            <h2 className="modal-title" id="password-modal-title">
              Reset password for {passwordTarget.full_name}?
            </h2>
            <p className="modal-lede">
              Set a new password for {passwordTarget.email}. Their refresh sessions are revoked, so
              they will need to sign in again.
            </p>
            <div className="field field--modal">
              <label className="field__label" htmlFor="admin-new-password">
                New password
              </label>
              <input
                id="admin-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (passwordError) setPasswordError(null);
                }}
                aria-invalid={Boolean(passwordError)}
                aria-describedby={
                  passwordError ? 'admin-new-password-error' : 'admin-new-password-hint'
                }
                autoFocus
              />
              {passwordError ? (
                <p className="field__error" id="admin-new-password-error">
                  {passwordError}
                </p>
              ) : (
                <div id="admin-new-password-hint">
                  {newPassword ? (
                    <PasswordChecklist value={newPassword} />
                  ) : (
                    <p className="field__hint">
                      Use 10+ characters with uppercase, lowercase, a number, and a symbol.
                    </p>
                  )}
                </div>
              )}
            </div>
            {passwordFormError && (
              <div className="inline-error" role="alert">
                <p>{passwordFormError}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closePasswordReset}
                disabled={passwordBusy}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn--primary" disabled={passwordBusy}>
                {passwordBusy ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    Resetting...
                  </>
                ) : (
                  'Reset password'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={refundTarget !== null}
        onClose={closeRefund}
        labelledBy="refund-title"
        describedBy="refund-desc"
        dismissOnBackdrop={false}
      >
        {refundTarget && (
          <div className="modal-body">
            <p className="eyebrow">Refund and cancel</p>
            <h2 className="modal-title" id="refund-title">
              Refund {formatMoney(refundTarget.deposit_amount)} for {refundTarget.reference}?
            </h2>
            <p className="modal-lede" id="refund-desc">
              This cancels the reservation for {refundTarget.customer_name} at{' '}
              {refundTarget.store_name}, releases {refundTarget.quantity_boxes} held boxes, and
              refunds the {formatMoney(refundTarget.deposit_amount)} deposit to the original
              payment method. Refunds usually take 3-5 business days.
              {refundTarget.payment_status === 'refund_pending'
                ? ' This reservation already has a pending refund.'
                : ''}
            </p>
            {refundError && (
              <div className="inline-error" role="alert">
                <p>{refundError}</p>
              </div>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={closeRefund}
                disabled={refundBusy}
              >
                Keep reservation
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={handleRefund}
                disabled={refundBusy}
              >
                {refundBusy
                  ? 'Refunding...'
                  : `Refund ${formatMoney(refundTarget.deposit_amount)} and cancel`}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}