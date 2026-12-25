import {test, describe} from "node:test";
import assert from "node:assert/strict";
import {
  assert as check,
  attempt,
  attemptSync,
  ensureError,
  errWithTrace,
  errmsg,
  tryCatch,
  tracer,
  tryCatchSync,
  unwrap,
} from "../dist/index.js";

const t = (step = "s", diag: Record<string, unknown> = {}) => ({
  func: "f",
  step,
  diag,
});

const tracesOf = (e: unknown) => (e as {traces?: unknown[]}).traces;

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
    assert.equal(b.data, null);
  });

  test("wraps non-error throws", async () => {
    const rs = await tryCatch(() => Promise.reject("oops"));
    assert.ok(rs.error instanceof Error);
    assert.equal(rs.error.message, "Non-Error value thrown");
    assert.equal(rs.error.cause, "oops");
  });
});

describe("ensureError", () => {
  test("passes Error through", () => {
    const e = new TypeError("x");
    assert.equal(ensureError(e), e);
  });
  test("wraps other values, keeping them as cause", () => {
    const e = ensureError({a: 1});
    assert.equal(e.message, "Non-Error value thrown");
    assert.deepEqual(e.cause, {a: 1});
  });
});

describe("errWithTrace", () => {
  test("attaches a traces array to a fresh error", () => {
    const e = new Error("x");
    const out = errWithTrace(t("one"), e);
    assert.equal(out, e);
    assert.deepEqual(tracesOf(out), [t("one")]);
  });
  test("appends to existing traces in order", () => {
    const e = errWithTrace(t("one"), new Error("x"));
    errWithTrace(t("two"), e);
    assert.deepEqual(tracesOf(e), [t("one"), t("two")]);
  });
  test("wraps non-errors", () => {
    const e = errWithTrace(t(), "raw");
    assert.ok(e instanceof Error);
    assert.equal(e.cause, "raw");
    assert.equal(tracesOf(e)?.length, 1);
  });
});

describe("unwrap", () => {
  test("returns data", () => {
    assert.equal(unwrap(t(), {error: null, data: 5}), 5);
  });
  test("returns falsy data", () => {
    assert.equal(unwrap(t(), {error: null, data: 0}), 0);
  });
  test("throws the original error with trace attached", () => {
    const cause = new Error("inner");
    const trace = t("step");
    try {
      unwrap(trace, {error: cause, data: null});
      assert.fail("should throw");
    } catch (e) {
      assert.equal(e, cause);
      assert.deepEqual(tracesOf(e), [trace]);
    }
  });
  test("rejects invalid result objects", () => {
    for (const bad of [null, undefined, 1, {}, {error: null}]) {
      assert.throws(
        () => unwrap(t(), bad),
        (e: Error) =>
          e.message === "Invalid result object" &&
          (tracesOf(e) as {func: string}[])[0].func === "unwrap",
      );
    }
  });
});

describe("attempt / attemptSync", () => {
  test("return data", async () => {
    assert.equal(await attempt(t(), async () => 1), 1);
    assert.equal(
      attemptSync(t(), () => 2),
      2,
    );
  });
  test("attempt rejects with trace attached", async () => {
    const trace = t("async");
    await assert.rejects(
      attempt(trace, () => {
        throw new Error("no");
      }),
      (e: Error) => e.message === "no" && tracesOf(e)![0] === trace,
    );
  });
  test("attemptSync throws with trace attached", () => {
    const trace = t("sync");
    assert.throws(
      () =>
        attemptSync(trace, () => {
          throw new Error("no");
        }),
      (e: Error) => e.message === "no" && tracesOf(e)![0] === trace,
    );
  });
  test("non-error throws are wrapped", () => {
    assert.throws(
      () =>
        attemptSync(t(), () => {
          throw "raw";
        }),
      (e: Error) => e.message === "Non-Error value thrown" && e.cause === "raw",
    );
  });
});

describe("assert", () => {
  test("passes on truthy", () => {
    assert.doesNotThrow(() => check(t(), 1));
  });
  test("throws default and custom message", () => {
    assert.throws(() => check(t(), false), /Assertion failed/);
    assert.throws(() => check(t(), 0, "custom"), /custom/);
  });
  test("attaches trace", () => {
    const trace = t("chk");
    try {
      check(trace, null);
      assert.fail("should throw");
    } catch (e) {
      assert.deepEqual(tracesOf(e), [trace]);
    }
  });
});

describe("errmsg", () => {
  test("error without traces", () => {
    assert.equal(errmsg(new Error("a")), "Error: a");
    assert.equal(errmsg(new TypeError("a")), "TypeError: a");
  });
  test("empty message", () => {
    assert.equal(errmsg(new Error("")), "Error: (no message)");
  });
  test("non-errors", () => {
    assert.equal(errmsg("x"), 'Non-Error value thrown: "x"');
    assert.equal(errmsg(null), "Non-Error value thrown: null");
    assert.equal(errmsg({a: 1}), "Non-Error value thrown: { a: 1 }");
  });
  test("formats traces, outermost first", () => {
    const e = errWithTrace(t("inner", {id: 1}), new Error("a"));
    errWithTrace(t("outer"), e);
    assert.equal(
      errmsg(e, {oneline: true}),
      'Error: a; Traces: [f] <outer> diag={} -> [f] <inner> diag={ id: 1 }',
    );
  });
  test("is idempotent and does not mutate traces", () => {
    const e = errWithTrace(t("inner"), new Error("a"));
    errWithTrace(t("outer"), e);
    const first = errmsg(e);
    assert.equal(errmsg(e), first);
    assert.deepEqual(
      (tracesOf(e) as {step: string}[]).map((x) => x.step),
      ["inner", "outer"],
    );
  });
  test("truncates long strings in diag", () => {
    const e = errWithTrace(t("s", {big: "x".repeat(500)}), new Error("a"));
    assert.ok(errmsg(e).length < 400);
  });
});

describe("tracer", () => {
  test("at builds a trace entry from func, step and initial diag", () => {
    const {at} = tracer("fn", {a: 1});
    assert.deepEqual(at("step"), {func: "fn", step: "step", diag: {a: 1}});
  });

  test("initDiag is optional", () => {
    assert.deepEqual(tracer("fn").at("s").diag, {});
  });

  test("note adds to diag for later entries only", () => {
    const {at, note} = tracer("fn", {a: 1});
    const before = at("before");
    note({b: 2});
    const after = at("after");
    assert.deepEqual(before.diag, {a: 1});
    assert.deepEqual(after.diag, {a: 1, b: 2});
  });

  test("note overrides existing keys", () => {
    const {at, note} = tracer("fn", {a: 1});
    note({a: 2});
    assert.deepEqual(at("s").diag, {a: 2});
  });

  test("does not change when the caller mutates initDiag", () => {
    const init: Record<string, unknown> = {a: 1};
    const {at} = tracer("fn", init);
    init["a"] = 2;
    assert.deepEqual(at("s").diag, {a: 1});
  });

  test("entries work with attempt and show up in errmsg", async () => {
    const {at, note} = tracer("fn", {path: "/x"});
    note({length: 3});
    await assert.rejects(
      attempt(at("Read"), () => Promise.reject(new Error("boom"))),
      (err) => {
        assert.match(errmsg(err), /\[fn\] <Read> diag=\{ path: "\/x", length: 3 \}/);
        return true;
      },
    );
  });
});

describe("errmsg config", () => {
  test("prints one trace per line by default, outermost first", () => {
    const e = errWithTrace(t("inner"), new Error("a"));
    errWithTrace(t("outer"), e);
    assert.equal(
      errmsg(e),
      "Error: a\nTraces:\n    [f] <outer> diag={}\n    [f] <inner> diag={}",
    );
  });

  test("oneline prints everything on one line", () => {
    const e = errWithTrace(t("inner"), new Error("a"));
    errWithTrace(t("outer"), e);
    assert.equal(
      errmsg(e, {oneline: true}),
      "Error: a; Traces: [f] <outer> diag={} -> [f] <inner> diag={}",
    );
  });

  test("objectInspectOverride overrides inspect options", () => {
    const e = errWithTrace(t("s", {big: "x".repeat(50)}), new Error("a"));
    assert.match(
      errmsg(e, {objectInspectOverride: {maxStringLength: 5}}),
      /"xxxxx"\.\.\. 45 more characters/,
    );
  });
});
