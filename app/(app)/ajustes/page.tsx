"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { AuditLine, Avatar, Field, Head, Num, Sheet, useData, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";

const SAMPLE: Record<string, string> = { nombre: "María", saldo: "1.500,00", vencimiento: "15/01/2027" };

export default function Ajustes() {
  const { business, isOwner, refresh, toast, members, userId } = useApp();
  const [v, setV] = useState({ name: business.name, tax_id: business.tax_id ?? "", phone: business.phone ?? "", address: business.address ?? "", iva_rate: String(business.iva_rate), payable_alert_days: String(business.payable_alert_days), reminder_template: business.reminder_template });
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const [email, setEmail] = useState("");
  const inv = useData(() => api.invitations(business.id), [business.id]);
  const form = useSubmit(), team = useSubmit();
  return (
    <>
      <Head title="Ajustes" text={isOwner ? undefined : "Solo quien creó el negocio puede cambiar estos datos."} />
      <Sheet title="Negocio">
        <form className="sheet-body stack" onSubmit={(e) => { e.preventDefault(); form.run(async () => { await api.updateBusiness(business.id, { ...v, iva_rate: Number(v.iva_rate), payable_alert_days: Number(v.payable_alert_days) }); await refresh(); toast("Ajustes guardados"); }); }}>
          <div className="grid">
            <Field label="Nombre"><input required disabled={!isOwner} value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="RIF"><input disabled={!isOwner} value={v.tax_id} onChange={(e) => set({ tax_id: e.target.value })} /></Field>
            <Field label="Teléfono"><input disabled={!isOwner} value={v.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
            <Field label="Dirección"><input disabled={!isOwner} value={v.address} onChange={(e) => set({ address: e.target.value })} /></Field>
            <Field label="Alícuota de IVA (%)" hint="Se aplica a operaciones nuevas."><Num required max="100" disabled={!isOwner} value={v.iva_rate} onChange={(iva_rate) => set({ iva_rate })} /></Field>
            <Field label="Avisar pagos con anticipación (días)"><Num required max="60" step="1" disabled={!isOwner} value={v.payable_alert_days} onChange={(payable_alert_days) => set({ payable_alert_days })} /></Field>
          </div>
          <Field label="Mensaje de cobro por WhatsApp" hint="Puedes usar {nombre}, {negocio}, {saldo} y {vencimiento}."><textarea required disabled={!isOwner} value={v.reminder_template} onChange={(e) => set({ reminder_template: e.target.value })} /></Field>
          <div className="stack" style={{ gap: 6 }}><span className="label">Así lo recibe tu cliente</span><div className="bubble">{v.reminder_template.replace(/\{(\w+)\}/g, (m, k) => SAMPLE[k] ?? (k === "negocio" ? v.name : m))}</div></div>
          {form.error && <div className="notice bad" role="alert">{form.error}</div>}
          <AuditLine of={business} />
          {isOwner && <div><button className="btn primary" disabled={form.busy}>Guardar ajustes</button></div>}
        </form>
      </Sheet>
      <Sheet title="Equipo">
        <div className="sheet-body stack">
          <p className="muted">Cada persona entra con su propio correo, así queda registrado quién modificó cada dato.</p>
          <table className="lines"><tbody>
            {members.map((m) => <tr key={m.user_id}><td><div className="who"><Avatar name={m.full_name || m.email} /><div>{m.full_name || m.email}{m.full_name && <div className="muted small">{m.email}</div>}</div></div></td><td>{m.role === "owner" ? "Dueño" : "Equipo"}</td><td><div className="actions">{isOwner && m.user_id !== userId && <button className="btn sm danger" onClick={() => window.confirm(`¿Quitar el acceso a ${m.email}?`) && team.run(async () => { await api.removeMember(business.id, m.user_id); await refresh(); toast("Acceso quitado"); })}>Quitar acceso</button>}</div></td></tr>)}
            {inv.data?.map((i) => <tr key={i.id}><td>{i.email}</td><td>Invitación pendiente</td><td><div className="actions">{isOwner && <button className="btn sm" onClick={() => team.run(async () => { await api.cancelInvitation(i.id); inv.reload(); })}>Cancelar</button>}</div></td></tr>)}
          </tbody></table>
          {isOwner && <form className="row" style={{ alignItems: "end" }} onSubmit={(e) => { e.preventDefault(); team.run(async () => { await api.invite(business.id, email.trim().toLowerCase()); setEmail(""); inv.reload(); toast("Invitación creada"); }); }}>
            <Field label="Correo de la persona" hint="Avísale tú: al entrar a Gesti con ese correo se suma a este negocio, aunque ya tenga otro."><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field><button className="btn" disabled={team.busy} style={{ marginBottom: 24 }}>Invitar</button>
          </form>}
          {team.error && <div className="notice bad" role="alert">{team.error}</div>}
        </div>
      </Sheet>
    </>
  );
}
