import type { Sport } from '../api/endpoints.ts';
import { SPORTS } from './sports.ts';

/** A court seen from above. Decoration: the name of the sport is always written next to it. */
export function CourtDrawing({
  sport,
  className = '',
}: {
  sport: Sport;
  className?: string;
}) {
  const { background, lines } = SPORTS[sport];
  return (
    <svg
      viewBox="0 0 100 60"
      aria-hidden="true"
      className={`${background} ${className}`}
    >
      <path d={lines} fill="none" stroke="#fff" strokeWidth="1.5" />
    </svg>
  );
}
