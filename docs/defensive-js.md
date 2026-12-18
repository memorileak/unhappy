# Defensive programming with unhappy (JavaScript)

Fail loudly, early, with enough context to diagnose. Uses `attempt`, `attemptSync`, `assert`, `str`, `errmsg`, `errstr`, `Trace` from `unhappy`. For TypeScript, see [defensive.md](./defensive.md).

## Rules

1. **Use `unhappy` for all error handling.** No ad-hoc `try/catch` or messages.
2. **Parse at boundaries, once.** Boundaries: CLI args, env vars, files, tool args, external API results. Raw input is untrusted until parsed into a trusted instance. Code past the boundary takes trusted values and never re-validates.
3. **Every data structure is a class** with public fields, a static `new()` (empty instance, every field present and explicitly `undefined`), and a static `parse(raw)` (fills fields, validates, throws with trace context).
4. **Wrap every fallible call** in `attempt` (async) or `attemptSync` (sync) with a trace context message. Never swallow errors.
5. **`assert` assumptions and invariants** with trace context. It throws.
6. **Build context** with a local `fmsg` + `trc = Trace.new()` (below). Push values as they become known. Format values with `str()`, never raw interpolation.
7. **Never trust shapes.** No compiler guards field access: check `typeof`/`Array.isArray` explicitly, and read fields only from trusted instances.

## fmsg + Trace

`fmsg` prefixes the function name and joins parts with `; `. `Trace` accumulates `key=value` pairs and stringifies. `attempt` prepends its context to the underlying error, so errors nest as they propagate: `[main] Get items; url=... : [getItems] Fetch; url=... : HTTP 500`. At the top level catch once; print with `errmsg` (one line, user-facing) or `errstr` (stacks and causes, logs).

## Example

```js
import {assert, attempt, attemptSync, str, Trace} from "unhappy";

class Item {
  id;
  quantity;

  static new() {
    const o = new Item();
    o.id = undefined;
    o.quantity = undefined;
    return o;
  }

  static parse(raw) {
    const fmsg = (...m) => `[Item.parse] ${m.join("; ")}`;
    const trc = Trace.new();
    trc.push("raw", raw);

    assert(typeof raw === "object" && raw !== null, fmsg("Not an object", trc));
    const id = "id" in raw ? raw.id : undefined;
    const quantity = "quantity" in raw ? raw.quantity : undefined;
    trc.pushEntries({id, quantity});

    assert(typeof id === "string" && id.trim() !== "", fmsg("Invalid id", trc));
    assert(Number.isInteger(quantity), fmsg("Invalid quantity", trc));

    const o = Item.new();
    o.id = id;
    o.quantity = quantity;
    return o;
  }
}

async function getItems(url) {
  const fmsg = (...m) => `[getItems] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("url", url);

  const raw = await attempt(fmsg("Fetch", trc), async () => {
    const res = await fetch(url);
    assert(res.ok, fmsg(`HTTP ${str(res.status)}`));
    return res.json();
  });
  assert(Array.isArray(raw) && raw.length > 0, fmsg("No items", trc));

  return raw.map((x, i) =>
    attemptSync(fmsg(`Parse items[${i}]`, trc), () => Item.parse(x)),
  );
}
```

Entry points validate their own inputs (args, env) with `assert`, wrap each step in `attempt`, and pass only trusted values onward.

## Checklist

- [ ] External data is untrusted until parsed by a class's `parse`.
- [ ] Each class has `new()` (all fields set) and `parse(raw)`.
- [ ] Every fallible call is in `attempt`/`attemptSync` with `fmsg(..., trc)` context.
- [ ] Invariants use `assert` with trace context.
- [ ] Values in messages go through `str()` or `Trace`.
- [ ] Every raw field is type-checked before use; no silent `catch`.
