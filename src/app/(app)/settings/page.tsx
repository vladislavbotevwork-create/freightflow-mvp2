import { createClient } from "@/lib/supabase/server";
import { can, requireOrg } from "@/lib/org";
import { teamMembers } from "@/lib/queries";
import { DOC_LABEL, DOC_TYPES, formatDate } from "@/lib/labels";
import { PLANS, seatLimit, type PaidPlan } from "@/lib/billing/plan";
import { stripeConfigured } from "@/lib/billing/stripe";
import { Badge, Button, Card, ErrorNote, PageHeader, Select } from "@/components/ui";
import { cancelInvite, changeRole, removeMember, saveDefaultDocRequirements } from "./actions";
import { openBillingPortal, startCheckout } from "./billing-actions";
import { InviteForm, OrgForm, type OrgData } from "./forms";

export const metadata = { title: "Settings" };

const ROLE_HELP: Record<string, string> = {
  owner: "Everything, including billing", admin: "Everything except removing the owner",
  dispatcher: "Loads, stops, carriers, documents", billing: "Invoices, payments, carrier bills", viewer: "Read-only",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ error?: string; billing?: string }> }) {
  const org = await requireOrg();
  const sp = await searchParams;
  const supabase = await createClient();
  const admin = can.admin(org.role);
  const [{ data: o }, members, { data: invites }, { data: reqs }] = await Promise.all([
    supabase.from("organizations").select("name, mc_number, dot_number, address, phone, email, invoice_prefix, default_terms_days, plan, subscription_status, trial_ends_at").eq("id", org.orgId).single(),
    teamMembers(org.orgId),
    admin ? supabase.from("invitations").select("id, email, role, created_at").eq("org_id", org.orgId).is("accepted_at", null) : Promise.resolve({ data: [] as { id: string; email: string; role: string; created_at: string }[] }),
    supabase.from("doc_requirements").select("doc_type").is("customer_id", null),
  ]);
  const reqSet = new Set((reqs ?? []).map((r) => r.doc_type));
  const seats = seatLimit(o?.plan ?? "trial");
  const used = members.length + (invites ?? []).length;
  const billingReady = stripeConfigured();

  return (
    <>
      <PageHeader title="Settings" subtitle={org.orgName} />
      <div className="mb-4 space-y-2">
        <ErrorNote message={sp.error} />
        {sp.billing === "success" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Thanks! Your subscription is being activated; this page updates within a minute.</p>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Company">{o && <OrgForm org={o as OrgData} editable={admin} />}</Card>

        <div className="space-y-4">
          <Card title={`Team (${used} of ${seats} seats)`}>
            <ul className="divide-y divide-slate-100 text-sm">
              {members.map((m) => (
                <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <div className="font-medium">{m.profile?.full_name || m.profile?.email || "Team member"}{m.user_id === org.userId && <span className="text-slate-500"> (you)</span>}</div>
                    <div className="text-xs text-slate-500">{m.profile?.email} · {ROLE_HELP[m.role]}</div>
                  </div>
                  {admin && m.role !== "owner" && m.user_id !== org.userId ? (
                    <div className="flex items-center gap-2">
                      <form action={changeRole.bind(null, m.user_id)} className="flex gap-1">
                        <Select name="role" defaultValue={m.role} aria-label="Role" className="w-32 py-1">
                          {["admin", "dispatcher", "billing", "viewer"].map((r) => <option key={r} value={r}>{r[0].toUpperCase() + r.slice(1)}</option>)}
                        </Select>
                        <Button variant="secondary" className="px-2 py-1 text-xs">Change</Button>
                      </form>
                      <form action={removeMember.bind(null, m.user_id)}><Button variant="danger" className="px-2 py-1 text-xs">Remove</Button></form>
                    </div>
                  ) : <Badge>{m.role}</Badge>}
                </li>
              ))}
              {(invites ?? []).map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                  <div>
                    <div>{i.email} <Badge tone="amber">invited</Badge></div>
                    <div className="text-xs text-slate-500">{i.role} · sent {formatDate(i.created_at)}</div>
                  </div>
                  <form action={cancelInvite.bind(null, i.id)}><Button variant="ghost" className="px-2 py-1 text-xs">Cancel</Button></form>
                </li>
              ))}
            </ul>
            {admin && <InviteForm />}
          </Card>

          <Card title="Paperwork needed before invoicing">
            <form action={saveDefaultDocRequirements} className="space-y-2 text-sm">
              <p className="text-xs text-slate-500">Default for every customer. You can override it on a customer&apos;s page.</p>
              <div className="grid grid-cols-2 gap-1">
                {DOC_TYPES.map((t) => (
                  <label key={t} className="flex items-center gap-2">
                    <input type="checkbox" name="doc_type" value={t} defaultChecked={reqSet.has(t)} disabled={!admin} /> {DOC_LABEL[t]}
                  </label>
                ))}
              </div>
              {admin && <Button variant="secondary">Save</Button>}
            </form>
          </Card>
        </div>

        <Card title="Plan & billing" className="lg:col-span-2">
          <p className="mb-4 text-sm text-slate-600">
            Current plan: <strong>{o?.plan === "trial" ? "Free trial" : PLANS[o?.plan as PaidPlan]?.label ?? o?.plan}</strong> · status <Badge tone={o?.subscription_status === "active" ? "green" : o?.subscription_status === "past_due" ? "amber" : "slate"}>{o?.subscription_status}</Badge>
            {o?.plan === "trial" && <> · trial ends {formatDate(o?.trial_ends_at)}</>}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(PLANS) as PaidPlan[]).map((p) => (
              <div key={p} className={`rounded-lg p-4 ring-1 ${o?.plan === p ? "ring-brand-600" : "ring-slate-200"}`}>
                <div className="font-semibold">{PLANS[p].label}</div>
                <div className="num text-2xl font-semibold">${PLANS[p].priceUsd}<span className="text-sm font-normal text-slate-500">/mo</span></div>
                <div className="mb-3 text-sm text-slate-500">Up to {PLANS[p].seats} users · unlimited loads</div>
                {admin && billingReady && o?.plan !== p && !(o?.subscription_status === "active" && o?.plan !== "trial") && (
                  <form action={startCheckout}><input type="hidden" name="plan" value={p} /><Button className="w-full">Choose {PLANS[p].label}</Button></form>
                )}
              </div>
            ))}
          </div>
          <div className="mt-4 text-sm">
            {!billingReady && <p className="text-slate-500">Online billing isn&apos;t connected yet.</p>}
            {admin && billingReady && o?.plan !== "trial" && (
              <form action={openBillingPortal}><Button variant="secondary">Change plan, card or cancel</Button></form>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
