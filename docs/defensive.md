# Defensive programming with unhappy

Fail loudly and early, with enough context to diagnose. Use the utilities from `unhappy`.

## Rules

1. **Use `unhappy` utilities for all error handling.** Never use raw `try/catch`.
2. **Wrap every fallible call** in `attempt`/`attemptSync` or `tryCatch`/`tryCatchSync`. Never swallow an error silently: either propagate it with a trace, or handle it explicitly (e.g. log it and continue).
3. **Trace on the way out.** Always throw `errWithTrace(trace, originalError)`. Never throw an error without a trace.
4. **Build the `diag` object as you go.** Record values into it (with `note`) as they become known.
5. **`assert` assumptions and invariants** with a trace entry. It throws and narrows types. Keep the condition simple: see the `assert` condition rule in "Linear, readable code". 
6. **Parse at boundaries once.** Data at a boundary is `unknown` until parsed into a trusted type. Trusted data after parsing can be passed around without re-validation. Boundary examples: CLI args, env vars, files, user inputs, raw database records, external API results, etc.
7. **No `any`.** Use `unknown` plus parsing.

## Parsing untrusted data at boundaries

1. **Prefer using Zod or similar packages** if available for parsing untrusted data.
2. **When no parsing package is available, every data structure is a class** with public fields, a static `new()` (default instance with every field initialized to its type's empty/zero value, e.g., `""`, `0`, `false`, `[]`, `{}`), and a static `parse(raw)` (fills fields, validates, throws with trace entry).

```ts
class Item {
  id: string;
  quantity: number;

  constructor() {
    this.id = "";
    this.quantity = 0;
  }

  static new(): Item {
    return new Item();
  }

  static parse(raw: unknown): Item {
    const {at} = tracer("Item.parse", {raw});
    // Validate raw, throw with trace if invalid, fill fields, return Item instance
    throw errWithTrace(at("Parse item"), new Error("Not implemented"));
  }
}
```

3. **Never return untrusted data.** If a function receives untrusted data, it must parse it into a trusted type before returning.

## Traceable coding pattern

1. **Start a function with `tracer`**: `tracer(func, diag)` takes the function name and the initial diagnostics (usually the function parameters). It returns `at`, which produces a `TraceEntry` from a step name, and `note`, which adds values to the diagnostics. `at` captures the diagnostics as they are when it is called, so values passed to `note` afterwards are not included in earlier entries.

```ts
import {
  attempt,
  attemptSync,
  assert,
  errWithTrace,
  tracer,
  tryCatch,
} from "unhappy";

function myFunction(param1: string, param2: number): void {
  const {at, note} = tracer("myFunction", {param1, param2});
  // Function body here
}
```

2. **Wrap every fallible call** in `attempt`/`attemptSync` or `tryCatch`/`tryCatchSync`. When throwing, always include a trace entry.

```ts
// attempt/attemptSync are shortcuts: they throw on error with a trace entry.
// Keep the callback a one-expression call to a named function.
const data = await attempt(at("Fallible action"), () => fallibleCall());

// tryCatch/tryCatchSync if you want to handle the TryCatchResult yourself
const rs = await tryCatch(() => fallibleCall());
if (rs.error) {
  throw errWithTrace(at("Fallible action"), rs.error);
}

// Raise a new error (not caused by another call)
throw errWithTrace(at("Check cart state"), new Error("Cart is locked"));
```

`errWithTrace` mutates the error and appends to `error.traces`. Do not call it on an error that `attempt`/`attemptSync`/`unwrap` already traced in the same function; that adds a duplicate entry. `errmsg(error)` prints the traces outermost first.

3. **Build `diag` as you go**: record values with `note` as they become known. For arrays, record the length. For objects, record the id or other identifying fields.

```ts
note({url});
const items = await attempt(at("Get items from URL"), () => getItems(url));
note({items: items.length});
```

4. **`assert` assumptions and invariants** with a trace entry. It throws and narrows types.

```ts
const rawItems: unknown = await attempt(
  at("Fetch raw items from URL"),
  () => fetchJson(url), // fetchJson: your helper returning parsed JSON as `unknown`
);
assert(
  at("Validate rawItems"),
  isNonEmptyArray(rawItems),
  "Expected non-empty array of rawItems",
);
note({rawItems: rawItems.length});
return rawItems.map((raw, i) =>
  attemptSync(at(`Parse rawItems[${i}]`), () => Item.parse(raw)),
);

// A compound condition (&&, ||) is split into a function named by intent.
function isNonEmptyArray(v: unknown): v is unknown[] {
  return Array.isArray(v) && v.length > 0;
}
```

Note: `tracer` never mutates a diagnostics object after creating it, so `at` is cheap and entries can share it. The copy happens in `note`. Nested objects are not copied, so do not mutate them after recording them.

Simple helpers and tests do not need `tracer`. Use it where a failure needs diagnosing.

## Checklist

- [ ] External data is `unknown` until parsed (by Zod or similar, or by a class's `parse`).
- [ ] Without a parsing package, each class has `new()` (all fields set to empty/zero) and `parse(raw: unknown)`.
- [ ] Every fallible call is in `attempt`/`attemptSync` or `tryCatch`/`tryCatchSync`.
- [ ] Every throw uses `errWithTrace(trace, originalError)`.
- [ ] Invariants use `assert` with trace context.
- [ ] No `any`, no silently swallowed errors.
