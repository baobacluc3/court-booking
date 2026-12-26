import { errorMessage } from '../api/error-message.ts';

/** Shown in place of something that could not be loaded. */
export function LoadError({
  error,
  onRetry,
}: {
  error: Error;
  onRetry: () => unknown;
}) {
  return (
    <div role="alert" className="my-6">
      <p className="text-danger">{errorMessage(error)}</p>
      <button type="button" className="button-quiet mt-3" onClick={onRetry}>
        Thử lại
      </button>
    </div>
  );
}
