import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Package,
  ScanLine,
  Store,
} from 'lucide-react';
import { Link } from 'react-router-dom';

const STEPS = [
  {
    icon: Store,
    title: 'Get your store profile',
    body: 'FloorFinder sets up your store page with your address, hours, phone and description so local shoppers know where to collect.',
  },
  {
    icon: Package,
    title: 'Add or import your lots',
    body: 'Add clearance and surplus lots one at a time, or import a CSV file with your current stock. Holds are protected automatically.',
  },
  {
    icon: ScanLine,
    title: 'Confirm pickups by code',
    body: 'When a shopper arrives, ask for their 8-character pickup code and enter it in the Pickups tab. The sale completes in one step.',
  },
];

export function ForStoresPage() {
  return (
    <div className="page page--customer trust-page">
      <header className="trust-hero">
        <p className="eyebrow">For stores</p>
        <h1>Move slow stock without a listing fee.</h1>
        <p className="lede">
          FloorFinder connects your clearance and in-stock lots with local shoppers who know
          exactly how many boxes they need. You keep the sale in store.
        </p>
        <div className="trust-hero__actions">
          <Link to="/contact" className="btn btn--primary">
            Talk to us about listing
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <Link to="/how-it-works" className="btn btn--ghost">
            See how shoppers reserve
          </Link>
        </div>
      </header>

      <section className="value-band" aria-label="Store benefits">
        <div className="value-item">
          <strong>No listing fee</strong>
          <span>Add as many lots as you like at no upfront cost.</span>
        </div>
        <div className="value-item">
          <strong>5% commission</strong>
          <span>Charged only when a pickup is completed, never on cancelled or expired holds.</span>
        </div>
        <div className="value-item">
          <strong>Qualified local buyers</strong>
          <span>Shoppers see the whole-box total and reserve the exact quantity they need.</span>
        </div>
      </section>

      <section className="trust-section" aria-labelledby="store-steps-title">
        <h2 id="store-steps-title">How it works for your store</h2>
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

      <section className="trust-section" aria-labelledby="tools-title">
        <h2 id="tools-title">Simple catalogue tools</h2>
        <div className="trust-grid trust-grid--two">
          <article className="trust-card">
            <h3>
              <Package size={18} aria-hidden="true" /> Add, edit and pause lots
            </h3>
            <p>
              Update the name, type, price per sq. ft., box coverage, stock, deal tag, image,
              description, SKU and active status at any time. Held stock stays protected.
            </p>
          </article>
          <article className="trust-card">
            <h3>
              <FileSpreadsheet size={18} aria-hidden="true" /> CSV import
            </h3>
            <p>
              Upload a CSV up to 1 MB to create or update lots in bulk. Required headers are name,
              flooring_type, price_per_sqft, sqft_per_box, on_hand_boxes, deal_tag and image_url.
              Description, sku and slug are optional.
            </p>
          </article>
        </div>
      </section>

      <section className="trust-section" aria-labelledby="commission-title">
        <h2 id="commission-title">Commission, recorded once</h2>
        <ul className="trust-list">
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              The 5% commission is calculated on the completed sale and recorded when you confirm
              the pickup code.
            </span>
          </li>
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              Confirming the same pickup again never records commission twice. Cancelled, expired
              and unpaid holds earn nothing.
            </span>
          </li>
          <li>
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>
              Only your assigned store&rsquo;s reservations are visible to your account, and store
              staff never see customer pickup codes in list views.
            </span>
          </li>
        </ul>
      </section>

      <div className="trust-cta">
        <div>
          <h2>Have clearance stock to list?</h2>
          <p>Tell us about your store and we will help you get set up.</p>
        </div>
        <Link to="/contact" className="btn btn--primary">
          Contact FloorFinder
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}