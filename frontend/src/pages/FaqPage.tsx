import { ArrowRight, HelpCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

const GROUPS = [
  {
    title: 'For shoppers',
    items: [
      {
        q: 'How do I know how many boxes I need?',
        a: 'Enter your project area and how much extra to allow for waste. FloorFinder converts that into whole boxes using each lot’s box coverage and only shows lots that can cover the full order from one store.',
      },
      {
        q: 'What is the whole-box total?',
        a: 'Flooring is sold in whole boxes, so the real cost is boxes multiplied by box coverage multiplied by price per sq. ft. That total is shown before tax in CAD, along with the 5% deposit and the balance due in store.',
      },
      {
        q: 'How does reserving work?',
        a: 'When you reserve, we hold the exact number of boxes at that store. In card-payment stores you pay the 5% deposit online and your boxes are confirmed once payment completes. In manual-payment stores the deposit is collected in store at pickup.',
      },
      {
        q: 'What happens if I do not pay the deposit?',
        a: 'Unpaid holds expire after the hold window shown on your reservation. When a hold expires, the boxes are released back to the store. You can start a new search or try paying again while stock remains.',
      },
      {
        q: 'How do I pick up my flooring?',
        a: 'Open your reservation to see your pickup pass. Give the 8-character pickup code to store staff. They confirm it in their workspace, you pay the remaining balance in store, and the sale is complete.',
      },
      {
        q: 'Can I share my pickup code?',
        a: 'No. Treat the pickup code like a one-time key. Only share it with store staff when you collect your flooring.',
      },
    ],
  },
  {
    title: 'Payments and refunds',
    items: [
      {
        q: 'How much is the deposit?',
        a: 'The deposit is 5% of the whole-box total, rounded to the nearest cent. The rest is the balance, paid in store when you pick up.',
      },
      {
        q: 'What happens when I cancel?',
        a: 'Cancelling an unpaid hold releases the boxes and needs no refund. Cancelling a paid reservation releases the boxes and starts a refund of the deposit to your original payment method, usually within 3-5 business days. Manual in-store deposits are handled in store. Completed pickups cannot be cancelled.',
      },
      {
        q: 'Why does a refund show as pending?',
        a: 'If the refund cannot be completed right away, it is marked refund pending. The payment provider is still processing it, or FloorFinder support may need to help. You can cancel again to retry an in-store refund, or contact us.',
      },
      {
        q: 'Why does one reservation say deposit due in store?',
        a: 'Some stores collect the deposit at pickup instead of online. Your reservation will clearly show "Deposit due in store" and no online payment is needed.',
      },
    ],
  },
  {
    title: 'For stores',
    items: [
      {
        q: 'How do we join FloorFinder?',
        a: 'Contact us and we will set up your store profile and staff account. Store and admin accounts are created by FloorFinder.',
      },
      {
        q: 'How do we add or update stock?',
        a: 'In the retailer workspace you can add lots, edit any lot detail, adjust stock, mark lots sold out, pause lots and import a CSV file. Stock can never be set below the boxes held for active reservations.',
      },
      {
        q: 'How is commission charged?',
        a: 'FloorFinder charges a 5% commission on the completed sale. It is recorded once, when you confirm the customer’s pickup code. Nothing is charged for cancelled, expired or unpaid holds.',
      },
    ],
  },
];

export function FaqPage() {
  return (
    <div className="page page--customer trust-page">
      <header className="trust-hero">
        <p className="eyebrow">FAQ</p>
        <h1>Frequently asked questions.</h1>
        <p className="lede">
          Quick answers about reservations, deposits, pickup codes and listing your store. Still
          unsure? We are happy to help.
        </p>
        <div className="trust-hero__actions">
          <Link to="/contact" className="btn btn--ghost">
            <HelpCircle size={17} aria-hidden="true" />
            Contact us
          </Link>
        </div>
      </header>

      {GROUPS.map((group) => (
        <section className="trust-section" key={group.title} aria-labelledby={`faq-${group.title}`}>
          <h2 id={`faq-${group.title}`}>{group.title}</h2>
          <div className="faq-list">
            {group.items.map((item) => (
              <details className="faq-item" key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      <div className="trust-cta">
        <div>
          <h2>Still have a question?</h2>
          <p>Send us a message and we will get back within one business day.</p>
        </div>
        <Link to="/contact" className="btn btn--primary">
          Contact FloorFinder
          <ArrowRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}