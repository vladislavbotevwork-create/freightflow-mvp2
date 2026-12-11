// Pure plan logic shared by the settings page, checkout and the Stripe webhook.

export type PaidPlan = "starter" | "team" | "business";
export const PLANS: Record<PaidPlan, { label: string; priceUsd: number; seats: number }> = {
  starter: { label: "Starter", priceUsd: 99, seats: 2 },
  team: { label: "Team", priceUsd: 199, seats: 6 },
  business: { label: "Business", priceUsd: 399, seats: 15 },
};

export function parsePlan(v: unknown): PaidPlan | null {
  return v === "starter" || v === "team" || v === "business" ? v : null;
}

/** Must match plan_seat_limit() in SQL. Trial gets Team seats. */
export function seatLimit(plan: string): number {
  return plan in PLANS ? PLANS[plan as PaidPlan].seats : 6;
}

export function planForPrice(priceId: string | null | undefined, prices: Partial<Record<PaidPlan, string>>): PaidPlan | null {
  if (!priceId) return null;
  for (const [plan, id] of Object.entries(prices)) if (id && id === priceId) return plan as PaidPlan;
  return null;
}

/** Stripe subscription statuses that keep the app usable. past_due keeps access while Stripe retries. */
export function hasAccess(status: string, trialEndsAt: string, now = Date.now()): boolean {
  if (["active", "past_due"].includes(status)) return true;
  if (status === "trialing") return Date.parse(trialEndsAt) > now;
  return false;
}

/** Stripe statuses where the card on file no longer counts: the workspace must go through Checkout again. */
const DEAD = ["canceled", "incomplete", "incomplete_expired", "unpaid"];

/**
 * New workspaces must put a card on file (Stripe Checkout, $0 today) before they can use the app.
 * Only enforced once Stripe is configured, so the app never locks everyone out while billing is off.
 */
export function needsCard(o: { stripeSubscriptionId: string | null; subscriptionStatus: string }, billingOn: boolean): boolean {
  if (!billingOn) return false;
  return !o.stripeSubscriptionId || DEAD.includes(o.subscriptionStatus);
}

/** Whole trial days left, rounded up so a brand-new workspace gets its full 14 days in Stripe. */
export function trialDaysLeft(trialEndsAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((Date.parse(trialEndsAt) - now) / 86_400_000));
}
