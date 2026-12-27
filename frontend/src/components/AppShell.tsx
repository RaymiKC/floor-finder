import {
  Building2,
  ChartColumn,
  ChevronDown,
  Compass,
  Info,
  LogIn,
  LogOut,
  Menu,
  ReceiptText,
  Search,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { api, getErrorMessage } from '../lib/api';
import { homeForRole, roleLabel, useAuth } from '../lib/auth';
import { DEMO_MODE } from '../lib/config';
import { cx, initials } from '../lib/format';
import type { AppOutletContext } from '../lib/outlet';
import type { User, UserRole } from '../types';
import { DemoGuide } from './DemoGuide';
import { Logo } from './Logo';
import { Toast, type ToastState, type ToastTone } from './Toast';

const ROLES: Array<{ id: UserRole; label: string; path: string; icon: typeof Search }> = [
  { id: 'customer', label: 'Customer', path: '/', icon: Search },
  { id: 'retailer', label: 'Retailer', path: '/retailer', icon: Store },
  { id: 'admin', label: 'Admin', path: '/admin', icon: ChartColumn },
];

interface NavItem {
  to: string;
  label: string;
  icon: typeof Search;
  end?: boolean;
}

interface AppShellProps {
  demoEpoch: number;
  onDemoReset: () => void;
  notify: (message: string, tone?: ToastTone) => void;
  toast: ToastState | null;
  onDismissToast: () => void;
}

function navItemsFor(user: User | null): NavItem[] {
  if (!user) {
    return [
      { to: '/', label: 'Search', icon: Search, end: true },
      { to: '/stores', label: 'Stores', icon: Store },
      { to: '/how-it-works', label: 'How it works', icon: Info },
      { to: '/for-stores', label: 'For stores', icon: Building2 },
    ];
  }
  if (user.role === 'retailer') {
    return [
      { to: '/retailer', label: 'Workspace', icon: Store },
      { to: '/', label: 'Browse flooring', icon: Search, end: true },
      { to: '/account', label: 'Account', icon: UserRound },
    ];
  }
  if (user.role === 'admin') {
    return [
      { to: '/admin', label: 'Admin', icon: ChartColumn },
      { to: '/stores', label: 'Stores', icon: Store },
      { to: '/account', label: 'Account', icon: UserRound },
    ];
  }
  return [
    { to: '/', label: 'Search', icon: Search, end: true },
    { to: '/stores', label: 'Stores', icon: Store },
    { to: '/how-it-works', label: 'How it works', icon: Info },
    { to: '/account/reservations', label: 'My reservations', icon: ReceiptText },
  ];
}

const BOTTOM_NAV: NavItem[] = [
  { to: '/', label: 'Search', icon: Search, end: true },
  { to: '/stores', label: 'Stores', icon: Store },
  { to: '/account/reservations', label: 'Reservations', icon: ReceiptText },
  { to: '/account', label: 'Account', icon: UserRound },
];

const TITLES: Array<[RegExp, string]> = [
  [/^\/$/, 'Find local flooring'],
  [/^\/offers$/, 'Compare offers'],
  [/^\/offers\/.+/, 'Offer details'],
  [/^\/reservation\/.+/, 'Your reservation'],
  [/^\/login$/, 'Sign in'],
  [/^\/register$/, 'Create account'],
  [/^\/forgot-password$/, 'Forgot password'],
  [/^\/reset-password$/, 'Reset password'],
  [/^\/account$/, 'Your account'],
  [/^\/account\/reservations$/, 'My reservations'],
  [/^\/stores$/, 'Stores'],
  [/^\/stores\/.+/, 'Store'],
  [/^\/how-it-works$/, 'How it works'],
  [/^\/for-stores$/, 'For stores'],
  [/^\/faq$/, 'FAQ'],
  [/^\/contact$/, 'Contact'],
  [/^\/terms$/, 'Terms of service'],
  [/^\/privacy$/, 'Privacy policy'],
  [/^\/retailer$/, 'Retailer workspace'],
  [/^\/admin$/, 'Admin workspace'],
];

function titleForPath(path: string): string {
  const found = TITLES.find(([pattern]) => pattern.test(path));
  return `${found ? found[1] : 'FloorFinder'} · FloorFinder`;
}

function homeMenuLabel(role: UserRole): string {
  if (role === 'retailer') return 'Retailer workspace';
  if (role === 'admin') return 'Admin overview';
  return 'Search flooring';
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const firstRender = useRef(true);

  const pathRole: UserRole = location.pathname.startsWith('/retailer')
    ? 'retailer'
    : location.pathname.startsWith('/admin')
      ? 'admin'
      : location.pathname.startsWith('/account') && user && user.role !== 'customer'
        ? user.role
        : location.pathname === '/login' && user
          ? user.role
          : 'customer';
  const activeRole: UserRole = pathRole;

  const navItems = useMemo(() => navItemsFor(user), [user]);
  const showBottomNav = Boolean(user && user.role === 'customer');

  const outletContext = useMemo<AppOutletContext>(
    () => ({ demoEpoch, notify }),
    [demoEpoch, notify],
  );

  useEffect(() => {
    document.title = titleForPath(location.pathname);
    window.scrollTo(0, 0);
    setDrawerOpen(false);
    setAccountOpen(false);
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const heading = document.querySelector<HTMLElement>('#main h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      } else {
        document.getElementById('main')?.focus({ preventScroll: true });
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  useEffect(() => {
    if (!accountOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        accountButtonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [accountOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    document.body.classList.add('modal-open');
    const focusable = () =>
      Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);

    focusable()[0]?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.classList.remove('modal-open');
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [drawerOpen]);

  function handleRoleClick(target: UserRole) {
    const role = ROLES.find((item) => item.id === target);
    if (!role) return;
    setDrawerOpen(false);
    if (target === 'customer') {
      navigate('/');
      return;
    }
    if (user?.role === target) {
      navigate(role.path);
      return;
    }
    const nextQuery = encodeURIComponent(role.path);
    navigate(user ? `/login?next=${nextQuery}&reason=role` : `/login?next=${nextQuery}`);
  }

  const handleLogout = useCallback(async () => {
    setAccountOpen(false);
    setDrawerOpen(false);
    navigate('/');
    await logout();
    notify('Signed out.', 'info');
  }, [logout, navigate, notify]);

  const handleReset = async () => {
    setResetting(true);
    try {
      await api.resetDemo();
      navigate('/');
      await logout();
      onDemoReset();
      setGuideOpen(false);
      notify('Demo reset to the starting sample data. You have been signed out.', 'info');
    } catch (error) {
      notify(getErrorMessage(error), 'error');
    } finally {
      setResetting(false);
    }
  };

  const currentPath = `${location.pathname}${location.search}`;
  const closeDrawer = () => setDrawerOpen(false);
  const year = new Date().getFullYear();

  return (
    <div
      className={cx('app', showBottomNav && 'app--has-bottom-nav')}
      data-role={activeRole}
    >
      <a href="#main" className="skip-link">
        Skip to main content
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <button
            type="button"
            className="icon-button menu-button"
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="mobile-menu"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={22} aria-hidden="true" />
          </button>

          <Logo />

          <nav className="primary-nav" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => cx('primary-nav__link', isActive && 'is-active')}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="header-actions">
            {DEMO_MODE && (
              <nav className="role-switch role-switch--header" aria-label="Demo role switcher">
                <span className="role-switch__label">Demo</span>
                {ROLES.map((role) => {
                  const Icon = role.icon;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      className={cx(
                        'role-switch__btn',
                        `role-switch__btn--${role.id}`,
                        activeRole === role.id && 'is-active',
                      )}
                      aria-pressed={activeRole === role.id}
                      onClick={() => handleRoleClick(role.id)}
                    >
                      <Icon size={15} strokeWidth={2.3} aria-hidden="true" />
                      <span>{role.label}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            {DEMO_MODE && (
              <button
                type="button"
                className="btn btn--ghost btn--sm guide-button"
                onClick={() => setGuideOpen(true)}
                aria-label="Open demo guide"
              >
                <Compass size={16} aria-hidden="true" />
                <span className="guide-button__label">Demo guide</span>
              </button>
            )}

            {user ? (
              <div className="account-wrap" ref={accountRef}>
                <button
                  ref={accountButtonRef}
                  type="button"
                  className="account-button user-chip"
                  aria-expanded={accountOpen}
                  aria-controls="account-menu"
                  aria-haspopup="true"
                  onClick={() => setAccountOpen((open) => !open)}
                >
                  <span className="user-chip__avatar" aria-hidden="true">
                    {initials(user.full_name)}
                  </span>
                  <span className="account-button__text">
                    <strong>{user.full_name}</strong>
                    <span>
                      {roleLabel(user.role)}
                      {user.location ? ` · ${user.location.store_name}` : ''}
                    </span>
                  </span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>

                {accountOpen && (
                  <div className="account-menu" id="account-menu" role="group" aria-label="Account menu">
                    <div className="account-menu__head">
                      <strong>{user.full_name}</strong>
                      <span>{user.email}</span>
                    </div>
                    <Link
                      className="account-menu__item"
                      to={homeForRole(user.role)}
                      onClick={() => setAccountOpen(false)}
                    >
                      {homeMenuLabel(user.role)}
                    </Link>
                    {user.role === 'customer' && (
                      <Link
                        className="account-menu__item"
                        to="/account/reservations"
                        onClick={() => setAccountOpen(false)}
                      >
                        My reservations
                      </Link>
                    )}
                    <Link
                      className="account-menu__item"
                      to="/account"
                      onClick={() => setAccountOpen(false)}
                    >
                      Account settings
                    </Link>
                    <button
                      type="button"
                      className="account-menu__item account-menu__item--danger"
                      onClick={handleLogout}
                    >
                      <LogOut size={16} aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : initializing ? (
              <span className="auth-loading-chip" role="status">
                <span className="spinner spinner--sm" aria-hidden="true" />
                <span className="auth-loading-chip__label">Checking session...</span>
              </span>
            ) : location.pathname !== '/login' && location.pathname !== '/register' ? (
              <>
                <Link
                  to={`/login?next=${encodeURIComponent(currentPath)}`}
                  className="btn btn--ghost btn--sm signin-button"
                >
                  <LogIn size={15} aria-hidden="true" />
                  Sign in
                </Link>
                <Link to="/register" className="btn btn--primary btn--sm header-register">
                  Create account
                </Link>
              </>
            ) : null}
          </div>
        </div>
      </header>

      <main id="main" className="site-main" tabIndex={-1}>
        <Outlet context={outletContext} />
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <div className="site-footer__brand">
            <p>
              <strong>FloorFinder</strong>
              <span className="site-footer__tagline">
                Clearance and in-stock flooring from local stores.
              </span>
            </p>
            {DEMO_MODE && (
              <p className="site-footer__demo">
                <span>Prototype demo · Sample stores · No real payments</span>
                <button type="button" className="footer-link" onClick={() => setGuideOpen(true)}>
                  Demo guide &amp; reset
                </button>
              </p>
            )}
          </div>
          <nav className="footer-links" aria-label="Footer">
            <Link className="footer-link" to="/how-it-works">
              How it works
            </Link>
            <Link className="footer-link" to="/stores">
              Stores
            </Link>
            <Link className="footer-link" to="/for-stores">
              For stores
            </Link>
            <Link className="footer-link" to="/faq">
              FAQ
            </Link>
            <Link className="footer-link" to="/contact">
              Contact
            </Link>
            <Link className="footer-link" to="/terms">
              Terms
            </Link>
            <Link className="footer-link" to="/privacy">
              Privacy
            </Link>
          </nav>
          <p className="site-footer__legal">
            © {year} FloorFinder · Prices in CAD before tax
          </p>
        </div>
      </footer>

      {drawerOpen && (
        <div className="mobile-drawer" id="mobile-menu">
          <button
            type="button"
            className="mobile-drawer__backdrop"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={closeDrawer}
          />
          <div
            className="mobile-drawer__panel"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
          >
            <div className="mobile-drawer__head">
              <Logo />
              <button
                type="button"
                className="icon-button"
                aria-label="Close menu"
                onClick={closeDrawer}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            {user && (
              <div className="drawer-account">
                <span className="user-chip__avatar" aria-hidden="true">
                  {initials(user.full_name)}
                </span>
                <div>
                  <strong>{user.full_name}</strong>
                  <span>
                    {roleLabel(user.role)}
                    {user.location ? ` · ${user.location.store_name}` : ''}
                  </span>
                </div>
              </div>
            )}

            <nav className="drawer-nav" aria-label="Mobile primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={`drawer-${item.to}`}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => cx('drawer-link', isActive && 'is-active')}
                    onClick={closeDrawer}
                  >
                    <Icon size={19} aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="drawer-section">
              {user ? (
                <>
                  <Link className="drawer-link" to="/account" onClick={closeDrawer}>
                    <UserRound size={19} aria-hidden="true" />
                    <span>Account settings</span>
                  </Link>
                  <button
                    type="button"
                    className="drawer-link"
                    onClick={() => {
                      void handleLogout();
                    }}
                  >
                    <LogOut size={19} aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </>
              ) : (
                <div className="drawer-auth">
                  <Link
                    to={`/login?next=${encodeURIComponent(currentPath)}`}
                    className="btn btn--ghost btn--block"
                    onClick={closeDrawer}
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/register"
                    className="btn btn--primary btn--block"
                    onClick={closeDrawer}
                  >
                    Create account
                  </Link>
                </div>
              )}
            </div>

            {DEMO_MODE && (
              <div className="drawer-section">
                <span className="drawer-section__label">Demo</span>
                <div className="role-switch role-switch--drawer" aria-label="Demo role switcher">
                  {ROLES.map((role) => {
                    const Icon = role.icon;
                    return (
                      <button
                        key={`drawer-role-${role.id}`}
                        type="button"
                        className={cx(
                          'role-switch__btn',
                          `role-switch__btn--${role.id}`,
                          activeRole === role.id && 'is-active',
                        )}
                        aria-pressed={activeRole === role.id}
                        onClick={() => handleRoleClick(role.id)}
                      >
                        <Icon size={15} strokeWidth={2.3} aria-hidden="true" />
                        <span>{role.label}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="drawer-link"
                  onClick={() => {
                    setDrawerOpen(false);
                    setGuideOpen(true);
                  }}
                >
                  <Compass size={19} aria-hidden="true" />
                  <span>Demo guide &amp; reset</span>
                </button>
              </div>
            )}

            <nav className="drawer-section" aria-label="Help and policies">
              <span className="drawer-section__label">Help and policies</span>
              <Link className="drawer-link" to="/how-it-works" onClick={closeDrawer}>
                <Info size={19} aria-hidden="true" />
                <span>How it works</span>
              </Link>
              <Link className="drawer-link" to="/for-stores" onClick={closeDrawer}>
                <Building2 size={19} aria-hidden="true" />
                <span>For stores</span>
              </Link>
              <Link className="drawer-link" to="/faq" onClick={closeDrawer}>
                <ReceiptText size={19} aria-hidden="true" />
                <span>FAQ</span>
              </Link>
              <Link className="drawer-link" to="/contact" onClick={closeDrawer}>
                <Info size={19} aria-hidden="true" />
                <span>Contact</span>
              </Link>
              <Link className="drawer-link" to="/terms" onClick={closeDrawer}>
                <ReceiptText size={19} aria-hidden="true" />
                <span>Terms</span>
              </Link>
              <Link className="drawer-link" to="/privacy" onClick={closeDrawer}>
                <ReceiptText size={19} aria-hidden="true" />
                <span>Privacy</span>
              </Link>
            </nav>
          </div>
        </div>
      )}

      {showBottomNav && (
        <nav className="mobile-bottom-nav" aria-label="Customer navigation">
          {BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={`bottom-${item.to}`}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cx('bottom-nav__link', isActive && 'is-active')}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      {DEMO_MODE && (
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
      )}
      <Toast toast={toast} onDismiss={onDismissToast} />
    </div>
  );
}