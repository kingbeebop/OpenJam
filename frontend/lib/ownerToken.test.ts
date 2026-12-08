import { describe, it, expect, beforeEach } from "vitest";
import { getOwnerToken, setOwnerToken, clearOwnerToken } from "./ownerToken";

describe("ownerToken", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("returns null when nothing has been stored", () => {
    expect(getOwnerToken("my-jam")).toBeNull();
  });

  it("round-trips a token for a given slug", () => {
    setOwnerToken("my-jam", "secret-token");
    expect(getOwnerToken("my-jam")).toBe("secret-token");
  });

  it("scopes tokens per slug", () => {
    setOwnerToken("jam-a", "token-a");
    setOwnerToken("jam-b", "token-b");
    expect(getOwnerToken("jam-a")).toBe("token-a");
    expect(getOwnerToken("jam-b")).toBe("token-b");
  });

  it("clears a stored token", () => {
    setOwnerToken("my-jam", "secret-token");
    clearOwnerToken("my-jam");
    expect(getOwnerToken("my-jam")).toBeNull();
  });
});
