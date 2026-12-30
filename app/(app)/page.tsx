"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Bars, SalesChart } from "@/components/charts";
import { Icon, type IconName } from "@/components/icons";
import { SendReminder } from "@/components/reminder";
import { Head, Seg, Status, useData } from "@/components/ui";
import { api } from "@/lib/api";
import { addDays, bs, cur, date, dueLabel, monthName, monthRange, num, units } from "@/lib/format";
import { METHOD_LABEL } from "@/lib/payment-methods";
import type { Summary } from "@/lib/types";

type Period = "day" | "month" | "year";
const QUICK: [string, string, string, IconName][] = [
  ["/ventas/nueva", "Registrar venta", "", "addSale"], ["/compras?nuevo=1", "Registrar compra", "var(--yellow)", "cart"],
  ["/cobrar", "Registrar abono", "var(--pink)", "card"], ["/inventario?nuevo=1", "Agregar producto", "var(--sky)", "box"],
];

export default function Panel() {
  const { business, today } = useApp();
  const [period, setPeriod] = useState<Period>("month");
  const year = today.slice(0, 4);
  const range: Record<Period, [string, string]> = { day: [today, today], month: monthRange(today.slice(0, 7)), year: [`${year}-01-01`, `${year}-12-31`] };
  const { data, error, reload } = useData(async () => {
    const [day, month, yr, payables, owed, products] = await Promise.all([
      ...(["day", "month", "year"] as const).map((p) => api.summary(business.id, ...range[p])) as [Promise<Summary>, Promise<Summary>, Promise<Summary>],
      api.payables(business.id, addDays(today, business.payable_alert_days)), api.dueReminders(business.id, today), api.products(business.id),
    ]);
    return { day, month, year: yr, payables, owed, low: products.filter((p) => p.quantity <= p.min_stock && p.min_stock > 0) };
  }, [business.id, today]);
  const series = useData(() => (period === "day" ? api.series(business.id, addDays(today, -13), today, "day") : api.series(business.id, ...range[period], period === "month" ? "day" : "month")), [business.id, today, period]);

  if (!data) return <><Head title="Así va tu negocio" /><Status error={error} loading onRetry={reload} /></>;
  const s = data[period];
  const longDate = new Intl.DateTimeFormat("es-VE", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));
  const title = { day: "Ventas de hoy", month: `Ventas de ${monthName(Number(today.slice(5, 7)))}`, year: `Ventas de ${year}` }[period];
  const iva = s.sales_iva - s.purchases_iva;
  const pending = data.owed.length + data.payables.length;
  return (
    <>
      <Head title="Así va tu negocio" text={longDate[0].toUpperCase() + longDate.slice(1)}>
        <Seg label="Período" value={period} onChange={setPeriod} options={[["day", "Hoy"], ["month", "Mes"], ["year", "Año"]]} />
      </Head>
      {error && <Status error={error} loading={false} onRetry={reload} />}
      <nav className="quick" aria-label="Acciones rápidas">
        {QUICK.map(([href, label, tab, icon]) => <Link key={href} href={href} style={{ "--tab": tab } as React.CSSProperties}><Icon name={icon} size={26} />{label}</Link>)}
      </nav>
      <div className="panel">
        <section className="card" aria-label={title}>
          <div className="row between" style={{ alignItems: "end", gap: "14px 32px" }}>
            <div><span className="muted strong">{title}</span><div className="big num" style={{ textAlign: "left" }}><small>Bs </small>{num(s.sales_total)}</div><span className="muted">{units(s.sales_count)} {s.sales_count === 1 ? "venta" : "ventas"}, IVA incluido</span></div>
            <div className="hero-side num" style={{ textAlign: "left" }}><div className="muted">De contado<b style={{ color: "var(--ink)" }}>{num(s.sales_cash)}</b></div><div className="muted">A crédito<b style={{ color: "var(--ink)" }}>{num(s.sales_credit)}</b></div></div>
          </div>
          {period === "day" && <h3>Últimos 14 días</h3>}
          {series.data ? <SalesChart points={series.data} unit={period === "year" ? "month" : "day"} /> : <Status error={series.error} loading onRetry={series.reload} />}
        </section>
        <section className="card" aria-labelledby="pendientes">
          <div><h2 id="pendientes">Pendientes de hoy</h2><p className="muted">{pending ? `Te ${pending === 1 ? "queda 1" : `quedan ${pending}`} por resolver.` : "Todo al día."}</p></div>
          {!pending && <p className="muted">Aquí verás los cobros que debes recordar por WhatsApp y las facturas que vencen en los próximos {business.payable_alert_days} días.</p>}
          {data.owed.map((r) => (
            <div className="todo" key={r.id}>
              <div className="todo-top"><div><b>Cobrar a {r.customer_name}</b>{r.due_date && <div className={`small ${r.due_date < today ? "bad" : "muted"}`}>{dueLabel(r.due_date, today)}</div>}</div><b className="num">{bs(r.balance)}</b></div>
              <SendReminder item={r} onSent={reload} />
            </div>
          ))}
          {data.payables.map((p) => (
            <div className="todo pay-to" key={p.id}>
              <div className="todo-top"><div><b>Pagar a {p.supplier_name}</b><div className={`small ${p.due_date <= today ? "bad" : "muted"}`} title={date(p.due_date)}>{dueLabel(p.due_date, today)}</div></div><b className="num">{cur(p.balance, p.currency_code)}</b></div>
              <Link href={`/compras?ver=${p.id}`} className="btn sm">Ver datos y pagar</Link>
            </div>
          ))}
        </section>
      </div>
      <section className="stats" aria-label="Dinero del período">
        <div>Dinero cobrado<b>{num(s.collected)}</b></div>
        <div>Compras<b>{num(s.purchases_total)}</b></div>
        <div>Pagado a proveedores<b>{num(s.paid_out)}</b></div>
        <div>Ganancia bruta sin IVA<b className={s.gross_profit >= 0 ? "good" : "bad"}>{num(s.gross_profit)}</b></div>
        <div>{iva >= 0 ? "IVA por pagar" : "IVA a tu favor"}<b>{num(Math.abs(iva))}</b></div>
      </section>
      <div className="cols">
        <section className="card"><h2>Cómo te pagaron</h2><Bars empty="Sin cobros en este período." rows={s.by_method.map((m) => ({ label: m.method === "foreign" ? `Moneda extranjera ${m.currency_code}` : METHOD_LABEL[m.method], value: m.amount_base, detail: m.method === "foreign" ? cur(m.amount, m.currency_code) : `${m.count} ${m.count === 1 ? "pago" : "pagos"}` }))} /></section>
        <section className="card"><h2>Lo más vendido</h2><Bars empty="Sin ventas en este período." rows={s.top_products.map((p) => ({ label: p.name, value: p.total, detail: `${units(p.quantity)} und.` }))} /></section>
        <section className="card"><h2>Compras por proveedor</h2><Bars empty="Sin compras en este período." rows={s.by_supplier.map((p) => ({ label: p.name, value: p.total }))} /></section>
        <section className="card">
          <div className="row between"><h2>Por reponer</h2><Link href="/inventario" className="link">Ver inventario</Link></div>
          {data.low.length ? data.low.slice(0, 5).map((p) => <div className="low" key={p.id}><div><div className="strong">{p.name}</div><div className="small muted">Mínimo: {units(p.min_stock)}</div></div><b>Quedan {units(p.quantity)}</b></div>) : <p className="muted">Ningún producto llegó a su stock mínimo.</p>}
        </section>
      </div>
    </>
  );
}
