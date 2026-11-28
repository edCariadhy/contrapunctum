export type RenderErrorCode =
  | 'INVALID_SUBGRAPH'
  | 'WASM_LAYOUT_ERROR'
  | 'XSS_POLICY_VIOLATION'
  | 'INVALID_JSON0_BB'
  | 'INVALID_PIPELINE_STATE';

export class SvgDomainError extends Error {
  readonly code: RenderErrorCode;

  constructor(code: RenderErrorCode, message: string) {
    super(`${code}: ${message}`);
    this.name = 'SvgDomainError';
    this.code = code;
  }
}

export class WasmLayoutError extends Error {
  readonly code = 'WASM_LAYOUT_ERROR' as const;

  constructor(
    message: string,
    readonly causeError?: unknown,
  ) {
    super(`WASM_LAYOUT_ERROR: ${message}`);
    this.name = 'WasmLayoutError';
  }
}
