import { describe, it, expect } from "vitest";
import { properCase } from "./textCase";

describe("properCase", () => {
  it("title-cases a lowercase name", () => {
    expect(properCase("john smith")).toBe("John Smith");
  });

  it("normalizes an all-caps name", () => {
    expect(properCase("JOHN SMITH")).toBe("John Smith");
  });

  it("normalizes mixed/sloppy casing", () => {
    expect(properCase("jOhN sMITH")).toBe("John Smith");
  });

  it("leaves already-correct casing unchanged", () => {
    expect(properCase("John Smith")).toBe("John Smith");
  });

  it("handles a single word", () => {
    expect(properCase("madonna")).toBe("Madonna");
  });

  it("handles extra internal whitespace without crashing", () => {
    expect(properCase("john  smith")).toBe("John  Smith");
  });

  it("handles an empty string", () => {
    expect(properCase("")).toBe("");
  });
});
