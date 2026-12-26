import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { type Court, listCourts } from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { Choice } from '../ui/Choice.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import { CourtDrawing } from './CourtDrawing.tsx';
import {
  type CourtFilters,
  DISTRICTS,
  MAX_PRICES,
  readFilters,
} from './court-filters.ts';
import { SPORT_KEYS, SPORTS } from './sports.ts';

const PAGE_SIZE = 10;

export function CourtsPage() {
  usePageTitle('Tìm sân');
  // The filters live in the address: Back, F5 and a shared link all keep them.
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const courts = useQuery({
    queryKey: ['courts', 'list', filters],
    queryFn: () =>
      listCourts({
        ...filters,
        limit: PAGE_SIZE,
        sort: 'pricePerHour',
        order: 'asc',
      }),
    placeholderData: keepPreviousData,
  });

  const setFilter = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(name, value);
    if (value === '') {
      next.delete(name);
    }
    next.delete('page');
    setParams(next, { replace: true });
  };

  return (
    <>
      <h1>Tìm sân thể thao</h1>
      <p className="mt-2 text-lg text-muted">
        Xem giờ còn trống và đặt sân theo giờ.
      </p>
      <Filters filters={filters} onChange={setFilter} />

      {courts.isPending && <p role="status">Đang tải danh sách sân…</p>}
      {courts.isError && (
        <LoadError error={courts.error} onRetry={() => courts.refetch()} />
      )}
      {courts.isSuccess && (
        <>
          <p role="status" className="mb-3 text-muted">
            {courts.data.meta.total > 0
              ? `${courts.data.meta.total} sân, giá từ thấp đến cao`
              : 'Không có sân nào khớp với lựa chọn này.'}
          </p>
          <ul className="grid gap-1">
            {courts.data.data.map((court) => (
              <CourtRow key={court.id} court={court} />
            ))}
          </ul>
          <Pages
            params={params}
            page={filters.page}
            count={Math.ceil(courts.data.meta.total / PAGE_SIZE)}
          />
        </>
      )}
    </>
  );
}

function Filters({
  filters,
  onChange,
}: {
  filters: CourtFilters;
  onChange: (name: string, value: string) => void;
}) {
  const tile =
    'group block text-center text-sm has-checked:font-bold sm:text-base';
  const picture =
    'mb-1.5 block w-full group-has-checked:outline-3 group-has-checked:outline-offset-2 group-has-checked:outline-ink';

  return (
    <div className="my-8 grid gap-5">
      <fieldset>
        <legend className="mb-2 font-semibold">Môn</legend>
        <div className="grid max-w-2xl grid-cols-5 gap-2 sm:gap-4">
          <Choice
            name="sport"
            className={tile}
            checked={filters.sport === undefined}
            onChange={() => onChange('sport', '')}
          >
            <svg viewBox="0 0 100 60" aria-hidden="true" className={picture}>
              <path d="M0 0H50V30H0Z" className="fill-football" />
              <path d="M50 0H100V30H50Z" className="fill-badminton" />
              <path d="M0 30H50V60H0Z" className="fill-tennis" />
              <path d="M50 30H100V60H50Z" className="fill-pickleball" />
            </svg>
            Tất cả
          </Choice>
          {SPORT_KEYS.map((sport) => (
            <Choice
              key={sport}
              name="sport"
              className={tile}
              checked={filters.sport === sport}
              onChange={() => onChange('sport', sport)}
            >
              <CourtDrawing sport={sport} className={picture} />
              {SPORTS[sport].name}
            </Choice>
          ))}
        </div>
      </fieldset>

      <div className="grid max-w-md grid-cols-2 gap-2 sm:gap-4">
        <label className="font-semibold">
          Quận
          <select
            className="field mt-1 font-normal"
            value={filters.district ?? ''}
            onChange={(event) => onChange('district', event.target.value)}
          >
            <option value="">Tất cả</option>
            {DISTRICTS.map((district) => (
              <option key={district}>{district}</option>
            ))}
          </select>
        </label>
        <label className="font-semibold">
          Giá mỗi giờ
          <select
            className="field mt-1 font-normal"
            value={filters.maxPrice ?? ''}
            onChange={(event) => onChange('maxPrice', event.target.value)}
          >
            <option value="">Tất cả</option>
            {MAX_PRICES.map((price) => (
              <option key={price} value={price}>
                Đến {money(price)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function CourtRow({ court }: { court: Court }) {
  return (
    <li className="relative grid grid-cols-[5rem_1fr] items-start gap-x-4 bg-white p-3 hover:bg-ball/30 sm:grid-cols-[7rem_1fr_11rem_9.5rem] sm:items-center">
      <CourtDrawing
        sport={court.sport}
        className="row-span-3 w-full sm:row-span-1"
      />
      <div>
        <h2 className="text-lg">
          {/* The link covers the whole row. */}
          <Link
            to={`/courts/${court.id}`}
            className="after:absolute after:inset-0"
          >
            {court.name}
          </Link>
        </h2>
        <p className="text-muted">
          {court.address}, {court.district}
        </p>
      </div>
      <p className="text-muted">
        Mở cửa {court.openTime}–{court.closeTime}
      </p>
      <p className="tabular-nums sm:text-right">
        <strong className="text-lg">{money(court.pricePerHour)}</strong> mỗi giờ
      </p>
    </li>
  );
}

/** Links and not buttons: a page can be opened in a new tab, and Back works. */
function Pages({
  params,
  page,
  count,
}: {
  params: URLSearchParams;
  page: number;
  count: number;
}) {
  const linkTo = (target: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(target));
    return { search: next.toString() };
  };
  const toTop = () => window.scrollTo(0, 0);

  if (count <= 1 && page === 1) {
    return null;
  }
  return (
    <nav aria-label="Chuyển trang" className="mt-6 flex items-center gap-4">
      {page > 1 && (
        <Link
          to={linkTo(Math.min(page - 1, count || 1))}
          onClick={toTop}
          className="button-quiet"
        >
          Trang trước
        </Link>
      )}
      <span className="tabular-nums">
        Trang {page}/{Math.max(count, 1)}
      </span>
      {page < count && (
        <Link to={linkTo(page + 1)} onClick={toTop} className="button-quiet">
          Trang sau
        </Link>
      )}
    </nav>
  );
}
