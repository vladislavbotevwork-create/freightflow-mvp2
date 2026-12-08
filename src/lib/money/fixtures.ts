import type { Charge } from "./index";

// Shared fixture: the example from the product brief. Also used by the SQL parity test.
export const BRIEF_EXAMPLE: Charge[] = [
  { side: "customer", kind: "linehaul", amount_cents: 360000 },
  { side: "carrier", kind: "linehaul", amount_cents: 315000 },
  { side: "other", kind: "expense", amount_cents: 10000 },
  { side: "other", kind: "admin", amount_cents: 5000 },
];
