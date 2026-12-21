# Linear, readable code (TypeScript)

Rules for code that reads top to bottom with minimal branching and nesting, using `unhappy`. Pairs with [defensive.md](./defensive.md). For plain JavaScript, see [linearity-js.md](./linearity-js.md) (it mirrors this file; keep them in sync).

## Rules

1. **Guard clauses first.** Check invalid input or state at the top (`assert`, or an early `return`/`continue`/`throw`), then write the happy path unindented. Never wrap the main logic in `if (ok) { ... }`.
2. **Max 2 nesting levels** of `if`/`else`/`for`/`while`/`switch`. Deeper? Extract a function or invert with a guard.
3. **No `else` after `return`/`throw`/`continue`.** Prefer early exits over `else` chains.
4. **`async`/`await` only.** No `.then()` chains, no callback-style APIs (wrap them in a Promise once, at the edge).
5. **No inline anonymous callbacks** beyond trivial one-expression lambdas (`x => x.id`). Anything with statements gets a named function.
6. **No raw `try/catch`.** Use `attempt`/`attemptSync` to add context and propagate. Use `tryCatch`/`tryCatchSync` and check `error` when you must handle failure locally. Use `unwrapOr` to recover with a fallback.
7. **One function, one job**, at one level of abstraction. A function that mixes orchestration and detail, or needs "and" to describe it, gets split.
8. **Name the intent.** Extract complex conditions into named booleans or functions (`const isExpired = ...`). Avoid more than 3 parameters; pass a typed object instead.
9. **Step-down order.** Entry/orchestration functions at the top of the file. Helpers go below, in the order they are first called.
10. **Prefer data flow over mutation.** Use `map`/`filter` with named functions, or a flat loop, over loops that mutate several outer variables.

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
import {errmsg, str, tryCatch} from "unhappy";

async function processOrder(order: Order | undefined): Promise<void> {
  if (!order) return;

  for (const item of order.items.filter(isInStock)) {
    await shipOrLog(item);
  }
}

function isInStock(item: Item): boolean {
  return item.stock > 0;
}

async function shipOrLog(item: Item): Promise<void> {
  const {error} = await tryCatch(() => ship(item));
  if (error) {
    console.log(`[shipOrLog] Ship item; id=${str(item.id)}: ${errmsg(error)}`);
  }
}
```

Refactoring for linearity must not change behavior. If you want a failed shipment to abort the loop instead, that is a behavior change: use `await attempt(fmsg("Ship item", ...), () => ship(item))` and say so explicitly.

## Checklist

- [ ] Invalid cases exit early; the happy path is unindented.
- [ ] Nesting depth is at most 2; no `else` after an early exit.
- [ ] No `.then()` or callback APIs; `async`/`await` only.
- [ ] No inline callbacks with statements; they are named functions.
- [ ] No raw `try/catch`; uses `attempt`, `tryCatch`, or `unwrapOr`.
- [ ] Each function does one thing at one abstraction level.
- [ ] Complex conditions are named; functions take at most 3 params.
- [ ] Callers sit above the helpers they call.
