"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { Currency } from "@/lib/types";
import { useApp } from "./app-context";
import { Field, FormModal, Num } from "./ui";

type Draft = { id: string | null; code: string; name: string; symbol: string; rate: string; removed?: boolean };
const draft = (c: Currency): Draft => ({ id: c.id, code: c.code, name: c.name, symbol: c.symbol, rate: c.rate ? String(c.rate) : "" });

/** Tasas y monedas personalizadas. Las operaciones ya registradas conservan la tasa con la que se hicieron. */
export function RatesModal({ onClose }: { onClose: () => void }) {
  const { business, currencies, refresh, toast } = useApp();
  const [rows, setRows] = useState(() => currencies.map(draft));
  const set = (i: number, v: Partial<Draft>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...v } : r)));
  const save = async () => {
    for (const r of rows) {
      if (r.removed) { if (r.id) await api.remove("currencies", r.id); continue; }
      const old = currencies.find((c) => c.id === r.id);
      const v = { code: r.code.trim().toUpperCase(), name: r.name.trim(), symbol: r.symbol, rate: r.rate ? Number(r.rate) : null };
      if (!old || old.code !== v.code || old.name !== v.name || old.rate !== v.rate) await api.save("currencies", business.id, r.id, v);
    }
    await refresh(); toast("Tasas guardadas"); onClose();
  };
  return (
    <FormModal title="Tasas de cambio" submit="Guardar tasas" onClose={onClose} onSubmit={save}>
      <p className="muted">Cuántos bolívares vale una unidad de cada moneda. Lo ya registrado conserva su tasa original.</p>
      {rows.map((r, i) => !r.removed && (
        <div className="row" key={r.id ?? `n${i}`} style={{ alignItems: "end", flexWrap: "nowrap" }}>
          <Field label="Código"><input required pattern="[A-Za-z0-9]{2,8}" title="2 a 8 letras o números" value={r.code} onChange={(e) => set(i, { code: e.target.value.toUpperCase() })} style={{ width: 84 }} /></Field>
          <Field label="Nombre"><input required value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></Field>
          <Field label="Bs por unidad"><Num value={r.rate} min="0.000001" onChange={(rate) => set(i, { rate })} /></Field>
          <button type="button" className="btn danger" aria-label={`Quitar ${r.code}`} onClick={() => set(i, { removed: true })}>Quitar</button>
        </div>
      ))}
      <button type="button" className="link" onClick={() => setRows([...rows, { id: null, code: "", name: "", symbol: "", rate: "" }])}>Agregar otra moneda</button>
    </FormModal>
  );
}
