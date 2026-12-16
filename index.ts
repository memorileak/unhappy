export type TryCatchResult<T> =
  {error: null; data: T} | {error: Error; data: null};

/** A simple trace object for collecting key-value pairs of context information. */
export class Trace {
  static new(): Trace {
    return new Trace();
  }

  private data: string[] = [];

  /** Add a key-value pair to the trace. */
  push(name: string, value: unknown): void {
    if (!name) {
      return;
    }
    this.data.push(`${name}=${str(value)}`);
  }

  /** Add multiple key-value pairs to the trace. */
  pushEntries(entries: Record<string, unknown>): void {
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) {
      return;
    }
    for (const [name, value] of Object.entries(entries)) {
      this.push(name, value);
    }
  }

  /** Return a string representation of the trace. */
  toString(): string {
    return this.data.join(", ");
  }
}

/** Shortcut: run f and unwrap it. */
export async function attempt<T>(
  context: string,
  f: () => T | Promise<T>,
): Promise<T> {
  const rs = await tryCatch(f);
  return unwrap(rs, context);
}

/** Shortcut: run f synchronously and unwrap it. */
export function attemptSync<T>(context: string, f: () => T): T {
  const rs = tryCatchSync(f);
  return unwrap(rs, context);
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
  return new Error(`Non-error thrown: ${str(err)}`, {cause: err});
}

/** Unwrap a tryCatch result, throwing with context on error. */
export function unwrap<T>(rs: unknown, context = "Operation failed"): T {
  if (!rs || typeof rs !== "object" || !("error" in rs) || !("data" in rs)) {
    throw new Error(`${context}: Invalid result object`);
  }
  const result = rs as TryCatchResult<T>;
  if (result.error === null || result.error === undefined) {
    return result.data;
  }
  const detail = (() => {
    if (result.error instanceof Error) {
      return result.error.message || result.error.name;
    }
    return str(result.error);
  })();
  throw new Error(`${context}: ${detail}`, {cause: result.error});
}

/** Unwrap a tryCatch result, or recover with fallback while preserving error trace for logging. */
export function unwrapOr<T, F>(
  rs: unknown,
  fallback: F | ((err: Error) => F),
  onError?: (err: Error) => void,
): T | F {
  if (!rs || typeof rs !== "object" || !("error" in rs) || !("data" in rs)) {
    throw new Error("[unwrapOr]: Invalid result object");
  }
  const result = rs as TryCatchResult<T>;
  if (result.error === null || result.error === undefined) {
    return result.data;
  }
  if (onError && typeof onError === "function") {
    onError(result.error);
  }
  if (typeof fallback === "function") {
    return (fallback as (err: Error) => F)(result.error);
  }
  return fallback;
}

/** Assert a condition, throwing with message if false. */
export function assert(
  condition: unknown,
  msg = "Assertion failed",
): asserts condition {
  if (!condition) {
    const err = new Error(msg);
    const captureStackTrace = (Error as any).captureStackTrace;
    if (captureStackTrace) {
      // Hide assert and everything called inside it from the trace
      captureStackTrace(err, assert);
    }
    throw err;
  }
}

/** Safely stringify a value, returning a fallback string on error. */
export function str(v: unknown): string {
  if (typeof v === "string") {
    return v;
  }
  if (
    v === undefined ||
    v === null ||
    typeof v === "boolean" ||
    typeof v === "number" ||
    typeof v === "symbol"
  ) {
    return String(v);
  }
  if (typeof v === "bigint") {
    return `${v}n`;
  }
  if (v instanceof Error) {
    return v.message ? `${v.name}: ${v.message}` : v.name;
  }
  if (v instanceof RegExp || v instanceof Date) {
    return String(v);
  }
  try {
    const res = JSON.stringify(v);
    return res === undefined ? String(v) : res;
  } catch (err) {
    return `Unstringifiable: ${err instanceof Error ? err.message : "circular or invalid value"}`;
  }
}

/**
 * Return a single-line, stack-free message chain of an error and its causes, joined by " <- ".
 * Meant for tool/user-facing output; use errstr for logs (stacks, multi-line).
 */
export function errmsg(err: unknown): string {
  const seen = new WeakSet<object>();
  const msgs: string[] = [];
  let e: unknown = err;

  while (e !== undefined && e !== null) {
    const isObj = typeof e === "object" || typeof e === "function";
    if (isObj) {
      if (seen.has(e)) {
        msgs.push("[Circular error cause]");
        break;
      }
      seen.add(e);
    }
    if (e instanceof Error) {
      msgs.push(
        e.message ? `${e.name}: ${e.message}` : e.name || "Unknown error",
      );
    } else {
      msgs.push(`Non-error thrown: ${str(e)}`);
    }
    e = isObj ? (e as {cause?: unknown}).cause : undefined;
  }

  return msgs.length > 0 ? msgs.join(" <- ") : `Non-error thrown: ${str(err)}`;
}

/** Return a string representation of an error, including its causes. */
export function errstr(err: unknown): string {
  if (err === undefined || err === null) {
    return `Non-error thrown: ${str(err)}`;
  }

  const seen = new WeakSet<object>();
  const strs: string[] = [];
  let e: any = err;

  while (e !== undefined && e !== null) {
    const isObj = typeof e === "object" || typeof e === "function";
    if (isObj) {
      if (seen.has(e)) {
        strs.push("[Circular error cause]");
        break;
      }
      seen.add(e);
    }

    let s = "";
    takemsg: {
      if (!(e instanceof Error)) {
        s = `Non-error thrown: ${str(e)}`;
        break takemsg;
      }
      const header = e.message ? `${e.name}: ${e.message}` : e.name;
      if (!e.stack) {
        s = header || "Unknown error";
        break takemsg;
      }
      const stack = e.stack.trim();
      s = e.message && !stack.includes(header) ? `${header}\n${stack}` : stack;
    }

    strs.push(s);
    e = isObj ? e.cause : undefined;
  }

  return strs.join("\nCaused by: ");
}
