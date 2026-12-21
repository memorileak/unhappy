# Defensive programming with unhappy (TypeScript)

Fail loudly, early, with enough context to diagnose. Uses `attempt`, `attemptSync`, `assert`, `str`, `errmsg`, `errstr`, `Trace` from `unhappy`. For plain JavaScript, see [defensive-js.md](./defensive-js.md) (it mirrors this file; keep them in sync). For code structure, see [linearity.md](./linearity.md).

## Rules

1. **Use `unhappy` for all error handling.** No ad-hoc `try/catch` or messages.
2. **Parse at boundaries, once.** Boundaries: CLI args, env vars, files, tool args, external API results. Raw input is `unknown` until parsed into a trusted type. Code past the boundary takes trusted types and never re-validates.
3. **Every data structure is a class** with public fields, a static `new()` (default instance with every field initialized to its type's empty/zero value, e.g., `""`, `0`, `false`, `[]`, `{}`), and a static `parse(raw: unknown)` (fills fields, validates, throws with trace context).
4. **Wrap every fallible call** in `attempt` (async) or `attemptSync` (sync) with a trace context message. Never swallow errors.
5. **`assert` assumptions and invariants** with trace context. It throws and narrows types.
6. **Build context** with a local `fmsg` + `trc = Trace.new()` (below). Push values as they become known. Format values with `str()`, never raw interpolation.
7. **No `any`, no `as`.** Use `unknown` plus parsing.

## fmsg + Trace

`fmsg` prefixes the function name and joins parts with `; `. Keep the prefix equal to the function name (update it on rename). `Trace` accumulates `key=value` pairs and stringifies. `attempt` prepends its context to the underlying error, so errors nest as they propagate: `[main] Get items; url=... : [getItems] Fetch; url=... : HTTP 500`. At the top level catch once; print with `errmsg` (one line, user-facing) or `errstr` (stacks and causes, logs).

## Example

```ts
import {
  assert,
  attempt,
  attemptSync,
  errmsg,
  str,
  tryCatch,
  Trace,
} from "unhappy";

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
    const fmsg = (...m: (string | Trace)[]) => `[Item.parse] ${m.join("; ")}`;
    const trc = Trace.new();

    assert(typeof raw === "object" && raw !== null, fmsg("Not an object", trc));
    const id: unknown = "id" in raw ? raw.id : undefined;
    const quantity: unknown = "quantity" in raw ? raw.quantity : undefined;
    trc.pushEntries({id, quantity});

    assert(typeof id === "string" && id.trim() !== "", fmsg("Invalid id", trc));
    assert(
      typeof quantity === "number" && Number.isInteger(quantity),
      fmsg("Invalid quantity", trc),
    );

    const o = Item.new();
    o.id = id;
    o.quantity = quantity;
    return o;
  }
}

async function main(url: string): Promise<void> {
  const fmsg = (...m: (string | Trace)[]) => `[main] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("url", url);

  assert(
    typeof url === "string" && url.trim() !== "",
    fmsg("Invalid url", trc),
  );

  const items = await attempt(fmsg("Get items", trc), () => getItems(url));
  console.log(`${items.length} items`);
}

async function getItems(url: string): Promise<Item[]> {
  const fmsg = (...m: (string | Trace)[]) => `[getItems] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("url", url);

  const raw = await attempt(fmsg("Fetch", trc), () => fetchJson(url));
  assert(Array.isArray(raw) && raw.length > 0, fmsg("No items", trc));
  trc.push("raw.length", raw.length);

  const rows: unknown[] = raw;
  const items: Item[] = [];
  for (const [i, row] of rows.entries()) {
    items.push(
      attemptSync(fmsg(`Parse items[${i}]`, trc), () => Item.parse(row)),
    );
  }
  return items;
}

async function fetchJson(url: string): Promise<unknown> {
  const fmsg = (...m: (string | Trace)[]) => `[fetchJson] ${m.join("; ")}`;
  const res = await fetch(url);
  assert(res.ok, fmsg(`HTTP ${str(res.status)}`));
  return res.json();
}

async function run(): Promise<void> {
  const rs = await tryCatch(() => main(process.argv[2] ?? ""));
  if (rs.error) {
    console.error(errmsg(rs.error));
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  await run();
}
```

Entry points validate their own inputs (args, env) with `assert`, wrap each step in `attempt`, and pass only trusted values onward.

## Checklist

- [ ] External data is `unknown` until parsed by a class's `parse`.
- [ ] Each class has `new()` (all fields set to empty/zero) and `parse(raw: unknown)`.
- [ ] Every fallible call is in `attempt`/`attemptSync` with `fmsg(..., trc)` context.
- [ ] Invariants use `assert` with trace context.
- [ ] Values in messages go through `str()` or `Trace`.
- [ ] No `any`, no `as`, no silent `catch`.
