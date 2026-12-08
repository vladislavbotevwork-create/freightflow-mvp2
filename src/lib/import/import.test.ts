import { describe, expect, it } from "vitest";
import { csvToObjects, parseCsv, toCsv } from "./csv";
import { autoMap, dedupeKey, mapRow } from "./companies";

describe("parseCsv", () => {
  it("handles quotes, embedded commas, newlines and BOM", () => {
    const rows = parseCsv('﻿Name,Notes\r\n"Acme, Inc","Line 1\nLine ""2"""\r\nBeta,\r\n\r\n');
    expect(rows).toEqual([["Name", "Notes"], ["Acme, Inc", 'Line 1\nLine "2"'], ["Beta", ""]]);
  });
  it("detects semicolon and tab delimiters", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("builds objects from the header row", () => {
    expect(csvToObjects("Name , MC\nAcme,123\nShort").rows).toEqual([{ Name: "Acme", MC: "123" }, { Name: "Short", MC: "" }]);
  });
});

describe("toCsv", () => {
  it("quotes and blocks formula injection", () => {
    const out = toCsv(["a", "b"], [["=HYPERLINK(1)", 'x,"y"'], [-5, null]]);
    expect(out).toBe('﻿a,b\r\n\'=HYPERLINK(1),"x,""y"""\r\n-5,\r\n');
  });
});

describe("autoMap", () => {
  it("matches common export headers from other systems", () => {
    const m = autoMap(["Carrier Name", "MC #", "USDOT", "City", "ST", "Phone", "Email", "Payment Terms", "Primary Contact", "Contact Email"]);
    expect(m).toMatchObject({ name: "Carrier Name", mc_number: "MC #", dot_number: "USDOT", city: "City", state: "ST",
      phone: "Phone", email: "Email", payment_terms_days: "Payment Terms", contact_name: "Primary Contact", contact_email: "Contact Email" });
  });
  it("never uses one column twice", () => {
    const m = autoMap(["Email", "Contact Email"]);
    expect(m.email).toBe("Email");
    expect(m.contact_email).toBe("Contact Email");
  });
});

describe("mapRow", () => {
  const map = { name: "N", mc_number: "MC", state: "S", email: "E", payment_terms_days: "T", contact_name: "C" } as const;
  it("normalises MC prefixes, state names and Net terms", () => {
    const r = mapRow({ N: "Acme", MC: "MC-00123456", S: "texas", E: "AP@Acme.com", T: "Net 30", C: "Jane" }, map);
    expect(r.errors).toEqual([]);
    expect(r.value).toMatchObject({ name: "Acme", mc_number: "123456", state: "TX", email: "ap@acme.com", payment_terms_days: 30, contact: { name: "Jane" } });
  });
  it("reports bad values", () => {
    const r = mapRow({ N: "", MC: "123456789", S: "Ontario", E: "nope", T: "Net 365", C: "" }, map);
    expect(r.value).toBeUndefined();
    expect(r.errors.join(" ")).toMatch(/name is empty/);
    const r2 = mapRow({ N: "X", MC: "", S: "Ontario", E: "", T: "", C: "" }, map);
    expect(r2.errors).toEqual(['"Ontario" is not a US state']);
  });
  it("dedupes on MC, else on name", () => {
    expect(dedupeKey({ name: "Acme Inc.", mc_number: null })).toBe(dedupeKey({ name: "ACME INC", mc_number: null }));
    expect(dedupeKey({ name: "A", mc_number: "1" })).not.toBe(dedupeKey({ name: "A", mc_number: "2" }));
  });
});
