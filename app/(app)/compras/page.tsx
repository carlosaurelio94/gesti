"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { AuditLine, Empty, Field, FormModal, Head, Modal, Num, Picker, Seg, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { useQueryFlag } from "@/components/use-query-flag";
import { api, INVOICE_ACCEPT, invoiceError } from "@/lib/api";
import { addDays, bs, cur, date, downloadCsv, dueLabel, METHOD_LABEL, monthRange, num, round2, searchable, units } from "@/lib/format";
import type { Method, Purchase } from "@/lib/types";

const COPY = "var(--yellow)";
const methodsFor = (code: string): Method[] => (code === "VES" ? ["transfer", "mobile", "cash", "card"] : ["foreign", "transfer", "mobile", "cash", "card"]);

export default function Compras() {
  const { business, today } = useApp();
  const [view, setView] = useState<"open" | "all">("open");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  useQueryFlag("nuevo", () => setCreating(true));
  useQueryFlag("ver", setOpenId);
  const { data, error, reload } = useData(() => (view === "open" ? api.payables(business.id) : api.purchases(business.id, ...monthRange(month))), [business.id, view, month]);
  const rows = (data ?? []).filter((p) => searchable(`${p.supplier_name} ${p.invoice_number ?? ""} ${p.number}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  const owed = (filter: (p: Purchase) => boolean) => {
    const by = new Map<string, number>();
    (data ?? []).filter(filter).forEach((p) => by.set(p.currency_code, (by.get(p.currency_code) ?? 0) + p.balance));
    return [...by].map(([c, v]) => cur(v, c)).join(" + ") || bs(0);
  };
  const open = rows.find((p) => p.id === openId) ?? data?.find((p) => p.id === openId);
  const soon = addDays(today, business.payable_alert_days);
  const badge = (p: Purchase) => p.voided ? <span className="tag bad">Anulada</span> : p.balance <= 0 ? <span className="tag good">Pagada</span>
    : <span className={`tag ${p.due_date <= today ? "bad" : p.due_date <= soon ? "warn" : ""}`}>{dueLabel(p.due_date, today)}</span>;
  return (
    <>
      <Head title="Compras"><button className="btn primary" onClick={() => setCreating(true)}>Registrar compra</button></Head>
      <Sheet copy={COPY}>
        {view === "open" && data && data.length > 0 && <div className="sheet-head row" style={{ gap: 40, justifyContent: "start", paddingBottom: 4 }}>
          <div><span className="muted">Vencido o vence hoy</span><h2 className="num" style={{ textAlign: "left" }}>{owed((p) => p.due_date <= today)}</h2></div>
          <div><span className="muted">Próximos {business.payable_alert_days} días</span><h2 className="num" style={{ textAlign: "left" }}>{owed((p) => p.due_date > today && p.due_date <= soon)}</h2></div>
          <div><span className="muted">Total por pagar</span><h2 className="num" style={{ textAlign: "left" }}>{owed(() => true)}</h2></div>
        </div>}
        <div className="sheet-head">
          <div className="filters">
            <Seg label="Vista" value={view} onChange={setView} options={[["open", "Por pagar"], ["all", "Todas"]]} />
            {view === "all" && <input type="month" aria-label="Mes" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
            <input type="search" placeholder="Buscar proveedor o factura" aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv("compras", ["Número", "Factura", "Proveedor", "RIF", "Fecha", "Vencimiento", "Moneda", "Subtotal", "IVA", "Total", "Saldo", "Tasa", "Total Bs", "Exonerada", "Anulada"], rows.map((p) => [p.number, p.invoice_number, p.supplier_name, p.supplier_tax_id, date(p.issue_date), date(p.due_date), p.currency_code, p.subtotal, p.iva, p.total, p.balance, p.exchange_rate, p.total_base, p.iva_exempt ? "Sí" : "No", p.voided ? "Sí" : "No"]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={view === "open" && !data.length ? "No debes nada a proveedores" : "No hay compras para mostrar"}>{view === "open" && !data.length && "Cuando registres una compra pendiente, aquí verás cuánto y cuándo pagar."}</Empty> : (
          <div className="scroll"><table>
            <thead><tr><th>Compra</th><th>Proveedor</th><th>Factura</th><th>Fecha</th><th>Vence</th><th>Estado</th><th>IVA</th><th className="r">Total</th><th className="r">Por pagar</th></tr></thead>
            <tbody>{shown.map((p) => (
              <tr key={p.id} className={p.voided ? "void" : ""}>
                <td><button className="link" onClick={() => setOpenId(p.id)}>#{p.number}</button></td><td>{p.supplier_name}</td><td>{p.invoice_number ?? "Sin número"}</td><td>{date(p.issue_date)}</td><td>{date(p.due_date)}</td><td>{badge(p)}</td>
                <td>{p.iva_exempt ? "Exonerada" : num(p.iva)}</td><td className="r">{cur(p.total, p.currency_code)}</td><td className="r strong">{cur(p.voided ? 0 : p.balance, p.currency_code)}</td>
              </tr>))}</tbody>
          </table>{more}</div>
        )}
      </Sheet>
      {creating && <NewPurchase onClose={() => setCreating(false)} onSaved={reload} />}
      {open && <PurchaseDetail p={open} onClose={() => setOpenId(null)} onChanged={() => { setOpenId(null); reload(); }} onAttached={reload} />}
    </>
  );
}

function FileInput({ onFile }: { onFile: (f: File | null) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Field label="Factura (JPG, PNG o PDF, máximo 2 MB)">
      <input type="file" accept={INVOICE_ACCEPT} onChange={(e) => {
        const f = e.target.files?.[0] ?? null, bad = f && invoiceError(f);
        setError(bad); if (bad) e.target.value = ""; onFile(bad ? null : f);
      }} />
      {error && <small className="bad" role="alert">{error}</small>}
    </Field>
  );
}

type Line = { key: number; product_id: string; name: string; quantity: string; unit_cost: string };
let seq = 0;
function NewPurchase({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { business, today, currencies, refresh, toast } = useApp();
  const { data, error, reload } = useData(async () => { const [products, suppliers] = await Promise.all([api.products(business.id), api.suppliers(business.id)]); return { products, suppliers }; }, [business.id]);
  const [supplier, setSupplier] = useState("");
  const [v, setV] = useState({ invoice_number: "", issue_date: today, due_date: today, currency_code: "VES", exchange_rate: "", subtotal: "", exempt_amount: "", notes: "", paid_method: "" });
  const [exempt, setExempt] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [adding, setAdding] = useState(false);
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const setLine = (k: number, x: Partial<Line>) => setLines(lines.map((l) => (l.key === k ? { ...l, ...x } : l)));
  const sub = lines.length ? round2(lines.reduce((a, l) => a + round2((Number(l.quantity) || 0) * (Number(l.unit_cost) || 0)), 0)) : Number(v.subtotal) || 0;
  const iva = exempt ? 0 : round2((Math.max(0, sub - (Number(v.exempt_amount) || 0)) * business.iva_rate) / 100);
  const total = round2(sub + iva);
  const chosen = data?.suppliers.find((s) => s.id === supplier);
  const save = async () => {
    if (!supplier) throw new Error("Elige el proveedor.");
    if (sub <= 0) throw new Error("Indica el subtotal de la factura o carga sus productos.");
    const invoice_path = file ? await api.uploadInvoice(business.id, file) : null;
    await api.createPurchase({ ...v, business_id: business.id, supplier_id: supplier, iva_exempt: exempt, subtotal: sub, invoice_path,
      items: lines.map((l) => ({ product_id: l.product_id, quantity: Number(l.quantity), unit_cost: Number(l.unit_cost) })) });
    onSaved(); refresh(); toast("Compra registrada"); onClose();
  };
  if (!data) return <Modal title="Registrar compra" copy={COPY} onClose={onClose}><div className="dlg-body"><Status error={error} loading onRetry={reload} /></div></Modal>;
  return (
    <>
      <FormModal title="Registrar compra" copy={COPY} width={860} submit="Registrar compra" onClose={onClose} onSubmit={save}>
        <div className="grid">
          <div className="field" style={{ gridColumn: "span 2" }}>
            <span>Proveedor</span>
            <Picker label="Proveedor" placeholder="Busca por nombre o RIF" value={supplier} onPick={setSupplier} options={data.suppliers.map((s) => ({ id: s.id, label: s.name, detail: s.tax_id ?? "", search: s.tax_id ?? "" }))} />
            {chosen && <small>{chosen.bank_account ? `Cuenta: ${chosen.bank_name ?? ""} ${chosen.bank_account}` : "Este proveedor no tiene cuenta bancaria cargada."}</small>}
            <button type="button" className="link small" onClick={() => setAdding(true)}>Agregar proveedor nuevo</button>
          </div>
          <Field label="Número de factura"><input value={v.invoice_number} onChange={(e) => set({ invoice_number: e.target.value })} /></Field>
        </div>
        <div className="grid">
          <Field label="Fecha de la factura"><input type="date" required value={v.issue_date} onChange={(e) => set({ issue_date: e.target.value, due_date: v.due_date < e.target.value ? e.target.value : v.due_date })} /></Field>
          <Field label="Pagar antes del"><input type="date" required min={v.issue_date} value={v.due_date} onChange={(e) => set({ due_date: e.target.value })} /></Field>
          <Field label="Moneda"><select value={v.currency_code} onChange={(e) => set({ currency_code: e.target.value, exchange_rate: String(currencies.find((c) => c.code === e.target.value)?.rate ?? ""), paid_method: "" })}><option value="VES">Bolívares</option>{currencies.map((c) => <option key={c.id} value={c.code}>{c.name}</option>)}</select></Field>
          {v.currency_code !== "VES" && <Field label="Tasa (Bs)"><Num required min="0.000001" value={v.exchange_rate} onChange={(exchange_rate) => set({ exchange_rate })} /></Field>}
        </div>
        <label className="check"><input type="checkbox" checked={exempt} onChange={(e) => setExempt(e.target.checked)} /> Exonerada de IVA</label>
        <div className="stack" style={{ gap: 10 }}>
          <h3>Productos que entran al inventario (opcional)</h3>
          <Picker clearOnPick label="Agregar producto" placeholder="Busca un producto por nombre o código" options={data.products.map((p) => ({ id: p.id, label: p.name, detail: p.code, search: p.code }))}
            onPick={(id) => { const p = data.products.find((x) => x.id === id)!; if (!lines.some((l) => l.product_id === id)) setLines([...lines, { key: ++seq, product_id: id, name: p.name, quantity: "1", unit_cost: "" }]); }} />
          {lines.length > 0 && <><div className="scroll"><table className="lines"><thead><tr><th>Producto</th><th>Cantidad</th><th>Costo sin IVA</th><th className="r">Subtotal</th><th /></tr></thead>
            <tbody>{lines.map((l) => <tr key={l.key}><td>{l.name}</td><td><Num required aria-label="Cantidad" min="0.001" value={l.quantity} onChange={(quantity) => setLine(l.key, { quantity })} /></td><td><Num required aria-label="Costo" value={l.unit_cost} onChange={(unit_cost) => setLine(l.key, { unit_cost })} /></td><td className="r">{num((Number(l.quantity) || 0) * (Number(l.unit_cost) || 0))}</td><td><button type="button" className="x" style={{ margin: 0 }} aria-label={`Quitar ${l.name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>×</button></td></tr>)}</tbody></table></div>
            <p className="muted small">Al guardar, el stock sube y el precio de costo pasa a ser el de esta compra.</p></>}
        </div>
        <div className="grid">
          {!lines.length && <Field label="Subtotal sin IVA"><Num required value={v.subtotal} onChange={(subtotal) => set({ subtotal })} /></Field>}
          {!exempt && <Field label="Parte exenta" hint="Solo si la factura mezcla ítems con y sin IVA."><Num max={sub || undefined} placeholder="0,00" value={v.exempt_amount} onChange={(exempt_amount) => set({ exempt_amount })} /></Field>}
          <Field label="Estado del pago"><select value={v.paid_method} onChange={(e) => set({ paid_method: e.target.value })}><option value="">Pendiente de pago</option>{methodsFor(v.currency_code).map((m) => <option key={m} value={m}>Pagada con {METHOD_LABEL[m].toLowerCase()}</option>)}</select></Field>
        </div>
        <div className="grid"><FileInput onFile={setFile} /><Field label="Notas"><input value={v.notes} onChange={(e) => set({ notes: e.target.value })} /></Field></div>
        <div className="totals"><div><span>Subtotal</span><span>{num(sub)}</span></div><div><span>{exempt ? "IVA (exonerada)" : `IVA ${units(business.iva_rate)}%`}</span><span>{num(iva)}</span></div><div className="grand"><span>Total</span><span>{cur(total, v.currency_code)}</span></div>{v.currency_code !== "VES" && <div className="muted"><span>En bolívares</span><span>{bs(round2(total * (Number(v.exchange_rate) || 0)))}</span></div>}</div>
      </FormModal>
      {adding && <ContactForm table="suppliers" onClose={() => setAdding(false)} onSaved={(s) => { data.suppliers.push(s); setSupplier(s.id); }} />}
    </>
  );
}

function PurchaseDetail({ p, onClose, onChanged, onAttached }: { p: Purchase; onClose: () => void; onChanged: () => void; onAttached: () => void }) {
  const { business, today, currencies, refresh, toast } = useApp();
  const foreign = p.currency_code !== "VES";
  const pending = !p.voided && p.balance > 0;
  const [amount, setAmount] = useState(String(p.balance));
  const [day, setDay] = useState(today);
  const [method, setMethod] = useState<Method>(methodsFor(p.currency_code)[0]);
  const [rate, setRate] = useState(String(currencies.find((c) => c.code === p.currency_code)?.rate ?? p.exchange_rate));
  const [ref, setRef] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const act = useSubmit();
  const pay = () => act.run(async () => { await api.payPurchase(p.id, day, method, Number(amount), foreign ? Number(rate) : null, ref); toast("Pago registrado"); refresh(); onChanged(); });
  const voidIt = () => window.confirm(`¿Anular la compra #${p.number}? Se descuenta del inventario lo que había ingresado y no se puede deshacer.`) && act.run(async () => { await api.voidPurchase(p.id); toast("Compra anulada"); refresh(); onChanged(); });
  const view = () => {
    const w = window.open("", "_blank"); // Se abre antes de esperar la URL para que el navegador no lo bloquee.
    act.run(async () => { try { const url = await api.invoiceUrl(p.invoice_path!); if (w) { w.opener = null; w.location.href = url; } } catch (e) { w?.close(); throw e; } });
  };
  return (
    <Modal title={`Compra #${p.number}`} copy={COPY} width={720} onClose={onClose}>
      <form className="dlg-body" onSubmit={(e) => { e.preventDefault(); pay(); }}>
        <div className="cols">
          <div className="stack" style={{ gap: 10 }}><h3>Factura</h3><dl className="dl"><dt>Número</dt><dd>{p.invoice_number ?? "Sin número"}</dd><dt>Fecha</dt><dd>{date(p.issue_date)}</dd><dt>Vence</dt><dd>{date(p.due_date)}{pending && ` (${dueLabel(p.due_date, today).toLowerCase()})`}</dd><dt>IVA</dt><dd>{p.iva_exempt ? "Exonerada" : cur(p.iva, p.currency_code)}</dd><dt>Total</dt><dd>{cur(p.total, p.currency_code)}{foreign && ` (${bs(p.total_base)})`}</dd><dt>Por pagar</dt><dd className="strong">{p.voided ? "Anulada" : cur(p.balance, p.currency_code)}</dd></dl></div>
          <div className="stack" style={{ gap: 10 }}><h3>Proveedor</h3><dl className="dl"><dt>Nombre</dt><dd>{p.supplier_name}</dd><dt>RIF</dt><dd>{p.supplier_tax_id ?? "Sin cargar"}</dd><dt>Teléfono</dt><dd>{p.supplier_phone ?? "Sin cargar"}</dd><dt>Banco</dt><dd>{p.bank_name ?? "Sin cargar"}</dd><dt>Cuenta</dt><dd>{p.bank_account ?? "Sin cargar"}{p.bank_account && <> <button type="button" className="link small" onClick={() => navigator.clipboard.writeText(p.bank_account!).then(() => toast("Cuenta copiada"))}>Copiar</button></>}</dd><dt>Titular</dt><dd>{p.account_holder ?? "Sin cargar"}</dd></dl></div>
        </div>
        {p.notes && <p>Notas: {p.notes}</p>}
        {p.invoice_path ? <button type="button" className="link" onClick={view}>Ver factura adjunta</button> : !p.voided && (
          <div className="row" style={{ alignItems: "end" }}><FileInput onFile={setFile} /><button type="button" className="btn sm" disabled={!file || act.busy} onClick={() => act.run(async () => { await api.attachInvoice(p.id, await api.uploadInvoice(business.id, file!)); toast("Factura adjuntada"); onAttached(); })}>Adjuntar</button></div>)}
        {pending && <><h3>Registrar pago</h3><div className="grid">
          <Field label={`Monto en ${foreign ? p.currency_code : "Bs"}`}><Num required min="0.01" max={p.balance} value={amount} onChange={setAmount} /></Field>
          <Field label="Fecha"><input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <Field label="Método"><select value={method} onChange={(e) => setMethod(e.target.value as Method)}>{methodsFor(p.currency_code).map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select></Field>
          {foreign && <Field label="Tasa de hoy (Bs)" hint={`= ${bs(round2((Number(amount) || 0) * (Number(rate) || 0)))}`}><Num required min="0.000001" value={rate} onChange={setRate} /></Field>}
          <Field label="Referencia"><input value={ref} placeholder="Opcional" onChange={(e) => setRef(e.target.value)} /></Field>
        </div></>}
        <AuditLine of={p} />
        {act.error && <div className="notice bad" role="alert">{act.error}</div>}
        {!p.voided && <div className="dlg-foot"><button type="button" className="btn danger" disabled={act.busy} onClick={voidIt}>Anular compra</button>{pending && <button className="btn primary" disabled={act.busy}>Registrar pago</button>}</div>}
      </form>
    </Modal>
  );
}
