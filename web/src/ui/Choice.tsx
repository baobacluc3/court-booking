import type { ComponentProps } from 'react';

/** A radio button that looks like a button. It is a real one, so arrow keys and screen readers work. */
export function Choice({
  className = '',
  children,
  ...input
}: ComponentProps<'input'>) {
  return (
    <label
      className={`relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${className}`}
    >
      <input type="radio" className="sr-only" {...input} />
      {children}
    </label>
  );
}

/** For a choice of text: white, and tennis ball yellow when chosen. */
export const CHIP =
  'flex min-h-11 items-center justify-center rounded-sm border border-line bg-white px-3 tabular-nums hover:border-ink has-checked:border-ink has-checked:bg-ball has-checked:font-bold has-checked:ring-1 has-checked:ring-ink';
