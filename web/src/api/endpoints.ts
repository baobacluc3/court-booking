import type { components, operations } from './schema.d.ts';
import { api } from './session.ts';

type Schemas = components['schemas'];
export type User = Schemas['UserResponseDto'];
export type Court = Schemas['CourtResponseDto'];
export type Sport = Court['sport'];
export type FreeSlot = Schemas['FreeSlotDto'];
export type Booking = Schemas['BookingResponseDto'];
export type BookingList = Schemas['BookingListDto'];
export type NewBooking = Schemas['CreateBookingDto'];
export type Payment = Schemas['PaymentResponseDto'];
export type PaymentResult = Schemas['FinishPaymentDto']['type'];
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

export const createBooking = (body: NewBooking) =>
  api<Booking>('POST', '/bookings', { body });

/** The bookings of the logged-in user, newest first. */
export const listMyBookings = (page: number) =>
  api<BookingList>('GET', '/bookings/me', {
    query: { page, limit: 10 },
  });

export const getBooking = (id: string) =>
  api<Booking>('GET', `/bookings/${id}`);

export const cancelBooking = (id: string) =>
  api<Booking>('POST', `/bookings/${id}/cancel`);

/** What waits on the courts of the owner, the next to expire first. */
export const listPendingBookings = () =>
  api<BookingList>('GET', '/bookings/pending', {
    query: { limit: 100 },
  });

export const confirmBooking = (id: string) =>
  api<Booking>('POST', `/bookings/${id}/confirm`);

/** Confirmed and not over yet, on the courts of the owner, the next one first. */
export const listUpcomingBookings = (page: number) =>
  api<BookingList>('GET', '/bookings/upcoming', {
    query: { page, limit: 20 },
  });

/** Safe to repeat: while a payment is open, the API returns that same one. */
export const openPayment = (bookingId: string) =>
  api<Payment>('POST', `/bookings/${bookingId}/payments`);

// These two belong to the fake payment gateway, not to the bookings.
export const getPayment = (providerRef: string) =>
  api<Payment>('GET', `/fake-gateway/${providerRef}`);

export const finishPayment = (providerRef: string, type: PaymentResult) =>
  api<Payment>('POST', `/fake-gateway/${providerRef}`, { body: { type } });
