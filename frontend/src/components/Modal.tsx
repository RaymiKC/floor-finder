import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { cx } from '../lib/format';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  describedBy?: string;
  children: ReactNode;
  className?: string;
  dismissOnBackdrop?: boolean;
  dismissOnEscape?: boolean;
}

export function Modal({
  open,
  onClose,
  labelledBy,
  describedBy,
  children,
  className,
  dismissOnBackdrop = true,
  dismissOnEscape = true,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        triggerRef.current = document.activeElement as HTMLElement | null;
        dialog.showModal();
      }
      document.body.classList.add('modal-open');
    } else if (dialog.open) {
      dialog.close();
      document.body.classList.remove('modal-open');
    }
    return () => {
      if (dialog.open) dialog.close();
      document.body.classList.remove('modal-open');
    };
  }, [open]);

  useEffect(() => {
    if (open) return;
    const trigger = triggerRef.current;
    triggerRef.current = null;
    if (trigger && document.contains(trigger)) {
      window.setTimeout(() => trigger.focus?.(), 0);
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={cx('modal', className)}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissOnEscape) onClose();
      }}
      onClick={(event) => {
        if (dismissOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__panel">
        <button
          type="button"
          className="modal__close"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>
  );
}