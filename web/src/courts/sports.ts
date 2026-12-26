import type { Sport } from '../api/endpoints.ts';

interface SportStyle {
  name: string;
  /** Tailwind finds class names by reading the source, so they are written in full. */
  background: string;
  /** The real lines of the court seen from above, on a 100 x 60 drawing. */
  lines: string;
}

export const SPORTS: Record<Sport, SportStyle> = {
  FOOTBALL: {
    name: 'Bóng đá',
    background: 'bg-football',
    lines:
      'M4 4H96V56H4Z M50 4V56 M59 30A9 9 0 1 1 41 30A9 9 0 1 1 59 30 M4 16H17V44H4 M96 16H83V44H96',
  },
  BADMINTON: {
    name: 'Cầu lông',
    background: 'bg-badminton',
    lines:
      'M4 9H96V51H4Z M4 12.5H96 M4 47.5H96 M50 9V51 M36.5 9V51 M63.5 9V51 M9 9V51 M91 9V51 M4 30H36.5 M63.5 30H96',
  },
  TENNIS: {
    name: 'Tennis',
    background: 'bg-tennis',
    lines:
      'M4 9H96V51H4Z M4 14.5H96 M4 45.5H96 M50 9V51 M25 14.5V45.5 M75 14.5V45.5 M25 30H75',
  },
  PICKLEBALL: {
    name: 'Pickleball',
    background: 'bg-pickleball',
    lines:
      'M4 9H96V51H4Z M50 9V51 M35.5 9V51 M64.5 9V51 M4 30H35.5 M64.5 30H96',
  },
};

export const SPORT_KEYS = Object.keys(SPORTS) as Sport[];
