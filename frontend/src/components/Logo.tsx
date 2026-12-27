import { Link } from 'react-router-dom';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 33 35"
      fill="currentColor"
      aria-hidden="true"
      className="logo__mark"
    >
      <path d="M1 9 16 1 31 9 24 13 9 5V9L21 15 16 18Z M1 13 14 20V34L1 27V21L9 25V22L1 18Z M18 20 31 13V19L23 23V26L31 22V27L18 34Z" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="FloorFinder home">
      <span className="logo__badge">
        <LogoMark size={22} />
      </span>
      <span className="logo__word" aria-hidden="true">
        Floor<em>Finder</em>
      </span>
    </Link>
  );
}
