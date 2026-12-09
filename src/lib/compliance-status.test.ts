import { describe, expect, it } from "vitest";
import { complianceStatus } from "./compliance-status";

const now = Date.parse("2026-12-09T12:00:00Z");
const truck = (d: string | null, active = true) => ({ unit_number: "101", plate: null, vin: null, insurance_expires_on: d, active });

describe("complianceStatus", () => {
  it("no policies = none", () => {
    expect(complianceStatus([], [], now)).toEqual({ state: "none", issues: ["No insurance on file"] });
  });
  it("a renewal replaces the expired policy of the same coverage", () => {
    const r = complianceStatus([{ coverage: "cargo", expires_on: "2026-01-01" }, { coverage: "cargo", expires_on: "2027-06-01" }], [], now);
    expect(r.state).toBe("ok");
  });
  it("worst state wins, including active trucks only", () => {
    const pol = [{ coverage: "auto_liability", expires_on: "2027-06-01" }];
    expect(complianceStatus(pol, [truck("2026-12-20")], now).state).toBe("soon");
    expect(complianceStatus(pol, [truck("2026-11-01")], now).state).toBe("expired");
    expect(complianceStatus(pol, [truck("2026-11-01", false)], now).state).toBe("ok");
    expect(complianceStatus([{ coverage: "cargo", expires_on: "2026-12-01" }], [], now).issues[0]).toMatch(/Cargo insurance expired/);
  });
});
