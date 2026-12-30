"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { AuditLine, Empty, Field, FormModal, Head, Hero, Num, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { useQueryFlag } from "@/components/use-query-flag";
import { api } from "@/lib/api";
import { bs, date, dateTime, downloadCsv, num, searchable, units } from "@/lib/format";
import type { Product } from "@/lib/types";

const COPY = "var(--sky)";
const KIND: Record<string, string> = { initial: "Carga inicial", sale: "Venta", purchase: "Compra", adjustment: "Ajuste", void: "Anulación" };

export default function Inventario() {
  const { business } = useApp();
  const [text, setText] = useState("");
  const [low, setLow] = useState(false);
  const [edit, setEdit] = useState<Product | "new" | null>(null);
  const [stock, setStock] = useState<Product | null>(null);
  useQueryFlag("nuevo", () => setEdit("new"));
  const { data, error, reload } = useData(() => api.products(business.id), [business.id]);
  const isLow = (p: Product) => p.min_stock > 0 && p.quantity <= p.min_stock;
  const total = (get: (p: Product) => number) => (data ?? []).reduce((a, p) => a + get(p), 0);
  const rows = (data ?? []).filter((p) => (!low || isLow(p)) && searchable(`${p.code} ${p.name}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  return (
    <>
      <Head title="Inventario"><button className="btn primary" onClick={() => setEdit("new")}>Agregar producto</button></Head>
      {data && data.length > 0 && <Hero copy={COPY} label="Tu mercancía al costo" value={num(total((p) => p.total_cost))} stats={[["Productos", units(data.length)], ["Unidades", units(total((p) => p.quantity))], ["Por reponer", units(data.filter(isLow).length)]]} />}
      <Sheet copy={COPY}>
        <div className="sheet-head">
          <div className="filters"><input type="search" placeholder="Buscar por nombre o código" aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} /><label className="check"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Solo por reponer</label></div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv("inventario", ["Fecha", "Código", "Nombre", "Precio de costo", "Precio de venta", "Cantidad", "Total", "Stock mínimo", "Exento de IVA"], rows.map((p) => [date(p.entry_date), p.code, p.name, p.cost_price, p.sale_price, p.quantity, p.total_cost, p.min_stock, p.iva_exempt ? "Sí" : "No"]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={data.length ? "Ningún producto coincide" : "Tu inventario está vacío"}>{!data.length && <>Agrega el primer producto o <Link href="/importar">importa tu lista</Link>.</>}</Empty> : (
          <div className="scroll"><table>
            <thead><tr><th>Producto</th><th>Ingreso</th><th className="r">Quedan</th><th className="r">Costo</th><th className="r">Venta sin IVA</th><th className="r">Total al costo</th><th /></tr></thead>
            <tbody>{shown.map((p) => <tr key={p.id}><td><button className="link" onClick={() => setEdit(p)}>{p.name}</button><div className="muted small">{p.code}{p.iva_exempt && ", exento"}</div></td><td>{date(p.entry_date)}</td><td className="r">{isLow(p) && <><span className="tag warn">Reponer</span> </>}<b>{units(p.quantity)}</b></td><td className="r">{num(p.cost_price)}</td><td className="r">{num(p.sale_price)}</td><td className="r strong">{num(p.total_cost)}</td><td><div className="actions"><button className="btn sm" onClick={() => setStock(p)}>Stock</button></div></td></tr>)}</tbody>
            <tfoot><tr><td colSpan={2}>{units(rows.length)} productos</td><td className="r">{units(rows.reduce((a, p) => a + p.quantity, 0))}</td><td colSpan={2} /><td className="r">{num(rows.reduce((a, p) => a + p.total_cost, 0))}</td><td /></tr></tfoot>
          </table>{more}</div>
        )}
      </Sheet>
      {edit && <ProductForm item={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={reload} />}
      {stock && <StockModal p={stock} onClose={() => setStock(null)} onSaved={reload} />}
    </>
  );
}

function ProductForm({ item, onClose, onSaved }: { item: Product | null; onClose: () => void; onSaved: () => void }) {
  const { business, today, toast } = useApp();
  const [v, setV] = useState({ entry_date: item?.entry_date ?? today, code: item?.code ?? "", name: item?.name ?? "", cost_price: String(item?.cost_price ?? ""), sale_price: String(item?.sale_price ?? ""), quantity: "", min_stock: String(item?.min_stock || "") });
  const [exempt, setExempt] = useState(item?.iva_exempt ?? false);
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const act = useSubmit();
  const save = async () => {
    const { quantity, ...rest } = v;
    await api.save<Product>("products", business.id, item?.id ?? null, { ...rest, code: v.code.trim(), name: v.name.trim(), cost_price: Number(v.cost_price) || 0, sale_price: Number(v.sale_price) || 0, min_stock: Number(v.min_stock) || 0, iva_exempt: exempt, ...(item ? {} : { quantity: Number(quantity) || 0 }) });
    onSaved(); toast("Producto guardado"); onClose();
  };
  const total = (Number(v.cost_price) || 0) * (item ? item.quantity : Number(v.quantity) || 0);
  return (
    <FormModal title={item ? "Editar producto" : "Agregar producto"} copy={COPY} submit="Guardar producto" onClose={onClose} onSubmit={save}
      aside={item && <button type="button" className="btn danger" style={{ marginRight: "auto" }} disabled={act.busy} onClick={() => window.confirm(`¿Quitar "${item.name}" del inventario? Su historial se conserva.`) && act.run(async () => { await api.archiveProduct(item.id); onSaved(); toast("Producto quitado"); onClose(); })}>Quitar</button>}>
      <div className="grid">
        <Field label="Fecha"><input type="date" required value={v.entry_date} onChange={(e) => set({ entry_date: e.target.value })} /></Field>
        <Field label="Código"><input required value={v.code} onChange={(e) => set({ code: e.target.value })} /></Field>
        <Field label="Nombre"><input required value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Precio de costo (Bs)"><Num required value={v.cost_price} onChange={(cost_price) => set({ cost_price })} /></Field>
        <Field label="Precio de venta sin IVA (Bs)"><Num value={v.sale_price} onChange={(sale_price) => set({ sale_price })} /></Field>
        {!item && <Field label="Cantidad"><Num required value={v.quantity} onChange={(quantity) => set({ quantity })} /></Field>}
        <Field label="Stock mínimo" hint="Te avisa cuando toca reponer."><Num value={v.min_stock} onChange={(min_stock) => set({ min_stock })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={exempt} onChange={(e) => setExempt(e.target.checked)} /> Exento de IVA</label>
      <p>Total al costo: <b className="num">{bs(total)}</b></p>
      {act.error && <div className="notice bad" role="alert">{act.error}</div>}
      {item && <AuditLine of={item} />}
    </FormModal>
  );
}

function StockModal({ p, onClose, onSaved }: { p: Product; onClose: () => void; onSaved: () => void }) {
  const { business, memberName, toast } = useApp();
  const [q, setQ] = useState(String(p.quantity));
  const [note, setNote] = useState("");
  const { data, error, reload } = useData(() => api.movements(business.id, p.id), [p.id]);
  return (
    <FormModal title={`Stock de ${p.name}`} copy={COPY} width={680} submit="Ajustar stock" onClose={onClose} onSubmit={async () => { await api.adjustStock(p.id, Number(q), note); onSaved(); toast("Stock ajustado"); onClose(); }}>
      <div className="grid"><Field label="Cantidad real"><Num required value={q} onChange={setQ} /></Field><Field label="Motivo"><input required placeholder="Conteo, merma, devolución…" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
      <h3>Movimientos</h3>
      {!data ? <Status error={error} loading onRetry={reload} /> : !data.length ? <p className="muted">Sin movimientos.</p> : <div className="scroll" style={{ maxHeight: 300 }}><table className="lines"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Usuario</th><th className="r">Cantidad</th><th className="r">Queda</th></tr></thead><tbody>{data.map((m) => <tr key={m.id}><td>{dateTime(m.created_at)}</td><td>{m.note ?? KIND[m.kind]}</td><td>{memberName(m.created_by)}</td><td className={`r ${m.quantity < 0 ? "bad" : "good"}`}>{m.quantity > 0 ? "+" : ""}{units(m.quantity)}</td><td className="r">{units(m.balance)}</td></tr>)}</tbody></table></div>}
    </FormModal>
  );
}
