import { describe, expect, it } from "vitest";
import {
  agingBucket, agingReport, computeLoadFinancials, divRound, formatBp, formatCents,
  parseDollars, sumFinancials, addDaysIso, daysBetween,
} from "./index";
import { BRIEF_EXAMPLE } from "./fixtures";



describe("computeLoadFinancials", () => {
  it("reproduces the brief example exactly", () => {
    const f = computeLoadFinancials(BRIEF_EXAMPLE);
    expect(f.revenueCents).toBe(360000);
    expect(f.carrierCostCents).toBe(315000);
    expect(f.otherCostCents).toBe(15000);
    expect(f.grossProfitCents).toBe(45000);
    expect(f.netProfitCents).toBe(30000);
    expect(f.grossMarginBp).toBe(1250); // 12.50%
    expect(f.netMarginBp).toBe(833); // 8.33%
    expect(formatCents(f.netProfitCents)).toBe("$300.00");
    expect(formatBp(f.netMarginBp)).toBe("8.33%");
  });

  it("handles accessorials on both sides", () => {
    const f = computeLoadFinancials([
      { side: "customer", kind: "linehaul", amount_cents: 200000 },
      { side: "customer", kind: "detention", amount_cents: 15000 },
      { side: "carrier", kind: "linehaul", amount_cents: 170000 },
      { side: "carrier", kind: "detention", amount_cents: 10000 },
    ]);
    expect(f.revenueCents).toBe(215000);
    expect(f.grossProfitCents).toBe(35000);
    expect(f.netMarginBp).toBe(1628); // 35000/215000 = 16.279% -> 16.28%
  });

  it("supports negative adjustments and negative margins", () => {
    const f = computeLoadFinancials([
      { side: "customer", kind: "linehaul", amount_cents: 100000 },
      { side: "customer", kind: "adjustment", amount_cents: -5000 },
      { side: "carrier", kind: "linehaul", amount_cents: 110000 },
    ]);
    expect(f.revenueCents).toBe(95000);
    expect(f.netProfitCents).toBe(-15000);
    expect(f.netMarginBp).toBe(-1579); // -15.789% -> -15.79%
    expect(formatCents(f.netProfitCents)).toBe("-$150.00");
  });

  it("returns null margin when there is no revenue", () => {
    const f = computeLoadFinancials([{ side: "carrier", kind: "linehaul", amount_cents: 1000 }]);
    expect(f.netMarginBp).toBeNull();
    expect(formatBp(f.netMarginBp)).toBe("—");
  });

  it("rejects fractional cents", () => {
    expect(() => computeLoadFinancials([{ side: "customer", kind: "linehaul", amount_cents: 10.5 }])).toThrow();
  });

  it("aggregates across loads without drift", () => {
    const one = computeLoadFinancials(BRIEF_EXAMPLE);
    const many = sumFinancials(Array.from({ length: 1000 }, () => one));
    expect(many.netProfitCents).toBe(30000 * 1000);
    expect(many.netMarginBp).toBe(833);
  });
});

describe("divRound", () => {
  it("rounds half away from zero", () => {
    expect(divRound(5, 2)).toBe(3);
    expect(divRound(-5, 2)).toBe(-3);
    expect(divRound(4, 3)).toBe(1);
    expect(divRound(-4, 3)).toBe(-1);
  });
  it("throws on zero", () => expect(() => divRound(1, 0)).toThrow());
});

describe("parseDollars", () => {
  it.each([
    ["3600", 360000], ["$3,600.00", 360000], ["3600.5", 360050], ["0.07", 7], ["-12.50", -1250], [" 1 234.56 ", 123456],
  ])("%s -> %i", (s, c) => expect(parseDollars(s)).toBe(c));
  it.each(["", "abc", "1.234", "1e5", "$"])("rejects %s", (s) => expect(() => parseDollars(s)).toThrow());
});

describe("AR aging", () => {
  it("buckets by days past due", () => {
    expect(agingBucket("2026-12-08", "2026-12-08")).toBe("current");
    expect(agingBucket("2026-12-10", "2026-12-08")).toBe("current");
    expect(agingBucket("2026-12-07", "2026-12-08")).toBe("1-30");
    expect(agingBucket("2026-11-08", "2026-12-08")).toBe("1-30");
    expect(agingBucket("2026-11-07", "2026-12-08")).toBe("31-60");
    expect(agingBucket("2026-09-09", "2026-12-08")).toBe("61-90");
    expect(agingBucket("2026-09-08", "2026-12-08")).toBe("90+"); // 91 days
  });

  it("is not affected by DST changes", () => {
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(addDaysIso("2026-11-01", 30)).toBe("2026-12-01");
  });

  it("totals by customer and skips paid invoices", () => {
    const r = agingReport([
      { customerId: "a", dueOn: "2026-12-20", balanceCents: 100000 },
      { customerId: "a", dueOn: "2026-11-01", balanceCents: 50000 },
      { customerId: "b", dueOn: "2026-08-01", balanceCents: 25000 },
      { customerId: "b", dueOn: "2026-08-01", balanceCents: 0 },
    ], "2026-12-08");
    expect(r.totals.total).toBe(175000);
    expect(r.totals.current).toBe(100000);
    expect(r.totals["31-60"]).toBe(50000);
    expect(r.totals["90+"]).toBe(25000);
    expect(r.byCustomer.get("a")?.total).toBe(150000);
  });
});
