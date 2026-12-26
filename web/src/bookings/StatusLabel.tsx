import type { Booking } from '../api/endpoints.ts';
import { STATUSES } from './booking-rules.ts';

export function StatusLabel({ status }: { status: Booking['status'] }) {
  const { name, mark } = STATUSES[status];
  return (
    <span className="flex items-center gap-2">
      <span className={`size-3.5 shrink-0 ${mark}`} />
      {name}
    </span>
  );
}
