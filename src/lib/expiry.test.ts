import { describe, expect, it } from "vitest";
import { expiryState, normalizeId } from "./labels";

const now = Date.parse("2026-12-09T12:00:00Z");

describe("expiryState", () => {
  it("handles missing, past, today, soon and later dates", () => {
    expect(expiryState(null, now).state).toBe("none");
    expect(expiryState("2026-12-08", now).state).toBe("expired");
    expect(expiryState("2026-12-09", now)).toEqual({ state: "soon", days: 0 });
    expect(expiryState("2027-01-08", now).state).toBe("soon");
    expect(expiryState("2027-01-20", now).state).toBe("ok");
  });
});

describe("normalizeId", () => {
  it("strips spaces and dashes and upper-cases", () => {
    expect(normalizeId(" abc-123 ")).toBe("ABC123");
    expect(normalizeId("  ")).toBeNull();
  });
});
