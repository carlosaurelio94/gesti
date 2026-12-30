import Papa from "papaparse";

type Kind = "text" | "number" | "date" | "bool" | "method" | "saleType";
export type Field = { key: string; label: string; kind: Kind; required?: boolean; aliases: string[]; sample: string };
export type Entity = { id: string; label: string; hint: string; fields: Field[] };

const f = (key: string, label: string, kind: Kind, sample: string, aliases: string[] = [], required = false): Field => ({ key, label, kind, sample, aliases, required });
const contact = [
  f("phone", "Teléfono", "text", "0414-1234567", ["tlf", "telf", "celular", "movil", "whatsapp", "phone"]),
  f("email", "Correo", "text", "maria@correo.com", ["email", "e-mail", "mail", "correo electronico"]),
  f("address", "Dirección", "text", "Av. Bolívar, Valencia", ["domicilio", "address"]),
];
const idNumber = (required = false) => f("id_number", "Cédula o RIF", "text", "V-12345678", ["cedula", "rif", "ci", "documento", "identificacion"], required);

export const ENTITIES: Entity[] = [
  { id: "customers", label: "Clientes", hint: "Si la cédula ya existe, se actualizan sus datos.",
    fields: [f("name", "Nombre", "text", "María Pérez", ["cliente", "razon social", "nombre y apellido", "name"], true), idNumber(), ...contact] },
  { id: "suppliers", label: "Proveedores", hint: "Si el RIF ya existe, se actualizan sus datos.",
    fields: [f("name", "Nombre", "text", "Distribuidora Andina", ["proveedor", "razon social", "name"], true), f("tax_id", "RIF", "text", "J-12345678-9", ["cedula o rif", "documento"]), ...contact,
      f("bank_name", "Banco", "text", "Banesco"), f("bank_account", "Cuenta", "text", "0134-0000-00-0000000000", ["numero de cuenta", "nro cuenta", "cuenta bancaria"]), f("account_holder", "Titular", "text", "Distribuidora Andina C.A.", ["titular de la cuenta"])] },
  { id: "products", label: "Inventario", hint: "Si el código ya existe, se actualiza el producto y su cantidad.",
    fields: [f("code", "Código", "text", "CAF-500", ["cod", "sku", "codigo de barras", "referencia", "code"], true), f("name", "Nombre", "text", "Café molido 500 g", ["producto", "descripcion", "articulo", "name"], true),
      f("entry_date", "Fecha", "date", "15/01/2026", ["fecha de ingreso"]), f("cost_price", "Precio de costo", "number", "450,00", ["costo", "costo unitario", "cost"]),
      f("sale_price", "Precio de venta", "number", "620,00", ["precio", "pvp", "price"]), f("quantity", "Cantidad", "number", "24", ["existencia", "existencias", "stock", "cant"]),
      f("min_stock", "Stock mínimo", "number", "5", ["minimo"]), f("iva_exempt", "Exento de IVA", "bool", "no", ["exento", "exonerado"])] },
  { id: "receivables", label: "Cuentas por cobrar", hint: "Crea el cliente si no existe. El monto es el saldo que te deben hoy.",
    fields: [idNumber(true), f("customer_name", "Nombre", "text", "María Pérez", ["cliente", "deudor"]), ...contact,
      f("amount", "Monto", "number", "1.250,00", ["saldo", "deuda", "monto adeudado", "total"], true), f("description", "Descripción", "text", "Factura 0123", ["concepto", "detalle", "factura"]),
      f("issue_date", "Fecha", "date", "15/01/2026", ["fecha de emision", "emision"], true), f("due_date", "Vencimiento", "date", "15/02/2026", ["fecha de vencimiento", "vence"]),
      f("next_reminder_date", "Fecha de recordatorio", "date", "10/02/2026", ["recordatorio"]), f("reminder_frequency_days", "Frecuencia en días", "number", "15", ["frecuencia"])] },
  { id: "sales", label: "Ventas históricas", hint: "Alimentan métricas e IVA sin tocar el stock. Los saldos pendientes se importan en Cuentas por cobrar.",
    fields: [f("sale_date", "Fecha", "date", "15/01/2026", ["fecha de venta", "emision"], true), f("total", "Total", "number", "1.160,00", ["monto", "total con iva", "importe"], true),
      f("type", "Tipo", "saleType", "contado", ["condicion", "tipo de venta"]), f("method", "Método de pago", "method", "pago móvil", ["metodo", "forma de pago", "pago"]),
      f("iva", "IVA", "number", "160,00", ["impuesto", "monto iva"]), f("iva_exempt", "Exento de IVA", "bool", "no", ["exento"]),
      f("external_ref", "Número", "text", "0001", ["factura", "nro factura", "numero de factura", "nro"]), f("description", "Descripción", "text", "Venta de mostrador", ["concepto", "detalle", "producto"]),
      idNumber(), f("customer_name", "Cliente", "text", "María Pérez", ["nombre", "nombre del cliente"]),
      f("currency_code", "Moneda", "text", "USD", ["divisa"]), f("exchange_rate", "Tasa de cambio", "number", "", ["tasa"])] },
  { id: "purchases", label: "Compras", hint: "Crea el proveedor si no existe. Quedan pendientes de pago salvo que indiques cómo se pagaron.",
    fields: [f("tax_id", "RIF", "text", "J-12345678-9", ["rif proveedor", "rif del proveedor"], true), f("supplier_name", "Proveedor", "text", "Distribuidora Andina", ["nombre", "razon social"]),
      f("invoice_number", "Número de factura", "text", "00451", ["factura", "nro factura", "numero"]), f("issue_date", "Fecha", "date", "15/01/2026", ["fecha de factura", "emision"], true),
      f("due_date", "Vencimiento", "date", "30/01/2026", ["fecha de vencimiento", "fecha de pago", "vence"]), f("subtotal", "Subtotal sin IVA", "number", "1.000,00", ["subtotal", "base imponible", "base", "monto"], true),
      f("iva_exempt", "Exonerado de IVA", "bool", "no", ["exonerado", "exento", "exento de iva"]), f("currency_code", "Moneda", "text", "", ["divisa"]), f("exchange_rate", "Tasa de cambio", "number", "", ["tasa"]),
      f("paid_method", "Pagada con", "method", "", ["metodo de pago", "forma de pago"])] },
];

export const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export async function readFile(file: File): Promise<{ headers: string[]; rows: unknown[][] }> {
  let data: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    data = (await readSheet(file)) as unknown[][];
  } else if (/\.(csv|txt|tsv)$/i.test(file.name)) {
    const buf = await file.arrayBuffer();
    let text: string;
    // Excel en español suele exportar CSV en Windows-1252.
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { text = new TextDecoder("windows-1252").decode(buf); }
    data = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" }).data;
  } else throw new Error("Usa un archivo .csv o .xlsx. Si tienes un .xls antiguo, guárdalo como .xlsx.");
  data = data.filter((r) => r.some((c) => c !== null && String(c).trim() !== ""));
  if (data.length < 2) throw new Error("El archivo necesita una fila de encabezados y al menos una fila de datos.");
  return { headers: data[0].map((h, i) => String(h ?? "").trim() || `Columna ${i + 1}`), rows: data.slice(1) };
}

/** Empareja encabezados con campos: primero coincidencia por nombre, después por alias. */
export function autoMap(entity: Entity, headers: string[]) {
  const map: Record<string, number> = {};
  const hs = headers.map(norm);
  const used = new Set<number>();
  for (const names of [(x: Field) => [x.label], (x: Field) => [x.key, ...x.aliases]])
    for (const field of entity.fields) {
      if (field.key in map) continue;
      const i = hs.findIndex((h, j) => !used.has(j) && names(field).some((n) => norm(n) === h));
      if (i >= 0) { map[field.key] = i; used.add(i); }
    }
  return map;
}

export function parseNumber(v: unknown, decimal: "," | "."): number | null {
  if (typeof v === "number") return v;
  let s = String(v).replace(/[^\d.,\-]/g, "");
  if (!s) return null;
  if (decimal === ",") {
    // "1234.56" en un archivo con coma decimal: ese punto no separa miles.
    s = !s.includes(",") && /^-?\d+\.(\d{1,2}|\d{4,})$/.test(s) ? s : s.replace(/\./g, "").replace(",", ".");
  } else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let p = m && [m[1], m[2], m[3]];
  if (!p) { m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})\b/); p = m && [m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]]; }
  if (!p) return null;
  const iso = `${p[0]}-${p[1].padStart(2, "0")}-${p[2].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

function convert(field: Field, v: unknown, decimal: "," | "."): { value?: unknown; error?: string } {
  const s = norm(v);
  switch (field.kind) {
    case "number": { const n = parseNumber(v, decimal); return n === null ? { error: `${field.label}: "${v}" no es un número` } : { value: n }; }
    case "date": { const d = parseDate(v); return d ? { value: d } : { error: `${field.label}: "${v}" no es una fecha válida (usa día/mes/año)` }; }
    case "bool":
      if (["si", "s", "x", "1", "true", "exento", "exonerado", "yes"].includes(s)) return { value: true };
      if (["no", "n", "0", "false", "gravado"].includes(s)) return { value: false };
      return { error: `${field.label}: usa "sí" o "no"` };
    case "saleType":
      if (s.includes("credito")) return { value: "credit" };
      if (s.includes("contado")) return { value: "cash" };
      return { error: `${field.label}: usa "contado" o "crédito"` };
    case "method":
      if (/efectivo/.test(s) && !/dolar|divisa|euro|usd/.test(s)) return { value: "cash" };
      if (/movil/.test(s)) return { value: "mobile" };
      if (/punto|tarjeta|debito|pos/.test(s)) return { value: "card" };
      if (/transfer/.test(s)) return { value: "transfer" };
      if (/divisa|dolar|usd|euro|extranjera|zelle/.test(s)) return { value: "foreign" };
      return { error: `${field.label}: no reconozco "${v}"` };
    default: return { value: String(v).trim() };
  }
}

export type ParsedRow = { line: number; data: Record<string, unknown>; errors: string[] };
export function parseRows(entity: Entity, rows: unknown[][], map: Record<string, number>, decimal: "," | "."): ParsedRow[] {
  return rows.map((r, i) => {
    const data: Record<string, unknown> = {}, errors: string[] = [];
    for (const field of entity.fields) {
      const raw = map[field.key] >= 0 ? r[map[field.key]] : null;
      if (raw === null || raw === undefined || String(raw).trim() === "") {
        if (field.required) errors.push(`Falta ${field.label.toLowerCase()}`);
        continue;
      }
      const c = convert(field, raw, decimal);
      if (c.error) errors.push(c.error); else data[field.key] = c.value;
    }
    if (entity.id === "sales") {
      data.type ??= "cash";
      if (data.type === "credit" && !data.id_number) errors.push("Una venta a crédito necesita la cédula del cliente");
    }
    if (data.method === "foreign" && !(data.currency_code && data.exchange_rate)) errors.push("Pago en moneda extranjera: faltan moneda y tasa");
    return { line: i + 2, data, errors };
  });
}
