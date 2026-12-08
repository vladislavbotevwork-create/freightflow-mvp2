"use client";
import { useActionState } from "react";
import { deleteDocument, setDocumentStatus, uploadDocument } from "../actions";
import { Badge, Button, Card, ErrorNote, Input, Select } from "@/components/ui";
import { DOC_LABEL, DOC_TYPES, formatDate, type DocType } from "@/lib/labels";

type Doc = { id: string; type: DocType; status: "received" | "approved" | "rejected"; file_name: string; uploaded_at: string; url: string | null };

export function DocumentsCard({ loadId, docs, missing, canUpload, canDelete }: { loadId: string; docs: Doc[]; missing: DocType[]; canUpload: boolean; canDelete: boolean }) {
  const [state, action, pending] = useActionState(uploadDocument.bind(null, loadId), undefined);
  return (
    <Card title="Documents">
      {missing.length > 0 ? (
        <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Needed to invoice: {missing.map((d) => DOC_LABEL[d]).join(", ")}</p>
      ) : (
        <p className="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Required paperwork is complete.</p>
      )}
      <ul className="divide-y divide-slate-100 text-sm">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <div className="font-medium">{DOC_LABEL[d.type]} {d.status !== "received" && <Badge tone={d.status === "approved" ? "green" : "red"}>{d.status}</Badge>}</div>
              {d.url ? <a href={d.url} target="_blank" rel="noreferrer" className="block truncate text-xs text-brand-700 hover:underline">{d.file_name}</a> : <span className="block truncate text-xs text-slate-500">{d.file_name}</span>}
              <span className="text-xs text-slate-400">{formatDate(d.uploaded_at)}</span>
            </div>
            {canUpload && (
              <div className="flex shrink-0 gap-1 text-xs">
                {d.status !== "approved" && <button className="text-emerald-700 hover:underline" onClick={() => setDocumentStatus(loadId, d.id, "approved")}>Approve</button>}
                {d.status !== "rejected" && <button className="text-amber-700 hover:underline" onClick={() => setDocumentStatus(loadId, d.id, "rejected")}>Reject</button>}
                {canDelete && <button className="text-red-700 hover:underline" onClick={() => confirmDelete(() => deleteDocument(loadId, d.id))}>Delete</button>}
              </div>
            )}
          </li>
        ))}
        {docs.length === 0 && <li className="py-3 text-slate-500">No documents yet.</li>}
      </ul>
      {canUpload && (
        <form action={action} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
          <Select name="type" defaultValue={missing[0] ?? "rate_confirmation"} aria-label="Document type">
            {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_LABEL[t]}</option>)}
          </Select>
          <Input type="file" name="file" accept="application/pdf,image/*" required aria-label="File" />
          <ErrorNote message={state?.error} />
          <Button variant="secondary" className="w-full" disabled={pending}>{pending ? "Uploading…" : "Upload"}</Button>
        </form>
      )}
    </Card>
  );
}

function confirmDelete(fn: () => void) {
  // window.confirm is acceptable inside the app (not inside sandboxed previews)
  if (typeof window !== "undefined" && window.confirm("Delete this document? This can't be undone.")) fn();
}
