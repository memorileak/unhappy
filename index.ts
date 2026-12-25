// @ts-expect-error: No up-to-date types
import objectInspect from "object-inspect";

export type TryCatchResult<T> =
  {error: null; data: T} | {error: Error; data: null};

export type TraceEntry = {
  func: string;
  step: string;
  diag: Record<string, unknown>;
};

export type FnTraceAt = (step: string) => TraceEntry;

export type FnTakeNote = (slice: Record<string, unknown>) => void;

export type Tracer = {
  at: FnTraceAt;
  note: FnTakeNote;
};

/**
 * Create a trace helper for a function. `at(step)` builds a trace entry from
 * the current diag; `note(slice)` adds to the diag for later entries.
 * Diag objects are never mutated after creation, so entries can share them.
 */
export function tracer(
  func: string,
  initDiag: Record<string, unknown> = {},
): Tracer {
  let diag: Record<string, unknown> = Object.freeze({...initDiag});

  return {
    at: (step) => ({func, step, diag}),
    note: (slice) => {
      diag = Object.freeze({...diag, ...slice});
    },
  };
}

/** Shortcut: run f and unwrap it. */
export async function attempt<T>(
  trace: TraceEntry,
  f: () => T | Promise<T>,
): Promise<T> {
  const rs = await tryCatch(f);
  return unwrap(trace, rs);
}

/** Shortcut: run f synchronously and unwrap it. */
export function attemptSync<T>(trace: TraceEntry, f: () => T): T {
  const rs = tryCatchSync(f);
  return unwrap(trace, rs);
}

/** Assert a condition, throwing with message if false. */
export function assert(
  trace: TraceEntry,
  condition: unknown,
  msgOnFail = "Assertion failed",
): asserts condition {
  if (!condition) {
    throw errWithTrace(trace, new Error(msgOnFail));
  }
}

/** Run f, return { error, data } object as result. */
export async function tryCatch<T>(
  f: () => T | Promise<T>,
): Promise<TryCatchResult<T>> {
  try {
    return {
      error: null,
      data: await f(),
    };
  } catch (err) {
    return {
      error: ensureError(err),
      data: null,
    };
  }
}

/** Run f synchronously, return { error, data } object as result. */
export function tryCatchSync<T>(f: () => T): TryCatchResult<T> {
  try {
    return {
      error: null,
      data: f(),
    };
  } catch (err) {
    return {
      error: ensureError(err),
      data: null,
    };
  }
}

/** Ensure a value is an Error object, wrapping it if necessary. */
export function ensureError(err: unknown): Error {
  if (err instanceof Error) {
    return err;
  }
  return new Error("Non-Error value thrown", {cause: err});
}

/** Append a trace entry to an error and return it */
export function errWithTrace(entry: TraceEntry, error: unknown): Error {
  const err = ensureError(error);
  if (hasTraces(err)) {
    err.traces.push(entry);
    return err;
  }
  return Object.assign(err, {traces: [entry]});
}

function hasTraces(err: Error): err is Error & {traces: TraceEntry[]} {
  return "traces" in err && Array.isArray(err.traces);
}

/** Unwrap a tryCatch result, throwing with trace on error. */
export function unwrap<T>(trace: TraceEntry, rs: unknown): T {
  if (!rs || typeof rs !== "object" || !("error" in rs) || !("data" in rs)) {
    throw errWithTrace(
      {
        func: "unwrap",
        step: "Validate result object",
        diag: {rs, trace},
      },
      new Error("Invalid result object"),
    );
  }

  const result = rs as TryCatchResult<T>;
  if (result.error === null || result.error === undefined) {
    return result.data;
  }

  throw errWithTrace(trace, result.error);
}

export type ObjectInspectOptions = Record<string, unknown>;

export type ErrmsgConfig = {
  /** Print the whole message on one line instead of one trace per line. */
  oneline?: boolean;
  /** Overrides for the options passed to object-inspect. */
  objectInspectOverride?: ObjectInspectOptions;
};

/** Format an error as a string, including its trace if present. */
export function errmsg(err: unknown, config: ErrmsgConfig = {}): string {
  const override = config.objectInspectOverride;
  if (!(err instanceof Error)) {
    return `Non-Error value thrown: ${inspect(err, override)}`;
  }

  const message = formatHeadline(err);
  if (!hasTraces(err)) {
    return message;
  }

  const lines = formatTraceLines(err.traces, override);
  return config.oneline
    ? joinSingleLine(message, lines)
    : joinMultiline(message, lines);
}

function formatHeadline(err: Error): string {
  return `${err.name || "Error"}: ${err.message || "(no message)"}`;
}

/** Format traces outermost first. */
function formatTraceLines(
  traces: TraceEntry[],
  override?: ObjectInspectOptions,
): string[] {
  const formatEntry = (trace: TraceEntry) =>
    `[${trace.func}] <${trace.step}> diag=${inspect(trace.diag, override)}`;
  return traces.map(formatEntry).reverse();
}

function joinSingleLine(message: string, lines: string[]): string {
  const traceStr = lines.length > 0 ? lines.join(" -> ") : NO_TRACE;
  return `${message}; Traces: ${traceStr}`;
}

function joinMultiline(message: string, lines: string[]): string {
  const indentLine = (line: string) => `    ${line}`;
  const indented = (lines.length > 0 ? lines : [NO_TRACE]).map(indentLine);
  return [message, "Traces:", ...indented].join("\n");
}

const NO_TRACE = "(no trace)";

function inspect(value: unknown, override?: ObjectInspectOptions): string {
  return objectInspect(value, {
    quoteStyle: "double",
    maxStringLength: 200,
    maxCollectionLength: 20,
    customInspect: true,
    indent: null,
    numericSeparator: false,
    multilineStrings: false,
    ...override,
  });
}
