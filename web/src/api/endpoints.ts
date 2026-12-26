import type { components, operations } from './schema.d.ts';
import { api } from './session.ts';

type Schemas = components['schemas'];
export type User = Schemas['UserResponseDto'];
export type Court = Schemas['CourtResponseDto'];
export type Sport = Court['sport'];
export type FreeSlot = Schemas['FreeSlotDto'];
type CourtQuery = NonNullable<
  operations['CourtsController_list']['parameters']['query']
>;

export const register = (body: Schemas['RegisterDto']) =>
  api<User>('POST', '/auth/register', { body });

export const getMe = () => api<User>('GET', '/users/me');

export const listCourts = (query: CourtQuery) =>
  api<Schemas['CourtListDto']>('GET', '/courts', { query });

export const getCourt = (id: string) => api<Court>('GET', `/courts/${id}`);

/** The free gaps of one Vietnam date. They may include hours that cannot be booked. */
export const getAvailability = (id: string, date: string) =>
  api<Schemas['AvailabilityResponseDto']>('GET', `/courts/${id}/availability`, {
    query: { date },
  });
