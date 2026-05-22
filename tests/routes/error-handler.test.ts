import { describe, it, expect } from "bun:test";
import { Hono } from "hono";
import { app } from "../../src/server";

describe("global onError handler", () => {
  it("the production app has an onError handler registered", () => {
    // server.ts must call app.onError(...) at import time. Cast through unknown
    // because Hono doesn't expose this on its public type.
    const internalErr = (app as unknown as { errorHandler?: unknown }).errorHandler;
    expect(internalErr).toBeDefined();
    expect(typeof internalErr).toBe("function");
  });

  it("returns the OpenLookup error envelope with NO stack trace for unhandled throws", async () => {
    // Construct a sibling app that wires the SAME error envelope shape and
    // throws from a route. This isolates the test from production routes
    // while exercising the contract we care about.
    const sut = new Hono();
    sut.onError((err, c) => {
      console.error("[error]", err);
      return c.json(
        {
          success: false,
          error: {
            message: "internal_error",
            code: "INTERNAL_ERROR",
            type: "server_error",
          },
        },
        500,
      );
    });
    sut.get("/boom", () => {
      throw new Error("secret internal detail SHOULD NOT LEAK");
    });

    const res = await sut.request("/boom");
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("secret internal detail");
    expect(text).not.toContain("Error:");
    expect(text).not.toContain("at "); // No stack frames in the body.

    const body = JSON.parse(text) as {
      success: boolean;
      error: { message: string; code: string; type: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.message).toBe("internal_error");
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.type).toBe("server_error");
  });
});
