import { describe, test, expect } from "vitest";
import { cn } from "../../src/lib/utils";

describe("cn (clsx + tailwind-merge)", () => {
  test("returns a string when called with a single class string", () => {
    expect(cn("text-red-500")).toBe("text-red-500");
  });

  test("merges multiple class strings with a space", () => {
    expect(cn("text-sm", "font-bold")).toBe("text-sm font-bold");
  });

  test("drops falsy values — false, null, undefined, empty string", () => {
    expect(cn("p-4", false, null, undefined, "", "m-2")).toBe("p-4 m-2");
  });

  test("drops 0 (falsy number)", () => {
    expect(cn("p-4", 0 as unknown as string, "m-2")).toBe("p-4 m-2");
  });

  test("includes truthy conditional entries", () => {
    const active = true;
    expect(cn("base", active && "active")).toBe("base active");
  });

  test("drops falsy conditional entries", () => {
    const active = false;
    expect(cn("base", active && "active")).toBe("base");
  });

  test("resolves Tailwind conflict — later padding wins", () => {
    // twMerge collapses p-2 and p-4 to the last one
    expect(cn("p-2", "p-4")).toBe("p-4");
  });

  test("resolves Tailwind conflict — later text-color wins", () => {
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });

  test("resolves Tailwind conflict across multiple args", () => {
    // bg-red then bg-green → bg-green survives
    expect(cn("bg-red-500", "bg-green-500")).toBe("bg-green-500");
  });

  test("non-conflicting Tailwind classes are both kept", () => {
    const result = cn("text-sm", "font-medium", "px-4", "py-2");
    expect(result).toBe("text-sm font-medium px-4 py-2");
  });

  test("accepts an object — truthy keys included in order, falsy keys excluded", () => {
    // clsx emits truthy keys in insertion order (text-red-500, font-bold);
    // text-blue-500 is false so it is dropped; the two kept classes don't
    // conflict so twMerge preserves both — exact output catches regressions.
    const result = cn({ "text-red-500": true, "text-blue-500": false, "font-bold": true });
    expect(result).toBe("text-red-500 font-bold");
  });

  test("accepts an array of class values", () => {
    expect(cn(["text-xs", "p-1"])).toBe("text-xs p-1");
  });

  test("mixes strings, arrays, objects, and conditionals together", () => {
    const isError = true;
    const result = cn("base", ["arr-class"], { "obj-class": true }, isError && "error-class");
    expect(result).toContain("base");
    expect(result).toContain("arr-class");
    expect(result).toContain("obj-class");
    expect(result).toContain("error-class");
  });

  test("returns empty string when no arguments given", () => {
    expect(cn()).toBe("");
  });

  test("returns empty string when all arguments are falsy", () => {
    expect(cn(false, null, undefined)).toBe("");
  });

  test("resolves Tailwind padding conflict in a mixed call", () => {
    // p-2 then an object that sets p-4; p-4 should win
    expect(cn("p-2", { "p-4": true })).toBe("p-4");
  });
});
