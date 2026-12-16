# Defensive programming with unhappy (JavaScript)

A set of rules for writing code that fails loudly, early, and with enough context to diagnose. It builds on `attempt`, `attemptSync`, `assert`, `str`, `errstr` and `Trace` from `unhappy` (see the [README](../README.md)). For the TypeScript version, see [defensive.md](defensive.md).

The examples use ES modules. With CommonJS, use `const {assert, attempt, attemptSync, str, Trace} = require("unhappy");`.

## Rules

1. **Use `unhappy` for all error handling.** Don't hand-roll `try/catch` with ad-hoc messages.
2. **Validate and parse at boundaries.** Untrusted raw input is checked and turned into a trusted data structure before use. Boundaries include CLI args, env vars, files, tool args, and results of external APIs. Parse once, at the boundary. Code past the boundary takes only trusted values and never re-validates.
3. **Every data structure is a class** with:
   - public fields,
   - a static `new()` returning an empty instance, with every field present and explicitly set to `undefined` when absent,
   - a static `parse(raw)` that fills the fields from raw input, validates them, and throws with trace context on violation.
4. **Wrap every fallible call** in `attempt` (async) or `attemptSync` (sync) with a trace context message. Never swallow errors silently.
5. **Use `assert`** to check assumptions and invariants, with trace context. It throws when violated.
6. **Build trace context** with the `fmsg()` + `trc = Trace.new()` pattern (below). Push values to `trc` as they become known, so any later error reports them. Format values with `str()`, never raw interpolation.
7. **Don't trust shapes.** Without a compiler, nothing stops you from reading a field that isn't there. Treat raw input as untrusted, check `typeof` and `Array.isArray` explicitly, and only read fields from trusted instances.

## The fmsg + Trace pattern

Each function defines a local `fmsg` that prefixes messages with the function name and joins parts with `; `. It accepts strings and `Trace` values (`Trace` has `toString`). A `Trace` accumulates `key=value` pairs.

```js
const fmsg = (...m) => `[getItems] ${m.join("; ")}`;
const trc = Trace.new();
trc.push("url", url);
// later errors include url automatically:
assert(ok, fmsg("No items", trc)); // "[getItems] No items; url=https://..."
```

Because `attempt` prepends its context to the underlying error, errors nest naturally as they propagate: `[main] Get items; url=... : [getItems] Fetch; url=... : HTTP 500`. Print with `errmsg` (one line) or `errstr` (stacks and causes).

## Data structures: `new()` and `parse()`

```js
class Item {
  static new() {
    const o = new Item();
    o.id = undefined;
    o.name = undefined;
    o.quantity = undefined;
    return o;
  }

  // Boundary: raw in, trusted Item out (throws on violation).
  static parse(raw) {
    const fmsg = (...m) => `[Item.parse] ${m.join("; ")}`;
    const trc = Trace.new();
    trc.push("raw", raw);

    assert(typeof raw === "object" && raw !== null, fmsg("Not an object", trc));
    const id = "id" in raw ? raw.id : undefined;
    const name = "name" in raw ? raw.name : undefined;
    const quantity = "quantity" in raw ? raw.quantity : undefined;
    trc.pushEntries({id, name, quantity});

    assert(typeof id === "string" && id.trim() !== "", fmsg("Invalid id", trc));
    assert(typeof name === "string", fmsg("Invalid name", trc));
    assert(
      typeof quantity === "number" && Number.isInteger(quantity),
      fmsg("Invalid quantity", trc),
    );

    const o = Item.new();
    o.id = id;
    o.name = name;
    o.quantity = quantity;
    return o;
  }
}
```

Points to note:

- `parse` checks every field before use. Nothing enforces this for you, so never skip a check.
- Fields are read first, then validated, then assigned.
- `new()` sets every field explicitly to `undefined`, so all instances have the same shape. This also documents the fields, since plain JS has no field declarations in the type.
- The trace is filled as soon as values are known, so every `assert` below reports them.

Optional: add JSDoc (`/** @param {unknown} raw */`) to `parse` so editors flag misuse, even without TypeScript.

## Boundaries: external APIs

A boundary function returns trusted data only. Callers don't re-validate.

```js
async function getItems(url) {
  const fmsg = (...m) => `[getItems] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("url", url);

  const raw = await attempt(fmsg("Fetch", trc), async () => {
    const res = await fetch(url);
    assert(res.ok, fmsg(`HTTP ${str(res.status)}`));
    return res.json();
  });
  trc.push("raw.length", raw?.length); // Push length before checking, so we can see it even if the next assert fails.
  assert(Array.isArray(raw) && raw.length > 0, fmsg("No items", trc));

  return raw.map((x, i) =>
    attemptSync(fmsg(`Parse items[${i}]`, trc), () => Item.parse(x)),
  );
}
```

## Entry points

The entry point validates its own inputs (CLI args, env), wraps each step in `attempt`, and passes only trusted values onward.

```js
async function main() {
  const fmsg = (...m) => `[main] ${m.join("; ")}`;
  const url = process.argv[2];
  const trc = Trace.new();
  trc.push("url", url);

  assert(
    typeof url === "string" && url.trim() !== "",
    fmsg("Invalid url", trc),
  );

  const items = await attempt(fmsg("Get items", trc), () => getItems(url));
  trc.push("items.length", items.length);

  for (const item of items) {
    const done = await attempt(
      fmsg("Process item", `id=${str(item.id)}`, trc),
      () => processItem(item), // takes and returns a trusted Item
    );
    console.log(
      fmsg("Processed", `id=${str(done.id)}`, `quantity=${str(done.quantity)}`),
    );
  }
}
```

At the top level, catch once and print with `errstr` (logs) or `errmsg` (user-facing).

## Checklist

- [ ] External data is treated as untrusted until parsed by a class's `parse`.
- [ ] Each class has `new()` (all fields set) and `parse(raw)`.
- [ ] Every fallible call is inside `attempt` / `attemptSync` with an `fmsg(..., trc)` context.
- [ ] Invariants use `assert` with trace context.
- [ ] Values in messages go through `str()` or `Trace`.
- [ ] Every raw field is type-checked before use, and there are no silent `catch` blocks.
