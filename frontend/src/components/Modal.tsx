import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { cx } from '../lib/format';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  children: ReactNode;
  className?: string;
}

export function Modal({ open, onClose, labelledBy, children, className }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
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

  return (
    <dialog
      ref={dialogRef}
      className={cx('modal', className)}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal__panel">
        <button type="button" className="modal__close" aria-label="Close dialog" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>
  );
}
