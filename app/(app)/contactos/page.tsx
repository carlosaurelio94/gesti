"use client";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ContactForm } from "@/components/contact-form";
import { Avatar, Empty, Head, Seg, Sheet, Status, useData, useMore, useSubmit } from "@/components/ui";
import { api } from "@/lib/api";
import { searchable } from "@/lib/format";
import type { Customer, Supplier } from "@/lib/types";

export default function Contactos() {
  const { business, toast } = useApp();
  const [tab, setTab] = useState<"customers" | "suppliers">("customers");
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<Customer | Supplier | "new" | null>(null);
  const { data, error, reload } = useData(async () => { const [customers, suppliers] = await Promise.all([api.customers(business.id), api.suppliers(business.id)]); return { customers, suppliers }; }, [business.id]);
  const act = useSubmit();
  const isC = tab === "customers";
  const doc = (x: Customer | Supplier) => ("tax_id" in x ? x.tax_id : x.id_number);
  const list: (Customer | Supplier)[] = data?.[tab] ?? [];
  const rows = list.filter((x) => searchable(`${x.name} ${doc(x) ?? ""} ${x.phone ?? ""}`).includes(searchable(text)));
  const { shown, more } = useMore(rows);
  return (
    <>
      <Head title="Contactos" text="Tus clientes y proveedores, con los datos para cobrar y pagar."><button className="btn primary" onClick={() => setEdit("new")}>{isC ? "Agregar cliente" : "Agregar proveedor"}</button></Head>
      <Sheet>
        <div className="sheet-head"><div className="filters"><Seg label="Mostrar" value={tab} onChange={setTab} options={[["customers", "Clientes"], ["suppliers", "Proveedores"]]} /><input type="search" aria-label="Buscar" placeholder="Buscar por nombre o documento" value={text} onChange={(e) => setText(e.target.value)} /></div></div>
        {act.error && <div className="notice bad" role="alert">{act.error}</div>}
        {!data ? <Status error={error} loading onRetry={reload} /> : !rows.length ? <Empty title={list.length ? "Nadie coincide con la búsqueda" : isC ? "Aún no tienes clientes" : "Aún no tienes proveedores"} /> : (
          <div className="scroll"><table>
            <thead><tr><th>Nombre</th><th>{isC ? "Cédula o RIF" : "RIF"}</th><th>Teléfono</th><th>Correo</th><th>{isC ? "Dirección" : "Cuenta bancaria"}</th><th /></tr></thead>
            <tbody>{shown.map((x) => <tr key={x.id}><td><div className="who"><Avatar name={x.name} copy={isC ? "var(--pink-wash)" : "var(--yellow-wash)"} /><button className="link" onClick={() => setEdit(x)}>{x.name}</button></div></td><td>{doc(x)}</td><td>{x.phone}</td><td>{x.email}</td><td>{"bank_account" in x ? [x.bank_name, x.bank_account].filter(Boolean).join(" ") : x.address}</td><td><div className="actions"><button className="btn sm danger" onClick={() => window.confirm(`¿Eliminar a ${x.name}?`) && act.run(async () => { await api.remove(tab, x.id); toast("Eliminado"); reload(); })}>Eliminar</button></div></td></tr>)}</tbody>
          </table>{more}</div>
        )}
      </Sheet>
      {edit && (isC ? <ContactForm table="customers" item={edit === "new" ? undefined : (edit as Customer)} onClose={() => setEdit(null)} onSaved={reload} /> : <ContactForm table="suppliers" item={edit === "new" ? undefined : (edit as Supplier)} onClose={() => setEdit(null)} onSaved={reload} />)}
    </>
  );
}
