import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { api, getErrorMessage } from '../lib/api';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const clean = email.trim();
    if (!clean || !EMAIL_PATTERN.test(clean)) {
      setFieldError('Enter the email address for your account.');
      setFormError('Please check the highlighted field.');
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setFieldError(null);
    setFormError(null);
    try {
      await api.forgotPassword(clean);
      setSent(true);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page page--customer auth-page">
      <div className="auth-layout auth-layout--single">
        <section className="auth-card" aria-labelledby="forgot-title">
          <p className="eyebrow">Password help</p>
          <h1 id="forgot-title">Forgot your password?</h1>
          <p className="auth-lede">
            Enter your account email and we will send a secure link to choose a new password.
          </p>

          {sent ? (
            <div className="success-panel" role="status">
              <span className="success-panel__icon" aria-hidden="true">
                <CheckCircle2 size={24} />
              </span>
              <h2>Check your email.</h2>
              <p>
                If an account exists for that email, we sent a reset link. The link expires soon,
                so use it when it arrives.
              </p>
              <div className="success-panel__actions">
                <Link to="/login" className="btn btn--primary">
                  Back to sign in
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => {
                    setSent(false);
                    setEmail('');
                    window.setTimeout(() => emailRef.current?.focus(), 0);
                  }}
                >
                  Use a different email
                </button>
              </div>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label className="field__label" htmlFor="forgot-email">
                  Email
                </label>
                <input
                  ref={emailRef}
                  id="forgot-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setFieldError(null);
                  }}
                  aria-invalid={Boolean(fieldError)}
                  aria-describedby={fieldError ? 'forgot-email-error' : undefined}
                  placeholder="you@example.com"
                  autoFocus
                />
                {fieldError && (
                  <p className="field__error" id="forgot-email-error">
                    {fieldError}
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
                    Sending reset link...
                  </>
                ) : (
                  <>
                    Send reset link
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          <Link to="/login" className="back-link auth-back-link">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to sign in
          </Link>
        </section>
      </div>
    </div>
  );
}