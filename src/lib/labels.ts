export const LOAD_STATUSES = ["quoted", "booked", "dispatched", "in_transit", "delivered", "invoiced", "paid", "cancelled", "problem"] as const;
export type LoadStatus = (typeof LOAD_STATUSES)[number];

export const STATUS_LABEL: Record<LoadStatus, string> = {
  quoted: "Quoted", booked: "Booked", dispatched: "Dispatched", in_transit: "In transit", delivered: "Delivered",
  invoiced: "Invoiced", paid: "Paid", cancelled: "Cancelled", problem: "Problem",
};
export const STATUS_TONE: Record<LoadStatus, "slate" | "blue" | "green" | "amber" | "red" | "violet"> = {
  quoted: "slate", booked: "blue", dispatched: "blue", in_transit: "violet", delivered: "amber",
  invoiced: "slate", paid: "green", cancelled: "slate", problem: "red",
};
/** Statuses a dispatcher can set by hand. invoiced/paid are set by billing actions. */
export const MANUAL_STATUSES: LoadStatus[] = ["quoted", "booked", "dispatched", "in_transit", "delivered", "cancelled", "problem"];

export const DOC_TYPES = ["rate_confirmation", "customer_order", "bol", "pod", "carrier_invoice", "receipt", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_LABEL: Record<DocType, string> = {
  rate_confirmation: "Rate confirmation", customer_order: "Customer order", bol: "BOL", pod: "POD",
  carrier_invoice: "Carrier invoice", receipt: "Receipt", other: "Other",
};

export const CHARGE_KINDS = {
  customer: ["linehaul", "fuel", "detention", "lumper", "layover", "tonu", "transload", "storage", "accessorial", "adjustment"],
  carrier: ["linehaul", "fuel", "detention", "lumper", "layover", "tonu", "transload", "storage", "accessorial", "adjustment"],
  other: ["transload", "storage", "expense", "admin", "adjustment"],
} as const;
export const KIND_LABEL: Record<string, string> = {
  linehaul: "Line haul", fuel: "Fuel surcharge", detention: "Detention", lumper: "Lumper", layover: "Layover",
  tonu: "TONU", transload: "Transload / cross-dock", storage: "Warehouse storage", accessorial: "Other accessorial", expense: "Expense", admin: "Admin cost", adjustment: "Adjustment",
};
export const SIDE_LABEL = { customer: "Customer pays you", carrier: "You pay carrier", other: "Your other costs" } as const;

export const EQUIPMENT = ["Dry van", "Reefer", "Flatbed", "Step deck", "Power only", "Box truck", "Hotshot", "Conestoga", "Other"];

export const US_STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: iso.length === 10 ? "UTC" : undefined });
}
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// ---------------------------------------------------------------------------
// Customer profile
// ---------------------------------------------------------------------------
export const CUSTOMER_CATEGORIES = ["shipper", "manufacturer", "distributor", "retailer", "freight_forwarder", "broker", "other"] as const;
export const CATEGORY_LABEL: Record<string, string> = {
  shipper: "Shipper", manufacturer: "Manufacturer", distributor: "Distributor / wholesaler", retailer: "Retailer",
  freight_forwarder: "Freight forwarder", broker: "Broker / 3PL", other: "Other",
};
export const LEAD_SOURCES = ["referral", "cold_call", "email", "load_board", "website", "social", "existing_relationship", "trade_show", "other"] as const;
export const LEAD_SOURCE_LABEL: Record<string, string> = {
  referral: "Referral", cold_call: "Cold call", email: "Email outreach", load_board: "Load board", website: "Website",
  social: "Social media", existing_relationship: "Existing relationship", trade_show: "Trade show / event", other: "Other",
};
export const RELATIONSHIP_STATUSES = ["prospect", "active", "on_hold", "inactive"] as const;
export const RELATIONSHIP_LABEL: Record<string, string> = { prospect: "Prospect", active: "Active", on_hold: "On hold", inactive: "Inactive" };
export const RELATIONSHIP_TONE: Record<string, "slate" | "green" | "amber" | "blue"> = { prospect: "blue", active: "green", on_hold: "amber", inactive: "slate" };

// ---------------------------------------------------------------------------
// Carrier compliance
// ---------------------------------------------------------------------------
export const COVERAGES = ["auto_liability", "cargo", "general_liability", "physical_damage", "workers_comp", "other"] as const;
export const COVERAGE_LABEL: Record<string, string> = {
  auto_liability: "Auto liability", cargo: "Cargo", general_liability: "General liability",
  physical_damage: "Physical damage", workers_comp: "Workers' comp", other: "Other",
};
export const TRUCK_KINDS = ["tractor", "trailer", "straight_truck", "other"] as const;
export const TRUCK_KIND_LABEL: Record<string, string> = { tractor: "Tractor", trailer: "Trailer", straight_truck: "Straight truck", other: "Other" };
export const CARRIER_DOC_TYPES = ["coi", "w9", "carrier_agreement", "authority", "truck_insurance", "registration", "other"] as const;
export const CARRIER_DOC_LABEL: Record<string, string> = {
  coi: "Certificate of insurance (COI)", w9: "W-9", carrier_agreement: "Carrier agreement", authority: "Operating authority (MC letter)",
  truck_insurance: "Truck insurance card", registration: "Truck registration", other: "Other",
};

export const EXPIRY_WARN_DAYS = 30;
export type ExpiryState = "none" | "expired" | "soon" | "ok";

/** Insurance expiry state for a YYYY-MM-DD date. "soon" = within EXPIRY_WARN_DAYS. Expires at end of that day (UTC). */
export function expiryState(date: string | null | undefined, now = Date.now()): { state: ExpiryState; days: number | null } {
  if (!date) return { state: "none", days: null };
  const end = Date.parse(date + "T23:59:59Z");
  const days = Math.floor((end - now) / 86_400_000);
  if (end < now) return { state: "expired", days };
  return { state: days <= EXPIRY_WARN_DAYS ? "soon" : "ok", days };
}
export function expiryText(date: string | null | undefined, now = Date.now()): string {
  const e = expiryState(date, now);
  if (e.state === "none") return "No expiry date";
  if (e.state === "expired") return `Expired ${formatDate(date)}`;
  if (e.state === "soon") return e.days === 0 ? "Expires today" : `Expires in ${e.days} day${e.days === 1 ? "" : "s"}`;
  return `Valid to ${formatDate(date)}`;
}
export const EXPIRY_TONE: Record<ExpiryState, "slate" | "red" | "amber" | "green"> = { none: "slate", expired: "red", soon: "amber", ok: "green" };

/** VIN / plate are stored upper-case without spaces or dashes so duplicates match. */
export const normalizeId = (v: string | null | undefined) => {
  const s = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return s === "" ? null : s;
};

// ---------------------------------------------------------------------------
// Stops
// ---------------------------------------------------------------------------
export const STOP_TYPES = ["pickup", "warehouse", "delivery"] as const;
export type StopType = (typeof STOP_TYPES)[number];
export const STOP_TYPE_LABEL: Record<StopType, string> = { pickup: "Pickup", warehouse: "Warehouse / cross-dock", delivery: "Delivery" };
export const STOP_REF_LABEL: Record<StopType, string> = { pickup: "Pickup #", warehouse: "Warehouse ref #", delivery: "Delivery #" };
export const WAREHOUSE_SERVICES = ["cross_dock", "transload", "storage", "other"] as const;
export const WAREHOUSE_SERVICE_LABEL: Record<string, string> = { cross_dock: "Cross-dock", transload: "Transload", storage: "Storage", other: "Other" };
