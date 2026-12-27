import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

import { cx } from '../lib/format';

export type ToastTone = 'success' | 'info' | 'error';

export interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastProps {
  toast: ToastState | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertTriangle : toast.tone === 'info' ? Info : CheckCircle2;

  return (
    <div className={cx('toast', `toast--${toast.tone}`)} role="status" aria-live="polite">
      <Icon size={19} aria-hidden="true" className="toast__icon" />
      <span className="toast__message">{toast.message}</span>
      <button type="button" className="toast__close" aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
