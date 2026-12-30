"use client";
import { api } from "@/lib/api";
import { date, num, whatsappUrl } from "@/lib/format";
import type { Receivable } from "@/lib/types";
import { useApp } from "./app-context";
import { useSubmit } from "./ui";

/** Abre WhatsApp con el mensaje listo; al confirmar el envío se programa la próxima fecha. */
export function SendReminder({ item, onSent }: { item: Receivable; onSent: () => void }) {
  const { business, today, refresh, toast } = useApp();
  const { busy, error, run } = useSubmit();
  const url = whatsappUrl(item.phone, business.reminder_template, { nombre: item.customer_name, negocio: business.name, saldo: num(item.balance), vencimiento: date(item.due_date) });
  return (
    <>
      <div className="row">
        {url ? <a className="btn sm wa" href={url} target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a> : <span className="small bad">Falta un teléfono válido</span>}
        <button type="button" className="btn sm" disabled={busy} onClick={() => run(async () => {
          const next = await api.markReminderSent(item.id, today);
          toast(next ? `Enviado. Próximo recordatorio: ${date(next)}` : "Enviado. No se repite");
          onSent(); await refresh();
        })}>Ya lo envié</button>
      </div>
      {error && <span className="small bad" role="alert">{error}</span>}
    </>
  );
}

export const FREQUENCIES: [string, string][] = [["", "No repetir"], ["7", "Cada 7 días"], ["15", "Cada 15 días"], ["30", "Cada 30 días"], ["60", "Cada 60 días"]];
export function FrequencySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const known = FREQUENCIES.some(([v]) => v === value);
  return (
    <div className="row" style={{ flexWrap: "nowrap" }}>
      <select aria-label="Frecuencia" value={known ? value : "x"} onChange={(e) => onChange(e.target.value === "x" ? "10" : e.target.value)}>
        {FREQUENCIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="x">Otra…</option>
      </select>
      {!known && <input type="number" min="1" max="365" required aria-label="Cantidad de días" style={{ width: 80 }} value={value} onChange={(e) => onChange(e.target.value || "0")} />}
    </div>
  );
}
