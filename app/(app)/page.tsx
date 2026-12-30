"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Bars, SalesChart } from "@/components/charts";
import { SendReminder } from "@/components/reminder";
import { Head, Sheet, Status, useData } from "@/components/ui";
import { api } from "@/lib/api";
import { addDays, bs, cur, date, dueLabel, METHOD_LABEL, monthRange, num, units } from "@/lib/format";
import type { Summary } from "@/lib/types";

type Period = "day" | "month" | "year";
const PERIODS: [Period, string][] = [["day", "Hoy"], ["month", "Mes"], ["year", "Año"]];
const ROWS: [string, (s: Summary) => number, string?][] = [
  ["Ventas con IVA", (s) => s.sales_total, "lead"], ["De contado", (s) => s.sales_cash, "sub"], ["A crédito", (s) => s.sales_credit, "sub"],
  ["Dinero cobrado", (s) => s.collected], ["Compras", (s) => s.purchases_total], ["Pagado a proveedores", (s) => s.paid_out],
  ["Ganancia bruta sin IVA", (s) => s.gross_profit, "result"], ["IVA (ventas menos compras)", (s) => s.sales_iva - s.purchases_iva],
];

export default function Panel() {
  const { business, today } = useApp();
  const [period, setPeriod] = useState<Period>("month");
  const year = today.slice(0, 4);
  const range: Record<Period, [string, string]> = { day: [today, today], month: monthRange(today.slice(0, 7)), year: [`${year}-01-01`, `${year}-12-31`] };
  const { data, error, reload } = useData(async () => {
    const [day, month, yr, payables, owed, products] = await Promise.all([
      ...PERIODS.map(([p]) => api.summary(business.id, ...range[p])) as [Promise<Summary>, Promise<Summary>, Promise<Summary>],
      api.payables(business.id, addDays(today, business.payable_alert_days)), api.dueReminders(business.id, today), api.products(business.id),
    ]);
    return { day, month, year: yr, payables, owed, low: products.filter((p) => p.quantity <= p.min_stock && p.min_stock > 0) };
  }, [business.id, today]);
  const series = useData(() => (period === "day" ? api.series(business.id, addDays(today, -13), today, "day") : api.series(business.id, ...range[period], period === "month" ? "day" : "month")), [business.id, today, period]);

  if (!data) return <><Head title="Panel" /><Status error={error} loading onRetry={reload} /></>;
  const s = data[period];
  const longDate = new Intl.DateTimeFormat("es-VE", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));
  const periodText = { day: "hoy", month: "este mes", year: "este año" }[period];
  return (
    <>
      <Head title={longDate[0].toUpperCase() + longDate.slice(1)}>
        <Link className="btn" href="/compras?nuevo=1">Registrar compra</Link><Link className="btn primary" href="/ventas?nuevo=1">Registrar venta</Link>
      </Head>
      {error && <Status error={error} loading={false} onRetry={reload} />}
      <div className="panel">
        <div>
          <Sheet>
            <div className="scroll">
              <table className="ledger">
                <thead><tr><th>Montos en Bs</th>{PERIODS.map(([p, l]) => <th key={p} className="r"><button aria-pressed={p === period} onClick={() => setPeriod(p)}>{l}</button></th>)}</tr></thead>
                <tbody>
                  {ROWS.map(([label, get, cls]) => <tr key={label} className={cls}><td>{label}</td>{PERIODS.map(([p]) => <td key={p} className={`r ${p === period ? "on" : ""}`}>{num(get(data[p]))}</td>)}</tr>)}
                  <tr><td>Cantidad de ventas</td>{PERIODS.map(([p]) => <td key={p} className={`r ${p === period ? "on" : ""}`}>{units(data[p].sales_count)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            <p className="muted small" style={{ padding: "12px 20px 16px" }}>Elige Hoy, Mes o Año para ver su detalle abajo.</p>
          </Sheet>
          <Sheet title={period === "day" ? "Ventas de los últimos 14 días" : period === "month" ? "Ventas por día" : "Ventas por mes"}>
            <div className="sheet-body">{series.data ? <SalesChart points={series.data} unit={period === "year" ? "month" : "day"} /> : <Status error={series.error} loading onRetry={series.reload} />}</div>
          </Sheet>
          <Sheet title={`Cómo se movió el negocio ${periodText}`}>
            <div className="sheet-body cols">
              <div><h3>Cobrado por método de pago</h3><Bars empty="Sin cobros en este período." rows={s.by_method.map((m) => ({ label: m.method === "foreign" ? `Moneda extranjera ${m.currency_code}` : METHOD_LABEL[m.method], value: m.amount_base, detail: m.method === "foreign" ? cur(m.amount, m.currency_code) : `${m.count} ${m.count === 1 ? "pago" : "pagos"}` }))} /></div>
              <div><h3>Más vendidos</h3><Bars empty="Sin ventas en este período." rows={s.top_products.map((p) => ({ label: p.name, value: p.total, detail: `${units(p.quantity)} und.` }))} /></div>
              <div><h3>Compras por proveedor</h3><Bars empty="Sin compras en este período." rows={s.by_supplier.map((p) => ({ label: p.name, value: p.total }))} /></div>
              <div><h3>Por reponer</h3>{data.low.length ? data.low.slice(0, 6).map((p) => <div className="row between" key={p.id} style={{ padding: "7px 0" }}><span>{p.name}</span><span className="num">{units(p.quantity)} de {units(p.min_stock)}</span></div>) : <p className="muted">Ningún producto llegó a su stock mínimo.</p>}</div>
            </div>
          </Sheet>
        </div>
        <section className="reminders" aria-labelledby="rec">
          <div className="sheet-head"><h2 id="rec">Recordatorios de hoy</h2>{data.owed.length + data.payables.length > 0 && <span className="count">{data.owed.length + data.payables.length}</span>}</div>
          {!data.owed.length && !data.payables.length && <Empty0 days={business.payable_alert_days} />}
          {data.owed.map((r) => (
            <div className="reminder" key={r.id}>
              <span>Cobrar a <b>{r.customer_name}</b></span>
              <span className="row between"><span className="num strong">{bs(r.balance)}</span>{r.due_date && <span className={`small ${r.due_date < today ? "bad" : "muted"}`}>{dueLabel(r.due_date, today)}</span>}</span>
              <SendReminder item={r} onSent={reload} />
            </div>
          ))}
          {data.payables.map((p) => (
            <div className="reminder" key={p.id}>
              <span>Pagar a <b>{p.supplier_name}</b></span>
              <span className="row between"><span className="num strong">{cur(p.balance, p.currency_code)}</span><span className={`small ${p.due_date <= today ? "bad" : "muted"}`} title={date(p.due_date)}>{dueLabel(p.due_date, today)}</span></span>
              <Link href={`/compras?ver=${p.id}`} className="small">Ver datos y pagar</Link>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
const Empty0 = ({ days }: { days: number }) => <p className="empty">Nada pendiente. Aquí verás los cobros que debes recordar por WhatsApp y las facturas que vencen en los próximos {days} días.</p>;
