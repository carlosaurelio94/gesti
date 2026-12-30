-- Gesti: esquema base. Moneda base = bolívares; las tasas son "Bs por 1 unidad".
create schema if not exists private;
grant usage on schema private to authenticated;

create type public.payment_method as enum ('cash','card','mobile','foreign','transfer');
create type public.sale_type      as enum ('cash','credit');
create type public.member_role    as enum ('owner','staff');

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  tax_id text, phone text, address text,
  iva_rate numeric(5,2) not null default 16 check (iva_rate between 0 and 100),
  payable_alert_days int not null default 3 check (payable_alert_days between 0 and 60),
  reminder_template text not null default 'Hola {nombre}, te escribimos de {negocio}. Tienes un saldo pendiente de Bs {saldo}. ¿Nos confirmas cuándo puedes realizar el pago? Gracias.'
);

create table public.business_members (
  business_id uuid not null references public.businesses on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  email text not null,
  full_name text,
  role public.member_role not null default 'staff',
  primary key (business_id, user_id)
);
create index on public.business_members (user_id);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  email text not null check (email = lower(trim(email)) and position('@' in email) > 1),
  unique (business_id, email)
);
create index on public.invitations (email);

create table public.document_counters (
  business_id uuid not null references public.businesses on delete cascade,
  kind text not null,
  last_number int not null default 0,
  primary key (business_id, kind)
);

create table public.currencies (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{2,8}$' and code <> 'VES'),
  name text not null,
  symbol text not null default '',
  rate numeric(18,6) check (rate > 0),
  unique (business_id, code)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(trim(name)) > 0),
  id_number text, phone text, email text, address text,
  unique (business_id, id),
  unique (business_id, id_number)
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (length(trim(name)) > 0),
  tax_id text, phone text, email text, address text,
  bank_name text, bank_account text, account_holder text,
  unique (business_id, id),
  unique (business_id, tax_id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  entry_date date not null default current_date,
  code text not null check (length(trim(code)) > 0),
  name text not null check (length(trim(name)) > 0),
  cost_price numeric(18,2) not null default 0 check (cost_price >= 0),
  sale_price numeric(18,2) not null default 0 check (sale_price >= 0),
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  total_cost numeric(20,2) generated always as (round(cost_price * quantity, 2)) stored,
  min_stock numeric(14,3) not null default 0 check (min_stock >= 0),
  iva_exempt boolean not null default false,
  active boolean not null default true,
  unique (business_id, id),
  unique (business_id, code)
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  product_id uuid not null,
  kind text not null check (kind in ('initial','sale','purchase','adjustment','void')),
  quantity numeric(14,3) not null,
  balance numeric(14,3) not null,
  note text,
  foreign key (business_id, product_id) references public.products (business_id, id) on delete cascade
);
create index on public.inventory_movements (business_id, product_id);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  number int not null,
  external_ref text,
  sale_date date not null,
  type public.sale_type not null,
  customer_id uuid,
  taxable_base numeric(18,2) not null default 0,
  exempt_base numeric(18,2) not null default 0,
  iva_rate numeric(5,2) not null,
  iva numeric(18,2) not null default 0,
  total numeric(18,2) not null default 0 check (total >= 0),
  cost_total numeric(18,2) not null default 0,
  notes text,
  voided boolean not null default false,
  unique (business_id, id),
  unique (business_id, number),
  unique (business_id, external_ref),
  foreign key (business_id, customer_id) references public.customers (business_id, id),
  check (type = 'cash' or customer_id is not null)
);
create index on public.sales (business_id, sale_date);
create index on public.sales (business_id, customer_id);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  sale_id uuid not null,
  product_id uuid,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(18,2) not null check (unit_price >= 0),
  unit_cost numeric(18,2) not null default 0,
  iva_exempt boolean not null default false,
  line_total numeric(18,2) not null,
  foreign key (business_id, sale_id) references public.sales (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id)
);
create index on public.sale_items (business_id, sale_id);
create index on public.sale_items (business_id, product_id);

create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  customer_id uuid not null,
  sale_id uuid,
  description text not null default '',
  issue_date date not null,
  due_date date,
  amount numeric(18,2) not null check (amount > 0),
  paid_amount numeric(18,2) not null default 0 check (paid_amount >= 0 and paid_amount <= amount),
  next_reminder_date date,
  reminder_frequency_days int check (reminder_frequency_days between 1 and 365),
  last_reminder_at timestamptz,
  voided boolean not null default false,
  unique (business_id, id),
  foreign key (business_id, customer_id) references public.customers (business_id, id),
  foreign key (business_id, sale_id) references public.sales (business_id, id)
);
create index on public.receivables (business_id, customer_id);
create index on public.receivables (business_id, sale_id);
create index on public.receivables (business_id, next_reminder_date);

-- Todo ingreso de dinero: cobro de contado, inicial de una venta a crédito o abono.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  sale_id uuid,
  receivable_id uuid,
  paid_on date not null,
  method public.payment_method not null,
  currency_code text not null default 'VES',
  exchange_rate numeric(18,6) not null default 1 check (exchange_rate > 0),
  amount numeric(18,2) not null check (amount > 0),
  amount_base numeric(18,2) not null check (amount_base > 0),
  reference text,
  foreign key (business_id, sale_id) references public.sales (business_id, id),
  foreign key (business_id, receivable_id) references public.receivables (business_id, id),
  check (num_nonnulls(sale_id, receivable_id) = 1),
  check ((method = 'foreign') = (currency_code <> 'VES')),
  check (currency_code <> 'VES' or exchange_rate = 1)
);
create index on public.payments (business_id, paid_on);
create index on public.payments (business_id, sale_id);
create index on public.payments (business_id, receivable_id);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  number int not null,
  supplier_id uuid not null,
  invoice_number text,
  issue_date date not null,
  due_date date not null,
  currency_code text not null default 'VES',
  exchange_rate numeric(18,6) not null default 1 check (exchange_rate > 0),
  iva_exempt boolean not null default false,
  iva_rate numeric(5,2) not null,
  -- montos en la moneda de la factura
  subtotal numeric(18,2) not null check (subtotal >= 0),
  exempt_amount numeric(18,2) not null default 0 check (exempt_amount >= 0),
  iva numeric(18,2) not null check (iva >= 0),
  total numeric(18,2) not null check (total > 0),
  paid_amount numeric(18,2) not null default 0,
  -- montos en bolívares a la tasa de la factura
  iva_base numeric(18,2) not null,
  total_base numeric(18,2) not null,
  invoice_path text,
  notes text,
  voided boolean not null default false,
  unique (business_id, id),
  unique (business_id, number),
  foreign key (business_id, supplier_id) references public.suppliers (business_id, id),
  check (paid_amount >= 0 and paid_amount <= total),
  check (exempt_amount <= subtotal),
  check (not iva_exempt or iva = 0),
  check (due_date >= issue_date),
  check (currency_code <> 'VES' or exchange_rate = 1),
  check (invoice_path is null or invoice_path like business_id::text || '/%')
);
create unique index purchases_invoice_uq on public.purchases (business_id, supplier_id, invoice_number) where not voided;
create index on public.purchases (business_id, issue_date);
create index on public.purchases (business_id, due_date);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  purchase_id uuid not null,
  product_id uuid not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_cost numeric(18,2) not null check (unit_cost >= 0),
  foreign key (business_id, purchase_id) references public.purchases (business_id, id) on delete cascade,
  foreign key (business_id, product_id) references public.products (business_id, id)
);
create index on public.purchase_items (business_id, purchase_id);
create index on public.purchase_items (business_id, product_id);

create table public.purchase_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  purchase_id uuid not null,
  paid_on date not null,
  method public.payment_method not null,
  exchange_rate numeric(18,6) not null default 1 check (exchange_rate > 0),
  amount numeric(18,2) not null check (amount > 0),
  amount_base numeric(18,2) not null,
  reference text,
  foreign key (business_id, purchase_id) references public.purchases (business_id, id)
);
create index on public.purchase_payments (business_id, purchase_id);
create index on public.purchase_payments (business_id, paid_on);

-- ───────────── Auditoría: en todas las tablas, completada por trigger ─────────────
create function private.set_audit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_by := coalesce(auth.uid(), old.updated_by);
  end if;
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now(),
      add column created_by uuid,
      add column updated_by uuid', t);
    execute format('create trigger audit before insert or update on public.%I
      for each row execute function private.set_audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- ───────────── Seguridad por fila ─────────────
create function private.my_businesses() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select business_id from public.business_members where user_id = (select auth.uid()) $$;

create function private.owned_businesses() returns setof uuid
language sql stable security definer set search_path = '' as
$$ select business_id from public.business_members where user_id = (select auth.uid()) and role = 'owner' $$;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'businesses' loop
    execute format('create policy member_select on public.%I for select to authenticated
      using (business_id in (select private.my_businesses()))', t);
  end loop;
  -- Catálogos editables directamente; ventas, compras, cobros y stock solo mediante funciones.
  foreach t in array array['currencies','customers','suppliers','products'] loop
    execute format('create policy member_insert on public.%I for insert to authenticated
      with check (business_id in (select private.my_businesses()))', t);
    execute format('create policy member_update on public.%I for update to authenticated
      using (business_id in (select private.my_businesses()))
      with check (business_id in (select private.my_businesses()))', t);
    execute format('create policy member_delete on public.%I for delete to authenticated
      using (business_id in (select private.my_businesses()))', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- El stock no se edita a mano: pasa por adjust_stock para dejar movimiento.
revoke update on public.products from authenticated;
grant update (entry_date, code, name, cost_price, sale_price, min_stock, iva_exempt, active) on public.products to authenticated;

create policy member_select on public.businesses for select to authenticated
  using (id in (select private.my_businesses()));
create policy owner_update on public.businesses for update to authenticated
  using (id in (select private.owned_businesses())) with check (id in (select private.owned_businesses()));
grant update (name, tax_id, phone, address, iva_rate, payable_alert_days, reminder_template) on public.businesses to authenticated;

create policy owner_insert on public.invitations for insert to authenticated
  with check (business_id in (select private.owned_businesses()));
create policy owner_delete on public.invitations for delete to authenticated
  using (business_id in (select private.owned_businesses()));
grant insert (business_id, email), delete on public.invitations to authenticated;

create policy owner_remove on public.business_members for delete to authenticated
  using (business_id in (select private.owned_businesses()) and user_id <> (select auth.uid()));
grant delete on public.business_members to authenticated;

create policy member_update on public.receivables for update to authenticated
  using (business_id in (select private.my_businesses()))
  with check (business_id in (select private.my_businesses()));
grant update (description, due_date, next_reminder_date, reminder_frequency_days) on public.receivables to authenticated;

-- ───────────── Facturas (bucket privado, máx. 2 MB, JPG/PNG/PDF) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 2097152, array['image/jpeg','image/png','application/pdf']);

create policy invoices_select on storage.objects for select to authenticated
  using (bucket_id = 'invoices' and (storage.foldername(name))[1] in (select private.my_businesses()::text));
create policy invoices_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'invoices' and (storage.foldername(name))[1] in (select private.my_businesses()::text));
