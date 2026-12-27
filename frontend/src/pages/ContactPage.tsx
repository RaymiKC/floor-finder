import { ArrowRight, Clock, Mail, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function ContactPage() {
  return (
    <div className="page page--customer trust-page">
      <header className="trust-hero">
        <p className="eyebrow">Contact</p>
        <h1>We are here to help.</h1>
        <p className="lede">
          Questions about a reservation, a refund, or listing your store? Email the FloorFinder
          team and we will get back to you within one business day.
        </p>
      </header>

      <div className="contact-grid">
        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <Mail size={20} />
          </span>
          <h2>Email us</h2>
          <p>
            <a className="text-link" href="mailto:hello@floorfinder.ca">
              hello@floorfinder.ca
            </a>
          </p>
          <p className="contact-card__note">
            Include your reservation reference if your question is about a hold, payment or pickup.
          </p>
        </article>

        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <Clock size={20} />
          </span>
          <h2>Response time</h2>
          <p>Within one business day.</p>
          <p className="contact-card__note">Monday to Friday, 9:00 am to 5:00 pm Eastern Time.</p>
        </article>

        <article className="contact-card">
          <span className="contact-card__icon" aria-hidden="true">
            <ShieldCheck size={20} />
          </span>
          <h2>Keep your pickup code private</h2>
          <p>Never send your 8-character pickup code by email or message.</p>
          <p className="contact-card__note">
            Store staff only need the code when you collect your flooring in person.
          </p>
        </article>
      </div>

      <section className="trust-section" aria-labelledby="store-contact-title">
        <h2 id="store-contact-title">Are you a store?</h2>
        <p className="trust-section__lede">
          Tell us about your clearance or surplus flooring and we will help you set up your store
          profile and staff account.
        </p>
        <div className="trust-hero__actions">
          <Link to="/for-stores" className="btn btn--primary">
            Learn about listing your store
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <Link to="/faq" className="btn btn--ghost">
            Read the FAQ
          </Link>
        </div>
      </section>
    </div>
  );
}