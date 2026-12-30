"use client";
import { cur, num, round2 } from "@/lib/format";
import { METHOD_LABEL, METHODS, methodsFor, type Method } from "@/lib/payment-methods";
import type { PaymentInput } from "@/lib/types";
import { useApp } from "./app-context";
import { Field, Num } from "./ui";

/** `currency` vacío = bolívares. */
export type PayRow = { key: number; method: Method; currency: string; rate: string; amount: string; reference: string };
let seq = 0;
export const newPay = (init: Partial<PayRow> = {}): PayRow => ({ method: "cash", currency: "", rate: "", amount: "", reference: "", ...init, key: ++seq });

const rateOf = (r: PayRow) => (r.currency || r.method === "foreign" ? Number(r.rate) || 0 : 1);
/** Un monto vacío en la última fila toma lo que falta para llegar al total. */
export function resolve(rows: PayRow[], total: number, fill: boolean) {
  let sum = 0;
  return rows.map((r, i) => {
    let amount = Number(r.amount) || 0;
    if (!r.amount && fill && i === rows.length - 1 && rateOf(r) > 0) amount = Math.max(0, round2((total - sum) / rateOf(r)));
    const base = round2(amount * rateOf(r));
    sum = round2(sum + base);
    return { ...r, value: amount, base };
  });
}
export const toInput = (rows: ReturnType<typeof resolve>): PaymentInput[] =>
  rows.filter((r) => r.value > 0).map((r) => ({
    method: r.method, amount: r.value, reference: r.reference,
    ...(r.method === "foreign" ? { currency_code: r.currency, exchange_rate: Number(r.rate) } : {}),
  }));

/**
 * Sin `currency`, cada fila paga en bolívares o en la divisa que se elija (cobros).
 * Con `currency`, `total` y los montos van en la moneda de ese documento sin importar el método (pagos de una compra).
 */
export function PaymentEditor({ rows, onChange, total, fill, single, currency }: { rows: PayRow[]; onChange: (r: PayRow[]) => void; total: number; fill: boolean; single?: boolean; currency?: string }) {
  const { currencies } = useApp();
  const methods = currency ? methodsFor(currency) : METHODS;
  const done = resolve(rows, total, fill);
  const set = (k: number, v: Partial<PayRow>) => onChange(rows.map((r) => (r.key === k ? { ...r, ...v } : r)));
  const setCurrency = (k: number, code: string) => set(k, { method: "foreign", currency: code, rate: String(currencies.find((c) => c.code === code)?.rate ?? "") });
  const setMethod = (r: PayRow, m: Method) => {
    if (m === r.method) return;
    if (currency) set(r.key, { method: m });
    else if (m === "foreign") setCurrency(r.key, currencies[0]?.code ?? "");
    else set(r.key, { method: m, currency: "", rate: "" });
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      {done.map((r) => (
        <div className="pay" key={r.key}>
          <div className="chips" role="group" aria-label="Método de pago">
            {methods.map((m) => <button type="button" key={m} aria-pressed={r.method === m} onClick={() => setMethod(r, m)}>{METHOD_LABEL[m]}</button>)}
          </div>
          <div className="in">
            {!currency && r.method === "foreign" && <Field label="Moneda"><select required value={r.currency} onChange={(e) => setCurrency(r.key, e.target.value)}>{currencies.map((c) => <option key={c.id}>{c.code}</option>)}</select></Field>}
            {(r.currency || r.method === "foreign") && <Field label={currency ? "Tasa de hoy (Bs)" : "Tasa (Bs)"}><Num required min="0.000001" value={r.rate} onChange={(rate) => set(r.key, { rate })} /></Field>}
            <Field label={r.currency || r.method === "foreign" ? `Monto en ${r.currency || "divisa"}` : "Monto en Bs"} hint={(r.currency || r.method === "foreign") && r.base > 0 ? `= Bs ${num(r.base)}` : undefined}>
              <Num required={!!currency} min={currency ? "0.01" : undefined} max={currency ? total : undefined} value={r.amount} placeholder={r.value ? num(r.value) : "0,00"} onChange={(amount) => set(r.key, { amount })} />
            </Field>
            {r.method !== "cash" && <Field label="Referencia"><input value={r.reference} placeholder="Opcional" onChange={(e) => set(r.key, { reference: e.target.value })} /></Field>}
          </div>
          {!single && rows.length > 1 && <button type="button" className="btn sm danger" onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>Quitar</button>}
        </div>
      ))}
      {!single && <button type="button" className="link" onClick={() => onChange([...done.map(({ value, base, ...r }) => ({ ...r, amount: r.amount || (value ? String(value) : "") })), newPay()])}>Dividir en otro método de pago</button>}
    </div>
  );
}

export const payText = (p: { currency_code: string; amount: number; amount_base: number; exchange_rate: number }) =>
  p.currency_code === "VES" ? cur(p.amount, "VES") : `${cur(p.amount, p.currency_code)} a ${num(p.exchange_rate)} = ${cur(p.amount_base, "VES")}`;
