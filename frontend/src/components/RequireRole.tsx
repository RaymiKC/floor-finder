import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import { homeForRole, roleLabel, useAuth } from '../lib/auth';
import type { UserRole } from '../types';
import { LoadingState } from './AsyncState';

interface RequireRoleProps {
  roles: UserRole[];
  children: ReactNode;
}

export function RequireRole({ roles, children }: RequireRoleProps) {
  const { user, initializing, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (initializing) {
    return (
      <div className="page page--customer guard-page">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }

  const next = `${location.pathname}${location.search}`;

  if (!user) {
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (!roles.includes(user.role)) {
    const requiredLabel =
      roles.length === 1 ? roleLabel(roles[0]).toLowerCase() : 'authorized';
    const article = requiredLabel === 'admin' || requiredLabel === 'authorized' ? 'an' : 'a';

    return (
      <div className="page page--customer guard-page">
        <div className="state-card guard-card">
          <span className="state-card__icon guard-card__icon" aria-hidden="true">
            <Lock size={22} />
          </span>
          <p className="eyebrow">Access restricted</p>
          <h1>
            {roles.length === 1
              ? `This area needs ${article} ${requiredLabel} account.`
              : 'You do not have access to this area.'}
          </h1>
          <p>
            You are signed in as {user.full_name} ({roleLabel(user.role)}). Sign in with{' '}
            {article} {requiredLabel} account to continue.
          </p>
          <div className="guard-card__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={async () => {
                await logout();
                navigate(`/login?next=${encodeURIComponent(next)}&reason=role`);
              }}
            >
              Switch account
            </button>
            <Link to={homeForRole(user.role)} className="btn btn--ghost">
              Back to my workspace
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}