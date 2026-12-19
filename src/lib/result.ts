/**
 * What a write returns. `notFound` means "act exactly as if the record does not exist":
 * a person who may not see something must not learn that it is there.
 */
export type Result<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: string; notFound?: false }
  | { ok: false; notFound: true };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: string): Result<never> => ({ ok: false, error });
export const missing = (): Result<never> => ({ ok: false, notFound: true });
