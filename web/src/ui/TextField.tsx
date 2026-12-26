import type { ComponentProps } from 'react';

export function TextField({
  label,
  hint,
  ...input
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  return (
    <label className="block font-semibold">
      {label}
      {hint && <span className="ml-2 font-normal text-muted">{hint}</span>}
      <input className="field mt-1 font-normal" {...input} />
    </label>
  );
}
