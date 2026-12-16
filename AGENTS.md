<!-- DEFENSIVE_PROGRAMMING_START -->

# Apply Defensive Programming when writing Plugins

1. Use the `unhappy` package utilities for all error handling: `attempt`, `attemptSync`, `assert`, `str`, `errstr`, `Trace`.
2. Validate and parse at boundaries. Untrusted raw input (CLI args, env vars, files, tool args, results of external APIs) is typed `unknown` and turned into a trusted data structure before use. Parse once, at the boundary. Code past the boundary takes only trusted types and never re-validates.
3. Every data structure is a class with:
   - public fields,
   - a static `new()` that returns an empty instance, with every field present and explicitly set to `undefined` when absent,
   - a static `parse(raw: unknown)` that fills the fields from raw input, validates them, and throws with trace context on violation.
4. Wrap every fallible call in `attempt` (async) or `attemptSync` (sync), with a trace context message. Never swallow errors silently.
5. Use `assert` to check assumptions and invariants, with trace context. It throws when violated and narrows types.
6. Build trace context with the `fmsg()` + `trc = Trace.new()` + `trc` pattern. `fmsg()` accepts strings and `Trace` values. Push values to `trc` as they become known, so any later error reports them. Format values with `str()`, never raw interpolation.
7. Avoid `any`. Use `unknown` plus parsing instead of type assertions (`as`).

Sample:

```ts
import {assert, attempt, attemptSync, str, Trace} from "unhappy";

// Trusted data structure Item
class Item {
  id: string | undefined;
  name: string | undefined;
  quantity: number | undefined;

  static new(): Item {
    const o = new Item();
    o.id = undefined;
    o.name = undefined;
    o.quantity = undefined;
    return o;
  }

  // Boundary: unknown in, trusted Item out (throws on violation).
  static parse(raw: unknown): Item {
    const fmsg = (...m: (string | Trace)[]) => `[Item.parse] ${m.join("; ")}`;
    const trc = Trace.new();
    trc.push("raw", raw);

    assert(typeof raw === "object" && raw !== null, fmsg("Not an object", trc));
    const id: unknown = "id" in raw ? raw.id : undefined;
    const name: unknown = "name" in raw ? raw.name : undefined;
    const quantity: unknown = "quantity" in raw ? raw.quantity : undefined;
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

// Boundary: external API. Returns trusted data only, so callers don't re-validate.
async function getItems(url: string): Promise<Item[]> {
  const fmsg = (...m: (string | Trace)[]) => `[getItems] ${m.join("; ")}`;
  const trc = Trace.new();
  trc.push("url", url);

  const raw = await attempt<unknown>(fmsg("Fetch", trc), async () => {
    const res = await fetch(url);
    assert(res.ok, fmsg(`HTTP ${str(res.status)}`));
    return res.json();
  });
  assert(Array.isArray(raw) && raw.length > 0, fmsg("No items", trc));
  trc.push("raw.length", raw.length);

  return raw.map((x: unknown, i: number) =>
    attemptSync(fmsg(`Parse items[${i}]`, trc), () => Item.parse(x)),
  );
}

// Placeholder: real processing takes and returns trusted Items.
async function processItem(item: Item): Promise<Item> {
  return item;
}

async function main(): Promise<void> {
  const fmsg = (...m: (string | Trace)[]) => `[main] ${m.join("; ")}`;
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
      () => processItem(item), // returns a trusted Item
    );
    console.log(
      fmsg("Processed", `id=${str(done.id)}`, `quantity=${str(done.quantity)}`),
    );
  }
}
```

<!-- DEFENSIVE_PROGRAMMING_END -->

<!-- AGENT_SKILLS_START -->

# Agent Skills (OpenCode)

This project uses skills installed under `.opencode/skills/` (or a compatible path).

## Core Rules

- If a task matches a skill, invoke it with the `skill` tool before acting.
- Skills are located in `.opencode/skills/<skill-name>/SKILL.md`.
- Follow the skill workflow strictly; do not partially apply it.
- Never skip required steps such as spec, plan, or test when a skill demands them.

## Intent → Skill Mapping

Map the user's intent to the matching skill automatically:

- Feature / new functionality → `spec-driven-development`, then `incremental-implementation` and `test-driven-development`
- Planning / breakdown → `planning-and-task-breakdown`
- Bug / failure / unexpected behavior → `debugging-and-error-recovery`
- Code review → `code-review-and-quality`
- Refactoring / simplification → `code-simplification`
- API or interface design → `api-and-interface-design`
- UI work → `frontend-ui-engineering`

## Execution Model

For every request:

1. Determine if any skill applies (even a small chance).
2. Load the skill with `skill({ name: "<skill-name>" })`.
3. Follow the skill workflow exactly.
4. Only proceed to implementation once required steps are complete.

<!-- AGENT_SKILLS_END -->
