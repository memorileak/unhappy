# unhappy

Small error-handling helpers for TypeScript. Errors carry a structured trace (function, step and diagnostic values), `catch` never sees a non-`Error`, and failures print as readable one-liners.

```sh
npm install unhappy
```

```ts
import {
  assert,
  attempt,
  attemptSync,
  tryCatch,
  tryCatchSync,
  unwrap,
  ensureError,
  errWithTrace,
  errmsg,
  tracer,
} from "unhappy";
import type {
  TryCatchResult
  TraceEntry,
  FnTraceAt,
  FnTakeNote,
  Tracer,
  ErrmsgConfig,
} from "unhappy";
```

The only runtime dependency is [`object-inspect`](https://www.npmjs.com/package/object-inspect), used to format `diag` values.

## Recommended pattern

`unhappy` works best as part of a defensive programming style:

- Treat all external input as `unknown` and parse it once, at the boundary, into a trusted type.
- Start each function with `tracer(func, diag)`, which gives you `at` (build a trace entry) and `note` (add to the diagnostics).
- Wrap every fallible call in `attempt` / `attemptSync` with a trace entry.
- Record values into `diag` as they become known, so every error says where it happened and with which values.
- Check invariants with `assert`.

```ts
import {readFile} from "node:fs/promises";
import {assert, attempt, errmsg, tracer} from "unhappy";

async function loadConfig(path: string): Promise<string> {
  const {at, note} = tracer("loadConfig", {path});

  const text = await attempt(at("Read file"), () => readFile(path, "utf8"));
  note({length: text.length});
  assert(at("Validate config"), text.trim() !== "", "Empty config");
  return text;
}

try {
  await loadConfig("/etc/app.json");
} catch (err) {
  console.error(errmsg(err));
  // Error: ENOENT: no such file or directory, open '/etc/app.json'
  // Traces:
  //     [loadConfig] <Read file> diag={ path: "/etc/app.json" }
}
```

`at` captures the diagnostics as they are when it is called, so call `note` before the `at` that should include those values. `tracer` is optional: a `TraceEntry` is just `{func, step, diag}`, and you can write one by hand.

The full pattern, with rules, parsing classes and a checklist, is in **[docs/defensive.md](docs/defensive.md)**. Read it first if you are starting a new project.

For code structure (early exits, shallow nesting, small functions), see **[docs/linearity.md](docs/linearity.md)**.

## API

### Types

```ts
type TryCatchResult<T> = {error: null; data: T} | {error: Error; data: null};
type TraceEntry = {func: string; step: string; diag: Record<string, unknown>};
type FnTraceAt = (step: string) => TraceEntry;
type FnTakeNote = (slice: Record<string, unknown>) => void;
type Tracer = {at: FnTraceAt; note: FnTakeNote};
type ErrmsgConfig = {
  oneline?: boolean;
  objectInspectOverride?: ObjectInspectOptions;
};
```

### Running code

| Function                | Description                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `tryCatch(f)`           | Runs `f` (sync or async). Resolves to `{error: null, data}` or `{error, data: null}`. Never throws. |
| `tryCatchSync(f)`       | Same, for synchronous `f`.                                                                          |
| `attempt(trace, f)`     | Runs `f` and returns its value. On failure, appends `trace` to the original error and rethrows it.  |
| `attemptSync(trace, f)` | Synchronous `attempt`.                                                                              |

```ts
const {error, data} = await tryCatch(() => fetchUser(id));
if (error) {
  throw errWithTrace(at("Fetch user"), error);
}
```

Non-`Error` throws (strings, objects, `undefined`) are wrapped by `ensureError` as `Error("Non-Error value thrown")` with the raw value in `cause`, so `error` is always an `Error`.

### Traces

Every function that takes a trace (`attempt`, `attemptSync`, `assert`, `unwrap`, `errWithTrace`) takes it as the first argument.

- `tracer(func, diag?)` returns `{at, note}`. `at(step)` builds a `TraceEntry` `{func, step, diag}` from the current diagnostics. `note(slice)` merges `slice` into the diagnostics for entries built afterwards. Earlier entries are unaffected, and diagnostics are never mutated in place, so `at` doesn't copy. Nested objects are shared, not cloned.
- `errWithTrace(entry, error)` appends `entry` to `error.traces` (creating the array if needed) and returns the same error object. Non-`Error` values are wrapped first. Use it to throw: `throw errWithTrace(at("Check cart"), new Error("Cart is locked"))`.
- `unwrap(trace, result)` returns `data`, or throws the result's error with `trace` appended. If `result` isn't a `{error, data}` object, it throws `Invalid result object`.

Because `errWithTrace` mutates the error, don't call it again on an error that `attempt` or `unwrap` already traced in the same function; that records a duplicate entry.

### Assertions

`assert(trace, condition, message?)` throws `Error(message)` (default `"Assertion failed"`) with `trace` attached when the condition is falsy. It narrows types (`asserts condition`).

```ts
assert(at("Validate id"), typeof id === "string", "Invalid id");
id.trim(); // narrowed to string
```

### Formatting

`errmsg(err, config?)` accepts optional `{oneline?: boolean; objectInspectOverride?: object}`. By default the output is `Name: message`, then `Traces:` and one indented trace per line. With `oneline: true`, everything is on a single line. `objectInspectOverride` overrides the `object-inspect` options (e.g. `{maxStringLength: 1000}`). The one-line form is `Name: message; Traces: ...` when the error has traces. Traces are listed outermost first, joined by `->`, as `[func] <step> diag=...`. Diagnostic values are formatted with `object-inspect` (long strings and collections are truncated). Non-`Error` values give `Non-Error value thrown: <inspected value>`.

```ts
errmsg(new Error("boom"));
// "Error: boom"

const err = errWithTrace(
  {
    func: "run",
    step: "Start",
    diag: {id: 1},
  },
  new Error("boom"),
);
errmsg(err);
// 'Error: boom
// Traces:
//     [run] <Start> diag={ id: 1 }'
errmsg(err, {oneline: true});
// 'Error: boom; Traces: [run] <Start> diag={ id: 1 }'
```

## Migrating from 1.0.x

The API changed from string contexts to trace entries.

| Before                      | Now                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `attempt("context", f)`     | `attempt(at("step"), f)`; the original error is rethrown with `traces` instead of being wrapped in a new `Error` |
| `unwrap(rs, "context")`     | `unwrap(at("step"), rs)`                                                                                         |
| `assert(cond, msg)`         | `assert(at("step"), cond, msg)`                                                                                  |
| `Trace`, `str`              | Removed. Use `diag` objects.                                                                                     |
| `unwrapOr`                  | Removed. Use `tryCatch` and check `error`.                                                                       |
| `aggregate`, `errstr`       | Removed.                                                                                                         |
| Error chains joined by `<-` | `errmsg` prints traces joined by `->`                                                                            |

## Development

```sh
npm run build      # compile index.ts to dist/ (JS + .d.ts)
npm run typecheck
npm test           # build, then run node:test suite
```
