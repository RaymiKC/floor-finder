import {
  ArrowRight,
  ChartColumn,
  LockKeyhole,
  ShieldCheck,
  Store,
  UserRound,
} from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { LoadingState } from '../components/AsyncState';
import { getErrorMessage } from '../lib/api';
import {
  homeForRole,
  roleLabel,
  safeNextPath,
  useAuth,
} from '../lib/auth';
import { cx } from '../lib/format';
import { useAppOutletContext } from '../lib/outlet';
import type { UserRole } from '../types';

type AuthMode = 'login' | 'register';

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
    description: 'Manage assigned store stock and confirm pickup codes.',
    icon: Store,
  },
  {
    role: 'admin' as const,
    name: 'FloorFinder Admin',
    email: 'admin@floorfinder.demo',
    description: 'Track referrals, commission, and reset the demo data.',
    icon: ChartColumn,
  },
];

export function LoginPage() {
  const { user, initializing, login, register, logout } = useAuth();
  const { notify } = useAppOutletContext();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const reason = searchParams.get('reason');
  const requestedMode = searchParams.get('mode');

  const [mode, setMode] = useState<AuthMode>(requestedMode === 'register' ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  }

  function useDemoEmail(demoEmail: string) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('');
    setError(null);
    passwordRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (mode === 'register') {
      if (!fullName.trim()) {
        setError('Enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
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
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }

  if (initializing) {
    return (
      <div className="page page--customer auth-page">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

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
              : 'Create a customer account to hold boxes and receive a pickup pass.'}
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
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    logout();
                    notify('Signed out.', 'info');
                  }}
                >
                  Sign out
                </button>
              </div>
            </div>
          )}

          {reason === 'role' && (
            <div className="notice notice--info">
              <LockKeyhole size={17} aria-hidden="true" />
              <span>
                That area uses a different account type. Signing in here replaces your current
                session.
              </span>
            </div>
          )}

          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              className={cx('auth-tab', mode === 'login' && 'is-active')}
              onClick={() => switchMode('login')}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={cx('auth-tab', mode === 'register' && 'is-active')}
              onClick={() => switchMode('register')}
            >
              Create customer account
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {mode === 'register' && (
              <label className="field">
                <span className="field__label">Full name</span>
                <input
                  name="fullName"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Daniela Toska"
                />
              </label>
            )}

            <label className="field">
              <span className="field__label">Email</span>
              <input
                ref={emailRef}
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>

            <label className="field">
              <span className="field__label">Password</span>
              <input
                ref={passwordRef}
                name="password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Your password"
              />
            </label>

            {mode === 'register' && (
              <>
                <label className="field">
                  <span className="field__label">Confirm password</span>
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat your password"
                  />
                </label>
                <p className="auth-hint">
                  Use 10+ characters with uppercase, lowercase, a number, and a symbol.
                </p>
              </>
            )}

            {error && (
              <div className="inline-error" role="alert">
                <p>{error}</p>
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

          <p className="auth-note">
            <LockKeyhole size={14} aria-hidden="true" />
            Demo only: accounts, deposits, and pickup codes are sample data.
          </p>
        </section>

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
            Retailer access is limited to Westside Floors — Mississauga. Admin accounts can view
            all referrals and reset demo data.
          </p>
        </aside>
      </div>
    </div>
  );
}
