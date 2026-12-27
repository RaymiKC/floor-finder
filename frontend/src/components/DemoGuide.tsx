import { ArrowRight, Info, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Modal } from './Modal';

interface DemoGuideProps {
  open: boolean;
  onClose: () => void;
  onGoToCustomer: () => void;
  onReset: () => void;
  resetting: boolean;
  canReset: boolean;
}

const GUIDE_STEPS = [
  {
    role: 'Customer',
    screen: 'Search',
    title: 'Find local stock',
    body: 'Browse publicly or sign in with the customer demo account. Enter Mississauga, Engineered hardwood, 500 sq. ft., and 10% extra for waste. Tap Find flooring.',
  },
  {
    role: 'Customer',
    screen: 'Compare offers',
    title: 'Open the lowest total',
    body: 'Review the three lots that cover 22 boxes. Open Natural Oak at $4.00 / sq. ft., the lowest whole-box total, then sign in as the customer to reserve.',
  },
  {
    role: 'Customer',
    screen: 'Reserve',
    title: 'Hold 22 boxes',
    body: 'Reserve with the customer account to hold 22 boxes with reference FF-10245. A pickup pass and 8-character pickup code are created. The local demo collects the 5% deposit in store; production uses Stripe Checkout.',
  },
  {
    role: 'Retailer',
    screen: 'Stock and pickups',
    title: 'Confirm with the pickup code',
    body: 'Sign in as the retailer to see 30 on hand, 22 held and 8 available for the assigned Westside store. Open Pickups, enter the customer pickup code, and confirm the sale to release the hold.',
  },
  {
    role: 'Admin',
    screen: 'Ledger and management',
    title: 'Earn the commission once',
    body: 'Sign in as the admin: FF-10245 moves from Reserved to Completed. The $2,200 sale earns $110 commission, counted only on completion. Admin can manage stores and accounts and reset the demo.',
  },
];

export function DemoGuide({
  open,
  onClose,
  onGoToCustomer,
  onReset,
  resetting,
  canReset,
}: DemoGuideProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  useEffect(() => {
    if (!open) setConfirmingReset(false);
  }, [open]);

  return (
    <Modal open={open} onClose={onClose} labelledBy="demo-guide-title" className="modal--guide">
      <div className="guide">
        <p className="eyebrow">Prototype walkthrough</p>
        <h2 id="demo-guide-title" className="modal-title">
          Five screens. One sample order.
        </h2>
        <p className="modal-lede">
          Follow the FF-10245 story using the sample data, or jump between roles with the switcher at
          the top of the page.
        </p>

        <ol className="guide-steps">
          {GUIDE_STEPS.map((step, index) => (
            <li className="guide-step" key={`${step.role}-${step.screen}`}>
              <span className="guide-step__number">{String(index + 1).padStart(2, '0')}</span>
              <div>
                <div className="guide-step__meta">
                  <span>{step.role}</span>
                  <span className="guide-step__sep" aria-hidden="true" />
                  <span>{step.screen}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="notice notice--info guide-note">
          <Info size={16} aria-hidden="true" />
          <span>CAD before tax · Sample stores · Local demo collects deposits in store; no real emails are sent.</span>
        </div>

        <div className="guide-actions">
          <button type="button" className="btn btn--primary" onClick={onGoToCustomer}>
            Start at customer search
            <ArrowRight size={17} aria-hidden="true" />
          </button>

          {canReset ? (
            confirmingReset ? (
              <div className="reset-confirm" role="group" aria-label="Confirm demo reset">
                <span>Reset stock, clear referrals, and sign out?</span>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  onClick={onReset}
                  disabled={resetting}
                >
                  {resetting ? 'Resetting...' : 'Yes, reset'}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setConfirmingReset(false)}
                  disabled={resetting}
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => setConfirmingReset(true)}
              >
                <RotateCcw size={16} aria-hidden="true" />
                Reset demo
              </button>
            )
          ) : (
            <span className="guide-reset-note">
              Demo reset is available when signed in as Admin.
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}
