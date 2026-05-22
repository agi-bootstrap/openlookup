import { describe, it, expect } from "bun:test";
import { flattenPaths } from "../../scripts/build-onelookup-fixture";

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
