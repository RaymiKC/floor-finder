import {
  ArrowRight,
  ChartColumn,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  Store,
  UserRound,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { LoadingState } from '../components/AsyncState';
import { PasswordChecklist, passwordIsValid } from '../components/PasswordChecklist';
import { getErrorMessage } from '../lib/api';
import { homeForRole, roleLabel, safeNextPath, useAuth } from '../lib/auth';
import { DEMO_MODE } from '../lib/config';
import { cx } from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { UserRole } from '../types';

type AuthMode = 'login' | 'register';

interface FieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

const DEMO_ACCOUNTS = [
  {
    role: 'customer' as const,
    name: 'Daniela T.',
    email: 'shopper@floorfinder.demo',
    description: 'Search, compare offers and hold flooring with a 5% deposit.',
    icon: UserRound,
  },
  {
    role: 'retailer' as const,
    name: 'Westside Floors — Mississauga',
    email: 'retailer@floorfinder.demo',
    description: 'Manage your catalogue and confirm pickups by code.',
    icon: Store,
  },
  {
    role: 'admin' as const,
    name: 'FloorFinder Admin',
    email: 'admin@floorfinder.demo',
    description: 'Run stores, accounts, the ledger and demo resets.',
    icon: ChartColumn,
  },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage({ initialMode }: { initialMode?: AuthMode }) {
  const { user, initializing, login, register, logout } = useAuth();
  const { notify } = useAppOutletContext();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const reason = searchParams.get('reason');
  const requestedMode = searchParams.get('mode');

  const [mode, setMode] = useState<AuthMode>(
    initialMode ?? (location.pathname === '/register' || requestedMode === 'register' ? 'register' : 'login'),
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const termsRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<AuthMode, HTMLButtonElement | null>>({
    login: null,
    register: null,
  });

  useEffect(() => {
    if (initializing) return;
    const timer = window.setTimeout(() => {
      if (mode === 'login') emailRef.current?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(timer);
    // Only run when the page is ready and the mode is login.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initializing]);

  function clearError(key: keyof FieldErrors) {
    setErrors((current) => {
      if (!current[key]) return current;
      const nextErrors = { ...current };
      delete nextErrors[key];
      return nextErrors;
    });
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrors({});
    setFormError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    const target: AuthMode =
      event.key === 'Home'
        ? 'login'
        : event.key === 'End'
          ? 'register'
          : mode === 'login'
            ? 'register'
            : 'login';
    switchMode(target);
    tabRefs.current[target]?.focus();
  }

  function useDemoEmail(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('');
    setErrors({});
    setFormError(null);
    window.setTimeout(() => passwordRef.current?.focus(), 0);
  }

  function validate(): FieldErrors {
    const nextErrors: FieldErrors = {};
    const cleanEmail = email.trim();
    if (mode === 'register' && fullName.trim().length < 2) {
      nextErrors.fullName = 'Enter your full name (at least 2 characters).';
    }
    if (!cleanEmail) {
      nextErrors.email = 'Enter your email address.';
    } else if (!EMAIL_PATTERN.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid email address, like you@example.com.';
    }
    if (!password) {
      nextErrors.password = 'Enter your password.';
    } else if (mode === 'register' && !passwordIsValid(password)) {
      nextErrors.password = 'Use 10+ characters with uppercase, lowercase, a number, and a symbol.';
    }
    if (mode === 'register') {
      if (!confirmPassword) {
        nextErrors.confirmPassword = 'Re-enter your password.';
      } else if (password !== confirmPassword) {
        nextErrors.confirmPassword = 'Passwords do not match.';
      }
      if (!termsAccepted) {
        nextErrors.terms = 'Please accept the Terms and Privacy Policy to create an account.';
      }
    }
    return nextErrors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setFormError('Please fix the highlighted fields.');
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.password) passwordRef.current?.focus();
      else if (nextErrors.confirmPassword) confirmRef.current?.focus();
      else if (nextErrors.terms) termsRef.current?.focus();
      return;
    }

    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      const cleanEmail = email.trim();
      const signedIn =
        mode === 'login'
          ? await login(cleanEmail, password)
          : await register({
              email: cleanEmail,
              full_name: fullName.trim(),
              password,
            });
      notify(
        mode === 'login'
          ? `Signed in as ${signedIn.full_name}.`
          : `Welcome to FloorFinder, ${signedIn.full_name}.`,
      );
      navigate(next ?? homeForRole(signedIn.role), { replace: true });
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await logout();
    notify('Signed out.', 'info');
  }

  if (initializing) {
    return (
      <div className="page page--customer auth-page">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  const passwordTyped = password.length > 0;

  return (
    <div className="page page--customer auth-page">
      <div className="auth-layout">
        <section className="auth-card" aria-labelledby="auth-title">
          <p className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Create an account'}</p>
          <h1 id="auth-title">
            {mode === 'login' ? 'Sign in to FloorFinder.' : 'Start reserving local floors.'}
          </h1>
          <p className="auth-lede">
            {mode === 'login'
              ? 'Sign in to reserve flooring, manage your store, or review referral earnings.'
              : 'Create a customer account to hold boxes and receive a pickup code.'}
          </p>

          {user && (
            <div className="auth-session">
              <div>
                <strong>Signed in as {user.full_name}</strong>
                <span>
                  {roleLabel(user.role)}
                  {user.location ? ` · ${user.location.store_name}` : ''}
                </span>
              </div>
              <div className="auth-session__actions">
                <Link to={homeForRole(user.role)} className="btn btn--ghost btn--sm">
                  Open workspace
                </Link>
                <button type="button" className="btn btn--ghost btn--sm" onClick={handleSignOut}>
                  Sign out
                </button>
              </div>
            </div>
          )}

          {reason === 'role' && (
            <div className="notice notice--info">
              <LockKeyhole size={17} aria-hidden="true" />
              <span>
                That area uses a different account type. Sign in here with the right account to
                continue.
              </span>
            </div>
          )}

          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              ref={(node) => {
                tabRefs.current.login = node;
              }}
              type="button"
              role="tab"
              id="auth-tab-login"
              aria-selected={mode === 'login'}
              aria-controls="auth-panel"
              tabIndex={mode === 'login' ? 0 : -1}
              className={cx('auth-tab', mode === 'login' && 'is-active')}
              onClick={() => switchMode('login')}
              onKeyDown={handleTabKeyDown}
            >
              Sign in
            </button>
            <button
              ref={(node) => {
                tabRefs.current.register = node;
              }}
              type="button"
              role="tab"
              id="auth-tab-register"
              aria-selected={mode === 'register'}
              aria-controls="auth-panel"
              tabIndex={mode === 'register' ? 0 : -1}
              className={cx('auth-tab', mode === 'register' && 'is-active')}
              onClick={() => switchMode('register')}
              onKeyDown={handleTabKeyDown}
            >
              Create customer account
            </button>
          </div>

          <div
            role="tabpanel"
            id="auth-panel"
            aria-labelledby={mode === 'login' ? 'auth-tab-login' : 'auth-tab-register'}
          >
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              {mode === 'register' && (
                <div className="field">
                  <label className="field__label" htmlFor="register-full-name">
                    Full name
                  </label>
                  <input
                    ref={fullNameRef}
                    id="register-full-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => {
                      setFullName(event.target.value);
                      clearError('fullName');
                    }}
                    aria-invalid={Boolean(errors.fullName)}
                    aria-describedby={errors.fullName ? 'register-full-name-error' : undefined}
                    placeholder="Daniela Toska"
                  />
                  {errors.fullName && (
                    <p className="field__error" id="register-full-name-error">
                      {errors.fullName}
                    </p>
                  )}
                </div>
              )}

              <div className="field">
                <label className="field__label" htmlFor="auth-email">
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    clearError('email');
                  }}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'auth-email-error' : undefined}
                  placeholder="you@example.com"
                />
                {errors.email && (
                  <p className="field__error" id="auth-email-error">
                    {errors.email}
                  </p>
                )}
              </div>

              <div className="field">
                <div className="field__label-row">
                  <label className="field__label" htmlFor="auth-password">
                    Password
                  </label>
                  {mode === 'login' && (
                    <Link to="/forgot-password" className="field__link">
                      Forgot password?
                    </Link>
                  )}
                </div>
                <div className="password-field">
                  <input
                    ref={passwordRef}
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      clearError('password');
                    }}
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={
                      errors.password
                        ? 'auth-password-error'
                        : mode === 'register'
                          ? 'auth-password-hint'
                          : undefined
                    }
                    placeholder={mode === 'login' ? 'Your password' : 'Create a strong password'}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((show) => !show)}
                  >
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="field__error" id="auth-password-error">
                    {errors.password}
                  </p>
                )}
                {mode === 'register' && (
                  <div id="auth-password-hint">
                    {!passwordTyped ? (
                      <p className="auth-hint">
                        Use 10+ characters with uppercase, lowercase, a number, and a symbol.
                      </p>
                    ) : (
                      <PasswordChecklist value={password} />
                    )}
                  </div>
                )}
              </div>

              {mode === 'register' && (
                <>
                  <div className="field">
                    <label className="field__label" htmlFor="auth-confirm-password">
                      Confirm password
                    </label>
                    <input
                      ref={confirmRef}
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(event) => {
                        setConfirmPassword(event.target.value);
                        clearError('confirmPassword');
                      }}
                      aria-invalid={Boolean(errors.confirmPassword)}
                      aria-describedby={
                        errors.confirmPassword ? 'auth-confirm-password-error' : undefined
                      }
                      placeholder="Repeat your password"
                    />
                    {errors.confirmPassword && (
                      <p className="field__error" id="auth-confirm-password-error">
                        {errors.confirmPassword}
                      </p>
                    )}
                  </div>

                  <div className="field">
                    <label className="checkbox-field" htmlFor="auth-terms">
                      <input
                        ref={termsRef}
                        id="auth-terms"
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(event) => {
                          setTermsAccepted(event.target.checked);
                          clearError('terms');
                        }}
                        aria-invalid={Boolean(errors.terms)}
                        aria-describedby={errors.terms ? 'auth-terms-error' : undefined}
                      />
                      <span>
                        I agree to the <Link to="/terms">Terms of service</Link> and{' '}
                        <Link to="/privacy">Privacy policy</Link>.
                      </span>
                    </label>
                    {errors.terms && (
                      <p className="field__error" id="auth-terms-error">
                        {errors.terms}
                      </p>
                    )}
                  </div>
                </>
              )}

              {formError && (
                <div className="inline-error" role="alert">
                  <p>{formError}</p>
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary btn--lg btn--block"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <span className="spinner spinner--sm" aria-hidden="true" />
                    {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                  </>
                ) : (
                  <>
                    {mode === 'login' ? 'Sign in' : 'Create account'}
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            {mode === 'register' && (
              <p className="auth-hint auth-hint--footer">
                Store and admin accounts are created by FloorFinder.{' '}
                <Link to="/for-stores">List your store</Link> to get started.
              </p>
            )}
          </div>

          {mode === 'login' && (
            <p className="auth-hint auth-hint--footer">
              New to FloorFinder?{' '}
              <button type="button" className="link-button" onClick={() => switchMode('register')}>
                Create a customer account
              </button>
            </p>
          )}

          {DEMO_MODE && (
            <p className="auth-note">
              <LockKeyhole size={14} aria-hidden="true" />
              Demo only: accounts, deposits, and pickup codes are sample data.
            </p>
          )}
        </section>

        {DEMO_MODE ? (
          <aside className="demo-accounts" aria-labelledby="demo-accounts-title">
            <p className="eyebrow">Demo accounts</p>
            <h2 id="demo-accounts-title">Choose a role to explore.</h2>
            <p className="demo-accounts__lede">
              Pick a sample email and enter the demo password from the README. Each role can only
              use its own workspace and data.
            </p>

            <div className="demo-account-list">
              {DEMO_ACCOUNTS.map((account) => {
                const Icon = account.icon;
                const selected = email.trim().toLowerCase() === account.email;
                return (
                  <article
                    key={account.role}
                    className={cx('demo-account', selected && 'is-selected')}
                  >
                    <span className="demo-account__icon" aria-hidden="true">
                      <Icon size={19} />
                    </span>
                    <div className="demo-account__body">
                      <div className="demo-account__top">
                        <strong>{account.name}</strong>
                        <span className={`role-pill role-pill--${account.role as UserRole}`}>
                          {roleLabel(account.role)}
                        </span>
                      </div>
                      <p>{account.description}</p>
                      <code className="demo-account__email">{account.email}</code>
                    </div>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => useDemoEmail(account.email)}
                      aria-label={`Use ${roleLabel(account.role).toLowerCase()} demo email`}
                    >
                      {selected ? 'Selected' : 'Use email'}
                    </button>
                  </article>
                );
              })}
            </div>

            <p className="demo-accounts__fine">
              <ShieldCheck size={15} aria-hidden="true" />
              Retailer access is limited to the assigned store. Admin accounts can manage stores,
              accounts and the ledger.
            </p>
          </aside>
        ) : (
          <aside className="auth-aside" aria-labelledby="auth-aside-title">
            <p className="eyebrow">Why FloorFinder</p>
            <h2 id="auth-aside-title">Local stock, clear totals.</h2>
            <ul className="auth-aside__list">
              <li>
                <Check size={17} aria-hidden="true" />
                See the whole-box total before you reserve.
              </li>
              <li>
                <Check size={17} aria-hidden="true" />
                Hold the exact boxes with a 5% deposit.
              </li>
              <li>
                <Check size={17} aria-hidden="true" />
                Pick up in store with a one-time pickup code.
              </li>
            </ul>
            <Link to="/how-it-works" className="btn btn--ghost">
              How FloorFinder works
            </Link>
          </aside>
        )}
      </div>
    </div>
  );
}