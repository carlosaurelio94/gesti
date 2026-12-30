export type Audit = { created_at: string; updated_at: string; created_by: string | null; updated_by: string | null };

export type Method = "cash" | "card" | "mobile" | "foreign" | "transfer";
export type SaleType = "cash" | "credit";

export type Business = Audit & {
  id: string; name: string; tax_id: string | null; phone: string | null; address: string | null;
  iva_rate: number; payable_alert_days: number; reminder_template: string;
};
export type Member = Audit & { business_id: string; user_id: string; email: string; full_name: string | null; role: "owner" | "staff" };
export type Invitation = Audit & { id: string; email: string };
export type Currency = Audit & { id: string; code: string; name: string; symbol: string; rate: number | null };
export type Customer = Audit & { id: string; name: string; id_number: string | null; phone: string | null; email: string | null; address: string | null };
export type Supplier = Audit & {
  id: string; name: string; tax_id: string | null; phone: string | null; email: string | null; address: string | null;
  bank_name: string | null; bank_account: string | null; account_holder: string | null;
};
export type Product = Audit & {
  id: string; entry_date: string; code: string; name: string; cost_price: number; sale_price: number;
  quantity: number; total_cost: number; min_stock: number; iva_exempt: boolean; active: boolean;
};
export type Movement = Audit & { id: string; kind: string; quantity: number; balance: number; note: string | null };
export type Sale = Audit & {
  id: string; number: number; sale_date: string; type: SaleType; customer_id: string | null; customer_name: string | null;
  taxable_base: number; exempt_base: number; iva_rate: number; iva: number; total: number; cost_total: number;
  notes: string | null; voided: boolean; methods: Method[];
};
export type SaleItem = Audit & { id: string; description: string; quantity: number; unit_price: number; iva_exempt: boolean; line_total: number };
export type Payment = Audit & {
  id: string; paid_on: string; method: Method; currency_code: string; exchange_rate: number; amount: number; amount_base: number; reference: string | null;
};
export type Receivable = Audit & {
  id: string; customer_id: string; sale_id: string | null; description: string; issue_date: string; due_date: string | null;
  amount: number; paid_amount: number; balance: number; next_reminder_date: string | null; reminder_frequency_days: number | null;
  last_reminder_at: string | null; voided: boolean; customer_name: string; id_number: string | null; phone: string | null; email: string | null; address: string | null;
};
export type Purchase = Audit & {
  id: string; number: number; supplier_id: string; invoice_number: string | null; issue_date: string; due_date: string;
  currency_code: string; exchange_rate: number; iva_exempt: boolean; iva_rate: number; subtotal: number; exempt_amount: number; iva: number; total: number;
  paid_amount: number; balance: number; iva_base: number; total_base: number; invoice_path: string | null; notes: string | null; voided: boolean;
  supplier_name: string; supplier_tax_id: string | null; supplier_phone: string | null; supplier_email: string | null;
  bank_name: string | null; bank_account: string | null; account_holder: string | null;
};
export type PaymentInput = { method: Method; currency_code?: string; exchange_rate?: number; amount: number; reference?: string };

export type Summary = {
  sales_total: number; sales_count: number; sales_cash: number; sales_credit: number; gross_profit: number;
  sales_taxable: number; sales_exempt: number; sales_iva: number;
  purchases_total: number; purchases_count: number; purchases_exempt: number; purchases_iva: number;
  collected: number; paid_out: number;
  by_method: { method: Method; currency_code: string; amount: number; amount_base: number; count: number }[];
  top_products: { name: string; quantity: number; total: number }[];
  by_supplier: { name: string; total: number }[];
};
export type SeriesPoint = { bucket: string; cash: number; credit: number };
export type IvaMonth = { month: number; sales_iva: number; purchases_iva: number };
export type ImportResult = { inserted: number; updated: number; skipped: number; errors: { row: number; message: string }[] };
