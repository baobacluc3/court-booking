import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  type Booking,
  cancelBooking,
  confirmBooking,
  createBooking,
  listMyBookings,
  listPendingBookings,
  type NewBooking,
  openPayment,
} from '../api/endpoints.ts';

/** Books, then opens the page of the booking. */
export function useBook() {
  const navigate = useNavigate();
  const refresh = useRefresh();

  return useMutation({
    mutationFn: book,
    onSettled: (booking, _error, { courtId }) => {
      refresh(courtId, booking);
      if (booking) {
        const page = `/bookings/${booking.id}`;
        // A fast double click gets here twice. Back must still leave the page.
        void navigate(page, { replace: window.location.pathname === page });
      }
    },
  });
}

/**
 * When it fails, the booking may be there all the same: the answer got lost on the
 * way, or this is the click after that. So this looks for it and never sends it
 * again. (Only after a 401 does api() repeat it: the API had not even read it.)
 */
async function book(wanted: NewBooking): Promise<Booking> {
  try {
    return await createBooking(wanted);
  } catch (error) {
    const existing = await findMine(wanted).catch(() => undefined);
    if (existing) {
      return existing;
    }
    throw error;
  }
}

async function findMine({ courtId, startAt, endAt }: NewBooking) {
  const { data } = await listMyBookings(1); // the newest ones
  return data.find(
    (booking) =>
      booking.courtId === courtId &&
      booking.startAt === startAt &&
      booking.endAt === endAt &&
      ['PENDING', 'CONFIRMED'].includes(booking.status),
  );
}

/** Opens a payment, or returns the one that is open already. */
export function usePay({ id, courtId }: Booking) {
  const refresh = useRefresh();

  return useMutation({
    mutationFn: () => openPayment(id),
    // Maybe the booking has expired, or the owner has just confirmed it.
    onError: () => refresh(courtId, undefined),
  });
}

export function useCancel({ id, courtId }: Booking) {
  const refresh = useRefresh();

  return useMutation({
    mutationFn: () => cancelBooking(id),
    onSettled: (booking) => refresh(courtId, booking),
  });
}

/** What waits for the owner. The header keeps it up to date, on every page. */
export const PENDING_BOOKINGS = {
  queryKey: ['bookings', 'pending'],
  queryFn: listPendingBookings,
};

export function useConfirm() {
  const refresh = useRefresh();

  return useMutation({
    mutationFn: ({ id }: Booking) => confirmBooking(id),
    onSettled: (confirmed, _error, { courtId }) => refresh(courtId, confirmed),
  });
}

/**
 * After a change, and also after a failure: that means this page is out of date.
 * `booking` is what the API has just answered, if it did.
 */
function useRefresh() {
  const queryClient = useQueryClient();

  return (courtId: string, booking: Booking | undefined) => {
    void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    void queryClient.invalidateQueries({
      queryKey: ['courts', courtId, 'availability'],
    });
    if (booking) {
      queryClient.setQueryData(['bookings', booking.id], booking);
    }
  };
}
