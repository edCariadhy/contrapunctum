export type DomainErrorCode =
  | 'INVALID_FQN'
  | 'INVALID_SOURCE_RANGE'
  | 'INVALID_ELEMENT'
  | 'INVALID_RELATION'
  | 'DUPLICATE_FQN'
  | 'INVALID_DRAFT'
  | 'DRAFT_NOT_FOUND'
  | 'EMPTY_REVIEW_PAYLOAD'
  | 'INVALID_STATE_TRANSITION'
  | 'EMPTY_TOUR'
  | 'INVALID_TOUR_STEP'
  | 'INVALID_BREADCRUMB'
  | 'INVALID_PATCH';

export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
  }
}

export type Result<T, E = DomainError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
