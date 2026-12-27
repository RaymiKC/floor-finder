import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  MapPin,
  ReceiptText,
  RotateCcw,
  ScanLine,
} from 'lucide-react';
import { Link } from 'react-router-dom';

const STEPS = [
  {
    icon: MapPin,
    title: 'Search local stock',
    body: 'Pick your city, flooring type, project area and how much extra to allow for waste. We only show lots that can cover the whole order from one store.',
  },
  {
    icon: ReceiptText,
    title: 'Compare the whole-box total',
    body: 'Flooring sells in whole boxes. We convert your area into boxes and show the real total, the 5% deposit and the balance due in store for each offer.',
  },
  {
    icon: CreditCard,
    title: 'Hold the exact boxes',
    body: 'Reserve with a 5% deposit. Your boxes are held for you. In card-payment stores you pay the deposit online; in manual-payment stores you pay it in store at pickup.',
  },
  {
    icon: ScanLine,
    title: 'Pick up in store',
    body: 'Your pickup pass includes a one-time 8-character pickup code. Show it to store staff, pay the balance, and the store confirms the pickup.',
  },
];

export function HowItWorksPage() {
  return (
    <div className="page page--customer trust-page">
      <header className="trust-hero">
        <p className="eyebrow">How it works</p>
        <h1>Local flooring, with no surprises.</h1>
        <p className="lede">
          FloorFinder helps you find clearance and in-stock flooring nearby, see the real whole-box
          total, hold what you need with a deposit, and pick it up in store.
        </p>
        <div className="trust-hero__actions">
          <Link to="/" className="btn btn--primary">
            Find flooring
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <Link to="/stores" className="btn btn--ghost">
            Browse stores
          </Link>
        </div>
      </header>

      <section className="trust-section" aria-labelledby="steps-title">
        <h2 id="steps-title">Four simple steps</h2>
        <div className="trust-steps">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <article className="trust-step" key={step.title}>
                <div className="trust-step__top">
                  <span className="trust-step__icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <span className="trust-step__number">{String(index + 1).padStart(2, '0')}</span>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="trust-section" aria-labelledby="math-title">
        <h2 id="math-title">Your total, explained</h2>
        <div className="trust-grid">
          <article className="trust-card">
            <h3>Whole boxes</h3>
            <p>
              Boxes needed = project area + waste, divided by the lot&rsquo;s box coverage, then
              rounded up to a whole box. Most lots cover 25 sq. ft. per box.
            </p>
          </article>
          <article className="trust-card">
            <h3>Whole-box total</h3>
            <p>
              Boxes &times; box coverage &times; price per sq. ft. Prices are shown in CAD before
              tax.
            </p>
          </article>
          <article className="trust-card">
            <h3>5% deposit</h3>
            <p>
              A 5% deposit (rounded to the nearest cent) holds your boxes. The remaining balance is
              paid in store at pickup.
            </p>
          </article>
        </div>
      </section>

      <section className="trust-section" aria-labelledby="holds-title">
        <h2 id="holds-title">Holds, pickup codes and refunds</h2>
        <ul className="trust-list">
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              <strong>Holds protect your boxes.</strong> Pending-payment and reserved reservations
              hold stock. Store stock edits can never drop below held boxes.
            </span>
          </li>
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              <strong>Unpaid holds expire.</strong> If a deposit is not paid before the hold ends,
              the reservation expires and the boxes are released.
            </span>
          </li>
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              <strong>One-time pickup code.</strong> Your pickup pass shows an 8-character code and
              a QR code. Store staff enter the code to confirm pickup. Never share it before you
              collect.
            </span>
          </li>
          <li>
            <RotateCcw size={18} aria-hidden="true" />
            <span>
              <strong>Refunds when you cancel.</strong> Cancelling an unpaid hold releases the
              boxes with no refund needed. Cancelling a paid reservation starts a refund to the
              original payment method, usually within 3-5 business days. Manual in-store deposits
              are handled in store. Completed pickups cannot be cancelled.
            </span>
          </li>
        </ul>
      </section>

      <div className="trust-cta">
        <div>
          <h2>Ready to find your floor?</h2>
          <p>Compare local whole-box totals and hold your favourite in minutes.</p>
        </div>
        <Link to="/" className="btn btn--primary">
          Find flooring
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}