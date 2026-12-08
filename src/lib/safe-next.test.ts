import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site paths", () => expect(safeNext("/loads/1")).toBe("/loads/1"));
  it("rejects external and protocol-relative targets", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "evil", null, undefined, 5]) expect(safeNext(bad)).toBe("/dashboard");
  });
  it("uses the given fallback", () => expect(safeNext(null, "/account/password")).toBe("/account/password"));
});
