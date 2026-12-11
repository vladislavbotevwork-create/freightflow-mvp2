import { describe, expect, it } from "vitest";
import { hasAccess, needsCard, planForPrice, seatLimit, trialDaysLeft } from "./plan";

describe("billing plan logic", () => {
  it("seat limits match the SQL plan_seat_limit()", () => {
    expect([seatLimit("starter"), seatLimit("team"), seatLimit("business"), seatLimit("trial")]).toEqual([2, 6, 15, 6]);
  });
  it("maps Stripe price IDs to plans and ignores unknown prices", () => {
    const prices = { starter: "price_s", team: "price_t", business: "price_b" };
    expect(planForPrice("price_t", prices)).toBe("team");
    expect(planForPrice("price_x", prices)).toBeNull();
    expect(planForPrice(undefined, prices)).toBeNull();
    expect(planForPrice("price_t", {})).toBeNull();
  });
  it("access: active and past_due yes, expired trial and canceled no", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    expect(hasAccess("active", "2000-01-01T00:00:00Z", now)).toBe(true);
    expect(hasAccess("past_due", "2000-01-01T00:00:00Z", now)).toBe(true);
    expect(hasAccess("trialing", "2026-12-20T00:00:00Z", now)).toBe(true);
    expect(hasAccess("trialing", "2026-12-01T00:00:00Z", now)).toBe(false);
    expect(hasAccess("canceled", "2026-12-20T00:00:00Z", now)).toBe(false);
  });
  it("card gate: off while billing is off, on until a live subscription exists", () => {
    expect(needsCard({ stripeSubscriptionId: null, subscriptionStatus: "trialing" }, false)).toBe(false);
    expect(needsCard({ stripeSubscriptionId: null, subscriptionStatus: "trialing" }, true)).toBe(true);
    expect(needsCard({ stripeSubscriptionId: "sub_1", subscriptionStatus: "trialing" }, true)).toBe(false);
    expect(needsCard({ stripeSubscriptionId: "sub_1", subscriptionStatus: "past_due" }, true)).toBe(false);
    expect(needsCard({ stripeSubscriptionId: "sub_1", subscriptionStatus: "canceled" }, true)).toBe(true);
    expect(needsCard({ stripeSubscriptionId: "sub_1", subscriptionStatus: "incomplete" }, true)).toBe(true);
  });
  it("trial days round up and never go negative", () => {
    const now = Date.parse("2026-12-08T00:00:00Z");
    expect(trialDaysLeft("2026-12-21T23:59:00Z", now)).toBe(14);
    expect(trialDaysLeft("2026-12-08T01:00:00Z", now)).toBe(1);
    expect(trialDaysLeft("2026-12-01T00:00:00Z", now)).toBe(0);
  });
});
