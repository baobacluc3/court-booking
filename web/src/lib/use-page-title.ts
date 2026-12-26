import { useEffect } from 'react';

/** The text on the browser tab. */
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} | Đặt sân`;
  }, [title]);
}
