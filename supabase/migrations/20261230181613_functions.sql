-- Operaciones transaccionales. SECURITY DEFINER con verificación explícita de pertenencia.
create function private.assert_member(b uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if b is null or not exists (select 1 from public.business_members where business_id = b and user_id = auth.uid())
  then raise exception 'No tienes acceso a este negocio' using errcode = '42501'; end if;
end $$;

create function private.next_number(b uuid, k text) returns int
language sql security definer set search_path = '' as $$
  insert into public.document_counters (business_id, kind, last_number) values (b, k, 1)
  on conflict (business_id, kind) do update set last_number = public.document_counters.last_number + 1
  returning last_number $$;

create function private.move_stock(b uuid, p uuid, delta numeric, k text, n text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.products;
begin
  select * into v from public.products where business_id = b and id = p for update;
  if not found then raise exception 'Producto no encontrado'; end if;
  if v.quantity + delta < 0 then
    raise exception 'Stock insuficiente de "%": hay %', v.name, trim_scale(v.quantity);
  end if;
  update public.products set quantity = quantity + delta where id = p;
  insert into public.inventory_movements (business_id, product_id, kind, quantity, balance, note)
  values (b, p, k, delta, v.quantity + delta, n);
end $$;

create function private.log_initial_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.quantity > 0 then
    insert into public.inventory_movements (business_id, product_id, kind, quantity, balance, note)
    values (new.business_id, new.id, 'initial', new.quantity, new.quantity, 'Carga inicial');
  end if;
  return null;
end $$;
create trigger initial_stock after insert on public.products
  for each row execute function private.log_initial_stock();

-- Registra un cobro y devuelve su valor en Bs. p = {method, currency_code, exchange_rate, amount, reference}
create function private.add_payment(b uuid, s uuid, r uuid, d date, p jsonb) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  m public.payment_method := (p->>'method')::public.payment_method;
  cur text := case when m = 'foreign' then upper(p->>'currency_code') else 'VES' end;
  rate numeric := case when m = 'foreign' then (p->>'exchange_rate')::numeric else 1 end;
  amt numeric := round((p->>'amount')::numeric, 2);
  base numeric;
begin
  if coalesce(amt, 0) <= 0 then raise exception 'El monto del pago debe ser mayor a cero'; end if;
  if cur is null or rate is null or rate <= 0 then raise exception 'Indica la moneda y su tasa de cambio'; end if;
  base := round(amt * rate, 2);
  insert into public.payments (business_id, sale_id, receivable_id, paid_on, method, currency_code, exchange_rate, amount, amount_base, reference)
  values (b, s, r, d, m, cur, rate, amt, base, nullif(p->>'reference', ''));
  return base;
end $$;

-- Tolerancia de redondeo: un céntimo de la moneda usada.
create function private.rounding_tolerance(p jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select 0.01 * greatest(1, coalesce(max(case when x->>'method' = 'foreign' then (x->>'exchange_rate')::numeric end), 1))
  from jsonb_array_elements(p) x $$;

create function public.create_business(p_name text, p_full_name text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Inicia sesión' using errcode = '42501'; end if;
  insert into public.businesses (name) values (trim(p_name)) returning id into v;
  insert into public.business_members (business_id, user_id, email, full_name, role)
  values (v, auth.uid(), coalesce(auth.jwt()->>'email', ''), nullif(trim(p_full_name), ''), 'owner');
  insert into public.currencies (business_id, code, name, symbol) values (v, 'USD', 'Dólar', '$'), (v, 'EUR', 'Euro', '€');
  return v;
end $$;

create function public.accept_invitations() returns int
language plpgsql security definer set search_path = '' as $$
declare n int; v_email text;
begin
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  insert into public.business_members (business_id, user_id, email)
  select business_id, auth.uid(), v_email from public.invitations where email = v_email
  on conflict do nothing;
  get diagnostics n = row_count;
  delete from public.invitations where email = v_email;
  return n;
end $$;

create function public.adjust_stock(p_product uuid, p_new_quantity numeric, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.products;
begin
  select * into v from public.products where id = p_product for update;
  perform private.assert_member(v.business_id);
  if p_new_quantity is null or p_new_quantity < 0 then raise exception 'La cantidad no puede ser negativa'; end if;
  if p_new_quantity <> v.quantity then
    perform private.move_stock(v.business_id, v.id, p_new_quantity - v.quantity, 'adjustment', coalesce(nullif(p_note, ''), 'Ajuste manual'));
  end if;
end $$;

create function public.create_sale(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b uuid := (p->>'business_id')::uuid;
  t public.sale_type := (p->>'type')::public.sale_type;
  d date := (p->>'sale_date')::date;
  cust uuid := nullif(p->>'customer_id', '')::uuid;
  pays jsonb := coalesce(p->'payments', '[]');
  v_rate numeric; v_id uuid; v_num int; i jsonb; pr public.products;
  q numeric; price numeric; line numeric; exempt boolean; descr text; cost numeric;
  tax_b numeric := 0; ex_b numeric := 0; cost_t numeric := 0; v_iva numeric; v_total numeric; paid numeric := 0; tol numeric;
begin
  perform private.assert_member(b);
  if jsonb_array_length(coalesce(p->'items', '[]')) = 0 then raise exception 'Agrega al menos un producto o servicio'; end if;
  if t = 'credit' and cust is null then raise exception 'Una venta a crédito necesita un cliente'; end if;
  select iva_rate into v_rate from public.businesses where id = b;
  v_num := private.next_number(b, 'sale');
  insert into public.sales (business_id, number, sale_date, type, customer_id, iva_rate, notes)
  values (b, v_num, d, t, cust, v_rate, nullif(p->>'notes', '')) returning id into v_id;

  for i in select * from jsonb_array_elements(p->'items') loop
    q := (i->>'quantity')::numeric; price := round((i->>'unit_price')::numeric, 2);
    if coalesce(q, 0) <= 0 or price is null or price < 0 then raise exception 'Revisa cantidades y precios'; end if;
    exempt := coalesce((i->>'iva_exempt')::boolean, false);
    descr := nullif(trim(i->>'description'), ''); cost := 0;
    if nullif(i->>'product_id', '') is not null then
      select * into pr from public.products where business_id = b and id = (i->>'product_id')::uuid;
      if not found then raise exception 'Producto no encontrado'; end if;
      descr := coalesce(descr, pr.name); cost := pr.cost_price;
      perform private.move_stock(b, pr.id, -q, 'sale', 'Venta #' || v_num);
    end if;
    if descr is null then raise exception 'Falta la descripción de un ítem'; end if;
    line := round(q * price, 2);
    if exempt then ex_b := ex_b + line; else tax_b := tax_b + line; end if;
    cost_t := cost_t + round(q * cost, 2);
    insert into public.sale_items (business_id, sale_id, product_id, description, quantity, unit_price, unit_cost, iva_exempt, line_total)
    values (b, v_id, nullif(i->>'product_id', '')::uuid, descr, q, price, cost, exempt, line);
  end loop;

  v_iva := round(tax_b * v_rate / 100, 2);
  v_total := tax_b + ex_b + v_iva;
  if v_total <= 0 then raise exception 'El total debe ser mayor a cero'; end if;
  update public.sales set taxable_base = tax_b, exempt_base = ex_b, iva = v_iva, total = v_total, cost_total = cost_t where id = v_id;

  for i in select * from jsonb_array_elements(pays) loop
    paid := paid + private.add_payment(b, v_id, null, d, i);
  end loop;
  tol := private.rounding_tolerance(pays);
  if t = 'cash' and abs(paid - v_total) > tol then
    raise exception 'Los pagos suman Bs % y el total es Bs %', paid, v_total;
  end if;
  if t = 'credit' then
    if paid >= v_total then raise exception 'La inicial cubre el total: regístrala como venta de contado'; end if;
    if nullif(p->>'due_date', '')::date < d then raise exception 'El vencimiento no puede ser anterior a la venta'; end if;
    insert into public.receivables (business_id, customer_id, sale_id, description, issue_date, due_date, amount, next_reminder_date, reminder_frequency_days)
    values (b, cust, v_id, 'Venta #' || v_num, d, nullif(p->>'due_date', '')::date, v_total - paid,
      coalesce(nullif(p->>'next_reminder_date', '')::date, nullif(p->>'due_date', '')::date), nullif(p->>'reminder_frequency_days', '')::int);
  end if;
  return v_id;
end $$;

create function public.void_sale(p_sale uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sales; i record;
begin
  select * into s from public.sales where id = p_sale for update;
  perform private.assert_member(s.business_id);
  if s.voided then raise exception 'La venta ya está anulada'; end if;
  for i in select product_id, quantity from public.sale_items where sale_id = s.id and product_id is not null loop
    perform private.move_stock(s.business_id, i.product_id, i.quantity, 'void', 'Anulación de venta #' || s.number);
  end loop;
  update public.sales set voided = true where id = s.id;
  update public.receivables set voided = true, next_reminder_date = null where sale_id = s.id;
end $$;

create function public.create_receivable(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b uuid := (p->>'business_id')::uuid; v uuid;
begin
  perform private.assert_member(b);
  if coalesce((p->>'amount')::numeric, 0) <= 0 then raise exception 'El monto debe ser mayor a cero'; end if;
  insert into public.receivables (business_id, customer_id, description, issue_date, due_date, amount, next_reminder_date, reminder_frequency_days)
  values (b, (p->>'customer_id')::uuid, coalesce(p->>'description', ''), (p->>'issue_date')::date, nullif(p->>'due_date', '')::date,
    round((p->>'amount')::numeric, 2), nullif(p->>'next_reminder_date', '')::date, nullif(p->>'reminder_frequency_days', '')::int)
  returning id into v;
  return v;
end $$;

create function public.collect_receivable(p_receivable uuid, p_date date, p_payment jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.receivables; base numeric; bal numeric;
begin
  select * into r from public.receivables where id = p_receivable for update;
  perform private.assert_member(r.business_id);
  if r.voided then raise exception 'La cuenta está anulada'; end if;
  bal := r.amount - r.paid_amount;
  base := private.add_payment(r.business_id, null, r.id, p_date, p_payment);
  if base > bal + private.rounding_tolerance(jsonb_build_array(p_payment)) then
    raise exception 'El abono (Bs %) supera el saldo (Bs %)', base, bal;
  end if;
  update public.receivables set paid_amount = paid_amount + least(base, bal),
    next_reminder_date = case when base >= bal then null else next_reminder_date end where id = r.id;
end $$;

create function public.mark_reminder_sent(p_receivable uuid, p_today date) returns date
language plpgsql security definer set search_path = '' as $$
declare r public.receivables; n date;
begin
  select * into r from public.receivables where id = p_receivable for update;
  perform private.assert_member(r.business_id);
  n := p_today + r.reminder_frequency_days;
  update public.receivables set last_reminder_at = now(), next_reminder_date = n where id = r.id;
  return n;
end $$;

create function public.pay_purchase(p_purchase uuid, p_date date, p_method public.payment_method, p_amount numeric, p_rate numeric, p_reference text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.purchases; rate numeric; amt numeric := round(p_amount, 2);
begin
  select * into c from public.purchases where id = p_purchase for update;
  perform private.assert_member(c.business_id);
  if c.voided then raise exception 'La compra está anulada'; end if;
  if coalesce(amt, 0) <= 0 then raise exception 'El monto debe ser mayor a cero'; end if;
  if amt > c.total - c.paid_amount then raise exception 'El pago supera el saldo (% %)', c.currency_code, c.total - c.paid_amount; end if;
  if p_method = 'foreign' and c.currency_code = 'VES' then raise exception 'La factura está en bolívares: elige otro método'; end if;
  rate := case when c.currency_code = 'VES' then 1 else coalesce(p_rate, c.exchange_rate) end;
  insert into public.purchase_payments (business_id, purchase_id, paid_on, method, exchange_rate, amount, amount_base, reference)
  values (c.business_id, c.id, p_date, p_method, rate, amt, round(amt * rate, 2), nullif(p_reference, ''));
  update public.purchases set paid_amount = paid_amount + amt where id = c.id;
end $$;

create function public.create_purchase(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b uuid := (p->>'business_id')::uuid; v uuid; v_num int; i jsonb;
  cur text := coalesce(nullif(p->>'currency_code', ''), 'VES');
  rate numeric; ivar numeric; ex boolean := coalesce((p->>'iva_exempt')::boolean, false);
  sub numeric; exa numeric; v_iva numeric; items jsonb := coalesce(p->'items', '[]');
begin
  perform private.assert_member(b);
  rate := case when cur = 'VES' then 1 else (p->>'exchange_rate')::numeric end;
  if rate is null or rate <= 0 then raise exception 'Indica la tasa de cambio'; end if;
  select iva_rate into ivar from public.businesses where id = b;
  if jsonb_array_length(items) > 0 then
    select sum(round((x->>'quantity')::numeric * (x->>'unit_cost')::numeric, 2)) into sub from jsonb_array_elements(items) x;
  else sub := round((p->>'subtotal')::numeric, 2); end if;
  if coalesce(sub, 0) <= 0 then raise exception 'El monto de la compra debe ser mayor a cero'; end if;
  exa := case when ex then sub else coalesce(round(nullif(p->>'exempt_amount', '')::numeric, 2), 0) end;
  if exa > sub then raise exception 'El monto exento no puede superar el subtotal'; end if;
  v_iva := round((sub - exa) * ivar / 100, 2);
  if (p->>'due_date')::date < (p->>'issue_date')::date then raise exception 'El vencimiento no puede ser anterior a la fecha de la factura'; end if;
  v_num := private.next_number(b, 'purchase');
  begin
    insert into public.purchases (business_id, number, supplier_id, invoice_number, issue_date, due_date, currency_code, exchange_rate,
      iva_exempt, iva_rate, subtotal, exempt_amount, iva, total, iva_base, total_base, invoice_path, notes)
    values (b, v_num, (p->>'supplier_id')::uuid, nullif(trim(p->>'invoice_number'), ''), (p->>'issue_date')::date, (p->>'due_date')::date, cur, rate,
      ex, ivar, sub, exa, v_iva, sub + v_iva, round(v_iva * rate, 2), round((sub + v_iva) * rate, 2), nullif(p->>'invoice_path', ''), nullif(p->>'notes', ''))
    returning id into v;
  exception when unique_violation then
    raise exception 'Ya registraste la factura % de este proveedor', p->>'invoice_number';
  end;
  for i in select * from jsonb_array_elements(items) loop
    insert into public.purchase_items (business_id, purchase_id, product_id, quantity, unit_cost)
    values (b, v, (i->>'product_id')::uuid, (i->>'quantity')::numeric, round((i->>'unit_cost')::numeric, 2));
    perform private.move_stock(b, (i->>'product_id')::uuid, (i->>'quantity')::numeric, 'purchase', 'Compra #' || v_num);
    update public.products set cost_price = round((i->>'unit_cost')::numeric * rate, 2) where id = (i->>'product_id')::uuid;
  end loop;
  if nullif(p->>'paid_method', '') is not null then
    perform public.pay_purchase(v, (p->>'issue_date')::date, (p->>'paid_method')::public.payment_method, sub + v_iva, rate, null);
  end if;
  return v;
end $$;

create function public.void_purchase(p_purchase uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.purchases; i record;
begin
  select * into c from public.purchases where id = p_purchase for update;
  perform private.assert_member(c.business_id);
  if c.voided then raise exception 'La compra ya está anulada'; end if;
  for i in select product_id, quantity from public.purchase_items where purchase_id = c.id loop
    perform private.move_stock(c.business_id, i.product_id, -i.quantity, 'void', 'Anulación de compra #' || c.number);
  end loop;
  update public.purchases set voided = true where id = c.id;
end $$;

create function public.attach_invoice(p_purchase uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare b uuid;
begin
  select business_id into b from public.purchases where id = p_purchase;
  perform private.assert_member(b);
  update public.purchases set invoice_path = p_path where id = p_purchase;
end $$;

-- ───────────── Vistas (respetan RLS) ─────────────
create view public.v_sales with (security_invoker = true) as
select s.*, c.name as customer_name,
  coalesce((select array_agg(distinct p.method::text) from public.payments p where p.sale_id = s.id), '{}') as methods
from public.sales s left join public.customers c on c.id = s.customer_id;

create view public.v_receivables with (security_invoker = true) as
select r.*, r.amount - r.paid_amount as balance, c.name as customer_name, c.id_number, c.phone, c.email, c.address
from public.receivables r join public.customers c on c.id = r.customer_id;

create view public.v_purchases with (security_invoker = true) as
select p.*, p.total - p.paid_amount as balance, s.name as supplier_name, s.tax_id as supplier_tax_id, s.phone as supplier_phone,
  s.email as supplier_email, s.bank_name, s.bank_account, s.account_holder
from public.purchases p join public.suppliers s on s.id = p.supplier_id;

revoke all on public.v_sales, public.v_receivables, public.v_purchases from anon, authenticated;
grant select on public.v_sales, public.v_receivables, public.v_purchases to authenticated;

-- ───────────── Métricas (security invoker: RLS filtra) ─────────────
create function public.period_summary(p_business uuid, p_from date, p_to date) returns jsonb
language sql stable set search_path = '' as $$
with s as (select * from public.sales where business_id = p_business and sale_date between p_from and p_to and not voided),
c as (select * from public.purchases where business_id = p_business and issue_date between p_from and p_to and not voided),
pay as (
  select p.* from public.payments p
  left join public.sales x on x.id = p.sale_id left join public.receivables r on r.id = p.receivable_id
  where p.business_id = p_business and p.paid_on between p_from and p_to and not coalesce(x.voided, r.voided, false)),
exp as (
  select p.* from public.purchase_payments p join public.purchases x on x.id = p.purchase_id
  where p.business_id = p_business and p.paid_on between p_from and p_to and not x.voided)
select jsonb_build_object(
  'sales_total', (select coalesce(sum(total), 0) from s),
  'sales_count', (select count(*) from s),
  'sales_cash', (select coalesce(sum(total) filter (where type = 'cash'), 0) from s),
  'sales_credit', (select coalesce(sum(total) filter (where type = 'credit'), 0) from s),
  'gross_profit', (select coalesce(sum(taxable_base + exempt_base - cost_total), 0) from s),
  'sales_taxable', (select coalesce(sum(taxable_base), 0) from s),
  'sales_exempt', (select coalesce(sum(exempt_base), 0) from s),
  'sales_iva', (select coalesce(sum(iva), 0) from s),
  'purchases_total', (select coalesce(sum(total_base), 0) from c),
  'purchases_count', (select count(*) from c),
  'purchases_exempt', (select coalesce(sum(round(exempt_amount * exchange_rate, 2)), 0) from c),
  'purchases_iva', (select coalesce(sum(iva_base), 0) from c),
  'collected', (select coalesce(sum(amount_base), 0) from pay),
  'paid_out', (select coalesce(sum(amount_base), 0) from exp),
  'by_method', (select coalesce(jsonb_agg(m order by m->>'method', m->>'currency_code'), '[]') from (
     select jsonb_build_object('method', method, 'currency_code', currency_code, 'amount', sum(amount), 'amount_base', sum(amount_base), 'count', count(*)) m
     from pay group by method, currency_code) q),
  'top_products', (select coalesce(jsonb_agg(t order by (t->>'total')::numeric desc), '[]') from (
     select jsonb_build_object('name', i.description, 'quantity', sum(i.quantity), 'total', sum(i.line_total)) t
     from public.sale_items i join s on s.id = i.sale_id group by i.description order by sum(i.line_total) desc limit 5) q),
  'by_supplier', (select coalesce(jsonb_agg(t order by (t->>'total')::numeric desc), '[]') from (
     select jsonb_build_object('name', u.name, 'total', sum(c.total_base)) t
     from c join public.suppliers u on u.id = c.supplier_id group by u.id, u.name order by sum(c.total_base) desc limit 5) q)
) $$;

create function public.sales_series(p_business uuid, p_from date, p_to date, p_unit text) returns table (bucket date, cash numeric, credit numeric)
language sql stable set search_path = '' as $$
  select g::date, coalesce(sum(s.total) filter (where s.type = 'cash'), 0), coalesce(sum(s.total) filter (where s.type = 'credit'), 0)
  from generate_series(date_trunc(p_unit, p_from::timestamp), p_to::timestamp, ('1 ' || p_unit)::interval) g
  left join public.sales s on s.business_id = p_business and not s.voided
    and s.sale_date between p_from and p_to and date_trunc(p_unit, s.sale_date::timestamp) = g
  group by g order by g $$;

create function public.iva_by_month(p_business uuid, p_year int) returns table (month int, sales_iva numeric, purchases_iva numeric)
language sql stable set search_path = '' as $$
  select m,
    (select coalesce(sum(iva), 0) from public.sales where business_id = p_business and not voided
      and sale_date >= make_date(p_year, m, 1) and sale_date < make_date(p_year, m, 1) + interval '1 month'),
    (select coalesce(sum(iva_base), 0) from public.purchases where business_id = p_business and not voided
      and issue_date >= make_date(p_year, m, 1) and issue_date < make_date(p_year, m, 1) + interval '1 month')
  from generate_series(1, 12) m $$;

-- ───────────── Importación masiva: cada fila se valida por separado ─────────────
create function public.import_rows(p_business uuid, p_entity text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb; n int := 0; ins int := 0; upd int := 0; skip int := 0; errs jsonb := '[]';
  existed boolean; c uuid; s uuid; k text; ivar numeric; tot numeric; v_iva numeric; ex boolean; v uuid;
begin
  perform private.assert_member(p_business);
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Máximo 1000 filas por lote'; end if;
  select iva_rate into ivar from public.businesses where id = p_business;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    begin
      if p_entity = 'customers' then
        select exists (select 1 from public.customers where business_id = p_business and id_number = r->>'id_number') into existed;
        insert into public.customers (business_id, name, id_number, phone, email, address)
        values (p_business, r->>'name', r->>'id_number', r->>'phone', r->>'email', r->>'address')
        on conflict (business_id, id_number) do update set name = excluded.name, phone = coalesce(excluded.phone, public.customers.phone),
          email = coalesce(excluded.email, public.customers.email), address = coalesce(excluded.address, public.customers.address);
      elsif p_entity = 'suppliers' then
        select exists (select 1 from public.suppliers where business_id = p_business and tax_id = r->>'tax_id') into existed;
        insert into public.suppliers as t (business_id, name, tax_id, phone, email, address, bank_name, bank_account, account_holder)
        values (p_business, r->>'name', r->>'tax_id', r->>'phone', r->>'email', r->>'address', r->>'bank_name', r->>'bank_account', r->>'account_holder')
        on conflict (business_id, tax_id) do update set name = excluded.name, phone = coalesce(excluded.phone, t.phone), email = coalesce(excluded.email, t.email),
          address = coalesce(excluded.address, t.address), bank_name = coalesce(excluded.bank_name, t.bank_name),
          bank_account = coalesce(excluded.bank_account, t.bank_account), account_holder = coalesce(excluded.account_holder, t.account_holder);
      elsif p_entity = 'products' then
        select id into v from public.products where business_id = p_business and code = r->>'code';
        existed := found;
        if existed then
          update public.products set name = r->>'name', cost_price = coalesce((r->>'cost_price')::numeric, cost_price),
            sale_price = coalesce((r->>'sale_price')::numeric, sale_price), min_stock = coalesce((r->>'min_stock')::numeric, min_stock),
            iva_exempt = coalesce((r->>'iva_exempt')::boolean, iva_exempt), entry_date = coalesce((r->>'entry_date')::date, entry_date) where id = v;
          if r->>'quantity' is not null then perform public.adjust_stock(v, (r->>'quantity')::numeric, 'Importación'); end if;
        else
          insert into public.products (business_id, code, name, entry_date, cost_price, sale_price, quantity, min_stock, iva_exempt)
          values (p_business, r->>'code', r->>'name', coalesce((r->>'entry_date')::date, current_date), coalesce((r->>'cost_price')::numeric, 0),
            coalesce((r->>'sale_price')::numeric, 0), coalesce((r->>'quantity')::numeric, 0), coalesce((r->>'min_stock')::numeric, 0), coalesce((r->>'iva_exempt')::boolean, false));
        end if;
      elsif p_entity in ('receivables', 'sales') then
        c := null;
        if r->>'id_number' is not null then
          insert into public.customers (business_id, name, id_number, phone, email, address)
          values (p_business, coalesce(r->>'customer_name', r->>'id_number'), r->>'id_number', r->>'phone', r->>'email', r->>'address')
          on conflict (business_id, id_number) do nothing;
          select id into c from public.customers where business_id = p_business and id_number = r->>'id_number';
        end if;
        existed := false;
        if p_entity = 'receivables' then
          if c is null then raise exception 'Falta la cédula o RIF del deudor'; end if;
          if exists (select 1 from public.receivables where business_id = p_business and customer_id = c and not voided
            and description = coalesce(r->>'description', '') and issue_date = (r->>'issue_date')::date and amount = (r->>'amount')::numeric)
          then skip := skip + 1; continue; end if;
          perform public.create_receivable(r || jsonb_build_object('business_id', p_business, 'customer_id', c));
        else
          if r->>'external_ref' is not null and exists (select 1 from public.sales where business_id = p_business and external_ref = r->>'external_ref')
          then skip := skip + 1; continue; end if;
          tot := (r->>'total')::numeric; ex := coalesce((r->>'iva_exempt')::boolean, false);
          v_iva := coalesce((r->>'iva')::numeric, case when ex then 0 else round(tot - tot / (1 + ivar / 100), 2) end);
          if v_iva > tot then raise exception 'El IVA supera el total'; end if;
          insert into public.sales (business_id, number, external_ref, sale_date, type, customer_id, taxable_base, exempt_base, iva_rate, iva, total, cost_total, notes)
          values (p_business, private.next_number(p_business, 'sale'), r->>'external_ref', (r->>'sale_date')::date, (r->>'type')::public.sale_type, c,
            case when v_iva = 0 then 0 else tot - v_iva end, case when v_iva = 0 then tot else 0 end, ivar, v_iva, tot, tot - v_iva, 'Venta importada')
          returning id into v;
          insert into public.sale_items (business_id, sale_id, description, quantity, unit_price, unit_cost, iva_exempt, line_total)
          values (p_business, v, coalesce(r->>'description', 'Venta importada'), 1, tot - v_iva, tot - v_iva, v_iva = 0, tot - v_iva);
          if r->>'type' = 'cash' then
            perform private.add_payment(p_business, v, null, (r->>'sale_date')::date, jsonb_build_object('method', coalesce(r->>'method', 'cash'),
              'currency_code', r->>'currency_code', 'exchange_rate', r->>'exchange_rate',
              'amount', case when r->>'method' = 'foreign' then round(tot / nullif((r->>'exchange_rate')::numeric, 0), 2) else tot end));
          end if;
        end if;
      elsif p_entity = 'purchases' then
        existed := false;
        if r->>'tax_id' is null then raise exception 'Falta el RIF del proveedor'; end if;
        insert into public.suppliers (business_id, name, tax_id) values (p_business, coalesce(r->>'supplier_name', r->>'tax_id'), r->>'tax_id')
        on conflict (business_id, tax_id) do nothing;
        select id into s from public.suppliers where business_id = p_business and tax_id = r->>'tax_id';
        if r->>'invoice_number' is not null and exists (select 1 from public.purchases where business_id = p_business and supplier_id = s and invoice_number = r->>'invoice_number' and not voided)
        then skip := skip + 1; continue; end if;
        perform public.create_purchase(r || jsonb_build_object('business_id', p_business, 'supplier_id', s, 'due_date', coalesce(r->>'due_date', r->>'issue_date')));
      else raise exception 'Tipo de datos desconocido: %', p_entity;
      end if;
      if existed then upd := upd + 1; else ins := ins + 1; end if;
    exception when others then
      errs := errs || jsonb_build_object('row', n, 'message', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('inserted', ins, 'updated', upd, 'skipped', skip, 'errors', errs);
end $$;

-- Solo usuarios autenticados ejecutan funciones; las internas quedan fuera de la API.
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_businesses(), private.owned_businesses() to authenticated;
grant execute on all functions in schema public to authenticated;
