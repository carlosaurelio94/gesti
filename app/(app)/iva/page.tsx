"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Empty, Head, Sheet, Status, useData } from "@/components/ui";
import { api } from "@/lib/api";
import { date, downloadCsv, monthName, monthRange, num, round2, units } from "@/lib/format";

const COPY = "var(--mint)";
export default function Iva() {
  const { business, today } = useApp();
  const [month, setMonth] = useState(today.slice(0, 7));
  const year = Number(month.slice(0, 4));
  const { data, error, reload } = useData(async () => {
    const [s, sales, purchases] = await Promise.all([api.summary(business.id, ...monthRange(month)), api.sales(business.id, ...monthRange(month)), api.purchases(business.id, ...monthRange(month))]);
    return { s, sales: sales.filter((x) => !x.voided), purchases: purchases.filter((x) => !x.voided) };
  }, [business.id, month]);
  const months = useData(() => api.ivaByMonth(business.id, year), [business.id, year]);
  const net = data ? round2(data.s.sales_iva - data.s.purchases_iva) : 0;
  const m = Number(month.slice(5));
  const title = `${monthName(m)} ${year}`;
  return (
    <>
      <Head title="IVA" text={`IVA de tus ventas menos el IVA de tus compras. Alícuota actual: ${units(business.iva_rate)}%.`}><input type="month" aria-label="Mes" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Head>
      {!data ? <Status error={error} loading onRetry={reload} /> : <>
        <Sheet title={title[0].toUpperCase() + title.slice(1)} copy={COPY}>
          <div className="equation"><div><span className="muted">IVA de ventas</span><b>{num(data.s.sales_iva)}</b></div><i>−</i><div><span className="muted">IVA de compras</span><b>{num(data.s.purchases_iva)}</b></div><i>=</i><div><span className="muted">{net >= 0 ? "IVA a pagar en Bs" : "Saldo a tu favor en Bs"}</span><b className={net < 0 ? "good" : ""}>{num(Math.abs(net))}</b></div></div>
        </Sheet>
        <Sheet title="Ventas del mes" copy={COPY} actions={<button className="btn sm" disabled={!data.sales.length} onClick={() => downloadCsv(`iva-ventas-${month}`, ["Fecha", "Número", "Cliente", "Base gravada", "Exento", "Alícuota", "IVA", "Total"], data.sales.map((s) => [date(s.sale_date), s.number, s.customer_name, s.taxable_base, s.exempt_base, s.iva_rate, s.iva, s.total]))}>Exportar CSV</button>}>
          {data.sales.length ? <div className="scroll" style={{ maxHeight: 420 }}><table><thead><tr><th>Fecha</th><th>Venta</th><th>Cliente</th><th className="r">Base gravada</th><th className="r">Exento</th><th className="r">IVA</th></tr></thead><tbody>{data.sales.map((s) => <tr key={s.id}><td>{date(s.sale_date)}</td><td>#{s.number}</td><td>{s.customer_name ?? "Sin identificar"}</td><td className="r">{num(s.taxable_base)}</td><td className="r">{num(s.exempt_base)}</td><td className="r">{num(s.iva)}</td></tr>)}</tbody></table></div> : <Empty title="Sin ventas en este mes" />}
        </Sheet>
        <Sheet title="Compras del mes" copy={COPY} actions={<button className="btn sm" disabled={!data.purchases.length} onClick={() => downloadCsv(`iva-compras-${month}`, ["Fecha", "Factura", "Proveedor", "RIF", "Exonerada", "Alícuota", "IVA Bs", "Total Bs"], data.purchases.map((p) => [date(p.issue_date), p.invoice_number, p.supplier_name, p.supplier_tax_id, p.iva_exempt ? "Sí" : "No", p.iva_rate, p.iva_base, p.total_base]))}>Exportar CSV</button>}>
          {data.purchases.length ? <div className="scroll" style={{ maxHeight: 420 }}><table><thead><tr><th>Fecha</th><th>Factura</th><th>Proveedor</th><th>Condición</th><th className="r">Total Bs</th><th className="r">IVA Bs</th></tr></thead><tbody>{data.purchases.map((p) => <tr key={p.id}><td>{date(p.issue_date)}</td><td>{p.invoice_number ?? `#${p.number}`}</td><td>{p.supplier_name}</td><td>{p.iva_exempt ? "Exonerada" : "Gravada"}</td><td className="r">{num(p.total_base)}</td><td className="r">{num(p.iva_base)}</td></tr>)}</tbody></table></div> : <Empty title="Sin compras en este mes" />}
        </Sheet>
      </>}
      <Sheet title={`Resumen ${year}`} copy={COPY}>
        {!months.data ? <Status error={months.error} loading onRetry={months.reload} /> : <div className="scroll"><table><thead><tr><th>Mes</th><th className="r">IVA de ventas</th><th className="r">IVA de compras</th><th className="r">Diferencia</th></tr></thead><tbody>{months.data.filter((x) => x.sales_iva || x.purchases_iva || x.month === m).map((x) => <tr key={x.month}><td><button className="link" onClick={() => setMonth(`${year}-${String(x.month).padStart(2, "0")}`)}>{monthName(x.month)}</button></td><td className="r">{num(x.sales_iva)}</td><td className="r">{num(x.purchases_iva)}</td><td className="r strong">{num(x.sales_iva - x.purchases_iva)}</td></tr>)}</tbody></table></div>}
      </Sheet>
    </>
  );
}
