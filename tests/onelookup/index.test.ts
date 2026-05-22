import { describe, it, expect } from "bun:test";
import { shapeBuilders } from "../../src/onelookup/index";

describe("shapeBuilders registry", () => {
  it("is an object (endpoint -> builder)", () => {
    expect(typeof shapeBuilders).toBe("object");
    expect(shapeBuilders).not.toBeNull();
  });

  it("every registered value is a function", () => {
    for (const builder of Object.values(shapeBuilders)) {
      expect(typeof builder).toBe("function");
    }
  });
});
