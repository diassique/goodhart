export type GoodhartErrorCode = 'USAGE' | 'CONFIG' | 'GIT' | 'INTERNAL';

export class GoodhartError extends Error {
  readonly code: GoodhartErrorCode;
  readonly hint?: string;

  constructor(code: GoodhartErrorCode, message: string, hint?: string) {
    super(message);
    this.name = 'GoodhartError';
    this.code = code;
    if (hint !== undefined) this.hint = hint;
  }
}

/** Maps an error code to the CLI exit code. */
export function exitCodeFor(code: GoodhartErrorCode): number {
  return code === 'USAGE' || code === 'CONFIG' ? 2 : 3;
}
