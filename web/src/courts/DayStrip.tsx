import type { Court, FreeSlot } from '../api/endpoints.ts';
import { timeRange, toInstant } from '../lib/vietnam-time.ts';
import { lastBookableStart } from './booking-times.ts';
import { SPORTS } from './sports.ts';

interface Props {
  court: Court;
  date: string;
  freeSlots: FreeSlot[];
  now: Date;
  /** What the visitor has chosen so far. */
  chosen?: { startAt: Date; endAt: Date };
}

/**
 * One day of a court, drawn like the court itself: free hours show the playing
 * surface, booked hours are covered. It only shows. The buttons below it choose.
 */
export function DayStrip({ court, date, freeSlots, now, chosen }: Props) {
  // Everything is measured in minutes after midnight in Vietnam.
  const midnight = toInstant(date, '00:00').getTime();
  const minuteOf = (instant: Date) => (instant.getTime() - midnight) / 60_000;
  const open = minuteOf(toInstant(date, court.openTime));
  const close = minuteOf(toInstant(date, court.closeTime));

  const percent = (minute: number) => {
    const inside = Math.min(Math.max(minute, open), close);
    return ((inside - open) / (close - open)) * 100;
  };
  const span = (from: number, to: number) => ({
    left: `${percent(from)}%`,
    width: `${percent(to) - percent(from)}%`,
  });

  // Without the hours that have passed and those that cannot be booked yet.
  const last = lastBookableStart(now);
  const free = freeSlots
    .map((slot) => ({
      startAt: new Date(Math.max(Date.parse(slot.startAt), now.getTime())),
      endAt: new Date(Math.min(Date.parse(slot.endAt), last.getTime())),
    }))
    .filter(({ startAt, endAt }) => startAt < endAt);
  const passed = minuteOf(now);
  const latest = minuteOf(last);
  const hours = Array.from({ length: 25 }, (_, hour) => hour).filter(
    (hour) => hour * 60 >= open && hour * 60 <= close,
  );
  const { background } = SPORTS[court.sport];

  return (
    <figure>
      <div
        role="img"
        aria-label={
          free.length > 0
            ? `Giờ trống: ${free.map((slot) => timeRange(slot.startAt, slot.endAt)).join(', ')}`
            : 'Không có giờ nào đặt được'
        }
      >
        <div className="hatch relative h-20 sm:h-24">
          {free.map((slot) => (
            <div
              key={slot.startAt.getTime()}
              className={`absolute inset-y-0 ${background}`}
              style={span(minuteOf(slot.startAt), minuteOf(slot.endAt))}
            />
          ))}
          <div
            className="absolute inset-y-0 bg-[#d8e0e6]"
            style={span(open, passed)}
          />
          <div
            className="absolute inset-y-0 bg-[#d8e0e6]"
            style={span(latest, close)}
          />
          {/* The outer line already marks the first and the last hour. */}
          {hours.slice(1, -1).map((hour) => (
            <div
              key={hour}
              className={`absolute inset-y-1.5 border-l border-white ${hour % 3 === 0 ? '' : 'opacity-45'}`}
              style={{ left: `${percent(hour * 60)}%` }}
            />
          ))}
          <div className="absolute inset-1.5 border-2 border-white" />
          {chosen && (
            <div
              className="absolute inset-y-0 border-2 border-ink bg-ball"
              style={span(minuteOf(chosen.startAt), minuteOf(chosen.endAt))}
            />
          )}
        </div>
        <div className="relative mt-1 h-5 text-sm text-muted tabular-nums">
          {hours
            .filter((hour) => hour % 3 === 0)
            .map((hour) => (
              <span
                key={hour}
                className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
                style={{ left: `${percent(hour * 60)}%` }}
              >
                {hour}h
              </span>
            ))}
        </div>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <Key className={background}>Trống</Key>
        <Key className="hatch">Đã có người đặt</Key>
        {passed > open && <Key className="bg-[#d8e0e6]">Đã qua</Key>}
        {latest < close && <Key className="bg-[#d8e0e6]">Chưa mở đặt</Key>}
        {chosen && <Key className="border border-ink bg-ball">Bạn chọn</Key>}
      </figcaption>
    </figure>
  );
}

function Key({ className, children }: { className: string; children: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`size-3.5 ${className}`} />
      {children}
    </span>
  );
}
