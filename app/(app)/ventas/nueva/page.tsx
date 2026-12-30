"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { newPay, PaymentEditor, resolve, toInput } from "@/components/payments";
import { FrequencySelect } from "@/components/reminder";
import { Field, Head, Num, Picker, Seg, Status, useData, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";
import { addDays, bs, num, round2, searchable, units } from "@/lib/format";
import type { SaleType } from "@/lib/types";

type Line = { key: number; product_id: string | null; description: string; quantity: string; unit_price: string; iva_exempt: boolean; stock?: number };
let seq = 0;
/** Tarjetas visibles a la vez; el resto se encuentra con el buscador. */
const TILES = 24;

/** Next conserva el estado de las páginas al navegar: la clave deja el formulario en blanco tras cada venta. */
export default function NuevaVenta() {
  const router = useRouter();
  const [n, setN] = useState(0);
  return <SaleForm key={n} onDone={() => { setN(n + 1); router.push("/ventas"); }} />;
}

function SaleForm({ onDone }: { onDone: () => void }) {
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
  const [text, setText] = useState("");
  const { busy, error: failed, run } = useSubmit();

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
    if (at) set(at.key, { quantity: String(Math.min(p.quantity, round2((Number(at.quantity) || 0) + 1))) });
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
    refresh(); toast("Venta registrada"); onDone();
  };
  if (!data) return <><Head title="Registrar venta" /><Status error={error} loading onRetry={reload} /></>;
  const words = searchable(text).split(" ").filter(Boolean);
  const found = data.products.filter((p) => { const h = searchable(`${p.name} ${p.code}`); return words.every((w) => h.includes(w)); });
  const tiles = found.slice(0, TILES);
  const step = (l: Line, by: number) => {
    const q = round2((Number(l.quantity) || 0) + by);
    if (q <= 0) setLines(lines.filter((x) => x.key !== l.key));
    else set(l.key, { quantity: String(l.stock === undefined ? q : Math.min(l.stock, q)) });
  };
  return (
    <>
      <Head title="Registrar venta"><Link className="btn" href="/ventas">Volver a Ventas</Link></Head>
      <form className="sale" onSubmit={(e) => { e.preventDefault(); run(save); }}>
        <div className="stack">
          <section className="card">
            <div className="row between"><h2>¿Qué vendiste?</h2><button type="button" className="link" onClick={() => setLines([...lines, { key: ++seq, product_id: null, description: "", quantity: "1", unit_price: "", iva_exempt: false }])}>Agregar algo fuera del inventario</button></div>
            <input type="search" aria-label="Buscar producto" placeholder="Busca por nombre o código y presiona Enter" value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); const p = words.length ? found.find((x) => x.quantity > 0) : undefined; if (p) { addProduct(p.id); setText(""); } }} />
            {tiles.length > 0 && <div className="goods">{tiles.map((p) => (
              <button type="button" key={p.id} disabled={p.quantity <= 0} aria-pressed={lines.some((l) => l.product_id === p.id)} onClick={() => addProduct(p.id)}>
                <b>{p.name}</b><span><span>{bs(p.sale_price)}</span><span className="muted">{p.quantity > 0 ? `Quedan ${units(p.quantity)}` : "Agotado"}</span></span>
              </button>))}</div>}
            {found.length > TILES && <p className="muted small">Se muestran {TILES} de {units(found.length)} productos. Usa el buscador para encontrar los demás.</p>}
            {!found.length && <p className="muted">{data.products.length ? "Ningún producto coincide con tu búsqueda." : <>Tu inventario está vacío. <Link href="/inventario?nuevo=1">Agrega un producto</Link>.</>}</p>}
          </section>
          <section className="card">
            <h2>{type === "credit" ? "¿Quién queda debiendo?" : "Cliente (opcional)"}</h2>
            <div className="row" style={{ alignItems: "start" }}>
              <div style={{ flex: "1 1 240px" }}><Picker label="Cliente" placeholder="Busca por nombre o cédula" value={customer} onPick={setCustomer} options={data.customers.map((c) => ({ id: c.id, label: c.name, detail: c.id_number ?? "", search: c.id_number ?? "" }))} /></div>
              <button type="button" className="btn" onClick={() => setAdding(true)}>Cliente nuevo</button>
            </div>
          </section>
          <section className="card">
            <div className="row between"><h2>¿Cómo te pagaron?</h2><Seg label="Tipo de venta" value={type} onChange={chooseType} options={[["cash", "Contado"], ["credit", "Crédito"]]} /></div>
            <p className="muted">Si el cliente paga menos que el total, la diferencia pasa a Cuentas por cobrar.</p>
            <PaymentEditor rows={pays} onChange={setPays} total={total} fill={mode === "cash"} />
            {type === "credit" && <div className="remind" style={{ background: "var(--pink-wash)" }}><div className="grid">
              <Field label="Vence el"><input type="date" required min={day} value={due} onChange={(e) => { setDue(e.target.value); setRemind(e.target.value); }} /></Field>
              <Field label="Recordar por WhatsApp el"><input type="date" value={remind} onChange={(e) => setRemind(e.target.value)} /></Field>
              <div className="field"><span>Repetir recordatorio</span><FrequencySelect value={freq} onChange={setFreq} /></div>
            </div></div>}
          </section>
          <section className="card"><div className="grid">
            <Field label="Fecha"><input type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
            <Field label="Notas"><input value={notes} placeholder="Opcional" onChange={(e) => setNotes(e.target.value)} /></Field>
          </div></section>
        </div>
        <section className="note" aria-labelledby="nota">
          <h2 id="nota">Esta venta</h2>
          {!lines.length && <p className="muted">Toca un producto para agregarlo.</p>}
          {lines.map((l) => (
            <div className="item" key={l.key}>
              <div className="item-top">
                {l.product_id ? <span>{l.description}</span> : <input required aria-label="Descripción" placeholder="Servicio u otro concepto" value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} />}
                <span className="num">{num(lineTotal(l))}</span>
              </div>
              <div className="item-set">
                <Field label="Precio sin IVA"><Num required value={l.unit_price} onChange={(unit_price) => set(l.key, { unit_price })} /></Field>
                <div className="step">
                  <button type="button" aria-label={`Quitar uno de ${l.description || "este concepto"}`} onClick={() => step(l, -1)}>−</button>
                  <Num required aria-label={`Cantidad de ${l.description || "este concepto"}`} min="0.001" max={l.stock} value={l.quantity} onChange={(quantity) => set(l.key, { quantity })} />
                  <button type="button" aria-label={`Agregar uno de ${l.description || "este concepto"}`} onClick={() => step(l, 1)}>+</button>
                </div>
              </div>
              <div className="item-set" style={{ alignItems: "center" }}>
                <label className="check"><input type="checkbox" checked={l.iva_exempt} onChange={(e) => set(l.key, { iva_exempt: e.target.checked })} /> Exento de IVA</label>
                <button type="button" className="link small" aria-label={`Quitar ${l.description || "este concepto"}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Quitar</button>
              </div>
            </div>
          ))}
          <div className="totals" aria-live="polite">
            <div><span>Base gravada</span><span>{num(base)}</span></div>
            {exempt > 0 && <div><span>Exento</span><span>{num(exempt)}</span></div>}
            <div><span>IVA {units(business.iva_rate)}%</span><span>{num(iva)}</span></div>
            <div className="grand"><span>Total</span><span>{bs(total)}</span></div>
            {total > 0 && <div><span>Pagado</span><span>{num(paid)}</span></div>}
            {total > 0 && Math.abs(pending) > tolerance && <div className="strong bad"><span>{pending < 0 ? "Pago de más" : "Por cobrar"}</span><span>{bs(Math.abs(pending))}</span></div>}
          </div>
          {failed && <div className="notice bad" role="alert">{failed}</div>}
          <button className="btn primary big" disabled={busy}>{busy ? "Guardando…" : type === "credit" ? "Registrar a crédito" : "Registrar venta"}</button>
        </section>
      </form>
      {adding && <ContactForm table="customers" onClose={() => setAdding(false)} onSaved={(c) => { data.customers.push(c); setCustomer(c.id); }} />}
    </>
  );
}
