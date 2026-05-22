import { describe, it, expect } from "bun:test";
import { flattenPaths, extractEndpointShapes } from "../../scripts/build-onelookup-fixture";

describe("flattenPaths", () => {
  it("flattens nested object keys to dotted paths", () => {
    const paths = flattenPaths({ a: { b: 1, c: { d: 2 } }, e: 3 });
    expect([...paths].sort()).toEqual(["a", "a.b", "a.c", "a.c.d", "e"]);
  });

  it("descends into the first object element of an array as path[]", () => {
    const paths = flattenPaths({ list: [{ x: 1 }, { x: 2 }] });
    expect([...paths].sort()).toEqual(["list", "list[].x"]);
  });

  it("treats scalar-array members as leaves (no [] descent)", () => {
    const paths = flattenPaths({ tags: ["a", "b"] });
    expect([...paths]).toEqual(["tags"]);
  });
});

describe("extractEndpointShapes", () => {
  it("skips endpoints whose onelookup status is not 200", () => {
    const shapes = extractEndpointShapes({
      endpoints: {
        good: { onelookup: { status: 200, body: { data: { a: 1 } } } },
        gated: { onelookup: { status: 400, body: { error: "x" } } },
      },
    });
    expect(Object.keys(shapes)).toEqual(["good"]);
    expect(shapes.good).toEqual(["a"]);
  });

  it("skips a 200 endpoint whose body has no data key", () => {
    const shapes = extractEndpointShapes({
      endpoints: {
        ok: { onelookup: { status: 200, body: { data: { x: 1 } } } },
        weird: { onelookup: { status: 200, body: { notdata: true } } },
      },
    });
    expect(Object.keys(shapes)).toEqual(["ok"]);
  });
});
