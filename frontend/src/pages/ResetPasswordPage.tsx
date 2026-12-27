import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { PasswordChecklist, passwordIsValid } from '../components/PasswordChecklist';
import { ApiError, api, getErrorMessage } from '../lib/api';

export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [linkInvalid, setLinkInvalid] = useState(token.length === 0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const passwordInvalid = !passwordIsValid(password);
    let confirmInvalid = false;
    if (passwordInvalid) {
      setPasswordError('Use 10+ characters with uppercase, lowercase, a number, and a symbol.');
    } else {
      setPasswordError(null);
    }
    if (!confirmPassword) {
      setConfirmError('Re-enter your new password.');
      confirmInvalid = true;
    } else if (password !== confirmPassword) {
      setConfirmError('Passwords do not match.');
      confirmInvalid = true;
    } else {
      setConfirmError(null);
    }
    if (passwordInvalid || confirmInvalid) {
      setFormError('Please fix the highlighted fields.');
      if (passwordInvalid) passwordRef.current?.focus();
      else confirmRef.current?.focus();
      return;
    }

    setBusy(true);
    setFormError(null);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 400 || error.status === 404 || error.status === 410 || error.status === 422)) {
        setLinkInvalid(true);
      } else {
        setFormError(getErrorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page--customer auth-page">
      <div className="auth-layout auth-layout--single">
        <section className="auth-card" aria-labelledby="reset-title">
          <p className="eyebrow">Password reset</p>
          <h1 id="reset-title">Choose a new password.</h1>

          {done ? (
            <div className="success-panel" role="status">
              <span className="success-panel__icon" aria-hidden="true">
                <CheckCircle2 size={24} />
              </span>
              <h2>Your password was reset.</h2>
              <p>You can now sign in with your new password. Other sessions were signed out.</p>
              <div className="success-panel__actions">
                <Link to="/login" className="btn btn--primary">
                  Sign in
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : linkInvalid ? (
            <div className="state-card state-card--error" role="alert">
              <span className="state-card__icon" aria-hidden="true">
                <KeyRound size={22} />
              </span>
              <h2>That reset link is invalid or has expired.</h2>
              <p>Reset links can only be used once. Request a new link and try again.</p>
              <Link to="/forgot-password" className="btn btn--primary">
                Request a new link
              </Link>
            </div>
          ) : (
            <>
              <p className="auth-lede">
                Use a strong password you have not used here before.
              </p>
              <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <div className="field">
                  <label className="field__label" htmlFor="reset-password">
                    New password
                  </label>
                  <div className="password-field">
                    <input
                      ref={passwordRef}
                      id="reset-password"
                      name="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setPasswordError(null);
                      }}
                      aria-invalid={Boolean(passwordError)}
                      aria-describedby={passwordError ? 'reset-password-error' : 'reset-password-hint'}
                      placeholder="New password"
                      autoFocus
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
                  {passwordError && (
                    <p className="field__error" id="reset-password-error">
                      {passwordError}
                    </p>
                  )}
                  <div id="reset-password-hint">
                    {password ? (
                      <PasswordChecklist value={password} />
                    ) : (
                      <p className="auth-hint">
                        Use 10+ characters with uppercase, lowercase, a number, and a symbol.
                      </p>
                    )}
                  </div>
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="reset-confirm-password">
                    Confirm new password
                  </label>
                  <input
                    ref={confirmRef}
                    id="reset-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      setConfirmError(null);
                    }}
                    aria-invalid={Boolean(confirmError)}
                    aria-describedby={confirmError ? 'reset-confirm-error' : undefined}
                    placeholder="Repeat your new password"
                  />
                  {confirmError && (
                    <p className="field__error" id="reset-confirm-error">
                      {confirmError}
                    </p>
                  )}
                </div>

                {formError && (
                  <div className="inline-error" role="alert">
                    <p>{formError}</p>
                  </div>
                )}

                <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
                  {busy ? (
                    <>
                      <span className="spinner spinner--sm" aria-hidden="true" />
                      Saving password...
                    </>
                  ) : (
                    <>
                      Save new password
                      <ArrowRight size={18} aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          {!done && (
            <Link to="/login" className="back-link auth-back-link">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to sign in
            </Link>
          )}
        </section>
      </div>
    </div>
  );
}