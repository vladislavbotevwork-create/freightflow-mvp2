import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Client } from "pg";
import { as, createUser, freshDatabase } from "./db";
import { computeLoadFinancials } from "../../src/lib/money";
import { BRIEF_EXAMPLE } from "../../src/lib/money/fixtures";

let db: Client;
let alice: string, bob: string, vera: string, dan: string, bill: string;
let orgA: string, orgB: string;
let custA: string, carrA: string, loadA: string;

const q = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

beforeAll(async () => {
  db = await freshDatabase();
  alice = await createUser(db, "alice@a.test");
  bob = await createUser(db, "bob@b.test");
  vera = await createUser(db, "vera@a.test");
  dan = await createUser(db, "dan@a.test");
  bill = await createUser(db, "bill@a.test");

  orgA = await as(db, alice, async () => (await q(`select public.create_organization('Alpha Logistics', '123456') as id`))[0].id);
  orgB = await as(db, bob, async () => (await q(`select public.create_organization('Bravo Freight') as id`))[0].id);

  // Alice invites a viewer, a dispatcher and a billing user; they accept.
  await as(db, alice, async () => {
    await q(`select public.invite_member($1, 'vera@a.test', 'viewer')`, [orgA]);
    await q(`select public.invite_member($1, 'DAN@a.test', 'dispatcher')`, [orgA]);
    await q(`select public.invite_member($1, 'bill@a.test', 'billing')`, [orgA]);
  });
  for (const u of [vera, dan, bill]) await as(db, u, () => q(`select public.accept_invitations()`));

  await as(db, alice, async () => {
    custA = (await q(`insert into companies(org_id,type,name,payment_terms_days) values ($1,'customer','Acme Foods',30) returning id`, [orgA]))[0].id;
    carrA = (await q(`insert into companies(org_id,type,name,mc_number) values ($1,'carrier','Fast Trucking','654321') returning id`, [orgA]))[0].id;
    loadA = (await q(`insert into loads(org_id,customer_id,carrier_id,status) values ($1,$2,$3,'booked') returning id`, [orgA, custA, carrA]))[0].id;
    for (const c of BRIEF_EXAMPLE) {
      await q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,$3,$4,$5)`, [orgA, loadA, c.side, c.kind, c.amount_cents]);
    }
  });
}, 60_000);

afterAll(async () => { await db?.end(); });

describe("tenant isolation", () => {
  it("each user only sees their own organization", async () => {
    const a = await as(db, alice, () => q(`select id from organizations`));
    const b = await as(db, bob, () => q(`select id from organizations`));
    expect(a.map((r) => r.id)).toEqual([orgA]);
    expect(b.map((r) => r.id)).toEqual([orgB]);
  });

  it("another tenant cannot read loads, companies, charges, audit", async () => {
    await as(db, bob, async () => {
      for (const t of ["loads", "companies", "load_charges", "audit_events", "memberships", "documents", "invoices"]) {
        const rows = await q(`select * from ${t} where org_id = $1`, [orgA]);
        expect(rows, t).toHaveLength(0);
      }
      expect(await q(`select * from load_financials where load_id = $1`, [loadA])).toHaveLength(0);
    });
  });

  it("another tenant cannot write into or modify a foreign org", async () => {
    await expect(as(db, bob, () => q(`insert into loads(org_id) values ($1)`, [orgA]))).rejects.toThrow(/row-level security/);
    const upd = await as(db, bob, async () => (await db.query(`update loads set notes='hacked' where id=$1`, [loadA])).rowCount);
    expect(upd).toBe(0);
    const del = await as(db, bob, async () => (await db.query(`delete from companies where id=$1`, [custA])).rowCount);
    expect(del).toBe(0);
  });

  it("cannot reference another tenant's customer even in own org", async () => {
    await expect(as(db, bob, () => q(`insert into loads(org_id, customer_id) values ($1,$2)`, [orgB, custA]))).rejects.toThrow(/foreign key/);
  });

  it("anonymous users see nothing", async () => {
    await expect(as(db, null, () => q(`select * from loads`))).rejects.toThrow(/permission denied/);
  });

  it("storage: cannot upload into another org's folder", async () => {
    await expect(as(db, bob, () => q(`insert into storage.objects(bucket_id, name) values ('documents', $1)`, [`${orgA}/${loadA}/x.pdf`])))
      .rejects.toThrow(/row-level security/);
    await as(db, dan, () => q(`insert into storage.objects(bucket_id, name) values ('documents', $1)`, [`${orgA}/${loadA}/pod.pdf`]));
    expect(await as(db, bob, () => q(`select * from storage.objects`))).toHaveLength(0);
  });
});

describe("roles", () => {
  it("viewer can read but not write", async () => {
    expect(await as(db, vera, () => q(`select id from loads`))).toHaveLength(1);
    await expect(as(db, vera, () => q(`insert into companies(org_id,type,name) values ($1,'customer','X')`, [orgA]))).rejects.toThrow(/row-level security/);
  });

  it("members cannot change billing/plan columns or create memberships directly", async () => {
    await expect(as(db, alice, () => q(`update organizations set plan='business' where id=$1`, [orgA]))).rejects.toThrow(/permission denied/);
    await expect(as(db, alice, () => q(`insert into memberships(org_id,user_id,role) values ($1,$2,'owner')`, [orgA, bob]))).rejects.toThrow(/permission denied/);
    await as(db, alice, () => q(`update organizations set name='Alpha Logistics LLC' where id=$1`, [orgA]));
  });

  it("non-admins cannot invite; seat limit enforced", async () => {
    await expect(as(db, dan, () => q(`select public.invite_member($1,'x@a.test','viewer')`, [orgA]))).rejects.toThrow(/forbidden/);
    // trial = 6 seats; 4 members exist
    await as(db, alice, () => q(`select public.invite_member($1,'e5@a.test','viewer')`, [orgA]));
    await as(db, alice, () => q(`select public.invite_member($1,'e6@a.test','viewer')`, [orgA]));
    await expect(as(db, alice, () => q(`select public.invite_member($1,'e7@a.test','viewer')`, [orgA]))).rejects.toThrow(/seat limit/);
  });

  it("audit log is append-only for users", async () => {
    const n = await as(db, alice, async () => (await q(`select count(*)::int n from audit_events where load_id=$1`, [loadA]))[0].n);
    expect(n).toBeGreaterThanOrEqual(5);
    await expect(as(db, alice, () => q(`delete from audit_events`))).rejects.toThrow(/permission denied/);
    await expect(as(db, alice, () => q(`insert into audit_events(org_id, entity, action) values ($1,'x','y')`, [orgA]))).rejects.toThrow(/permission denied/);
  });
});

describe("money parity and load-to-cash", () => {
  it("SQL view matches the TypeScript money engine", async () => {
    const js = computeLoadFinancials(BRIEF_EXAMPLE);
    const [row] = await as(db, alice, () => q(`select * from load_financials where load_id=$1`, [loadA]));
    expect(Number(row.revenue_cents)).toBe(js.revenueCents);
    expect(Number(row.carrier_cost_cents)).toBe(js.carrierCostCents);
    expect(Number(row.other_cost_cents)).toBe(js.otherCostCents);
    expect(Number(row.gross_profit_cents)).toBe(js.grossProfitCents);
    expect(Number(row.net_profit_cents)).toBe(js.netProfitCents);
  });

  it("rejects fractional or invalid charges", async () => {
    await expect(as(db, alice, () => q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'customer','linehaul',-100)`, [orgA, loadA]))).rejects.toThrow(/check/);
    await expect(as(db, alice, () => q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'customer','admin',100)`, [orgA, loadA]))).rejects.toThrow(/check/);
  });

  it("invoice requires delivered status, required docs and billing role", async () => {
    await expect(as(db, bill, () => q(`select public.issue_invoice($1)`, [loadA]))).rejects.toThrow(/must be delivered/);
    await as(db, dan, () => q(`update loads set status='delivered' where id=$1`, [loadA]));
    await expect(as(db, bill, () => q(`select public.issue_invoice($1)`, [loadA]))).rejects.toThrow(/missing required documents: bol, pod/);
    await as(db, dan, async () => {
      await q(`insert into documents(org_id,load_id,type,file_name,storage_path) values ($1,$2,'pod','pod.pdf',$3)`, [orgA, loadA, `${orgA}/${loadA}/pod.pdf`]);
      await q(`insert into documents(org_id,load_id,type,file_name,storage_path) values ($1,$2,'bol','bol.pdf',$3)`, [orgA, loadA, `${orgA}/${loadA}/bol.pdf`]);
    });
    await expect(as(db, dan, () => q(`select public.issue_invoice($1)`, [loadA]))).rejects.toThrow(/forbidden/);
    const invId = await as(db, bill, async () => (await q(`select public.issue_invoice($1, '2026-12-01') as id`, [loadA]))[0].id);
    const [inv] = await as(db, bill, () => q(`select * from invoice_balances where invoice_id=$1`, [invId]));
    expect(inv.number).toBe("INV-1001");
    expect(Number(inv.total_cents)).toBe(360000);
    expect(inv.due_on.toISOString().slice(0, 10)).toBe("2026-12-31");
    expect(inv.status).toBe("open");
    const [l] = await as(db, alice, () => q(`select status from loads where id=$1`, [loadA]));
    expect(l.status).toBe("invoiced");
    // second invoice for same load is blocked
    await expect(as(db, bill, () => q(`select public.issue_invoice($1)`, [loadA]))).rejects.toThrow(/must be delivered/);
  });

  it("payments move the load to paid, partial stays invoiced", async () => {
    const [inv] = await as(db, bill, () => q(`select id from invoices where load_id=$1`, [loadA]));
    await as(db, bill, () => q(`insert into invoice_payments(org_id,invoice_id,amount_cents) values ($1,$2,100000)`, [orgA, inv.id]));
    let [l] = await as(db, alice, () => q(`select status from loads where id=$1`, [loadA]));
    expect(l.status).toBe("invoiced");
    await as(db, bill, () => q(`insert into invoice_payments(org_id,invoice_id,amount_cents) values ($1,$2,260000)`, [orgA, inv.id]));
    [l] = await as(db, alice, () => q(`select status from loads where id=$1`, [loadA]));
    expect(l.status).toBe("paid");
    const [b] = await as(db, alice, () => q(`select status, balance_cents from invoice_balances where invoice_id=$1`, [inv.id]));
    expect(b.status).toBe("paid");
    expect(Number(b.balance_cents)).toBe(0);
  });

  it("customer-specific doc requirements replace the default", async () => {
    const load2 = await as(db, alice, async () => {
      await q(`insert into doc_requirements(org_id, customer_id, doc_type) values ($1,$2,'pod')`, [orgA, custA]);
      return (await q(`insert into loads(org_id,customer_id,status) values ($1,$2,'delivered') returning id`, [orgA, custA]))[0].id;
    });
    const [s] = await as(db, alice, () => q(`select missing_docs from load_doc_status where load_id=$1`, [load2]));
    expect(s.missing_docs).toEqual("{pod}");
  });

  it("load numbers are sequential per org", async () => {
    const n = await as(db, bob, async () => (await q(`insert into loads(org_id) values ($1) returning load_number`, [orgB]))[0].load_number);
    expect(Number(n)).toBe(1001);
  });
});

describe("integrity guards", () => {
  it("users cannot insert invoices directly or change totals", async () => {
    await expect(as(db, bill, () => q(`insert into invoices(org_id,load_id,customer_id,number,due_on,total_cents) values ($1,$2,$3,'X-1',current_date,1)`, [orgA, loadA, custA]))).rejects.toThrow(/permission denied/);
    await expect(as(db, bill, () => q(`update invoices set total_cents = 1 where load_id=$1`, [loadA]))).rejects.toThrow(/permission denied/);
  });

  it("cannot mark a load invoiced or paid without an invoice", async () => {
    const id = await as(db, alice, async () => (await q(`insert into loads(org_id,customer_id,status) values ($1,$2,'delivered') returning id`, [orgA, custA]))[0].id);
    await expect(as(db, dan, () => q(`update loads set status='paid' where id=$1`, [id]))).rejects.toThrow(/requires an active invoice/);
  });

  it("charges are locked while an invoice is active", async () => {
    await expect(as(db, alice, () => q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'customer','fuel',100)`, [orgA, loadA]))).rejects.toThrow(/locked/);
  });
});

describe("carrier insurance, trucks, load people", () => {
  let truck1: string, carrB: string, loadP: string;

  it("adds insurance and trucks; another tenant can't see them", async () => {
    await as(db, dan, async () => {
      await q(`insert into carrier_insurance(org_id,company_id,coverage,insurer_name,expires_on) values ($1,$2,'auto_liability','Progressive','2027-01-31')`, [orgA, carrA]);
      truck1 = (await q(`insert into trucks(org_id,carrier_id,unit_number,vin,plate,plate_state,insurance_expires_on) values ($1,$2,'101','1XKYD49X0LJ123456','ABC123','TX','2027-03-01') returning id`, [orgA, carrA]))[0].id;
    });
    await as(db, bob, async () => {
      for (const t of ["carrier_insurance", "trucks", "carrier_documents", "load_dispatchers", "truck_duplicates"]) {
        expect(await q(`select * from ${t} where org_id = $1`, [orgA]), t).toHaveLength(0);
      }
    });
    await expect(as(db, vera, () => q(`insert into trucks(org_id,carrier_id,unit_number) values ($1,$2,'9')`, [orgA, carrA]))).rejects.toThrow(/row-level security/);
    await expect(as(db, bob, () => q(`insert into trucks(org_id,carrier_id,unit_number) values ($1,$2,'9')`, [orgB, carrA]))).rejects.toThrow(/foreign key/);
  });

  it("trucks only on carriers", async () => {
    await expect(as(db, alice, () => q(`insert into trucks(org_id,carrier_id,unit_number) values ($1,$2,'1')`, [orgA, custA]))).rejects.toThrow(/only be added to carriers/);
  });

  it("flags the same VIN under another carrier", async () => {
    await as(db, alice, async () => {
      carrB = (await q(`insert into companies(org_id,type,name) values ($1,'carrier','Other Trucking') returning id`, [orgA]))[0].id;
      await q(`insert into trucks(org_id,carrier_id,unit_number,vin) values ($1,$2,'7','1XKYD49X0LJ123456')`, [orgA, carrB]);
      const d = await q(`select * from truck_duplicates where truck_id = $1`, [truck1]);
      expect(d).toHaveLength(1);
      expect(d[0].other_carrier_id).toBe(carrB);
      expect(d[0].match_on).toBe("vin");
    });
  });

  it("load people must be team members; main dispatcher is auto-added", async () => {
    await expect(as(db, alice, () => q(`insert into loads(org_id,customer_id,main_dispatcher_id) values ($1,$2,$3)`, [orgA, custA, bob]))).rejects.toThrow(/member of your team/);
    await expect(as(db, alice, () => q(`insert into loads(org_id,customer_id,carrier_booked_by_id) values ($1,$2,$3)`, [orgA, custA, bob]))).rejects.toThrow(/member of your team/);
    loadP = await as(db, alice, async () => (await q(`insert into loads(org_id,customer_id,carrier_id,main_dispatcher_id,rep_user_id,carrier_booked_by_id,truck_id) values ($1,$2,$3,$4,$5,$4,$6) returning id`, [orgA, custA, carrA, dan, alice, truck1]))[0].id);
    const rows = await as(db, alice, () => q(`select user_id from load_dispatchers where load_id = $1`, [loadP]));
    expect(rows.map((r) => r.user_id)).toEqual([dan]);
    await expect(as(db, alice, () => q(`insert into load_dispatchers(org_id,load_id,user_id) values ($1,$2,$3)`, [orgA, loadP, bob]))).rejects.toThrow(/member of your team/);
    await as(db, alice, () => q(`insert into load_dispatchers(org_id,load_id,user_id) values ($1,$2,$3)`, [orgA, loadP, vera]));
    await expect(as(db, bob, () => q(`insert into load_dispatchers(org_id,load_id,user_id) values ($1,$2,$3)`, [orgA, loadP, bob]))).rejects.toThrow(/row-level security|member of your team/);
  });

  it("truck must match the carrier; changing carrier clears the truck", async () => {
    await expect(as(db, alice, () => q(`insert into loads(org_id,customer_id,carrier_id,truck_id) values ($1,$2,$3,$4)`, [orgA, custA, carrB, truck1]))).rejects.toThrow(/different carrier/);
    await as(db, alice, () => q(`update loads set carrier_id = $2 where id = $1`, [loadP, carrB]));
    const r = await as(db, alice, () => q(`select truck_id from loads where id = $1`, [loadP]));
    expect(r[0].truck_id).toBeNull();
  });

  it("customer account owner must be on the team", async () => {
    await expect(as(db, alice, () => q(`update companies set account_owner_id = $2 where id = $1`, [custA, bob]))).rejects.toThrow(/member of your team/);
    await as(db, alice, () => q(`update companies set account_owner_id = $2, category = 'manufacturer', lead_source = 'referral' where id = $1`, [custA, dan]));
  });

  it("carrier files must live under the carrier's folder", async () => {
    await expect(as(db, alice, () => q(`insert into carrier_documents(org_id,company_id,type,file_name,storage_path) values ($1,$2,'coi','a.pdf',$3)`, [orgA, carrA, `${orgA}/x/a.pdf`]))).rejects.toThrow(/check constraint/);
    await as(db, alice, () => q(`insert into carrier_documents(org_id,company_id,type,file_name,storage_path) values ($1,$2,'coi','a.pdf',$3)`, [orgA, carrA, `${orgA}/carriers/${carrA}/a.pdf`]));
  });
});

describe("load search and warehouse stops", () => {
  let lw: string;
  beforeAll(async () => {
    await as(db, alice, async () => {
      lw = (await q(`insert into loads(org_id,customer_id,carrier_id,po_number) values ($1,$2,$3,'PO-77') returning id`, [orgA, custA, carrA]))[0].id;
      await q(`insert into stops(org_id,load_id,seq,type,city,state,reference_number,window_start) values ($1,$2,1,'pickup','Dallas','TX','PU-5521','2026-12-10T15:00:00Z')`, [orgA, lw]);
      await q(`insert into stops(org_id,load_id,seq,type,city,state,facility,warehouse_service,pallets,storage_days) values ($1,$2,2,'warehouse','Memphis','TN','Acme Cross-Dock','cross_dock',22,3)`, [orgA, lw]);
      await q(`insert into stops(org_id,load_id,seq,type,city,state,reference_number) values ($1,$2,3,'delivery','Atlanta','GA','DEL-9')`, [orgA, lw]);
      await q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'other','transload',45000),($1,$2,'customer','storage',30000)`, [orgA, lw]);
    });
  });
  const search = (u: string, args: string, params: unknown[]) => as(db, u, async () => (await q(`select * from search_loads(${args})`, params)).map((r) => r.search_loads));

  it("finds by reference numbers, names, cities and filters", async () => {
    expect(await search(alice, "p_q => $1", ["PU-5521"])).toEqual([lw]);
    expect(await search(alice, "p_q => $1", ["del-9"])).toEqual([lw]);
    expect(await search(alice, "p_q => $1", ["acme cross"])).toEqual([lw]);
    expect(await search(alice, "p_q => $1", ["654321"])).toContain(lw); // carrier MC
    expect(await search(alice, "p_origin => 'TX', p_destination => 'atl'", [])).toEqual([lw]);
    expect(await search(alice, "p_warehouse => true", [])).toEqual([lw]);
    expect(await search(alice, "p_warehouse => false", [])).not.toContain(lw);
    expect(await search(alice, "p_pickup_from => '2026-12-10', p_pickup_to => '2026-12-10'", [])).toEqual([lw]);
    expect(await search(alice, "p_pickup_from => '2026-12-11'", [])).toEqual([]);
    expect(await search(alice, "p_q => $1", ["%"])).toEqual([]);
  });

  it("another tenant finds nothing", async () => {
    expect(await search(bob, "p_q => $1", ["PU-5521"])).toEqual([]);
    expect(await search(bob, "", [])).not.toContain(lw);
  });

  it("warehouse fields only on warehouse stops; other-side kinds limited", async () => {
    await expect(as(db, alice, () => q(`insert into stops(org_id,load_id,seq,type,city,state,warehouse_service) values ($1,$2,9,'pickup','X','TX','storage')`, [orgA, lw]))).rejects.toThrow(/check constraint/);
    await expect(as(db, alice, () => q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'other','fuel',100)`, [orgA, lw]))).rejects.toThrow(/check constraint/);
    await expect(as(db, alice, () => q(`insert into load_charges(org_id,load_id,side,kind,amount_cents) values ($1,$2,'customer','expense',100)`, [orgA, lw]))).rejects.toThrow(/check constraint/);
  });
});
