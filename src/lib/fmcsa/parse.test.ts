import { describe, expect, it } from "vitest";
import { extractCarrier, snapshotWarnings, toSnapshot } from "./parse";

const carrier = { legalName: "FAST LANE TRUCKING LLC", dotNumber: 1234567, allowToOperate: "Y", outOfService: "N", commonAuthorityStatus: "A", contractAuthorityStatus: "N", brokerAuthorityStatus: "N", bipdInsuranceOnFile: "750" };

describe("FMCSA parsing", () => {
  it("handles DOT and docket response shapes", () => {
    expect(extractCarrier({ content: { carrier } })?.legalName).toBe("FAST LANE TRUCKING LLC");
    expect(extractCarrier({ content: [{ carrier }] })?.legalName).toBe("FAST LANE TRUCKING LLC");
    expect(extractCarrier({ content: [] })).toBeNull();
    expect(extractCarrier(null)).toBeNull();
  });
  it("maps codes to readable values and flags nothing for a clean carrier", () => {
    const s = toSnapshot(carrier);
    expect(s).toMatchObject({ dot_number: "1234567", allowed_to_operate: "Yes", common_authority_status: "Active", bipd_insurance_on_file: "$750K", out_of_service: "No" });
    expect(snapshotWarnings(s)).toEqual([]);
  });
  it("flags inactive authority, OOS and missing insurance", () => {
    const s = toSnapshot({ ...carrier, allowToOperate: "N", outOfService: "Y", commonAuthorityStatus: "I", bipdInsuranceOnFile: "0" });
    expect(snapshotWarnings(s)).toEqual(["Not allowed to operate", "Out-of-service order", "No active operating authority", "No liability insurance on file"]);
  });
});
