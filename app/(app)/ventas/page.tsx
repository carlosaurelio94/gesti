"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { payText } from "@/components/payments";
import { AuditLine, Empty, Head, Hero, Modal, Seg, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";
import { bs, date, downloadCsv, monthName, monthRange, num, searchable, units } from "@/lib/format";
import { METHOD_LABEL, METHODS, type Method } from "@/lib/payment-methods";
import type { Sale, SaleType } from "@/lib/types";

export default function Ventas() {
  const { business, today } = useApp();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [type, setType] = useState<"all" | SaleType>("all");
  const [method, setMethod] = useState<"" | Method>("");
  const [text, setText] = useState("");
  const [open, setOpen] = useState<Sale | null>(null);
  const { data, error, reload } = useData(() => api.sales(business.id, ...monthRange(month)), [business.id, month]);
  const live = (data ?? []).filter((s) => !s.voided);
  const sum = (t?: SaleType) => live.filter((s) => !t || s.type === t).reduce((a, s) => a + s.total, 0);
  const rows = (data ?? []).filter((s) => (type === "all" || s.type === type) && (!method || s.methods.includes(method)) && searchable(`${s.number} ${s.customer_name ?? ""} ${s.notes ?? ""}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  return (
    <>
      <Head title="Ventas"><Link className="btn primary" href="/ventas/nueva">Registrar venta</Link></Head>
      <Hero label={`Ventas de ${monthName(Number(month.slice(5)))} ${month.slice(0, 4)}`} value={num(sum())} stats={[[<><i className="dot" style={{ "--c": "var(--series-1)" } as React.CSSProperties} />De contado</>, num(sum("cash"))], [<><i className="dot" style={{ "--c": "var(--series-2)" } as React.CSSProperties} />A crédito</>, num(sum("credit"))]]}>
        {sum() > 0 && <div className="split" aria-hidden="true"><i style={{ flex: sum("cash") }} /><i style={{ flex: sum("credit") }} /></div>}
      </Hero>
      <Sheet>
        <div className="sheet-head">
          <div className="filters">
            <input type="month" aria-label="Mes" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            <Seg label="Tipo de venta" value={type} onChange={setType} options={[["all", "Todas"], ["cash", "Contado"], ["credit", "Crédito"]]} />
            <select aria-label="Método de pago" value={method} onChange={(e) => setMethod(e.target.value as Method)}><option value="">Todos los métodos</option>{METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</select>
            <input type="search" placeholder="Buscar por cliente o número" aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv(`ventas-${month}`, ["Número", "Fecha", "Tipo", "Cliente", "Métodos", "Base gravada", "Exento", "IVA", "Total", "Anulada"], rows.map((s) => [s.number, date(s.sale_date), s.type === "cash" ? "Contado" : "Crédito", s.customer_name, s.methods.map((m) => METHOD_LABEL[m]).join(", "), s.taxable_base, s.exempt_base, s.iva, s.total, s.voided ? "Sí" : "No"]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={data.length ? "Ninguna venta coincide con los filtros" : "No hay ventas en este mes"}>{!data.length && <>Registra la primera o <Link href="/importar">importa tu historial</Link>.</>}</Empty> : (
          <div className="scroll"><table>
            <thead><tr><th>Venta</th><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Método de pago</th><th className="r">IVA</th><th className="r">Total Bs</th></tr></thead>
            <tbody>{shown.map((s) => (
              <tr key={s.id} className={s.voided ? "void" : ""}>
                <td><button className="link" onClick={() => setOpen(s)}>#{s.number}</button></td><td>{date(s.sale_date)}</td><td>{s.customer_name ?? "Sin identificar"}</td>
                <td>{s.voided ? <span className="tag">Anulada</span> : <span className={`tag ${s.type}`}>{s.type === "credit" ? "Crédito" : "Contado"}</span>}</td>
                <td>{s.methods.map((m) => METHOD_LABEL[m]).join(", ") || "Sin cobros"}</td><td className="r">{num(s.iva)}</td><td className="r strong">{num(s.total)}</td>
              </tr>))}</tbody>
          </table>{more}</div>
        )}
      </Sheet>
      {open && <SaleDetail sale={open} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); reload(); }} />}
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
