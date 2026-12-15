import { describe, expect, it } from "vitest";
import { isId, newId } from "./ids";

describe("newId", () => {
  it("makes prefixed ids that isId accepts, all different", () => {
    const ids = Array.from({ length: 200 }, () => newId("xx"));
    for (const made of ids) {
      expect(made).toMatch(/^xx_[a-z0-9]{10}$/);
      expect(isId(made)).toBe(true);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses a prefix that isn't two lowercase letters", () => {
    for (const prefix of ["", "x", "xxx", "XX", "x1", "x_"]) expect(() => newId(prefix)).toThrow();
  });
});

describe("isId", () => {
  it("turns down anything that isn't a prefix and 10 characters", () => {
    for (const value of ["xx_short", "XX_abcdefghij", "xx-abcdefghij", "xx_abcdefghij0", "xx_ABCDEFGHIJ"]) expect(isId(value)).toBe(false);
  });
});
