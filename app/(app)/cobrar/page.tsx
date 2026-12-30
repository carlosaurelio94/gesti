"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { newPay, PaymentEditor, payText, resolve, toInput } from "@/components/payments";
import { FREQUENCIES, FrequencySelect, SendReminder } from "@/components/reminder";
import { AuditLine, Empty, Field, FormModal, Head, Modal, Num, Picker, Seg, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";
import { bs, date, downloadCsv, dueLabel, METHOD_LABEL, num, round2, SALE_METHODS, searchable } from "@/lib/format";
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
  const { data, error, reload } = useData(() => api.receivables(business.id), [business.id]);
  const open = (data ?? []).filter((r) => r.balance > 0);
  const sum = (l: Receivable[]) => bs(l.reduce((a, r) => a + r.balance, 0));
  const isDue = (r: Receivable) => !!r.next_reminder_date && r.next_reminder_date <= today;
  const rows = (view === "paid" ? (data ?? []).filter((r) => r.balance <= 0) : view === "today" ? open.filter(isDue) : open)
    .filter((r) => searchable(`${r.customer_name} ${r.id_number ?? ""} ${r.phone ?? ""} ${r.description}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  const chosen = data?.find((r) => r.id === openId);
  return (
    <>
      <Head title="Cuentas por cobrar" text="Las ventas a crédito llegan aquí solas."><button className="btn primary" onClick={() => setCreating(true)}>Agregar deuda</button></Head>
      <Sheet copy={COPY}>
        {open.length > 0 && <div className="sheet-head row" style={{ gap: 40, justifyContent: "start", paddingBottom: 4 }}>
          <div><span className="muted">Te deben</span><h2>{sum(open)}</h2></div><div><span className="muted">Vencido</span><h2 className="bad">{sum(open.filter((r) => r.due_date && r.due_date < today))}</h2></div><div><span className="muted">Recordatorios para hoy</span><h2>{open.filter(isDue).length}</h2></div>
        </div>}
        <div className="sheet-head">
          <div className="filters"><Seg label="Vista" value={view} onChange={setView} options={[["open", "Pendientes"], ["today", "Recordar hoy"], ["paid", "Pagadas"]]} /><input type="search" aria-label="Buscar" placeholder="Buscar deudor, cédula o teléfono" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <button className="btn sm" disabled={!rows.length} onClick={() => downloadCsv("cuentas-por-cobrar", ["Nombre", "Cédula o RIF", "Teléfono", "Correo", "Dirección", "Descripción", "Fecha", "Vencimiento", "Monto", "Saldo", "Próximo recordatorio", "Frecuencia en días"], rows.map((r) => [r.customer_name, r.id_number, r.phone, r.email, r.address, r.description, date(r.issue_date), r.due_date && date(r.due_date), r.amount, r.balance, r.next_reminder_date && date(r.next_reminder_date), r.reminder_frequency_days]))}>Exportar CSV</button>
        </div>
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={view === "today" ? "No hay recordatorios para hoy" : view === "paid" ? "Todavía no hay cuentas pagadas" : text ? "Ningún deudor coincide" : "Nadie te debe"} /> : (
          <div className="scroll"><table>
            <thead><tr><th>Deudor</th><th>Contacto</th><th>Concepto</th><th>Vence</th><th>Recordatorio</th><th className="r">Saldo Bs</th><th /></tr></thead>
            <tbody>{shown.map((r) => <tr key={r.id}>
              <td><button className="link" onClick={() => setOpenId(r.id)}>{r.customer_name}</button><div className="muted small">{r.id_number ?? "Sin cédula"}</div></td>
              <td>{r.phone ?? "Sin teléfono"}<div className="muted small">{r.email}</div></td><td>{r.description || "Sin detalle"}</td>
              <td>{date(r.due_date)}{r.balance > 0 && r.due_date && r.due_date <= today && <div className="small bad">{dueLabel(r.due_date, today)}</div>}</td>
              <td>{r.balance <= 0 ? <span className="tag good">Pagada</span> : r.next_reminder_date ? <>{date(r.next_reminder_date)}<div className="muted small">{freqText(r.reminder_frequency_days)}</div></> : "Sin programar"}</td>
              <td className="r strong">{num(r.balance)}</td><td>{r.balance > 0 && isDue(r) && <SendReminder item={r} onSent={reload} />}</td>
            </tr>)}</tbody>
          </table>{more}</div>
        )}
      </Sheet>
      {creating && <NewDebt onClose={() => setCreating(false)} onSaved={reload} />}
      {chosen && <DebtDetail key={chosen.id} r={chosen} onClose={() => setOpenId(null)} reload={reload} />}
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
  return (
    <>
      <Modal title={r.customer_name} copy={COPY} width={740} onClose={onClose}>
        <div className="dlg-body">
          <div className="cols">
            <div className="stack" style={{ gap: 10 }}><h3>Deudor</h3><dl className="dl"><dt>Cédula</dt><dd>{r.id_number ?? "Sin cargar"}</dd><dt>Teléfono</dt><dd>{r.phone ?? "Sin cargar"}</dd><dt>Correo</dt><dd>{r.email ?? "Sin cargar"}</dd><dt>Dirección</dt><dd>{r.address ?? "Sin cargar"}</dd></dl><button className="link small" onClick={() => setEditing(true)}>Editar datos</button></div>
            <div className="stack" style={{ gap: 10 }}><h3>{r.description || "Deuda"}</h3><dl className="dl"><dt>Fecha</dt><dd>{date(r.issue_date)}</dd><dt>Vence</dt><dd>{date(r.due_date)}</dd><dt>Monto</dt><dd>{bs(r.amount)}</dd><dt>Abonado</dt><dd>{bs(r.paid_amount)}</dd><dt>Saldo</dt><dd className="strong">{bs(r.balance)}</dd></dl></div>
          </div>
          {pays.data && pays.data.length > 0 && <div><h3>Abonos</h3>{pays.data.map((p) => <p key={p.id}>{date(p.paid_on)}, {METHOD_LABEL[p.method].toLowerCase()}: {payText(p)}{p.reference && `, ref. ${p.reference}`}</p>)}</div>}
          {r.balance > 0 && <>
            <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); act.run(async () => {
              const input = toInput(resolved)[0];
              if (!input) throw new Error("Indica el monto del abono.");
              await api.collect(r.id, day, input); setPay([newPay()]); done("Abono registrado"); if (after === 0) onClose();
            }); }}>
              <h3>Registrar abono</h3>
              <PaymentEditor single rows={pay} onChange={setPay} total={r.balance} fill={false} methods={SALE_METHODS} />
              <div className="row between" style={{ alignItems: "end" }}><Field label="Fecha"><input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></Field><span className="num">Quedaría debiendo {bs(after)}</span><button className="btn primary" disabled={act.busy}>Registrar abono</button></div>
            </form>
            <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api.updateReceivable(r.id, { next_reminder_date: next || null, reminder_frequency_days: Number(freq) || null }); done("Recordatorio programado"); }); }}>
              <h3>Recordatorio por WhatsApp</h3>
              <div className="row" style={{ alignItems: "end" }}><Field label="Próxima fecha"><input type="date" value={next} onChange={(e) => setNext(e.target.value)} /></Field><div className="field"><span>Repetir</span><FrequencySelect value={freq} onChange={setFreq} /></div><button className="btn" disabled={act.busy}>Programar</button></div>
            </form>
          </>}
          {act.error && <div className="notice bad" role="alert">{act.error}</div>}
          <AuditLine of={r} />
        </div>
      </Modal>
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
