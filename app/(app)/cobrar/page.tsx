"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { newPay, PaymentEditor, payText, resolve, toInput } from "@/components/payments";
import { FREQUENCIES, FrequencySelect, SendReminder } from "@/components/reminder";
import { AuditLine, Avatar, Empty, Field, FormModal, Head, Hero, Modal, Num, Picker, Seg, Sheet, Status, useData, useMore, useSubmit, useWide } from "@/components/ui";
import { api } from "@/lib/api";
import { bs, date, downloadCsv, dueLabel, num, round2, searchable } from "@/lib/format";
import { METHOD_LABEL } from "@/lib/payment-methods";
import type { Receivable } from "@/lib/types";

const COPY = "var(--pink)";
type View = "open" | "today" | "paid";
const freqText = (n: number | null) => (n ? FREQUENCIES.find(([v]) => v === String(n))?.[1] ?? `Cada ${n} días` : "Una vez");

export default function Cobrar() {
  const { business, today } = useApp();
  const [view, setView] = useState<View>("open");
  const [text, setText] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const wide = useWide();
  const { data, error, reload } = useData(() => api.receivables(business.id), [business.id]);
  const open = (data ?? []).filter((r) => r.balance > 0);
  const sum = (l: Receivable[]) => num(l.reduce((a, r) => a + r.balance, 0));
  const isDue = (r: Receivable) => !!r.next_reminder_date && r.next_reminder_date <= today;
  const rows = (view === "paid" ? (data ?? []).filter((r) => r.balance <= 0) : view === "today" ? open.filter(isDue) : open)
    .filter((r) => searchable(`${r.customer_name} ${r.id_number ?? ""} ${r.phone ?? ""} ${r.description}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  const groups: [string, (r: Receivable) => boolean][] = view === "paid" ? [["Pagadas", () => true]] : [
    ["Vencidas", (r) => !!r.due_date && r.due_date < today], ["Vencen hoy", (r) => r.due_date === today], ["Más adelante", (r) => !r.due_date || r.due_date > today],
  ];
  const ordered = groups.map(([title, test]) => [title, shown.filter(test)] as const).filter(([, l]) => l.length);
  // Con ancho suficiente el detalle va al lado del listado; si no hay nadie elegido, muestra al primero.
  const chosen = rows.find((r) => r.id === openId) ?? (wide ? ordered[0]?.[1][0] : undefined);
  const detail = chosen && <DebtDetail key={`${chosen.id} ${chosen.next_reminder_date}`} r={chosen} onClose={() => setOpenId(null)} reload={reload} />;
  return (
    <>
      <Head title="Cuentas por cobrar" text="Las ventas a crédito llegan aquí solas."><button className="btn primary" onClick={() => setCreating(true)}>Agregar deuda</button></Head>
      {open.length > 0 && <Hero copy={COPY} label="Te deben" value={sum(open)} stats={[
        ["Vencido", sum(open.filter((r) => r.due_date && r.due_date < today)), open.some((r) => r.due_date && r.due_date < today) ? "bad" : undefined], ["Vence hoy", sum(open.filter((r) => r.due_date === today))], ["Recordatorios para hoy", String(open.filter(isDue).length)],
      ]} />}
      <Sheet>
        <div className="sheet-head">
          <div className="filters"><Seg label="Vista" value={view} onChange={setView} options={[["open", "Pendientes"], ["today", "Recordar hoy"], ["paid", "Pagadas"]]} /><input type="search" aria-label="Buscar" placeholder="Buscar deudor, cédula o teléfono" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv("cuentas-por-cobrar", ["Nombre", "Cédula o RIF", "Teléfono", "Correo", "Dirección", "Descripción", "Fecha", "Vencimiento", "Monto", "Saldo", "Próximo recordatorio", "Frecuencia en días"], rows.map((r) => [r.customer_name, r.id_number, r.phone, r.email, r.address, r.description, date(r.issue_date), r.due_date && date(r.due_date), r.amount, r.balance, r.next_reminder_date && date(r.next_reminder_date), r.reminder_frequency_days]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length && <Empty title={view === "today" ? "No hay recordatorios para hoy" : view === "paid" ? "Todavía no hay cuentas pagadas" : text ? "Ningún deudor coincide" : "Nadie te debe"} />}
      </Sheet>
      {data && rows.length > 0 && <div className="debts">
        <section className="people" aria-label="Deudores">
          {ordered.map(([title, list]) => [<h2 key={title}>{title}</h2>, ...list.map((r) => (
            <button key={r.id} className="person" aria-pressed={wide ? r.id === chosen?.id : undefined} onClick={() => setOpenId(r.id)}>
              <Avatar name={r.customer_name} copy="var(--pink-wash)" />
              <span><b>{r.customer_name}</b><span className="small muted">{r.description || "Sin detalle"}</span></span>
              <span className="num"><b>{num(r.balance > 0 ? r.balance : r.amount)}</b><span className={`small ${r.balance > 0 && r.due_date && r.due_date < today ? "bad" : "muted"}`}>{r.balance <= 0 ? "Pagada" : r.due_date ? dueLabel(r.due_date, today) : "Sin vencimiento"}</span></span>
            </button>))])}
          {more}
        </section>
        {wide && detail && <aside className="card" aria-label="Detalle de la deuda">{detail}</aside>}
      </div>}
      {creating && <NewDebt onClose={() => setCreating(false)} onSaved={reload} />}
      {!wide && chosen && <Modal title="Detalle de la deuda" copy={COPY} width={560} onClose={() => setOpenId(null)}><div className="dlg-body">{detail}</div></Modal>}
    </>
  );
}

function NewDebt({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { business, today, refresh, toast } = useApp();
  const { data: customers, error, reload } = useData(() => api.customers(business.id), [business.id]);
  const [customer, setCustomer] = useState("");
  const [adding, setAdding] = useState(false);
  const [v, setV] = useState({ amount: "", description: "", issue_date: today, due_date: "", next_reminder_date: "", reminder_frequency_days: "30" });
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x });
  if (!customers) return <Modal title="Agregar deuda" copy={COPY} onClose={onClose}><div className="dlg-body"><Status error={error} loading onRetry={reload} /></div></Modal>;
  return (
    <>
      <FormModal title="Agregar deuda" copy={COPY} submit="Agregar deuda" onClose={onClose} onSubmit={async () => {
        if (!customer) throw new Error("Elige quién te debe.");
        await api.createReceivable({ ...v, amount: Number(v.amount), business_id: business.id, customer_id: customer });
        onSaved(); refresh(); toast("Deuda agregada"); onClose();
      }}>
        <p className="muted">Para deudas que no vienen de una venta registrada en Gesti. No suman a tus ventas.</p>
        <div className="field"><span>Deudor</span><Picker label="Deudor" placeholder="Busca por nombre o cédula" value={customer} onPick={setCustomer} options={customers.map((c) => ({ id: c.id, label: c.name, detail: c.id_number ?? "", search: c.id_number ?? "" }))} /><button type="button" className="link small" onClick={() => setAdding(true)}>Agregar cliente nuevo</button></div>
        <div className="grid">
          <Field label="Monto (Bs)"><Num required min="0.01" value={v.amount} onChange={(amount) => set({ amount })} /></Field>
          <Field label="Concepto"><input value={v.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Fecha"><input type="date" required value={v.issue_date} onChange={(e) => set({ issue_date: e.target.value })} /></Field>
          <Field label="Vence el"><input type="date" value={v.due_date} onChange={(e) => set({ due_date: e.target.value, next_reminder_date: v.next_reminder_date || e.target.value })} /></Field>
          <Field label="Recordar por WhatsApp el"><input type="date" value={v.next_reminder_date} onChange={(e) => set({ next_reminder_date: e.target.value })} /></Field>
          <div className="field"><span>Repetir recordatorio</span><FrequencySelect value={v.reminder_frequency_days} onChange={(reminder_frequency_days) => set({ reminder_frequency_days })} /></div>
        </div>
      </FormModal>
      {adding && <ContactForm table="customers" onClose={() => setAdding(false)} onSaved={(c) => { customers.push(c); setCustomer(c.id); }} />}
    </>
  );
}

function DebtDetail({ r, onClose, reload }: { r: Receivable; onClose: () => void; reload: () => void }) {
  const { business, today, refresh, toast } = useApp();
  const pays = useData(() => api.receivablePayments(business.id, r.id), [r.id, r.paid_amount]);
  const [pay, setPay] = useState([newPay()]);
  const [day, setDay] = useState(today);
  const [next, setNext] = useState(r.next_reminder_date ?? "");
  const [freq, setFreq] = useState(String(r.reminder_frequency_days ?? ""));
  const [editing, setEditing] = useState(false);
  const act = useSubmit();
  const resolved = resolve(pay, r.balance, false);
  const after = Math.max(0, round2(r.balance - resolved[0].base));
  const done = (msg: string) => { reload(); refresh(); toast(msg); };
  const paidPart = r.amount > 0 ? Math.min(100, Math.round((r.paid_amount / r.amount) * 100)) : 0;
  return (
    <>
      <div className="row between" style={{ alignItems: "start" }}>
        <div><h2>{r.customer_name}</h2><p className="muted">{[r.id_number, r.phone].filter(Boolean).join(", ") || "Sin cédula ni teléfono"}</p></div>
        <button className="link" onClick={() => setEditing(true)}>Editar datos</button>
      </div>
      <div>
        <div className="row between num"><span>Abonado {num(r.paid_amount)}</span><span>de {num(r.amount)}</span></div>
        <div className="meter" role="img" aria-label={`Abonado ${paidPart} por ciento`}><i style={{ width: `${paidPart}%` }} /></div>
        <div className="row between" style={{ alignItems: "baseline" }}><span className="strong">Saldo</span><b className="num" style={{ fontSize: 26, letterSpacing: "-.02em" }}>{bs(r.balance)}</b></div>
      </div>
      {r.balance > 0 && <>
        <form className="remind" onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api.updateReceivable(r.id, { next_reminder_date: next || null, reminder_frequency_days: Number(freq) || null }); done("Recordatorio programado"); }); }}>
          <div><h3>Recordatorio por WhatsApp</h3><p className="small">{!r.next_reminder_date ? "Sin programar." : `${r.next_reminder_date <= today ? "Toca hoy" : `Programado para el ${date(r.next_reminder_date)}`}. ${r.reminder_frequency_days ? `Se repite: ${freqText(r.reminder_frequency_days).toLowerCase()}.` : "No se repite."}`}</p></div>
          <SendReminder item={r} onSent={reload} />
          <details><summary>Cambiar fecha o frecuencia</summary><div className="stack" style={{ gap: 12 }}><Field label="Próxima fecha"><input type="date" value={next} onChange={(e) => setNext(e.target.value)} /></Field><div className="field"><span>Repetir</span><FrequencySelect value={freq} onChange={setFreq} /></div><button className="btn sm" disabled={act.busy}>Programar</button></div></details>
        </form>
        <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); act.run(async () => {
          const input = toInput(resolved)[0];
          if (!input) throw new Error("Indica el monto del abono.");
          await api.collect(r.id, day, input); setPay([newPay()]); done("Abono registrado"); if (after === 0) onClose();
        }); }}>
          <h3>Registrar abono</h3>
          <PaymentEditor single rows={pay} onChange={setPay} total={r.balance} fill={false} />
          <Field label="Fecha"><input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <p className="row between num"><span>Quedaría debiendo</span><b>{bs(after)}</b></p>
          <button className="btn primary big" disabled={act.busy}>Registrar abono</button>
        </form>
      </>}
      {act.error && <div className="notice bad" role="alert">{act.error}</div>}
      {pays.data && pays.data.length > 0 && <div><h3>Abonos</h3>{pays.data.map((p) => <p key={p.id} className="small">{date(p.paid_on)}, {METHOD_LABEL[p.method].toLowerCase()}: {payText(p)}{p.reference && `, ref. ${p.reference}`}</p>)}</div>}
      <details><summary>Más datos</summary><dl className="dl"><dt>Concepto</dt><dd>{r.description || "Sin detalle"}</dd><dt>Fecha</dt><dd>{date(r.issue_date)}</dd><dt>Vence</dt><dd>{date(r.due_date)}</dd><dt>Correo</dt><dd>{r.email ?? "Sin cargar"}</dd><dt>Dirección</dt><dd>{r.address ?? "Sin cargar"}</dd></dl><AuditLine of={r} /></details>
      {editing && <EditCustomer id={r.customer_id} onClose={() => setEditing(false)} onSaved={reload} />}
    </>
  );
}
function EditCustomer({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { business } = useApp();
  const { data } = useData(() => api.customers(business.id), [id]);
  const item = data?.find((c) => c.id === id);
  return item ? <ContactForm table="customers" item={item} onClose={onClose} onSaved={onSaved} /> : null;
}
