"use client";
import { useActionState, useState } from "react";
import { addCharge, deleteCharge } from "../actions";
import { Button, Card, ErrorNote, Input, Select } from "@/components/ui";
import { CHARGE_KINDS, KIND_LABEL, SIDE_LABEL } from "@/lib/labels";
import { formatBp, formatCents, type LoadFinancials } from "@/lib/money";

type Row = { id: string; side: "customer" | "carrier" | "other"; kind: string; amount_cents: number; description: string | null };

export function MoneyCard({ loadId, charges, fin, editable }: { loadId: string; charges: Row[]; fin: LoadFinancials; editable: boolean }) {
  const [state, action, pending] = useActionState(addCharge.bind(null, loadId), undefined);
  const [side, setSide] = useState<Row["side"]>("customer");
  const group = (s: Row["side"]) => charges.filter((c) => c.side === s);
  const neg = fin.netProfitCents < 0;
  return (
    <Card title="Money">
      <div className={`mb-4 rounded-md p-3 ${neg ? "bg-red-50" : "bg-slate-50"}`}>
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-slate-600">Net profit</span>
          <span className={`num text-2xl font-semibold ${neg ? "text-red-700" : "text-slate-900"}`}>{formatCents(fin.netProfitCents)}</span>
        </div>
        <div className="mt-1 flex justify-between text-sm text-slate-600">
          <span>Net margin</span><span className={`num font-medium ${neg ? "text-red-700" : ""}`}>{formatBp(fin.netMarginBp)}</span>
        </div>
      </div>
      <dl className="space-y-1 text-sm">
        {(["customer", "carrier", "other"] as const).map((s) => (
          <div key={s} className="border-b border-slate-100 pb-2">
            <div className="flex justify-between font-medium">
              <dt>{SIDE_LABEL[s]}</dt>
              <dd className="num">{formatCents(s === "customer" ? fin.revenueCents : s === "carrier" ? fin.carrierCostCents : fin.otherCostCents)}</dd>
            </div>
            {group(s).map((c) => (
              <div key={c.id} className="flex items-center justify-between pl-3 text-slate-600">
                <span>{KIND_LABEL[c.kind] ?? c.kind}{c.description ? ` · ${c.description}` : ""}</span>
                <span className="flex items-center gap-2">
                  <span className="num">{formatCents(c.amount_cents)}</span>
                  {editable && <button aria-label="Remove charge" className="text-slate-400 hover:text-red-600" onClick={() => deleteCharge(loadId, c.id)}>×</button>}
                </span>
              </div>
            ))}
          </div>
        ))}
        <div className="flex justify-between pt-1"><dt className="text-slate-600">Gross profit (revenue − carrier)</dt><dd className="num">{formatCents(fin.grossProfitCents)} · {formatBp(fin.grossMarginBp)}</dd></div>
        <div className="flex justify-between font-semibold"><dt>Net profit (− other costs)</dt><dd className="num">{formatCents(fin.netProfitCents)}</dd></div>
      </dl>
      {editable && (
        <form action={action} className="mt-4 space-y-2 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-2 gap-2">
            <Select name="side" value={side} onChange={(e) => setSide(e.target.value as Row["side"])} aria-label="Who pays">
              {(["customer", "carrier", "other"] as const).map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
            </Select>
            <Select name="kind" key={side} aria-label="Charge type">
              {CHARGE_KINDS[side].map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </Select>
          </div>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <Input name="description" placeholder="Note (optional)" />
            <Input name="amount" inputMode="decimal" placeholder="0.00" required aria-label="Amount" />
          </div>
          <ErrorNote message={state?.error} />
          <Button variant="secondary" className="w-full" disabled={pending}>Add charge</Button>
        </form>
      )}
      {!editable && <p className="mt-3 text-xs text-slate-500">Charges are locked once a load is invoiced. Void the invoice to change them.</p>}
    </Card>
  );
}
