import { api } from './client.ts';
import type { components, operations } from './schema.d.ts';

type Schemas = components['schemas'];
export type Court = Schemas['CourtResponseDto'];
export type Sport = Court['sport'];
export type FreeSlot = Schemas['FreeSlotDto'];
type CourtQuery = NonNullable<
  operations['CourtsController_list']['parameters']['query']
>;

export const listCourts = (query: CourtQuery) =>
  api<Schemas['CourtListDto']>('GET', '/courts', { query });

export const getCourt = (id: string) => api<Court>('GET', `/courts/${id}`);

/** The free gaps of one Vietnam date. They may include hours that cannot be booked. */
export const getAvailability = (id: string, date: string) =>
  api<Schemas['AvailabilityResponseDto']>('GET', `/courts/${id}/availability`, {
    query: { date },
  });
