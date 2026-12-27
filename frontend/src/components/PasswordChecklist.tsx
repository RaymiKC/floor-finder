import { Check, X } from 'lucide-react';

import { cx } from '../lib/format';

export interface PasswordChecks {
  length: boolean;
  lower: boolean;
  upper: boolean;
  number: boolean;
  symbol: boolean;
}

export function passwordChecks(value: string): PasswordChecks {
  return {
    length: value.length >= 10 && value.length <= 128,
    lower: /[a-z]/.test(value),
    upper: /[A-Z]/.test(value),
    number: /\d/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value),
  };
}

export function passwordIsValid(value: string): boolean {
  const checks = passwordChecks(value);
  return checks.length && checks.lower && checks.upper && checks.number && checks.symbol;
}

const RULES: Array<{ key: keyof PasswordChecks; label: string }> = [
  { key: 'length', label: '10 to 128 characters' },
  { key: 'upper', label: 'An uppercase letter' },
  { key: 'lower', label: 'A lowercase letter' },
  { key: 'number', label: 'A number' },
  { key: 'symbol', label: 'A symbol' },
];

export function PasswordChecklist({ value }: { value: string }) {
  const checks = passwordChecks(value);
  return (
    <ul className="password-rules" aria-live="polite">
      {RULES.map((rule) => {
        const met = checks[rule.key];
        return (
          <li key={rule.key} className={cx('password-rules__item', met && 'is-met')}>
            {met ? (
              <Check size={14} strokeWidth={3} aria-hidden="true" />
            ) : (
              <X size={13} strokeWidth={2.5} aria-hidden="true" />
            )}
            <span>{rule.label}</span>
            <span className="sr-only">{met ? ' (met)' : ' (not met yet)'}</span>
          </li>
        );
      })}
    </ul>
  );
}