/** Error with a stable code, mapped to a CLI exit code. */
export type ErrorCode =
  | "USAGE" | "CONFIG" | "JOURNEY"          // exit 2
  | "GIT_REF" | "GIT_NO_MERGE_BASE" | "GIT_SHALLOW" | "HEAD_UNSUPPORTED" | "DIRTY_HEAD_COMMIT"
  | "NOT_A_REPO" | "TSCONFIG";              // exit 3

const EXIT: Record<ErrorCode, number> = {
  USAGE: 2, CONFIG: 2, JOURNEY: 2,
  GIT_REF: 3, GIT_NO_MERGE_BASE: 3, GIT_SHALLOW: 3, HEAD_UNSUPPORTED: 3,
  DIRTY_HEAD_COMMIT: 3, NOT_A_REPO: 3, TSCONFIG: 3,
};

export class AnalysisError extends Error {
  readonly code: ErrorCode;
  readonly hint: string | undefined;
  constructor(code: ErrorCode, message: string, hint?: string) {
    super(message);
    this.name = "AnalysisError";
    this.code = code;
    this.hint = hint;
  }
  get exitCode(): number { return EXIT[this.code]; }
}
