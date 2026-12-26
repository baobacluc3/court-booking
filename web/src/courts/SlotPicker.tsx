import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { type Court, getAvailability } from '../api/endpoints.ts';
import { useNow } from '../lib/use-now.ts';
import { dayAndMonth, vietnamTime, weekday } from '../lib/vietnam-time.ts';
import { CHIP, Choice } from '../ui/Choice.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import {
  addMinutes,
  bookableDates,
  durations,
  type StartOption,
  startOptions,
} from './booking-times.ts';
import { BookingBar } from './BookingBar.tsx';
import { DayStrip } from './DayStrip.tsx';

/** Choose a day, a start and a duration. The choice lives in the address, so it survives a login. */
export function SlotPicker({ court }: { court: Court }) {
  const [params, setParams] = useSearchParams();
  const now = useNow(30_000);

  const dates = bookableDates(now);
  const asked = params.get('date');
  const date = dates.find((day) => day === asked) ?? dates[0];
  const availability = useQuery({
    queryKey: ['courts', court.id, 'availability', date],
    queryFn: () => getAvailability(court.id, date),
  });

  // A start that somebody else books disappears from the options, and so from the choice.
  const options = startOptions(availability.data?.slots ?? [], now);
  // The start in the address belongs to the day next to it, never to another day.
  const start = date === asked ? params.get('start') : null;
  const option = options.find(({ startAt }) => vietnamTime(startAt) === start);
  const lengths = option ? durations(option.maxMinutes) : [];
  const wanted = Number(params.get('minutes'));
  // The longest that fits, up to what was asked for.
  const minutes = lengths.findLast((length) => length <= wanted) ?? 60;
  const chosen = option && {
    startAt: option.startAt,
    endAt: addMinutes(option.startAt, minutes),
  };

  const choose = (name: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set('date', date);
    next.set(name, value);
    setParams(next, { replace: true });
  };

  return (
    <div className="grid gap-7">
      <DateChoice
        dates={dates}
        value={date}
        onChange={(day) => choose('date', day)}
      />
      {availability.isPending && (
        <p role="status" className="min-h-96">
          Đang tải giờ trống…
        </p>
      )}
      {availability.isError && (
        <LoadError
          error={availability.error}
          onRetry={() => availability.refetch()}
        />
      )}
      {availability.data && (
        <DayStrip
          court={court}
          date={date}
          freeSlots={availability.data.slots}
          now={now}
          chosen={chosen}
        />
      )}
      {availability.data && options.length === 0 && (
        <p role="status">
          Ngày này hiện không có giờ nào đặt được. Chọn ngày khác.
        </p>
      )}
      {options.length > 0 && (
        <StartChoice
          options={options}
          value={option}
          onChange={(time) => choose('start', time)}
        />
      )}
      {chosen && (
        <DurationChoice
          lengths={lengths}
          value={minutes}
          onChange={(length) => choose('minutes', String(length))}
        />
      )}
      {/* The key: another choice starts without the error about the last one. */}
      <BookingBar
        key={params.toString()}
        court={court}
        now={now}
        chosen={chosen}
      />
    </div>
  );
}

function DateChoice({
  dates,
  value,
  onChange,
}: {
  dates: string[];
  value: string;
  onChange: (date: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);

  // The day in the address may be weeks ahead, outside the visible part of the row.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>(
      'label:has(:checked)',
    );
    if (row.current && chosen) {
      // Below zero it stays at the start. The 48 pixels show some of the next day.
      const end = chosen.offsetLeft + chosen.offsetWidth + 48;
      row.current.scrollLeft = end - row.current.clientWidth;
    }
  }, []);

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xl font-bold">Chọn ngày</legend>
      <div
        ref={row}
        className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-3"
      >
        {dates.map((date, i) => (
          <Choice
            key={date}
            name="date"
            className={`${CHIP} w-22 shrink-0 flex-col py-1.5 leading-tight`}
            checked={date === value}
            onChange={() => onChange(date)}
          >
            <span className="text-sm">
              {i === 0 ? 'Hôm nay' : weekday(date, 'short')}
            </span>
            <span className="text-lg">{dayAndMonth(date)}</span>
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

const PARTS_OF_DAY = [
  { name: 'Sáng', from: '00:00', to: '12:00' },
  { name: 'Chiều', from: '12:00', to: '18:00' },
  { name: 'Tối', from: '18:00', to: '24:00' },
];

function StartChoice({
  options,
  value,
  onChange,
}: {
  options: StartOption[];
  value: StartOption | undefined;
  onChange: (time: string) => void;
}) {
  const parts = PARTS_OF_DAY.map(({ name, from, to }) => ({
    name,
    options: options.filter(({ startAt }) => {
      const time = vietnamTime(startAt);
      return time >= from && time < to;
    }),
  })).filter((part) => part.options.length > 0);

  return (
    <fieldset>
      <legend className="mb-2 text-xl font-bold">Giờ bắt đầu</legend>
      <div className="grid gap-3">
        {parts.map((part) => (
          <div key={part.name}>
            <p className="mb-1 text-muted">{part.name}</p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
              {part.options.map((option) => {
                const time = vietnamTime(option.startAt);
                return (
                  <Choice
                    key={time}
                    name="start"
                    className={CHIP}
                    checked={option === value}
                    onChange={() => onChange(time)}
                  >
                    {time}
                  </Choice>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function DurationChoice({
  lengths,
  value,
  onChange,
}: {
  lengths: number[];
  value: number;
  onChange: (minutes: number) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-xl font-bold">Thời lượng</legend>
      <div className="flex flex-wrap gap-2">
        {lengths.map((minutes) => (
          <Choice
            key={minutes}
            name="minutes"
            className={CHIP}
            checked={minutes === value}
            onChange={() => onChange(minutes)}
          >
            {(minutes / 60).toLocaleString('vi-VN')} giờ
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}
