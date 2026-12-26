import type { Sport } from '../api/endpoints.ts';
import { SPORT_KEYS } from './sports.ts';

/** The API compares the exact name and has no endpoint that lists the districts. */
export const DISTRICTS = [
  'Bình Thạnh',
  'Gò Vấp',
  'Quận 1',
  'Quận 7',
  'Tân Bình',
];
export const MAX_PRICES = [120_000, 150_000, 200_000, 250_000, 300_000];

export interface CourtFilters {
  sport?: Sport;
  district?: string;
  maxPrice?: number;
  page: number;
}

/**
 * Reads the filters from the address. Anyone can edit it, so a value that is not
 * on offer counts as "no filter" and never reaches the API.
 */
export function readFilters(params: URLSearchParams): CourtFilters {
  const page = params.get('page') ?? '';
  return {
    sport: SPORT_KEYS.find((sport) => sport === params.get('sport')),
    district: DISTRICTS.find((name) => name === params.get('district')),
    maxPrice: MAX_PRICES.find((price) => `${price}` === params.get('maxPrice')),
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}
