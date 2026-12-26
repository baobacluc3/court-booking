import { errorMessage } from '../api/error-message.ts';

/** Why the last attempt failed. Screen readers read it out as soon as it appears. */
export function FormError({ error }: { error: Error | null }) {
  return (
    error && (
      <p role="alert" className="border-l-4 border-danger pl-3 text-danger">
        {errorMessage(error)}
      </p>
    )
  );
}
