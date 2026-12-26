import { Link, useSearchParams } from 'react-router';

/** Links and not buttons: a page can be opened in a new tab, and Back works. */
export function Pages({ page, count }: { page: number; count: number }) {
  const [params] = useSearchParams();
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
