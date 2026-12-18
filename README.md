# unhappy

Small, dependency-free error-handling helpers for TypeScript. Errors carry context, `catch` never sees a non-`Error`, and failures print as readable one-liners or full logs.

```sh
npm install unhappy
```

```ts
import {
  assert, attempt, attemptSync, tryCatch, tryCatchSync,
  unwrap, unwrapOr, ensureError, aggregate, errmsg, errstr, str, Trace,
} from "unhappy";
```

## Recommended pattern

`unhappy` works best as part of a defensive programming style:

- Treat all external input as `unknown` and parse it once, at the boundary, into a trusted class (`Item.new()` / `Item.parse(raw)`).
- Wrap every fallible call in `attempt` / `attemptSync` with a context message.
- Check invariants with `assert`.
- Build context with a local `fmsg()` plus a `Trace`, so every error says where it happened and with which values.

```ts
import {readFile} from "node:fs/promises";
import {assert, attempt, errmsg, str, Trace} from "unhappy";

async function loadConfig(path: string): Promise<string> {
  const fmsg = (...m: (string | Trace)[]) => `[loadConfig] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("path", path);

  const text = await attempt(fmsg("Read file", trc), () => readFile(path, "utf8"));
  trc.push("length", text.length);
  assert(text.trim() !== "", fmsg("Empty config", trc));
  return text;
}

try {
  await loadConfig("/etc/app.json");
} catch (err) {
  console.error(errmsg(err));
  // Error: [loadConfig] Read file; path=/etc/app.json: ENOENT ... <- Error: ENOENT ...
}
```

The full pattern, with rules, parsing classes and a checklist, is in **[docs/defensive.md](docs/defensive.md)**. Read it first if you are starting a new project.

For code structure (early exits, shallow nesting, small functions), see **[docs/linearity.md](docs/linearity.md)**. For plain JavaScript projects (no TypeScript), use **[docs/linearity-js.md](docs/linearity-js.md)**.

## API

### Running code

| Function | Description |
| --- | --- |
| `tryCatch(f)` | Runs `f` (sync or async). Resolves to `{error: null, data}` or `{error, data: null}`. Never throws. |
| `tryCatchSync(f)` | Same, for synchronous `f`. |
| `attempt(context, f)` | Runs `f` and returns its value. On failure throws `Error("<context>: <detail>")` with the original error as `cause`. |
| `attemptSync(context, f)` | Synchronous `attempt`. |

```ts
const {error, data} = await tryCatch(() => fetchUser(id));
if (error) return handle(error);
```

Non-`Error` throws (strings, objects, `undefined`) are wrapped by `ensureError` as `Error("Non-error thrown: ...")` with the raw value in `cause`, so `error` is always an `Error`.

### Unwrapping results

- `unwrap(result, context?)` returns `data`, or throws `Error("<context>: <detail>")` with `cause`. Throws `Invalid result object` if `result` isn't a `{error, data}` object.
- `unwrapOr(result, fallback, onError?)` returns `data`, or `fallback` (a value, or a function `(err) => value`). `onError` is called first, for logging.

```ts
const port = unwrapOr(tryCatchSync(() => parsePort(raw)), 3000, (e) => console.warn(errmsg(e)));
```

### Assertions

`assert(condition, message?)` throws `Error(message)` (default `"Assertion failed"`) when the condition is falsy. It narrows types (`asserts condition`) and omits itself from the stack trace.

```ts
assert(typeof id === "string", "Invalid id");
id.trim(); // narrowed to string
```

### Formatting

- `str(value)` stringifies anything safely: strings as-is, `10n` for bigints, `Name: message` for errors, JSON for objects. It never throws; circular values give `Unstringifiable: ...`.
- `errmsg(err)` is a single-line, stack-free chain of the error and its causes, joined by ` <- `. Use it for user or tool output.
- `errstr(err)` is the multi-line version with stacks, `Caused by:` sections and numbered aggregated errors. Use it for logs.

Both handle circular causes and non-error values.

```ts
errmsg(new Error("top", {cause: new TypeError("mid")}));
// "Error: top <- TypeError: mid"
```

### Aggregate errors

`aggregate(errors, message?)` combines errors into an `AggregateError` (non-errors are wrapped). A single error with no message is returned as-is. The default message is `"N errors occurred"`.

```ts
const results = await Promise.allSettled(jobs);
const failures = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
if (failures.length) throw aggregate(failures, "Some jobs failed");
```

`errmsg` lists members in brackets (`AggregateError: msg [Error: a; TypeError: b]`). `errstr` prints each with `[i/n]`.

### Trace

`Trace` collects `key=value` pairs to attach to error messages.

```ts
const trc = Trace.new();
trc.push("url", url);
trc.pushEntries({retries: 3, user});
`${trc}`; // "url=..., retries=3, user=..."
```

Values are formatted with `str`. Empty names are ignored.

## Development

```sh
npm run build      # compile index.ts to dist/ (JS + .d.ts)
npm run typecheck
npm test           # build, then run node:test suite
```
