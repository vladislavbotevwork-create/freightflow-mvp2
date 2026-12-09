import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "admin" | "dispatcher" | "billing" | "viewer";

export interface OrgContext {
  userId: string;
  email: string;
  orgId: string;
  orgName: string;
  role: Role;
  plan: string;
  subscriptionStatus: string;
  trialEndsAt: string;
}

/** Current user + selected organization. Redirects to login / onboarding when missing. */
export const requireOrg = cache(async (): Promise<OrgContext> => {
  const supabase = await createClient();
  const { data: claimData } = await supabase.auth.getClaims();
  const claims = claimData?.claims;
  if (!claims?.sub) redirect("/login");
  const user = { id: claims.sub, email: (claims.email as string | undefined) ?? "" };
  const { data: memberships } = await supabase
    .from("memberships")
    .select("role, org_id, organizations(name, plan, subscription_status, trial_ends_at)")
    .eq("user_id", user.id);
  if (!memberships || memberships.length === 0) redirect("/onboarding");
  const wanted = (await cookies()).get("ff_org")?.value;
  const m = memberships.find((x) => x.org_id === wanted) ?? memberships[0];
  const org = m.organizations as unknown as { name: string; plan: string; subscription_status: string; trial_ends_at: string };
  return {
    userId: user.id, email: user.email ?? "", orgId: m.org_id, orgName: org.name, role: m.role as Role,
    plan: org.plan, subscriptionStatus: org.subscription_status, trialEndsAt: org.trial_ends_at,
  };
});

export const can = {
  editLoads: (r: Role) => ["owner", "admin", "dispatcher"].includes(r),
  editCharges: (r: Role) => ["owner", "admin", "dispatcher", "billing"].includes(r),
  upload: (r: Role) => r !== "viewer",
  bill: (r: Role) => ["owner", "admin", "billing"].includes(r),
  editCompanies: (r: Role) => r !== "viewer",
  admin: (r: Role) => ["owner", "admin"].includes(r),
};
