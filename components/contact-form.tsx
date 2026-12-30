"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import type { Customer, Supplier } from "@/lib/types";
import { useApp } from "./app-context";
import { AuditLine, Field, FormModal } from "./ui";

type Table = "customers" | "suppliers";
type Item<K extends Table> = K extends "customers" ? Customer : Supplier;
const FIELDS: Record<Table, [string, string, string?][]> = {
  customers: [["name", "Nombre"], ["id_number", "Cédula o RIF"], ["phone", "Teléfono", "0414-1234567"], ["email", "Correo"], ["address", "Dirección"]],
  suppliers: [["name", "Nombre"], ["tax_id", "RIF"], ["phone", "Teléfono"], ["email", "Correo"], ["address", "Dirección"], ["bank_name", "Banco"], ["bank_account", "Número de cuenta"], ["account_holder", "Titular de la cuenta"]],
};

export function ContactForm<K extends Table>({ table, item, onClose, onSaved }: { table: K; item?: Item<K>; onClose: () => void; onSaved: (v: Item<K>) => void | Promise<void> }) {
  const { business, toast } = useApp();
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS[table].map(([k]) => [k, (item as unknown as Record<string, string>)?.[k] ?? ""])));
  const noun = table === "customers" ? "cliente" : "proveedor";
  const save = async () => {
    const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || null]));
    const saved = await api.save<Item<K> & { id: string }>(table, business.id, item?.id ?? null, clean);
    await onSaved(saved); toast(`${noun === "cliente" ? "Cliente" : "Proveedor"} guardado`); onClose();
  };
  return (
    <FormModal title={item ? `Editar ${noun}` : `Nuevo ${noun}`} submit={`Guardar ${noun}`} onClose={onClose} onSubmit={save}>
      <div className="grid">
        {FIELDS[table].map(([k, label, ph]) => <Field key={k} label={label}><input required={k === "name"} type={k === "email" ? "email" : k === "phone" ? "tel" : "text"} placeholder={ph} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      </div>
      {item && <AuditLine of={item} />}
    </FormModal>
  );
}
