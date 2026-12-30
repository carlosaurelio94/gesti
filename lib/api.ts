import { supabase } from "./supabase";
import type { Method } from "./payment-methods";
import type * as T from "./types";

type Result = { data: unknown; error: { message: string; code?: string } | null };

/** Traduce los errores técnicos de Postgres; los de negocio ya vienen en español. */
export function friendly(e: { message: string; code?: string }) {
  if (e.code === "23503") return "No se puede eliminar: tiene movimientos asociados.";
  if (e.code === "23505") return "Ya existe un registro con ese código, cédula o RIF.";
  if (e.code === "23514") return "Hay un valor fuera de lo permitido. Revisa montos y fechas.";
  if (e.code === "42501" && !e.message.startsWith("No tienes")) return "Tu usuario no tiene permiso para hacer esto.";
  if (/fetch|network/i.test(e.message)) return "No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.";
  return e.message;
}
async function run<R>(q: PromiseLike<Result>): Promise<R> {
  const { data, error } = await q;
  if (error) throw new Error(friendly(error));
  return data as R;
}
const rpc = <R>(fn: string, args: object = {}) => run<R>(supabase.rpc(fn, args));

type Query = ReturnType<ReturnType<typeof supabase.from>["select"]>;
/** Trae todas las filas en páginas: la API devuelve 1000 como máximo por pedido. */
async function all<R>(table: string, business: string, refine: (q: Query) => Query): Promise<R[]> {
  const out: R[] = [];
  for (let from = 0; ; from += 1000) {
    const q = refine(supabase.from(table).select("*").eq("business_id", business) as unknown as Query);
    const page = await run<R[]>(q.range(from, from + 999));
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

export const api = {
  // Negocio
  acceptInvitations: () => rpc<number>("accept_invitations"),
  businesses: () => run<T.Business[]>(supabase.from("businesses").select("*").order("created_at")),
  createBusiness: (name: string, fullName: string) => rpc<string>("create_business", { p_name: name, p_full_name: fullName }),
  updateBusiness: (id: string, v: Partial<T.Business>) => run(supabase.from("businesses").update(v).eq("id", id)),
  members: (b: string) => all<T.Member>("business_members", b, (q) => q.order("created_at")),
  removeMember: (b: string, user: string) => run(supabase.from("business_members").delete().eq("business_id", b).eq("user_id", user)),
  invitations: (b: string) => all<T.Invitation>("invitations", b, (q) => q.order("created_at")),
  invite: (b: string, email: string) => run(supabase.from("invitations").insert({ business_id: b, email })),
  cancelInvitation: (id: string) => run(supabase.from("invitations").delete().eq("id", id)),

  // Catálogos
  currencies: (b: string) => all<T.Currency>("currencies", b, (q) => q.order("created_at").order("code", { ascending: false })),
  products: (b: string) => all<T.Product>("products", b, (q) => q.eq("active", true).order("name").order("id")),
  customers: (b: string) => all<T.Customer>("customers", b, (q) => q.order("name").order("id")),
  suppliers: (b: string) => all<T.Supplier>("suppliers", b, (q) => q.order("name").order("id")),
  save: async <R extends { id: string }>(table: "currencies" | "products" | "customers" | "suppliers", b: string, id: string | null, v: object) =>
    run<R>(id ? supabase.from(table).update(v).eq("id", id).select("*").single() : supabase.from(table).insert({ ...v, business_id: b }).select("*").single()),
  remove: (table: "currencies" | "customers" | "suppliers", id: string) => run(supabase.from(table).delete().eq("id", id)),
  archiveProduct: (id: string) => run(supabase.from("products").update({ active: false }).eq("id", id)),
  adjustStock: (id: string, quantity: number, note: string) => rpc("adjust_stock", { p_product: id, p_new_quantity: quantity, p_note: note }),
  movements: (b: string, product: string) => all<T.Movement>("inventory_movements", b, (q) => q.eq("product_id", product).order("created_at", { ascending: false }).order("id")),

  // Ventas
  sales: (b: string, from: string, to: string) =>
    all<T.Sale>("v_sales", b, (q) => q.gte("sale_date", from).lte("sale_date", to).order("number", { ascending: false })),
  saleItems: (b: string, sale: string) => all<T.SaleItem>("sale_items", b, (q) => q.eq("sale_id", sale).order("id")),
  salePayments: (b: string, sale: string) => all<T.Payment>("payments", b, (q) => q.eq("sale_id", sale).order("id")),
  createSale: (p: object) => rpc<string>("create_sale", { p }),
  voidSale: (id: string) => rpc("void_sale", { p_sale: id }),

  // Cuentas por cobrar
  receivables: (b: string) => all<T.Receivable>("v_receivables", b, (q) => q.eq("voided", false).order("due_date").order("id")),
  receivablePayments: (b: string, id: string) => all<T.Payment>("payments", b, (q) => q.eq("receivable_id", id).order("paid_on").order("id")),
  createReceivable: (p: object) => rpc<string>("create_receivable", { p }),
  updateReceivable: (id: string, v: object) => run(supabase.from("receivables").update(v).eq("id", id)),
  collect: (id: string, date: string, p: T.PaymentInput) => rpc("collect_receivable", { p_receivable: id, p_date: date, p_payment: p }),
  markReminderSent: (id: string, today: string) => rpc<string | null>("mark_reminder_sent", { p_receivable: id, p_today: today }),
  dueReminders: (b: string, today: string) =>
    all<T.Receivable>("v_receivables", b, (q) => q.eq("voided", false).gt("balance", 0).lte("next_reminder_date", today).order("next_reminder_date").order("id")),

  // Compras
  purchases: (b: string, from: string, to: string) =>
    all<T.Purchase>("v_purchases", b, (q) => q.gte("issue_date", from).lte("issue_date", to).order("number", { ascending: false })),
  payables: (b: string, until?: string) =>
    all<T.Purchase>("v_purchases", b, (q) => {
      const open = q.eq("voided", false).gt("balance", 0);
      return (until ? open.lte("due_date", until) : open).order("due_date").order("id");
    }),
  createPurchase: (p: object) => rpc<string>("create_purchase", { p }),
  payPurchase: (id: string, date: string, method: Method, amount: number, rate: number | null, reference: string) =>
    rpc("pay_purchase", { p_purchase: id, p_date: date, p_method: method, p_amount: amount, p_rate: rate, p_reference: reference }),
  voidPurchase: (id: string) => rpc("void_purchase", { p_purchase: id }),
  attachInvoice: (id: string, path: string) => rpc("attach_invoice", { p_purchase: id, p_path: path }),
  uploadInvoice: async (b: string, file: File) => {
    const path = `${b}/${crypto.randomUUID()}.${INVOICE_TYPES[file.type]}`;
    const { error } = await supabase.storage.from("invoices").upload(path, file, { contentType: file.type });
    if (error) throw new Error(`No se pudo subir la factura: ${error.message}`);
    return path;
  },
  invoiceUrl: async (path: string) => {
    const { data, error } = await supabase.storage.from("invoices").createSignedUrl(path, 300);
    if (error) throw new Error("No se pudo abrir la factura.");
    return data.signedUrl;
  },

  // Métricas
  summary: (b: string, from: string, to: string) => rpc<T.Summary>("period_summary", { p_business: b, p_from: from, p_to: to }),
  series: (b: string, from: string, to: string, unit: "day" | "month") =>
    rpc<T.SeriesPoint[]>("sales_series", { p_business: b, p_from: from, p_to: to, p_unit: unit }),
  ivaByMonth: (b: string, year: number) => rpc<T.IvaMonth[]>("iva_by_month", { p_business: b, p_year: year }),

  importRows: (b: string, entity: string, rows: object[]) => rpc<T.ImportResult>("import_rows", { p_business: b, p_entity: entity, p_rows: rows }),
};

const INVOICE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
export const INVOICE_ACCEPT = Object.keys(INVOICE_TYPES).join(",");
export function invoiceError(f: File) {
  if (!INVOICE_TYPES[f.type]) return "La factura debe ser JPG, PNG o PDF.";
  if (f.size > 2 * 1024 * 1024) return `El archivo pesa ${(f.size / 1048576).toFixed(1)} MB y el máximo es 2 MB.`;
  return null;
}
