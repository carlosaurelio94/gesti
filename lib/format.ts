import type { Method } from "./types";

export const TIME_ZONE = "America/Caracas";
export const METHOD_LABEL: Record<Method, string> = {
  cash: "Efectivo", card: "Punto de venta", mobile: "Pago móvil", foreign: "Moneda extranjera", transfer: "Transferencia",
};
export const SALE_METHODS: Method[] = ["cash", "card", "mobile", "foreign"];

const money = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" });
const qty = new Intl.NumberFormat("es-VE", { maximumFractionDigits: 3, useGrouping: "always" });
const compact = new Intl.NumberFormat("es-VE", { notation: "compact", maximumFractionDigits: 1 });

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const num = (n: number) => money.format(n);
export const bs = (n: number) => `Bs ${money.format(n)}`;
export const cur = (n: number, code: string) => (code === "VES" ? bs(n) : `${code} ${money.format(n)}`);
export const units = (n: number) => qty.format(n);
export const short = (n: number) => compact.format(n);

/** Fecha de hoy (YYYY-MM-DD) en la hora del negocio, no la del dispositivo. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => {
  const x = utc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86400000);
export const monthRange = (ym: string): [string, string] => {
  const [y, m] = ym.split("-").map(Number);
  return [`${ym}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)];
};
export const date = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "Sin fecha");
export const dateTime = (d: string) =>
  new Intl.DateTimeFormat("es-VE", { timeZone: TIME_ZONE, dateStyle: "short", timeStyle: "short" }).format(new Date(d));
export const monthName = (m: number, style: "long" | "short" = "long") =>
  new Intl.DateTimeFormat("es-VE", { month: style, timeZone: "UTC" }).format(new Date(Date.UTC(2026, m - 1, 1)));

export function dueLabel(due: string, now: string) {
  const d = daysBetween(now, due);
  if (d === 0) return "Vence hoy";
  if (d === 1) return "Vence mañana";
  if (d > 1) return `Vence en ${d} días`;
  return d === -1 ? "Venció ayer" : `Venció hace ${-d} días`;
}

/** Número para wa.me: 0414-1234567 → 584141234567. */
export function whatsappNumber(phone: string | null) {
  let d = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length === 11 && d.startsWith("0")) d = `58${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith("4")) d = `58${d}`;
  return d.length >= 11 ? d : null;
}

export function whatsappUrl(phone: string | null, template: string, vars: Record<string, string>) {
  const n = whatsappNumber(phone);
  const text = template.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}

export function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => {
    if (typeof v === "number") return String(v).replace(".", ",");
    // Evita que Excel ejecute como fórmula un texto cargado por un usuario.
    const s = /^[=+\-@\t\r]/.test(v ?? "") ? `'${v}` : (v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + [headers, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
}

export function downloadCsv(name: string, headers: string[], rows: (string | number | null)[][]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([toCsv(headers, rows)], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const searchable = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
