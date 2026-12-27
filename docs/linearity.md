# Linear, readable code

Rules for code that reads top to bottom with minimal branching and nesting, using `unhappy`.

## Rules

1. **Guard clauses first.** Check invalid input or state at the top (`assert`, or an early `return`/`continue`/`throw`), then write the happy path unindented. Never wrap the main logic in `if (ok) { ... }`.
2. **Max 2 nesting levels** of `if`/`else`/`for`/`while`/`switch`. Deeper? Extract a function or invert with a guard.
3. **No `else` after `return`/`throw`/`continue`.** Prefer early exits over `else` chains.
4. **`async`/`await` only.** No `.then()` chains, no callback-style APIs (wrap them in a Promise once, at the edge).
5. **No inline anonymous callbacks** beyond trivial one-expression lambdas (`x => x.id`). Anything with statements gets a named function. This includes callbacks passed to `attempt`/`tryCatch`: use `() => namedFn(args)`.
6. **No raw `try/catch`.** Use `attempt`/`attemptSync` to add trace and propagate. Use `tryCatch`/`tryCatchSync` and check `error` when you must handle failure locally.
7. **One function, one job**, at one level of abstraction. A function that mixes orchestration and detail, or needs "and" to describe it, gets split.
8. **Name the intent.** Extract complex conditions into named booleans or functions (`const isExpired = ...`). Avoid more than 3 parameters; pass a typed object instead.
   - **`assert(...)` conditions:** a trivial atomic condition may be inline (`x !== null`, `n > 0`, `isFoo(x)`). A compound condition (`&&`, `||`) is split into a function (a type guard when it narrows) or a named boolean, named by intent, and `assert` receives that name.
9. **Step-down order.** Entry/orchestration functions at the top of the file. Helpers go below, in the order they are first called.
10. **Prefer `function x() {...}` over `const x = () => { ... }`**. This supports the step-down order above, because function declarations are hoisted.
11. **Prefer data flow over mutation.** Use `map`/`filter` with named functions, or a flat loop, over loops that mutate several outer variables.

## Example

Before:

```ts
async function processOrder(order: Order | undefined) {
  if (order) {
    if (order.items.length > 0) {
      for (const item of order.items) {
        if (item.stock > 0) {
          try {
            await ship(item);
          } catch (e) {
            console.log(e);
          }
        }
      }
    }
  }
}
```

After (same behavior: tolerates a missing order, ignores an empty order, logs a failed shipment and continues):

```ts
async function processOrder(order: Order | undefined): Promise<void> {
  if (!order) {
    return;
  }

  for (const item of order.items.filter(isInStock)) {
    await shipOrLog(item);
  }
}

function isInStock(item: Item): boolean {
  return item.stock > 0;
}

async function shipOrLog(item: Item): Promise<void> {
  const {at} = tracer("shipOrLog", {item: item.id});
  const {error} = await tryCatch(() => ship(item));
  if (error) {
    // Handled explicitly: log and continue with the next item.
    console.error(errmsg(errWithTrace(at("Ship item"), error)));
  }
}
```

## Checklist

- [ ] Invalid cases exit early; the happy path is unindented.
- [ ] Nesting depth is at most 2; no `else` after an early exit.
- [ ] No `.then()` or callback APIs; `async`/`await` only.
- [ ] No inline callbacks with statements; they are named functions.
- [ ] No raw `try/catch`; use `attempt`/`attemptSync` or `tryCatch`/`tryCatchSync`.
- [ ] Each function does one thing at one abstraction level.
- [ ] Complex conditions are named; functions take at most 3 params.
- [ ] No `assert(...)` has a compound (`&&`, `||`) condition inline; it is split into a function named by intent.
- [ ] Callers sit above the helpers they call.
- [ ] No top-level `const x = () => { ... }`; use `function x() { ... }`.
- [ ] Data flows through `map`/`filter` or a flat loop rather than mutating several outer variables.
