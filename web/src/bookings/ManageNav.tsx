import { NavLink } from 'react-router';

/** Between the two pages of an owner: what needs them now, and who comes next. */
export function ManageNav() {
  return (
    <nav aria-label="Lượt đặt trên sân của bạn" className="mb-4 flex gap-6">
      <NavLink to="/manage" end className={TAB}>
        Chờ xác nhận
      </NavLink>
      <NavLink to="/manage/upcoming" className={TAB}>
        Sắp tới
      </NavLink>
    </nav>
  );
}

const TAB =
  'inline-flex min-h-11 items-center border-b-4 border-transparent font-semibold hover:border-line aria-[current=page]:border-ink';
