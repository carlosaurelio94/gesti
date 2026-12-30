"use client";
import { useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-context";
import { Field, Head, Sheet, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";
import { downloadCsv, units } from "@/lib/format";
import { autoMap, ENTITIES, type Field as ImportField, parseRows, readFile } from "@/lib/import";
import { METHOD_LABEL, type Method } from "@/lib/payment-methods";
import type { ImportResult } from "@/lib/types";

const CHUNK = 200;
export default function Importar() {
  const { business, refresh } = useApp();
  const [entity, setEntity] = useState(ENTITIES[0]);
  const [file, setFile] = useState<{ name: string; headers: string[]; rows: unknown[][] } | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [decimal, setDecimal] = useState<"," | ".">(",");
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { busy, error, setError, run } = useSubmit();
  const parsed = useMemo(() => (file ? parseRows(entity, file.rows, map, decimal) : []), [entity, file, map, decimal]);
  const ok = parsed.filter((r) => !r.errors.length), bad = parsed.filter((r) => r.errors.length);
  const reset = () => { setFile(null); setResult(null); setError(null); if (input.current) input.current.value = ""; };
  const choose = (id: string) => { const e = ENTITIES.find((x) => x.id === id)!; setEntity(e); setResult(null); if (file) setMap(autoMap(e, file.headers)); };
  const load = (f: File) => run(async () => {
    setResult(null); setFile(null);
    if (f.size > 10 * 1024 * 1024) throw new Error("El archivo supera 10 MB. Divídelo en partes.");
    const data = await readFile(f);
    setFile({ name: f.name, ...data }); setMap(autoMap(entity, data.headers));
  });
  const send = () => run(async () => {
    const total: ImportResult = { inserted: 0, updated: 0, skipped: 0, errors: [] };
    try {
      for (let i = 0; i < ok.length; i += CHUNK) {
        setProgress(i);
        const part = ok.slice(i, i + CHUNK);
        const r = await api.importRows(business.id, entity.id, part.map((x) => x.data));
        total.inserted += r.inserted; total.updated += r.updated; total.skipped += r.skipped;
        total.errors.push(...r.errors.map((e) => ({ row: part[e.row - 1].line, message: e.message })));
      }
      setFile(null); if (input.current) input.current.value = "";
    } finally { setProgress(null); setResult(total); refresh(); }
  });
  return (
    <>
      <Head title="Importar datos" text="Trae la información de tu sistema anterior desde un CSV o un Excel (.xlsx). Empieza por clientes, proveedores e inventario." />
      <Sheet>
        <div className="sheet-body stack">
          <h2>1. ¿Qué vas a traer?</h2>
          <div className="choice" role="group" aria-label="Qué vas a importar">{ENTITIES.map((e) => <button key={e.id} disabled={busy} aria-pressed={e.id === entity.id} onClick={() => choose(e.id)}>{e.label}</button>)}</div>
          <p className="muted">{entity.hint}</p>
          <div className="row between"><h2>2. Sube tu archivo</h2><button className="link" onClick={() => downloadCsv(`plantilla-${entity.id}`, entity.fields.map((f) => f.label), [entity.fields.map((f) => f.sample)])}>Descargar plantilla de {entity.label.toLowerCase()}</button></div>
          <label className="drop">
            <input ref={input} type="file" accept=".csv,.txt,.tsv,.xlsx" disabled={busy} onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
            <b>{file ? file.name : "Elige un archivo o arrástralo aquí"}</b><span className="muted">{file ? `${units(file.rows.length)} filas leídas` : "CSV o Excel (.xlsx), hasta 10 MB"}</span>
          </label>
          {error && <div className="notice bad" role="alert">{error}</div>}
          {result && <div className={`notice ${result.errors.length ? "" : "good"}`} role="status">
            <b>{units(result.inserted)} creados, {units(result.updated)} actualizados{result.skipped > 0 && `, ${units(result.skipped)} omitidos porque ya existían`}.</b>
            {result.errors.length > 0 && <><p>{units(result.errors.length)} filas no se importaron:</p><ul>{result.errors.slice(0, 20).map((e) => <li key={e.row}>Fila {e.row}: {e.message}</li>)}</ul></>}
          </div>}
        </div>
      </Sheet>
      {file && <>
        <Sheet title="3. Revisa las columnas" actions={<Field label="Los decimales usan"><select value={decimal} onChange={(e) => setDecimal(e.target.value as "," | ".")}><option value=",">Coma (1.234,56)</option><option value=".">Punto (1,234.56)</option></select></Field>}>
          <div className="sheet-body grid">
            {entity.fields.map((f) => <Field key={f.key} label={f.required ? `${f.label} (obligatorio)` : f.label}><select value={map[f.key] ?? -1} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}><option value={-1}>No importar</option>{file.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}</select></Field>)}
          </div>
        </Sheet>
        <Sheet title={`4. ${units(ok.length)} filas listas${bad.length ? `, ${units(bad.length)} con problemas` : ""}`} actions={<div className="row"><button className="btn" disabled={busy} onClick={reset}>Descartar archivo</button><button className="btn primary" disabled={busy || !ok.length} onClick={send}>{progress !== null ? `Importando ${units(progress)} de ${units(ok.length)}…` : `Importar ${units(ok.length)} filas`}</button></div>}>
          <div className="scroll"><table>
            <thead><tr><th>Fila</th>{entity.fields.filter((f) => map[f.key] >= 0).map((f) => <th key={f.key}>{f.label}</th>)}<th>Revisión</th></tr></thead>
            <tbody>{[...bad.slice(0, 10), ...ok.slice(0, 10)].map((r) => <tr key={r.line}><td>{r.line}</td>{entity.fields.filter((f) => map[f.key] >= 0).map((f) => <td key={f.key}>{show(f.kind, r.data[f.key])}</td>)}<td>{r.errors.length ? <span className="bad">{r.errors.join(". ")}</span> : <span className="good">Lista</span>}</td></tr>)}</tbody>
          </table></div>
          <p className="muted small" style={{ padding: "12px 20px" }}>Se muestran hasta 10 filas con problemas y 10 listas. Las filas con problemas no se importan.</p>
        </Sheet>
      </>}
    </>
  );
}
const show = (kind: ImportField["kind"], v: unknown) =>
  kind === "method" ? METHOD_LABEL[v as Method] : kind === "saleType" && v ? (v === "credit" ? "Crédito" : "Contado")
    : typeof v === "boolean" ? (v ? "Sí" : "No") : typeof v === "number" ? units(v) : (v as string);
