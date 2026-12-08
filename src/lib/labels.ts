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
  customer: ["linehaul", "fuel", "detention", "lumper", "layover", "tonu", "accessorial", "adjustment"],
  carrier: ["linehaul", "fuel", "detention", "lumper", "layover", "tonu", "accessorial", "adjustment"],
  other: ["expense", "admin", "adjustment"],
} as const;
export const KIND_LABEL: Record<string, string> = {
  linehaul: "Line haul", fuel: "Fuel surcharge", detention: "Detention", lumper: "Lumper", layover: "Layover",
  tonu: "TONU", accessorial: "Other accessorial", expense: "Expense", admin: "Admin cost", adjustment: "Adjustment",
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
