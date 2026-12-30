import type { Audit, Customer, Supplier } from "./types";

/** `aliases` son otros encabezados con los que el campo puede venir en un archivo importado. */
export type ContactField<K extends string = string> = { key: K; label: string; sample: string; aliases: string[]; input: "text" | "tel" | "email"; required?: boolean };
type FieldsOf<T> = { [K in Exclude<keyof T, keyof Audit | "id"> & string]: ContactField<K> };

const shared = {
  phone: { key: "phone", label: "Teléfono", sample: "0414-1234567", input: "tel", aliases: ["tlf", "telf", "celular", "movil", "whatsapp", "phone"] },
  email: { key: "email", label: "Correo", sample: "maria@correo.com", input: "email", aliases: ["email", "e-mail", "mail", "correo electronico"] },
  address: { key: "address", label: "Dirección", sample: "Av. Bolívar, Valencia", input: "text", aliases: ["domicilio", "address"] },
} satisfies Partial<FieldsOf<Customer>>;

/** Única definición de los campos de un contacto: la usan el formulario y la importación. Si a un tipo le falta un campo aquí, no compila. */
export const CUSTOMER_FIELDS: FieldsOf<Customer> = {
  name: { key: "name", label: "Nombre", sample: "María Pérez", input: "text", required: true, aliases: ["cliente", "razon social", "nombre y apellido", "name"] },
  id_number: { key: "id_number", label: "Cédula o RIF", sample: "V-12345678", input: "text", aliases: ["cedula", "rif", "ci", "documento", "identificacion"] },
  ...shared,
};
export const SUPPLIER_FIELDS: FieldsOf<Supplier> = {
  name: { key: "name", label: "Nombre", sample: "Distribuidora Andina", input: "text", required: true, aliases: ["proveedor", "razon social", "name"] },
  tax_id: { key: "tax_id", label: "RIF", sample: "J-12345678-9", input: "text", aliases: ["cedula o rif", "documento"] },
  ...shared,
  bank_name: { key: "bank_name", label: "Banco", sample: "Banesco", input: "text", aliases: [] },
  bank_account: { key: "bank_account", label: "Número de cuenta", sample: "0134-0000-00-0000000000", input: "text", aliases: ["cuenta", "nro cuenta", "cuenta bancaria"] },
  account_holder: { key: "account_holder", label: "Titular de la cuenta", sample: "Distribuidora Andina C.A.", input: "text", aliases: ["titular"] },
};
export const CONTACT_FIELDS: Record<"customers" | "suppliers", ContactField[]> = {
  customers: Object.values(CUSTOMER_FIELDS), suppliers: Object.values(SUPPLIER_FIELDS),
};
