import { ChartColumn, Compass, LogIn, LogOut, Search, Store } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { api, getErrorMessage } from '../lib/api';
import { roleLabel, useAuth } from '../lib/auth';
import { cx } from '../lib/format';
import type { AppOutletContext } from '../lib/outlet';
import { DemoGuide } from './DemoGuide';
import { Logo } from './Logo';
import { Toast, type ToastState, type ToastTone } from './Toast';

type RoleId = 'customer' | 'retailer' | 'admin';

const ROLES = [
  { id: 'customer' as const, label: 'Customer', path: '/', icon: Search },
  { id: 'retailer' as const, label: 'Retailer', path: '/retailer', icon: Store },
  { id: 'admin' as const, label: 'Admin', path: '/admin', icon: ChartColumn },
];

interface AppShellProps {
  demoEpoch: number;
  onDemoReset: () => void;
  notify: (message: string, tone?: ToastTone) => void;
  toast: ToastState | null;
  onDismissToast: () => void;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

export function AppShell({
  demoEpoch,
  onDemoReset,
  notify,
  toast,
  onDismissToast,
}: AppShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, initializing, logout } = useAuth();
  const [guideOpen, setGuideOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const pathRole: RoleId = location.pathname.startsWith('/retailer')
    ? 'retailer'
    : location.pathname.startsWith('/admin')
      ? 'admin'
      : 'customer';
  const activeRole: RoleId = location.pathname === '/login' && user ? user.role : pathRole;

  const outletContext = useMemo<AppOutletContext>(
    () => ({ demoEpoch, notify }),
    [demoEpoch, notify],
  );

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  function handleRoleClick(target: RoleId) {
    const role = ROLES.find((item) => item.id === target);
    if (!role) return;
    if (target === 'customer') {
      navigate('/');
      return;
    }
    if (user?.role === target) {
      navigate(role.path);
      return;
    }
    const nextQuery = encodeURIComponent(role.path);
    navigate(
      user ? `/login?next=${nextQuery}&reason=role` : `/login?next=${nextQuery}`,
    );
  }

  function handleLogout() {
    logout();
    notify('Signed out.', 'info');
    navigate('/');
  }

  const handleReset = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      logout();
      onDemoReset();
      navigate('/');
      setGuideOpen(false);
      notify('Demo reset to the starting sample data. You have been signed out.', 'info');
    } catch (error) {
      notify(getErrorMessage(error), 'error');
    } finally {
      setResetting(false);
    }
  };

  const currentPath = `${location.pathname}${location.search}`;

  return (
    <div className="app" data-role={activeRole}>
      <header className="site-header">
        <div className="site-header__inner">
          <Logo />

          <nav className="role-switch" aria-label="Role switcher">
            <span className="role-switch__label">Demo</span>
            {ROLES.map((role) => {
              const Icon = role.icon;
              const isActive = activeRole === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  className={cx(
                    'role-switch__btn',
                    `role-switch__btn--${role.id}`,
                    isActive && 'is-active',
                  )}
                  aria-pressed={isActive}
                  onClick={() => handleRoleClick(role.id)}
                >
                  <Icon size={15} strokeWidth={2.3} aria-hidden="true" />
                  <span>{role.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="header-actions">
            {user ? (
              <div className="user-chip" title={user.email}>
                <span className="user-chip__avatar" aria-hidden="true">
                  {initials(user.full_name)}
                </span>
                <div className="user-chip__text">
                  <strong>{user.full_name}</strong>
                  <span>
                    {roleLabel(user.role)}
                    {user.location ? ` · ${user.location.store_name}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm user-chip__logout"
                  onClick={handleLogout}
                  aria-label="Sign out"
                >
                  <LogOut size={15} aria-hidden="true" />
                  <span className="user-chip__logout-label">Sign out</span>
                </button>
              </div>
            ) : initializing ? (
              <span className="auth-loading-chip" role="status">
                <span className="spinner spinner--sm" aria-hidden="true" />
                <span className="auth-loading-chip__label">Checking session...</span>
              </span>
            ) : location.pathname !== '/login' ? (
              <Link
                to={`/login?next=${encodeURIComponent(currentPath)}`}
                className="btn btn--ghost btn--sm signin-button"
              >
                <LogIn size={15} aria-hidden="true" />
                Sign in
              </Link>
            ) : null}

            <button
              type="button"
              className="btn btn--ghost btn--sm guide-button"
              onClick={() => setGuideOpen(true)}
              aria-label="Open demo guide"
            >
              <Compass size={16} aria-hidden="true" />
              <span className="guide-button__label">Demo guide</span>
            </button>
          </div>
        </div>
      </header>

      <main className="site-main">
        <Outlet context={outletContext} />
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <p>
            <strong>FloorFinder prototype</strong>
            <span className="site-footer__sep" aria-hidden="true" />
            Sample stores · CAD before tax · No real payments
          </p>
          <button type="button" className="footer-link" onClick={() => setGuideOpen(true)}>
            Demo guide &amp; reset
          </button>
        </div>
      </footer>

      <DemoGuide
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        onGoToCustomer={() => {
          setGuideOpen(false);
          navigate('/');
        }}
        onReset={handleReset}
        resetting={resetting}
        canReset={user?.role === 'admin'}
      />
      <Toast toast={toast} onDismiss={onDismissToast} />
    </div>
  );
}
