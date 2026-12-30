"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { CONTACT_FIELDS } from "@/lib/contact-fields";
import type { Customer, Supplier } from "@/lib/types";
import { useApp } from "./app-context";
import { AuditLine, Field, FormModal } from "./ui";

type Table = "customers" | "suppliers";
type Item<K extends Table> = K extends "customers" ? Customer : Supplier;

export function ContactForm<K extends Table>({ table, item, onClose, onSaved }: { table: K; item?: Item<K>; onClose: () => void; onSaved: (v: Item<K>) => void | Promise<void> }) {
  const { business, toast } = useApp();
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(CONTACT_FIELDS[table].map(({ key: k }) => [k, (item as unknown as Record<string, string>)?.[k] ?? ""])));
  const noun = table === "customers" ? "cliente" : "proveedor";
  const save = async () => {
    const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || null]));
    const saved = await api.save<Item<K> & { id: string }>(table, business.id, item?.id ?? null, clean);
    await onSaved(saved); toast(`${noun === "cliente" ? "Cliente" : "Proveedor"} guardado`); onClose();
  };
  return (
    <FormModal title={item ? `Editar ${noun}` : `Nuevo ${noun}`} submit={`Guardar ${noun}`} onClose={onClose} onSubmit={save}>
      <div className="grid">
        {CONTACT_FIELDS[table].map(({ key: k, label, input, sample, required }) => <Field key={k} label={label}><input required={required} type={input} placeholder={input === "tel" ? sample : undefined} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      </div>
      {item && <AuditLine of={item} />}
    </FormModal>
  );
}
