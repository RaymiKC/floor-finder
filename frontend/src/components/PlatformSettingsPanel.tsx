import {
  AlertTriangle,
  CheckCircle2,
  History,
  LockKeyhole,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

import { ErrorState, LoadingState } from './AsyncState';
import type { ToastTone } from './Toast';
import { api, getErrorMessage } from '../lib/api';
import { cx, formatDateTime } from '../lib/format';
import type {
  PaymentProviderName,
  PlatformSettings,
  PlatformSettingsUpdatePayload,
  PlatformSettingsValues,
  SecretSettingKey,
} from '../types';

interface PlatformSettingsPanelProps {
  notify: (message: string, tone?: ToastTone) => void;
}

type SecretInputs = Record<SecretSettingKey, string>;

const EMPTY_SECRETS: SecretInputs = {
  stripe_secret_key: '',
  stripe_webhook_secret: '',
  smtp_password: '',
};

type NumberSettingKey =
  | 'login_max_attempts'
  | 'login_ip_max_attempts'
  | 'login_window_seconds'
  | 'register_max_attempts'
  | 'register_window_seconds'
  | 'password_reset_max_attempts'
  | 'password_reset_window_seconds';

const NUMBER_FIELDS: Array<{
  key: NumberSettingKey;
  label: string;
  hint: string;
  min: number;
  max: number;
}> = [
  {
    key: 'login_max_attempts',
    label: 'Login attempts per account',
    hint: 'Failures allowed per account inside the login window (1-50).',
    min: 1,
    max: 50,
  },
  {
    key: 'login_ip_max_attempts',
    label: 'Login attempts per IP',
    hint: 'All sign-in attempts allowed from one address in the window (1-500).',
    min: 1,
    max: 500,
  },
  {
    key: 'login_window_seconds',
    label: 'Login window (seconds)',
    hint: 'Sliding window for login rate limits (60-86400).',
    min: 60,
    max: 86400,
  },
  {
    key: 'register_max_attempts',
    label: 'Registrations per IP',
    hint: 'New account attempts allowed per address in the window (1-100).',
    min: 1,
    max: 100,
  },
  {
    key: 'register_window_seconds',
    label: 'Registration window (seconds)',
    hint: 'Sliding window for registration rate limits (60-86400).',
    min: 60,
    max: 86400,
  },
  {
    key: 'password_reset_max_attempts',
    label: 'Password reset attempts',
    hint: 'Forgot-password requests and reset attempts allowed in the window (1-100).',
    min: 1,
    max: 100,
  },
  {
    key: 'password_reset_window_seconds',
    label: 'Password reset window (seconds)',
    hint: 'Sliding window for password reset limits (60-86400).',
    min: 60,
    max: 86400,
  },
];

const SECRET_LABELS: Record<SecretSettingKey, string> = {
  stripe_secret_key: 'Stripe secret key',
  stripe_webhook_secret: 'Stripe webhook signing secret',
  smtp_password: 'SMTP password',
};

const SECRET_KEYS = Object.keys(SECRET_LABELS) as SecretSettingKey[];

function isSecretKey(key: string): key is SecretSettingKey {
  return (SECRET_KEYS as string[]).includes(key);
}

function settingLabel(key: string): string {
  if (isSecretKey(key)) return SECRET_LABELS[key];
  const numberField = NUMBER_FIELDS.find((field) => field.key === key);
  if (numberField) return numberField.label;
  const labels: Record<string, string> = {
    payments_provider: 'Payment provider',
    frontend_url: 'Public web URL',
    reservation_hold_minutes: 'Hold duration',
    smtp_host: 'SMTP host',
    smtp_port: 'SMTP port',
    smtp_username: 'SMTP username',
    smtp_from: 'From address',
    smtp_starttls: 'STARTTLS',
    log_level: 'Log level',
  };
  return labels[key] ?? key;
}

function normalizeValues(values: PlatformSettingsValues): PlatformSettingsValues {
  return {
    ...values,
    payments_provider: values.payments_provider.trim().toLowerCase() as PaymentProviderName,
    frontend_url: values.frontend_url.trim().replace(/\/+$/, ''),
    smtp_host: values.smtp_host.trim(),
    smtp_username: values.smtp_username.trim(),
    smtp_from: values.smtp_from.trim(),
    log_level: values.log_level.trim().toUpperCase(),
  };
}

function sameValues(a: PlatformSettingsValues, b: PlatformSettingsValues): boolean {
  const normalizedA = normalizeValues(a);
  const normalizedB = normalizeValues(b);
  return (Object.keys(normalizedA) as Array<keyof PlatformSettingsValues>).every(
    (key) => normalizedA[key] === normalizedB[key],
  );
}

function secretStatusLabel(
  configured: boolean,
  overridden: boolean,
  ignored = false,
): string {
  if (ignored) return 'Stored value ignored — re-enter or clear';
  if (!configured) return 'Not set';
  if (overridden) return 'Configured in panel';
  return 'Configured by environment';
}

export function PlatformSettingsPanel({ notify }: PlatformSettingsPanelProps) {
  const [data, setData] = useState<PlatformSettings | null>(null);
  const [form, setForm] = useState<PlatformSettingsValues | null>(null);
  const [secrets, setSecrets] = useState<SecretInputs>(EMPTY_SECRETS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState<SecretSettingKey | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPlatformSettings()
      .then((response) => {
        if (cancelled) return;
        setData(response);
        setForm(response.values);
        setSecrets(EMPTY_SECRETS);
        setFormError(null);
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

  const dirty = useMemo(() => {
    if (!data || !form) return false;
    if (!sameValues(form, data.values)) return true;
    return SECRET_KEYS.some((key) => secrets[key].trim().length > 0);
  }, [data, form, secrets]);

  const needsRepair = (data?.ignored_keys.length ?? 0) > 0;
  const unresolvedIgnoredSecret = useMemo(
    () =>
      (data?.ignored_keys ?? []).some(
        (key) => isSecretKey(key) && secrets[key].trim().length === 0,
      ),
    [data, secrets],
  );

  function setField<K extends keyof PlatformSettingsValues>(
    key: K,
    value: PlatformSettingsValues[K],
  ) {
    setForm((current) => (current ? { ...current, [key]: value } : current));
    if (formError) setFormError(null);
  }

  function resetForm() {
    if (!data) return;
    setForm(data.values);
    setSecrets(EMPTY_SECRETS);
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !form || saving) return;
    if (unresolvedIgnoredSecret) {
      notify(
        'Re-enter or clear every ignored stored secret before saving settings.',
        'error',
      );
      return;
    }
    const normalizedForm = normalizeValues(form);
    const normalizedCurrent = normalizeValues(data.values);
    const payload: PlatformSettingsUpdatePayload = {};
    (Object.keys(normalizedForm) as Array<keyof PlatformSettingsValues>).forEach((key) => {
      const isIgnored = data.ignored_keys.includes(key);
      if (normalizedForm[key] !== normalizedCurrent[key] || isIgnored) {
        (payload as Record<string, unknown>)[key] = normalizedForm[key];
      }
    });
    SECRET_KEYS.forEach((key) => {
      const value = secrets[key];
      if (value.trim().length > 0) {
        payload[key] = value;
      }
    });
    if (Object.keys(payload).length === 0) {
      notify('No platform setting changes to save.', 'info');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const updated = await api.updatePlatformSettings(payload);
      setData(updated);
      setForm(updated.values);
      setSecrets(EMPTY_SECRETS);
      notify('Platform settings saved. New requests use them immediately.', 'success');
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function clearSecret(key: SecretSettingKey) {
    if (!data || !form || clearing) return;
    const keepUnsavedValues = !sameValues(form, data.values);
    setClearing(key);
    setFormError(null);
    try {
      const updated = await api.updatePlatformSettings({ clear_secrets: [key] });
      setData(updated);
      if (!keepUnsavedValues) setForm(updated.values);
      setSecrets((current) => ({ ...current, [key]: '' }));
      setFormError(null);
      notify(
        `${SECRET_LABELS[key]} stored override cleared. The environment value applies again.`,
        'info',
      );
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setClearing(null);
    }
  }

  if (loading) {
    return <LoadingState label="Loading platform settings..." />;
  }
  if (error) {
    return (
      <ErrorState
        title="Could not load platform settings."
        message={error}
        onRetry={() => setRetryToken((token) => token + 1)}
      />
    );
  }
  if (!data || !form) return null;

  const overridden = new Set(data.overridden_keys);
  const ignored = new Set(data.ignored_keys);

  return (
    <div className="platform-settings">
      <div className="catalogue-toolbar">
        <div>
          <p className="eyebrow">Platform configuration</p>
          <h2>Platform settings</h2>
          <p className="catalogue-toolbar__note">
            Payments, email, hold timing, rate limits and logging. Visible only to platform
            administrators.
          </p>
        </div>
      </div>

      {ignored.size > 0 && (
        <div className="inline-error platform-settings__degraded" role="alert">
          <p>
            Some saved platform settings could not be loaded, so environment values are active
            for all panel overrides until this is fixed. Re-enter the affected secrets or clear
            their stored values, then save: {Array.from(ignored).map(settingLabel).join(', ')}.
          </p>
        </div>
      )}

      <div className="notice notice--info platform-settings__notice">
        <ShieldCheck size={17} aria-hidden="true" />
        <span>
          Provider secrets are write-only: they are encrypted at rest, never returned by the API
          and never written to audit history. Changes apply immediately on this single-instance
          deployment; restart other API instances if you scale out. Database URL, JWT secret, CORS
          origins, environment and demo seeding stay deployment-managed for safety.
        </span>
      </div>

      <form className="platform-settings__form" onSubmit={handleSubmit} noValidate>
        <section className="settings-card" aria-labelledby="settings-payments-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <LockKeyhole size={18} />
            </span>
            <div>
              <h3 id="settings-payments-title">Payments</h3>
              <p>Deposit collection for new reservations.</p>
            </div>
          </div>
          <div className="settings-grid">
            <div className="field">
              <label className="field__label" htmlFor="settings-payments-provider">
                Payment provider
              </label>
              <select
                id="settings-payments-provider"
                value={form.payments_provider}
                onChange={(event) =>
                  setField('payments_provider', event.target.value as PaymentProviderName)
                }
              >
                <option value="manual">Manual — collect deposit in store (local/test)</option>
                <option value="stripe">Stripe Checkout — pay deposit online</option>
              </select>
              <p className="field__hint">
                Production requires Stripe. Manual mode is for local demos and tests.
              </p>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="settings-frontend-url">
                Public web URL
              </label>
              <input
                id="settings-frontend-url"
                type="url"
                value={form.frontend_url}
                onChange={(event) => setField('frontend_url', event.target.value)}
                placeholder="https://floorfinder.example.com"
              />
              <p className="field__hint">
                Used for Stripe return links and password reset emails. HTTPS is required in
                production.
              </p>
            </div>

            {(['stripe_secret_key', 'stripe_webhook_secret'] as SecretSettingKey[]).map(
              (key) => {
                const state = data.secrets[key];
                return (
                  <div className="field settings-secret" key={key}>
                    <div className="field__label-row">
                      <label className="field__label" htmlFor={`settings-${key}`}>
                        {SECRET_LABELS[key]}
                      </label>
                      <span
                        className={cx(
                          'secret-state',
                          state.configured ? 'secret-state--set' : 'secret-state--empty',
                        )}
                      >
                        {secretStatusLabel(
                          state.configured,
                          state.overridden,
                          ignored.has(key),
                        )}
                      </span>
                    </div>
                    <input
                      id={`settings-${key}`}
                      type="password"
                      autoComplete="off"
                      value={secrets[key]}
                      onChange={(event) => {
                        const value = event.target.value;
                        setSecrets((current) => ({ ...current, [key]: value }));
                        if (formError) setFormError(null);
                      }}
                      placeholder={
                        state.configured
                          ? 'Leave blank to keep the current secret'
                          : 'Enter the secret value'
                      }
                      aria-describedby={`settings-${key}-hint`}
                    />
                    <p className="field__hint" id={`settings-${key}-hint`}>
                      Write-only and encrypted at rest. Saving replaces the current value.
                    </p>
                    {(state.overridden || ignored.has(key)) && (
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm settings-secret__clear"
                        onClick={() => void clearSecret(key)}
                        disabled={clearing !== null || saving}
                      >
                        {clearing === key ? 'Clearing...' : 'Clear stored override'}
                      </button>
                    )}
                  </div>
                );
              },
            )}
          </div>
        </section>

        <section className="settings-card" aria-labelledby="settings-hold-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <CheckCircle2 size={18} />
            </span>
            <div>
              <h3 id="settings-hold-title">Reservation holds</h3>
              <p>How long an unpaid Stripe hold keeps boxes reserved.</p>
            </div>
          </div>
          <div className="settings-grid">
            <div className="field">
              <label className="field__label" htmlFor="settings-hold-minutes">
                Hold duration (minutes)
              </label>
              <input
                id="settings-hold-minutes"
                type="number"
                min={30}
                max={1440}
                step={1}
                value={form.reservation_hold_minutes}
                onChange={(event) =>
                  setField('reservation_hold_minutes', Number(event.target.value))
                }
              />
              <p className="field__hint">
                30 to 1440 minutes. Stripe requires at least 30; a 60-second buffer is added when
                creating Checkout Sessions.
              </p>
            </div>
          </div>
        </section>

        <section className="settings-card" aria-labelledby="settings-email-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <History size={18} />
            </span>
            <div>
              <h3 id="settings-email-title">Email notifications</h3>
              <p>SMTP delivery. Leave the host empty to log notifications without sending.</p>
            </div>
          </div>
          <div className="settings-grid">
            <div className="field">
              <label className="field__label" htmlFor="settings-smtp-host">
                SMTP host
              </label>
              <input
                id="settings-smtp-host"
                value={form.smtp_host}
                onChange={(event) => setField('smtp_host', event.target.value)}
                placeholder="smtp.example.com"
              />
              <p className="field__hint">
                Empty disables sending and uses the token-safe log fallback.
              </p>
            </div>
            <div className="field">
              <label className="field__label" htmlFor="settings-smtp-port">
                SMTP port
              </label>
              <input
                id="settings-smtp-port"
                type="number"
                min={1}
                max={65535}
                step={1}
                value={form.smtp_port}
                onChange={(event) => setField('smtp_port', Number(event.target.value))}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="settings-smtp-username">
                SMTP username
              </label>
              <input
                id="settings-smtp-username"
                autoComplete="off"
                value={form.smtp_username}
                onChange={(event) => setField('smtp_username', event.target.value)}
              />
            </div>
            <div className="field settings-secret">
              <div className="field__label-row">
                <label className="field__label" htmlFor="settings-smtp-password">
                  {SECRET_LABELS.smtp_password}
                </label>
                <span
                  className={cx(
                    'secret-state',
                    data.secrets.smtp_password.configured
                      ? 'secret-state--set'
                      : 'secret-state--empty',
                  )}
                >
                  {secretStatusLabel(
                    data.secrets.smtp_password.configured,
                    data.secrets.smtp_password.overridden,
                    ignored.has('smtp_password'),
                  )}
                </span>
              </div>
              <input
                id="settings-smtp-password"
                type="password"
                autoComplete="off"
                value={secrets.smtp_password}
                onChange={(event) => {
                  const value = event.target.value;
                  setSecrets((current) => ({ ...current, smtp_password: value }));
                  if (formError) setFormError(null);
                }}
                placeholder={
                  data.secrets.smtp_password.configured
                    ? 'Leave blank to keep the current secret'
                    : 'Enter the SMTP password'
                }
                aria-describedby="settings-smtp-password-hint"
              />
              <p className="field__hint" id="settings-smtp-password-hint">
                Write-only and encrypted at rest. Leave blank unless you are replacing or
                repairing the stored value.
              </p>
              {(data.secrets.smtp_password.overridden || ignored.has('smtp_password')) && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm settings-secret__clear"
                  onClick={() => void clearSecret('smtp_password')}
                  disabled={clearing !== null || saving}
                >
                  {clearing === 'smtp_password' ? 'Clearing...' : 'Clear stored override'}
                </button>
              )}
            </div>
            <div className="field">
              <label className="field__label" htmlFor="settings-smtp-from">
                From address
              </label>
              <input
                id="settings-smtp-from"
                value={form.smtp_from}
                onChange={(event) => setField('smtp_from', event.target.value)}
                placeholder="FloorFinder <no-reply@example.com>"
              />
            </div>
            <div className="field field--checkbox">
              <label className="checkbox-field" htmlFor="settings-smtp-starttls">
                <input
                  id="settings-smtp-starttls"
                  type="checkbox"
                  checked={form.smtp_starttls}
                  onChange={(event) => setField('smtp_starttls', event.target.checked)}
                />
                <span>Require STARTTLS with certificate verification</span>
              </label>
              <p className="field__hint">
                Required whenever an SMTP host is configured in production or staging.
              </p>
            </div>
          </div>
        </section>

        <section className="settings-card" aria-labelledby="settings-limits-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <AlertTriangle size={18} />
            </span>
            <div>
              <h3 id="settings-limits-title">Rate limits and logging</h3>
              <p>In-memory limits apply per API process; restart clears counters.</p>
            </div>
          </div>
          <div className="settings-grid">
            {NUMBER_FIELDS.map((field) => (
              <div className="field" key={field.key}>
                <label className="field__label" htmlFor={`settings-${field.key}`}>
                  {field.label}
                  {overridden.has(field.key) && (
                    <span className="override-tag">Saved in panel</span>
                  )}
                </label>
                <input
                  id={`settings-${field.key}`}
                  type="number"
                  min={field.min}
                  max={field.max}
                  step={1}
                  value={form[field.key]}
                  onChange={(event) => setField(field.key, Number(event.target.value))}
                />
                <p className="field__hint">{field.hint}</p>
              </div>
            ))}
            <div className="field">
              <label className="field__label" htmlFor="settings-log-level">
                Log level
                {overridden.has('log_level') && (
                  <span className="override-tag">Saved in panel</span>
                )}
              </label>
              <select
                id="settings-log-level"
                value={form.log_level}
                onChange={(event) => setField('log_level', event.target.value)}
              >
                <option value="DEBUG">DEBUG</option>
                <option value="INFO">INFO</option>
                <option value="WARNING">WARNING</option>
                <option value="ERROR">ERROR</option>
              </select>
              <p className="field__hint">Applied immediately after saving.</p>
            </div>
          </div>
        </section>

        {formError && (
          <div className="inline-error" role="alert">
            <p>{formError}</p>
          </div>
        )}

        <div className="settings-actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={resetForm}
            disabled={!dirty || saving || clearing !== null}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Reset changes
          </button>
          <button
            type="submit"
            className="btn btn--primary"
            disabled={
              (!dirty && !needsRepair) ||
              saving ||
              clearing !== null ||
              unresolvedIgnoredSecret
            }
          >
            {saving ? (
              <>
                <span className="spinner spinner--sm" aria-hidden="true" />
                Saving...
              </>
            ) : (
              <>
                <Save size={16} aria-hidden="true" />
                Save platform settings
              </>
            )}
          </button>
        </div>
      </form>

      <section className="settings-card settings-history" aria-labelledby="settings-history-title">
        <div className="settings-card__head">
          <span className="settings-card__icon" aria-hidden="true">
            <History size={18} />
          </span>
          <div>
            <h3 id="settings-history-title">Recent setting changes</h3>
            <p>Keys and actors only. Secret values are never stored in history.</p>
          </div>
        </div>
        {data.history.length === 0 ? (
          <p className="settings-history__empty">No platform setting changes recorded yet.</p>
        ) : (
          <ul className="settings-history__list">
            {data.history.slice(0, 20).map((item) => (
              <li key={item.id} className="settings-history__item">
                <span className="settings-history__key">{item.key}</span>
                <span
                  className={cx(
                    'settings-history__action',
                    item.action === 'cleared'
                      ? 'settings-history__action--cleared'
                      : 'settings-history__action--updated',
                  )}
                >
                  {item.action}
                </span>
                <span className="settings-history__actor">
                  {item.changed_by_email ?? 'System'}
                </span>
                <span className="settings-history__time">{formatDateTime(item.changed_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
