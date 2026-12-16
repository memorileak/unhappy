import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {
  Trace,
  aggregate,
  assert as check,
  attempt,
  attemptSync,
  ensureError,
  errmsg,
  errstr,
  str,
  tryCatch,
  tryCatchSync,
  unwrap,
  unwrapOr,
} from "../dist/index.js";

describe("tryCatch / tryCatchSync", () => {
  test("returns data on success", async () => {
    assert.deepEqual(await tryCatch(async () => 1), {error: null, data: 1});
    assert.deepEqual(
      tryCatchSync(() => 2),
      {error: null, data: 2},
    );
  });

  test("returns error on failure", async () => {
    const err = new Error("boom");
    const a = await tryCatch(() => {
      throw err;
    });
    assert.equal(a.error, err);
    assert.equal(a.data, null);
    const b = tryCatchSync(() => {
      throw err;
    });
    assert.equal(b.error, err);
  });

  test("wraps non-error throws", async () => {
    const rs = await tryCatch(() => Promise.reject("oops"));
    assert.ok(rs.error instanceof Error);
    assert.equal(rs.error.message, "Non-error thrown: oops");
    assert.equal(rs.error.cause, "oops");
  });
});

describe("ensureError", () => {
  test("passes Error through", () => {
    const e = new TypeError("x");
    assert.equal(ensureError(e), e);
  });
  test("wraps other values", () => {
    const e = ensureError({a: 1});
    assert.equal(e.message, 'Non-error thrown: {"a":1}');
    assert.deepEqual(e.cause, {a: 1});
  });
});

describe("unwrap / attempt", () => {
  test("returns data", () => {
    assert.equal(unwrap({error: null, data: 5}), 5);
  });
  test("throws with context and cause", () => {
    const cause = new Error("inner");
    assert.throws(
      () => unwrap({error: cause, data: null}, "ctx"),
      (e: Error) => e.message === "ctx: inner" && e.cause === cause,
    );
  });
  test("rejects invalid result objects", () => {
    for (const bad of [null, undefined, 1, {}, {error: null}]) {
      assert.throws(() => unwrap(bad, "ctx"), /ctx: Invalid result object/);
    }
  });
  test("attempt and attemptSync", async () => {
    assert.equal(await attempt("c", async () => 1), 1);
    assert.equal(
      attemptSync("c", () => 2),
      2,
    );
    await assert.rejects(
      attempt("c", () => {
        throw new Error("no");
      }),
      /c: no/,
    );
    assert.throws(
      () =>
        attemptSync("c", () => {
          throw new Error("no");
        }),
      /c: no/,
    );
  });
});

describe("unwrapOr", () => {
  test("returns data when ok", () => {
    assert.equal(unwrapOr({error: null, data: 1}, 9), 1);
  });
  test("returns fallback value or calls fallback fn", () => {
    const rs = {error: new Error("e"), data: null};
    assert.equal(unwrapOr(rs, 9), 9);
    assert.equal(
      unwrapOr(rs, (e: Error) => e.message),
      "e",
    );
  });
  test("calls onError", () => {
    const seen: string[] = [];
    unwrapOr({error: new Error("e"), data: null}, 0, (e) =>
      seen.push(e.message),
    );
    assert.deepEqual(seen, ["e"]);
  });
  test("rejects invalid result", () => {
    assert.throws(() => unwrapOr({}, 1), /Invalid result object/);
  });
});

describe("assert", () => {
  test("passes on truthy", () => {
    assert.doesNotThrow(() => check(1));
  });
  test("throws default and custom message", () => {
    assert.throws(() => check(false), /Assertion failed/);
    assert.throws(() => check(0, "custom"), /custom/);
  });
  test("hides assert frame from stack", () => {
    try {
      check(false);
    } catch (e) {
      assert.ok(!(e as Error).stack!.split("\n")[1].includes("assert"));
    }
  });
});

describe("str", () => {
  test("primitives", () => {
    assert.equal(str("a"), "a");
    assert.equal(str(null), "null");
    assert.equal(str(undefined), "undefined");
    assert.equal(str(1), "1");
    assert.equal(str(true), "true");
    assert.equal(str(10n), "10n");
    assert.equal(str(Symbol("s")), "Symbol(s)");
  });
  test("errors, dates, regexps, objects", () => {
    assert.equal(str(new Error("m")), "Error: m");
    assert.equal(str(/x/g), "/x/g");
    assert.equal(str({a: [1]}), '{"a":[1]}');
    assert.equal(
      str(() => 1),
      String(() => 1),
    );
  });
  test("circular objects do not throw", () => {
    const o: any = {};
    o.self = o;
    assert.match(str(o), /^Unstringifiable/);
  });
});

describe("errmsg", () => {
  test("single error", () => {
    assert.equal(errmsg(new Error("a")), "Error: a");
  });
  test("cause chain", () => {
    const e = new Error("top", {cause: new TypeError("mid", {cause: "raw"})});
    assert.equal(
      errmsg(e),
      "Error: top <- TypeError: mid <- Non-error thrown: raw",
    );
  });
  test("circular cause", () => {
    const a: any = new Error("a");
    a.cause = a;
    assert.equal(errmsg(a), "Error: a <- [Circular error cause]");
  });
  test("non-errors", () => {
    assert.equal(errmsg("x"), "Non-error thrown: x");
    assert.equal(errmsg(null), "Non-error thrown: null");
  });
  test("aggregate errors", () => {
    const e = new AggregateError([new Error("a"), new TypeError("b")], "multi");
    assert.equal(errmsg(e), "AggregateError: multi [Error: a; TypeError: b]");
  });
});

describe("errstr", () => {
  test("includes stack and causes", () => {
    const s = errstr(new Error("top", {cause: new Error("root")}));
    assert.match(s, /Error: top\n\s+at /);
    assert.match(s, /\nCaused by: Error: root/);
  });
  test("non-errors", () => {
    assert.equal(errstr(undefined), "Non-error thrown: undefined");
    assert.equal(errstr(5), "Non-error thrown: 5");
  });
  test("circular cause", () => {
    const a: any = new Error("a");
    a.cause = a;
    assert.match(errstr(a), /Caused by: \[Circular error cause\]$/);
  });
  test("aggregate errors", () => {
    const e = new AggregateError([new Error("a"), "b"], "multi");
    const s = errstr(e);
    assert.match(s, /Aggregated errors:/);
    assert.match(s, /\[1\/2\] Error: a/);
    assert.match(s, /\[2\/2\] Non-error thrown: b/);
  });
});

describe("aggregate", () => {
  test("combines errors", () => {
    const e = aggregate([new Error("a"), "b"], "msg") as AggregateError;
    assert.ok(e instanceof AggregateError);
    assert.equal(e.message, "msg");
    assert.equal(e.errors.length, 2);
    assert.ok(e.errors.every((x) => x instanceof Error));
  });
  test("default message", () => {
    assert.equal(
      aggregate([new Error("a"), new Error("b")]).message,
      "2 errors occurred",
    );
  });
  test("single error without message passes through", () => {
    const e = new Error("a");
    assert.equal(aggregate([e]), e);
  });
});

describe("Trace", () => {
  test("collects entries", () => {
    const t = Trace.new();
    t.push("a", 1);
    t.pushEntries({b: "x", c: null});
    assert.equal(t.toString(), "a=1, b=x, c=null");
  });
  test("ignores empty names and bad entries", () => {
    const t = new Trace();
    t.push("", 1);
    t.pushEntries(null as any);
    t.pushEntries([1] as any);
    assert.equal(t.toString(), "");
  });
});
