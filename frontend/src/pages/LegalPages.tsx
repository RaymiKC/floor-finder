import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

function LegalLayout({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <div className="page page--customer trust-page legal-page">
      <header className="trust-hero">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
        <p className="legal-date">Effective December 26, 2026</p>
      </header>
      <div className="legal-content">{children}</div>
      <p className="legal-footer">
        Questions about this page? <Link to="/contact" className="text-link">Contact us</Link>.
      </p>
    </div>
  );
}

export function TermsPage() {
  return (
    <LegalLayout
      eyebrow="Terms of service"
      title="Terms of service"
      lede="Plain-language rules for using FloorFinder as a shopper or a participating store."
    >
      <section>
        <h2>Using FloorFinder</h2>
        <p>
          FloorFinder helps shoppers find clearance and in-stock flooring from local stores, hold
          the exact boxes with a deposit, and pick them up in store. By using the service you agree
          to these terms. You must provide accurate account details and keep your password private.
        </p>
      </section>
      <section>
        <h2>Reservations and holds</h2>
        <p>
          A reservation holds the whole boxes shown at the store. Prices, quantities and totals are
          shown in CAD before tax. Holds include pending-payment and reserved reservations. Unpaid
          holds expire after the hold window and release the boxes. Store stock can never be
          reduced below held boxes.
        </p>
      </section>
      <section>
        <h2>Deposits, payments and refunds</h2>
        <p>
          The deposit is 5% of the whole-box total, rounded to the nearest cent. Where online
          payment is available, card payments are processed by our payment provider. Where the
          reservation shows &ldquo;Deposit due in store&rdquo;, the deposit is collected by the store
          at pickup. The remaining balance is paid in store at pickup.
        </p>
        <p>
          Cancelling an unpaid hold releases the boxes with no refund needed. Cancelling a paid
          reservation releases the boxes and starts a refund of the deposit to the original payment
          method, usually within 3-5 business days. If a refund cannot be completed immediately it
          is marked as pending while it is resolved. Completed pickups cannot be cancelled.
        </p>
      </section>
      <section>
        <h2>Pickup</h2>
        <p>
          Your pickup pass contains a one-time 8-character pickup code. Treat it like a key and
          only share it with store staff when you collect your flooring. Store staff confirm the
          code to complete the sale. A confirmed pickup is final, so check your flooring in store
          before you leave.
        </p>
      </section>
      <section>
        <h2>Stores and commission</h2>
        <p>
          Stores are responsible for the accuracy of their listings, stock counts, hours and pickup
          availability, and for collecting the balance in store. FloorFinder charges a 5%
          commission on completed sales only. Commission is recorded once when a pickup is
          confirmed and is not charged on cancelled, expired or unpaid holds.
        </p>
      </section>
      <section>
        <h2>Account security</h2>
        <p>
          Keep your login details private. Do not share your account with others. Tell us right
          away if you believe your account has been accessed without permission. Store and admin
          accounts are created and managed by FloorFinder.
        </p>
      </section>
      <section>
        <h2>Acceptable use</h2>
        <p>
          Do not misuse FloorFinder, attempt to access other users&rsquo; accounts or reservations,
          submit false information, scrape the service, or interfere with its operation.
        </p>
      </section>
      <section>
        <h2>Limits and changes</h2>
        <p>
          Listings and stock are provided by stores and may change. We work to keep information
          accurate but do not guarantee availability until a reservation is confirmed. We may
          update these terms and will post the effective date here. Questions? Contact us any time.
        </p>
      </section>
    </LegalLayout>
  );
}

export function PrivacyPage() {
  return (
    <LegalLayout
      eyebrow="Privacy policy"
      title="Privacy policy"
      lede="What FloorFinder collects, why we collect it, and the choices you have."
    >
      <section>
        <h2>What we collect</h2>
        <ul>
          <li>Account details: your name, email address, optional phone number and account role.</li>
          <li>Reservation details: the lot, quantity, store, amounts, pickup status and payment status.</li>
          <li>Store details for store accounts: store name, city, address, phone and hours.</li>
          <li>Technical basics needed to run and secure the service, such as request logs.</li>
        </ul>
      </section>
      <section>
        <h2>How we use it</h2>
        <p>
          We use your information to create and manage reservations, process deposits and refunds,
          verify pickups, send reservation and password-reset messages, and help you when you
          contact support. We share the reservation details a store needs to prepare your pickup.
          We never sell your personal information.
        </p>
      </section>
      <section>
        <h2>Cookies and sessions</h2>
        <p>
          When you sign in, a secure, HttpOnly refresh cookie keeps your session active. Your
          short-lived access token stays only in the page&rsquo;s memory and is not stored in browser
          storage. We do not use advertising cookies.
        </p>
      </section>
      <section>
        <h2>Payment information</h2>
        <p>
          Card payments are handled by our payment provider. FloorFinder does not store your full
          card number. We keep payment status, such as paid, refund pending or refunded, so you and
          the store can track your reservation.
        </p>
      </section>
      <section>
        <h2>Retention</h2>
        <p>
          We keep reservation and payment records as long as needed to operate the service, honour
          refunds and meet legal and accounting obligations. You can ask us to correct your profile
          details, or update your name and phone in your account settings.
        </p>
      </section>
      <section>
        <h2>Your choices</h2>
        <p>
          You can update your name and phone number in Account settings. You can contact us to ask
          about your personal information or to close your account. Some records must be retained
          for completed sales and financial records.
        </p>
      </section>
      <section>
        <h2>Security</h2>
        <p>
          We use strong password hashing, short-lived access tokens, rotating refresh sessions and
          role-based access on the server so shoppers, stores and FloorFinder staff only see what
          they need. Never share your pickup code or password with anyone.
        </p>
      </section>
    </LegalLayout>
  );
}