"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { csvToObjects } from "@/lib/import/csv";
import { FIELDS, MAX_IMPORT_ROWS, autoMap, mapRow, type FieldKey, type Mapping } from "@/lib/import/companies";
import { Button, Card, ErrorNote } from "@/components/ui";
import { importCompanies, type ImportResult } from "./import-actions";

type Kind = "customer" | "carrier";
const PATH: Record<Kind, string> = { customer: "/customers", carrier: "/carriers" };

export function ImportWizard({ kind }: { kind: Kind }) {
  const [fileName, setFileName] = useState<string>();
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Mapping>({});
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<ImportResult>();
  const [pending, start] = useTransition();

  async function onFile(f: File | undefined) {
    setError(undefined); setResult(undefined);
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) { setError("That's an Excel file. In Excel choose File → Save As → CSV, then upload the CSV."); return; }
    if (f.size > 5 * 1024 * 1024) { setError("The file is larger than 5 MB. Split it into smaller files."); return; }
    const parsed = csvToObjects(await f.text());
    if (parsed.headers.length === 0 || parsed.rows.length === 0) { setError("We couldn't find any rows. The first line must be the column names."); return; }
    if (parsed.rows.length > MAX_IMPORT_ROWS) { setError(`The file has ${parsed.rows.length} rows. Import up to ${MAX_IMPORT_ROWS} at a time.`); return; }
    setFileName(f.name); setHeaders(parsed.headers); setRows(parsed.rows); setMapping(autoMap(parsed.headers));
  }

  const checked = useMemo(() => rows.map((r) => mapRow(r, mapping)), [rows, mapping]);
  const okCount = checked.filter((c) => c.value && c.errors.length === 0).length;
  const badCount = checked.length - okCount;

  function runImport() {
    start(async () => {
      const r = await importCompanies(kind, rows, mapping);
      if (r.error && !r.created) setError(r.error);
      setResult(r);
    });
  }

  if (result && !result.error) {
    return (
      <Card title="Import finished">
        <ul className="space-y-1 text-sm">
          <li><strong>{result.created}</strong> {kind === "carrier" ? "carriers" : "customers"} added{result.contacts ? `, with ${result.contacts} contacts` : ""}.</li>
          {!!result.duplicates && <li>{result.duplicates} skipped because they already exist (same MC number or name).</li>}
          {!!result.invalid?.length && <li>{result.invalid.length} rows skipped because of errors (listed below).</li>}
        </ul>
        {!!result.invalid?.length && <ErrorList items={result.invalid} />}
        <div className="mt-4 flex gap-2">
          <Link href={PATH[kind]} className="text-sm font-medium text-brand-600 hover:underline">Go to {kind === "carrier" ? "carriers" : "customers"}</Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card title="1. Upload a CSV file">
        <p className="mb-3 text-sm text-slate-600">
          Export your {kind === "carrier" ? "carrier" : "customer"} list from your current system, QuickBooks or a spreadsheet as CSV.
          The first row must be the column names. Up to {MAX_IMPORT_ROWS} rows per file.{" "}
          <a href={`/export/template-${kind}`} download className="font-medium text-brand-600 hover:underline">Download a template</a>
        </p>
        <input type="file" accept=".csv,text/csv,.txt" onChange={(e) => onFile(e.target.files?.[0])}
          className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white" />
        {fileName && <p className="mt-2 text-sm text-slate-600">{fileName}: {rows.length} rows, {headers.length} columns</p>}
        <div className="mt-3"><ErrorNote message={error} /></div>
      </Card>

      {headers.length > 0 && (
        <Card title="2. Match your columns">
          <p className="mb-3 text-sm text-slate-600">We matched what we could. Check each field and fix anything that&apos;s wrong.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-3 text-sm">
                <span>{f.label}{f.required && <span className="text-red-600"> *</span>}</span>
                <select value={mapping[f.key] ?? ""} onChange={(e) => setMapping({ ...mapping, [f.key as FieldKey]: e.target.value || undefined })}
                  className="w-48 rounded-md border border-slate-300 px-2 py-1.5 text-sm">
                  <option value="">Don&apos;t import</option>
                  {headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>
        </Card>
      )}

      {headers.length > 0 && (
        <Card title="3. Review and import">
          <p className="mb-3 text-sm">
            <strong>{okCount}</strong> rows ready{badCount > 0 && <>, <span className="text-red-700">{badCount} with problems</span> (they&apos;ll be skipped)</>}.
            Companies you already have (same MC number or name) are skipped automatically.
          </p>
          <div className="mb-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr><th className="py-1 pr-4">Row</th><th className="py-1 pr-4">Name</th><th className="py-1 pr-4">MC</th><th className="py-1 pr-4">City, State</th><th className="py-1 pr-4">Email</th><th className="py-1">Status</th></tr>
              </thead>
              <tbody>
                {checked.slice(0, 10).map((c, i) => (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="py-1 pr-4 text-slate-500">{i + 2}</td>
                    <td className="py-1 pr-4">{c.value?.name}</td>
                    <td className="py-1 pr-4">{c.value?.mc_number}</td>
                    <td className="py-1 pr-4">{[c.value?.city, c.value?.state].filter(Boolean).join(", ")}</td>
                    <td className="py-1 pr-4">{c.value?.email}</td>
                    <td className="py-1">{c.errors.length ? <span className="text-red-700">{c.errors.join("; ")}</span> : <span className="text-emerald-700">OK</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 10 && <p className="mt-1 text-xs text-slate-500">Showing the first 10 of {rows.length} rows.</p>}
          </div>
          {badCount > 0 && <ErrorList items={checked.flatMap((c, i) => (c.errors.length ? [{ row: i + 2, reason: c.errors.join("; ") }] : []))} />}
          <ErrorNote message={result?.error} />
          <Button onClick={runImport} disabled={pending || okCount === 0 || !mapping.name}>
            {pending ? "Importing…" : `Import ${okCount} ${kind === "carrier" ? "carriers" : "customers"}`}
          </Button>
        </Card>
      )}
    </div>
  );
}

function ErrorList({ items }: { items: { row: number; reason: string }[] }) {
  return (
    <details className="mb-4 mt-2 text-sm">
      <summary className="cursor-pointer text-red-700">Show rows with problems ({items.length})</summary>
      <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-slate-700">
        {items.slice(0, 200).map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}
      </ul>
    </details>
  );
}
