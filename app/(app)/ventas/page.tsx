"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { newPay, PaymentEditor, payText, resolve, toInput } from "@/components/payments";
import { FrequencySelect } from "@/components/reminder";
import { AuditLine, Empty, Field, FormModal, Head, Modal, Num, Picker, Seg, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { useQueryFlag } from "@/components/use-query-flag";
import { api } from "@/lib/api";
import { addDays, bs, date, downloadCsv, METHOD_LABEL, monthRange, num, round2, SALE_METHODS, searchable, units } from "@/lib/format";
import type { Method, Sale, SaleType } from "@/lib/types";

export default function Ventas() {
  const { business, today } = useApp();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [type, setType] = useState<"all" | SaleType>("all");
  const [method, setMethod] = useState<"" | Method>("");
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<Sale | null>(null);
  useQueryFlag("nuevo", () => setCreating(true));
  const { data, error, reload } = useData(() => api.sales(business.id, ...monthRange(month)), [business.id, month]);
  const live = (data ?? []).filter((s) => !s.voided);
  const sum = (t?: SaleType) => live.filter((s) => !t || s.type === t).reduce((a, s) => a + s.total, 0);
  const rows = (data ?? []).filter((s) => (type === "all" || s.type === type) && (!method || s.methods.includes(method)) && searchable(`${s.number} ${s.customer_name ?? ""} ${s.notes ?? ""}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  return (
    <>
      <Head title="Ventas"><button className="btn primary" onClick={() => setCreating(true)}>Registrar venta</button></Head>
      <Sheet>
        <div className="equation" style={{ paddingTop: 20 }}>
          <div><span className="muted">De contado</span><b>{num(sum("cash"))}</b></div><i>+</i><div><span className="muted">A crédito</span><b>{num(sum("credit"))}</b></div><i>=</i><div><span className="muted">Ventas del mes en Bs</span><b>{num(sum())}</b></div>
        </div>
        <div className="sheet-head">
          <div className="filters">
            <input type="month" aria-label="Mes" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <Seg label="Tipo de venta" value={type} onChange={setType} options={[["all", "Todas"], ["cash", "Contado"], ["credit", "Crédito"]]} />
            <select aria-label="Método de pago" value={method} onChange={(e) => setMethod(e.target.value as Method)}><option value="">Todos los métodos</option>{SALE_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select>
            <input type="search" placeholder="Buscar por cliente o número" aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv(`ventas-${month}`, ["Número", "Fecha", "Tipo", "Cliente", "Métodos", "Base gravada", "Exento", "IVA", "Total", "Anulada"], rows.map((s) => [s.number, date(s.sale_date), s.type === "cash" ? "Contado" : "Crédito", s.customer_name, s.methods.map((m) => METHOD_LABEL[m]).join(", "), s.taxable_base, s.exempt_base, s.iva, s.total, s.voided ? "Sí" : "No"]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={data.length ? "Ninguna venta coincide con los filtros" : "No hay ventas en este mes"}>{!data.length && "Registra la primera o importa tu historial."}</Empty> : (
          <div className="scroll"><table>
            <thead><tr><th>Venta</th><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Método de pago</th><th className="r">IVA</th><th className="r">Total Bs</th></tr></thead>
            <tbody>{shown.map((s) => (
              <tr key={s.id} className={s.voided ? "void" : ""}>
                <td><button className="link" onClick={() => setOpen(s)}>#{s.number}</button></td><td>{date(s.sale_date)}</td><td>{s.customer_name ?? "Sin identificar"}</td>
                <td>{s.voided ? <span className="tag bad">Anulada</span> : <span className={`tag ${s.type === "credit" ? "warn" : "good"}`}>{s.type === "credit" ? "Crédito" : "Contado"}</span>}</td>
                <td>{s.methods.map((m) => METHOD_LABEL[m]).join(", ") || "Sin cobros"}</td><td className="r">{num(s.iva)}</td><td className="r strong">{num(s.total)}</td>
              </tr>))}</tbody>
          </table>{more}</div>
        )}
      </Sheet>
      {creating && <NewSale onClose={() => setCreating(false)} onSaved={reload} />}
      {open && <SaleDetail sale={open} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); reload(); }} />}
    </>
  );
}

type Line = { key: number; product_id: string | null; description: string; quantity: string; unit_price: string; iva_exempt: boolean; stock?: number };
let seq = 0;

function NewSale({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { business, today, refresh, toast } = useApp();
  const { data, error, reload } = useData(async () => { const [products, customers] = await Promise.all([api.products(business.id), api.customers(business.id)]); return { products, customers }; }, [business.id]);
  const [mode, setMode] = useState<SaleType>("cash");
  const [day, setDay] = useState(today);
  const [customer, setCustomer] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [pays, setPays] = useState([newPay()]);
  const [due, setDue] = useState(addDays(today, 30));
  const [remind, setRemind] = useState(addDays(today, 30));
  const [freq, setFreq] = useState("15");
  const [notes, setNotes] = useState("");
  const [adding, setAdding] = useState(false);

  const set = (k: number, v: Partial<Line>) => setLines(lines.map((l) => (l.key === k ? { ...l, ...v } : l)));
  const lineTotal = (l: Line) => round2((Number(l.quantity) || 0) * (Number(l.unit_price) || 0));
  const base = round2(lines.filter((l) => !l.iva_exempt).reduce((a, l) => a + lineTotal(l), 0));
  const exempt = round2(lines.filter((l) => l.iva_exempt).reduce((a, l) => a + lineTotal(l), 0));
  const iva = round2((base * business.iva_rate) / 100);
  const total = round2(base + exempt + iva);
  const resolved = resolve(pays, total, mode === "cash");
  const paid = round2(resolved.reduce((a, p) => a + p.base, 0));
  const pending = round2(total - paid);
  // Misma tolerancia que la base: un céntimo de la moneda usada.
  const tolerance = 0.01 * Math.max(1, ...resolved.map((p) => (p.method === "foreign" ? Number(p.rate) || 1 : 1)));
  // Lo que falta pagar define el tipo: si queda saldo es a crédito y va a Cuentas por cobrar.
  const type: SaleType = total > 0 ? (pending > tolerance ? "credit" : "cash") : mode;
  const chooseType = (t: SaleType) => {
    setMode(t);
    // Al elegir, la última fila vuelve a quedar libre: contado completa el total, crédito deja el saldo pendiente.
    setPays(pays.map((p, i) => (i === pays.length - 1 ? { ...p, amount: "" } : p)));
  };

  const addProduct = (id: string) => {
    const p = data!.products.find((x) => x.id === id)!;
    const at = lines.find((l) => l.product_id === id);
    if (at) set(at.key, { quantity: String(Number(at.quantity) + 1) });
    else setLines([...lines, { key: ++seq, product_id: id, description: p.name, quantity: "1", unit_price: String(p.sale_price), iva_exempt: p.iva_exempt, stock: p.quantity }]);
  };
  const save = async () => {
    if (!lines.length) throw new Error("Agrega al menos un producto o servicio.");
    if (type === "credit" && !customer) throw new Error(`Elige el cliente: queda debiendo ${bs(pending)}.`);
    await api.createSale({
      business_id: business.id, type, sale_date: day, customer_id: customer, notes,
      items: lines.map(({ key, stock, ...l }) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
      payments: toInput(resolved),
      ...(type === "credit" ? { due_date: due, next_reminder_date: remind, reminder_frequency_days: freq } : {}),
    });
    onSaved(); refresh(); toast("Venta registrada"); onClose();
  };
  if (!data) return <Modal title="Registrar venta" onClose={onClose}><div className="dlg-body"><Status error={error} loading onRetry={reload} /></div></Modal>;
  return (
    <>
      <FormModal title="Registrar venta" width={900} submit="Registrar venta" onClose={onClose} onSubmit={save}>
        <div className="row"><Seg label="Tipo de venta" value={type} onChange={chooseType} options={[["cash", "Contado"], ["credit", "Crédito"]]} /></div>
        <div className="grid">
          <Field label="Fecha"><input type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <div className="field" style={{ gridColumn: "span 2" }}>
            <span>{type === "credit" ? "Cliente" : "Cliente (opcional)"}</span>
            <Picker label="Cliente" placeholder="Busca por nombre o cédula" value={customer} onPick={setCustomer} options={data.customers.map((c) => ({ id: c.id, label: c.name, detail: c.id_number ?? "" , search: c.id_number ?? "" }))} />
            <button type="button" className="link small" onClick={() => setAdding(true)}>Agregar cliente nuevo</button>
          </div>
        </div>
        <div className="stack" style={{ gap: 10 }}>
          <h3>Productos</h3>
          <Picker label="Agregar producto" placeholder="Busca por nombre o código y presiona Enter" onPick={addProduct} options={data.products.map((p) => ({ id: p.id, label: p.name, detail: `${p.code}, quedan ${units(p.quantity)}`, search: p.code }))} />
          {lines.length > 0 && <div className="scroll"><table className="lines">
            <thead><tr><th>Descripción</th><th>Cantidad</th><th>Precio sin IVA</th><th>Exento</th><th className="r">Subtotal</th><th /></tr></thead>
            <tbody>{lines.map((l) => (
              <tr key={l.key}>
                <td>{l.product_id ? l.description : <input required aria-label="Descripción" placeholder="Servicio u otro concepto" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} />}</td>
                <td><Num required aria-label="Cantidad" min="0.001" max={l.stock} value={l.quantity} onChange={(quantity) => set(l.key, { quantity })} /></td>
                <td><Num required aria-label="Precio" value={l.unit_price} onChange={(unit_price) => set(l.key, { unit_price })} /></td>
                <td><input type="checkbox" aria-label="Exento de IVA" checked={l.iva_exempt} onChange={(e) => set(l.key, { iva_exempt: e.target.checked })} /></td>
                <td className="r">{num(lineTotal(l))}</td>
                <td><button type="button" className="x" style={{ margin: 0 }} aria-label={`Quitar ${l.description}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>×</button></td>
              </tr>))}</tbody>
          </table></div>}
          <button type="button" className="link" onClick={() => setLines([...lines, { key: ++seq, product_id: null, description: "", quantity: "1", unit_price: "", iva_exempt: false }])}>Agregar concepto fuera del inventario</button>
        </div>
        <div className="totals">
          <div><span>Base gravada</span><span>{num(base)}</span></div>
          {exempt > 0 && <div><span>Exento</span><span>{num(exempt)}</span></div>}
          <div><span>IVA {units(business.iva_rate)}%</span><span>{num(iva)}</span></div>
          <div className="grand"><span>Total</span><span>{bs(total)}</span></div>
        </div>
        <div className="stack" style={{ gap: 12 }}>
          <h3>Pago</h3>
          <p className="muted small">Si el cliente paga menos que el total, la diferencia pasa a Cuentas por cobrar.</p>
          <PaymentEditor rows={pays} onChange={setPays} total={total} fill={mode === "cash"} />
          <div className="totals" aria-live="polite">
            <div><span>Pagado</span><span>{num(paid)}</span></div>
            <div className="grand"><span>{pending < -tolerance ? "Pago de más" : "Por cobrar"}</span><span className={type === "credit" || pending < -tolerance ? "bad" : ""}>{bs(Math.abs(pending) <= tolerance ? 0 : Math.abs(pending))}</span></div>
          </div>
        </div>
        {type === "credit" && <div className="grid">
          <Field label="Vence el"><input type="date" required min={day} value={due} onChange={(e) => { setDue(e.target.value); setRemind(e.target.value); }} /></Field>
          <Field label="Recordar por WhatsApp el"><input type="date" value={remind} onChange={(e) => setRemind(e.target.value)} /></Field>
          <div className="field"><span>Repetir recordatorio</span><FrequencySelect value={freq} onChange={setFreq} /></div>
        </div>}
        <Field label="Notas"><input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </FormModal>
      {adding && <ContactForm table="customers" onClose={() => setAdding(false)} onSaved={(c) => { data.customers.push(c); setCustomer(c.id); }} />}
    </>
  );
}

function SaleDetail({ sale, onClose, onChanged }: { sale: Sale; onClose: () => void; onChanged: () => void }) {
  const { business, refresh, toast } = useApp();
  const { data, error, reload } = useData(async () => { const [items, payments] = await Promise.all([api.saleItems(business.id, sale.id), api.salePayments(business.id, sale.id)]); return { items, payments }; }, [sale.id]);
  const act = useSubmit();
  const voidIt = () => window.confirm(`¿Anular la venta #${sale.number}? Los productos vuelven al inventario y no se puede deshacer.`) && act.run(async () => { await api.voidSale(sale.id); toast("Venta anulada"); refresh(); onChanged(); });
  return (
    <Modal title={`Venta #${sale.number}`} width={720} onClose={onClose}>
      <div className="dlg-body">
        <p>{sale.voided ? "Anulada. " : ""}{sale.type === "cash" ? "De contado" : "A crédito"}, {date(sale.sale_date)}. Cliente: {sale.customer_name ?? "sin identificar"}.</p>
        {!data ? <Status error={error} loading onRetry={reload} /> : <>
          <div className="scroll"><table className="lines"><thead><tr><th>Descripción</th><th className="r">Cantidad</th><th className="r">Precio</th><th className="r">Subtotal</th></tr></thead>
            <tbody>{data.items.map((i) => <tr key={i.id}><td>{i.description}{i.iva_exempt && <span className="muted small"> (exento)</span>}</td><td className="r">{units(i.quantity)}</td><td className="r">{num(i.unit_price)}</td><td className="r">{num(i.line_total)}</td></tr>)}</tbody></table></div>
          <div className="totals"><div><span>Base gravada</span><span>{num(sale.taxable_base)}</span></div><div><span>Exento</span><span>{num(sale.exempt_base)}</span></div><div><span>IVA {units(sale.iva_rate)}%</span><span>{num(sale.iva)}</span></div><div className="grand"><span>Total</span><span>{bs(sale.total)}</span></div></div>
          <div><h3>Pagos</h3>{data.payments.map((p) => <p key={p.id}>{METHOD_LABEL[p.method]}: {payText(p)}{p.reference && `, ref. ${p.reference}`}</p>)}{!data.payments.length && <p className="muted">Sin pago inicial.</p>}{sale.type === "credit" && <p className="muted small">Los abonos posteriores están en Cuentas por cobrar.</p>}</div>
        </>}
        {sale.notes && <p>Notas: {sale.notes}</p>}
        <AuditLine of={sale} />
        {act.error && <div className="notice bad" role="alert">{act.error}</div>}
        {!sale.voided && <div className="dlg-foot"><button className="btn danger" disabled={act.busy} onClick={voidIt}>Anular venta</button></div>}
      </div>
    </Modal>
  );
}
