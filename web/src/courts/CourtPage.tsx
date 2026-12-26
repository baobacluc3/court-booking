import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import { getCourt } from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import { CourtDrawing } from './CourtDrawing.tsx';
import { SlotPicker } from './SlotPicker.tsx';
import { SPORTS } from './sports.ts';

export function CourtPage() {
  const { id = '' } = useParams();
  const court = useQuery({
    queryKey: ['courts', id],
    queryFn: () => getCourt(id),
  });
  usePageTitle(court.data?.name ?? 'Chi tiết sân');

  if (court.isPending) {
    return <p role="status">Đang tải thông tin sân…</p>;
  }
  // When only an update failed, the page keeps what it has.
  if (!court.data) {
    const error = court.error!;
    // 404: hidden or deleted. 400: the id in the address is not an id at all.
    const unknown =
      error instanceof ApiError && [400, 404].includes(error.status);
    return unknown ? (
      <NotFoundPage reason="Địa chỉ có thể đã bị gõ sai, hoặc sân này không còn nhận đặt." />
    ) : (
      <LoadError error={error} onRetry={() => court.refetch()} />
    );
  }

  const { name, sport, address, district, openTime, closeTime, pricePerHour } =
    court.data;
  return (
    <>
      <Link to="/" className="underline">
        Tất cả sân
      </Link>
      <div className="mt-4 mb-8 grid items-start gap-x-6 gap-y-4 sm:grid-cols-[12rem_1fr]">
        <CourtDrawing sport={sport} className="w-40 sm:w-full" />
        <div>
          <h1>{name}</h1>
          <p className="mt-2 text-lg text-muted">
            {SPORTS[sport].name}, {address}, {district}
          </p>
          <p className="mt-1 text-lg">
            <strong>{money(pricePerHour)}</strong> mỗi giờ, mở cửa {openTime}–
            {closeTime}
          </p>
        </div>
      </div>
      <SlotPicker court={court.data} />
    </>
  );
}
