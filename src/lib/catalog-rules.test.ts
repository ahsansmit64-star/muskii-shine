import { describe, expect, it } from "vitest";
import { hasConfiguredChoices, isAvailableFromStock } from "./catalog-rules";

describe("optional product choices and public stock status", () => {
  it("shows a size or shape control only when that product has configured choices", () => {
    expect(hasConfiguredChoices([])).toBe(false);
    expect(hasConfiguredChoices(undefined)).toBe(false);
    expect(hasConfiguredChoices(["XS", "M"])).toBe(true);
    expect(hasConfiguredChoices(["Square"])).toBe(true);
  });

  it("marks zero-stock products unavailable while leaving unlimited and positive stock available", () => {
    expect(isAvailableFromStock(0)).toBe(false);
    expect(isAvailableFromStock(1)).toBe(true);
    expect(isAvailableFromStock(null)).toBe(true);
    expect(isAvailableFromStock(undefined)).toBe(true);
  });
});