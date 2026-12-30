-- Prueba de los cálculos y del aislamiento entre negocios. Corre en una base local descartable (hace rollback).
begin;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000a1','a@test.test',now()),('00000000-0000-0000-0000-0000000000a2','b@test.test',now()),('00000000-0000-0000-0000-0000000000a3','c@test.test',now());
create function pg_temp.login(u text, e text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'email', e, 'role','authenticated')::text, true) $$;
create function pg_temp.fails(q text, pat text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm !~ pat then raise exception 'Error inesperado: % (esperaba %)', sqlerrm, pat; end if; return; end;
  raise exception 'Debió fallar: %', q;
end $$;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1','a@test.test');
set local role authenticated;
do $$
declare b uuid; p1 uuid; p2 uuid; c uuid; s uuid; r uuid; sup uuid; pu uuid; j jsonb; sale jsonb; x record;
begin
  b := public.create_business('Bodega Prueba', 'Ana');
  insert into public.products (business_id, code, name, cost_price, sale_price, quantity) values (b,'A1','Café',50,100,10) returning id into p1;
  insert into public.products (business_id, code, name, cost_price, sale_price, quantity, iva_exempt) values (b,'A2','Harina',20,40,5,true) returning id into p2;
  insert into public.customers (business_id, name, id_number, phone) values (b,'Luis','V-1','0414-1234567') returning id into c;
  insert into public.suppliers (business_id, name, tax_id) values (b,'Polar','J-1') returning id into sup;
  -- contado mixto: 2*100 + 1*40 exento = 240 + 32 IVA = 272; paga 100 efectivo + 1.72 USD a 100
  sale := jsonb_build_object('business_id',b,'type','cash','sale_date','2026-12-10','items',jsonb_build_array(
    jsonb_build_object('product_id',p1,'quantity',2,'unit_price',100), jsonb_build_object('product_id',p2,'quantity',1,'unit_price',40,'iva_exempt',true)),
    'payments','[{"method":"cash","amount":100},{"method":"foreign","currency_code":"USD","exchange_rate":100,"amount":1.72}]'::jsonb);
  s := public.create_sale(sale);
  select * into x from public.sales where id = s;
  assert x.total = 272 and x.iva = 32 and x.exempt_base = 40 and x.cost_total = 120, 'totales de venta';
  assert x.created_by = auth.uid() and x.updated_by = auth.uid(), 'auditoría';
  assert (select quantity from public.products where id = p1) = 8, 'stock baja';
  assert (select total_cost from public.products where id = p1) = 400, 'total inventario';
  perform pg_temp.fails(format('select public.create_sale(%L)', jsonb_set(sale,'{payments}','[{"method":"cash","amount":200}]')), 'Los pagos suman');
  perform pg_temp.fails(format('select public.create_sale(%L)', jsonb_set(sale,'{items,0,quantity}','99')), 'Stock insuficiente');
  -- crédito: 100 + 16 = 116, inicial 16 → saldo 100
  s := public.create_sale(jsonb_build_object('business_id',b,'type','credit','customer_id',c,'sale_date','2026-12-10','due_date','2026-12-25','reminder_frequency_days',15,
    'items',jsonb_build_array(jsonb_build_object('product_id',p1,'quantity',1,'unit_price',100)),'payments','[{"method":"mobile","amount":16}]'::jsonb));
  select id into r from public.receivables where sale_id = s;
  assert (select amount from public.receivables where id = r) = 100 and (select next_reminder_date from public.receivables where id = r) = '2026-12-25', 'por cobrar';
  assert public.mark_reminder_sent(r,'2026-12-26') = '2027-01-10', 'frecuencia';
  perform public.collect_receivable(r,'2026-12-27','{"method":"card","amount":40}');
  perform pg_temp.fails(format('select public.collect_receivable(%L,%L,%L)', r,'2026-12-27','{"method":"card","amount":70}'), 'supera el saldo');
  perform public.collect_receivable(r,'2026-12-28','{"method":"transfer","amount":60}');
  assert (select balance = 0 and next_reminder_date is null from public.v_receivables where id = r), 'saldada';
  -- compra USD con stock: 10*2 = 20 + 3.20 IVA, a 100 → IVA 320 Bs
  pu := public.create_purchase(jsonb_build_object('business_id',b,'supplier_id',sup,'invoice_number','F1','issue_date','2026-12-11','due_date','2026-12-30','currency_code','USD','exchange_rate',100,
    'items',jsonb_build_array(jsonb_build_object('product_id',p1,'quantity',10,'unit_cost',2))));
  assert (select iva_base = 320 and total = 23.20 and total_base = 2320 from public.purchases where id = pu), 'compra';
  assert (select quantity = 17 and cost_price = 200 from public.products where id = p1), 'stock y costo';
  perform pg_temp.fails(format('select public.create_purchase(%L)', jsonb_build_object('business_id',b,'supplier_id',sup,'invoice_number','F1','issue_date','2026-12-11','due_date','2026-12-30','subtotal',5)), 'Ya registraste');
  perform public.pay_purchase(pu,'2026-12-20','mobile',10,110,null);
  assert (select balance from public.v_purchases where id = pu) = 13.20, 'saldo proveedor';
  -- exonerada: IVA 0
  pu := public.create_purchase(jsonb_build_object('business_id',b,'supplier_id',sup,'issue_date','2026-12-11','due_date','2026-12-11','subtotal',500,'iva_exempt',true,'paid_method','transfer'));
  assert (select iva = 0 and total = 500 and balance = 0 from public.v_purchases where id = pu), 'exonerada';
  j := public.period_summary(b,'2026-12-01','2026-12-31');
  assert (j->>'sales_iva')::numeric = 48 and (j->>'purchases_iva')::numeric = 320, 'IVA';
  assert (j->>'sales_total')::numeric = 388 and (j->>'collected')::numeric = 388, 'cobrado';
  assert (j->>'paid_out')::numeric = 1600, 'pagado';
  assert (select sales_iva - purchases_iva from public.iva_by_month(b,2026) where month = 12) = -272, 'IVA mensual';
  assert (select sum(cash+credit) from public.sales_series(b,'2026-12-01','2026-12-31','day')) = 388, 'serie';
  perform public.void_sale(s);
  assert (public.period_summary(b,'2026-12-01','2026-12-31')->>'sales_total')::numeric = 272 and (select quantity from public.products where id = p1) = 18, 'anulación';
  -- escritura directa bloqueada
  perform pg_temp.fails(format('update public.products set quantity = 999 where id = %L', p1), 'permission denied');
  perform pg_temp.fails(format('update public.sales set total = 1 where id = %L', s), 'permission denied');
  perform pg_temp.fails('update public.products set created_by = null', 'permission denied');
  -- importación
  j := public.import_rows(b,'products','[{"code":"A1","name":"Café","quantity":"30"},{"code":"Z","name":"Arroz","cost_price":"10","quantity":"3"},{"code":"Y"}]');
  assert (j->>'inserted')::int = 1 and (j->>'updated')::int = 1 and jsonb_array_length(j->'errors') = 1, 'import productos '||j;
  j := public.import_rows(b,'sales','[{"external_ref":"1","sale_date":"2026-11-01","type":"cash","total":"116","method":"foreign","currency_code":"USD","exchange_rate":"50"},{"external_ref":"2","sale_date":"2026-11-02","type":"credit","total":"232","id_number":"V-9","customer_name":"Eva"}]');
  assert (j->>'inserted')::int = 2, 'import ventas '||j;
  j := public.import_rows(b,'sales','[{"external_ref":"1","sale_date":"2026-11-01","type":"cash","total":"116"}]');
  assert (j->>'skipped')::int = 1, 'duplicado';
  assert (public.period_summary(b,'2026-11-01','2026-11-30')->>'sales_iva')::numeric = 48, 'iva importado';
  j := public.import_rows(b,'receivables','[{"id_number":"V-9","amount":"50","issue_date":"2026-11-01","reminder_frequency_days":"30"}]');
  assert (j->>'inserted')::int = 1, 'import deudas '||j;
  j := public.import_rows(b,'purchases','[{"tax_id":"J-7","supplier_name":"X","invoice_number":"9","issue_date":"2026-11-01","subtotal":"100"}]');
  assert (j->>'inserted')::int = 1, 'import compras '||j;
  j := public.import_rows(b,'suppliers','[{"tax_id":"J-7","name":"Equis"}]') ; assert (j->>'updated')::int = 1, 'import prov';
  insert into public.invitations (business_id, email) values (b,'b@test.test');
  perform set_config('t.b', b::text, true); perform set_config('t.s', s::text, true);
end $$;
-- otro negocio no ve ni toca nada
select pg_temp.login('00000000-0000-0000-0000-0000000000a3','c@test.test');
do $$ begin
  assert (select count(*) from public.sales) = 0 and (select count(*) from public.v_receivables) = 0 and (select count(*) from public.businesses) = 0, 'fuga entre negocios';
  assert (public.period_summary(current_setting('t.b')::uuid,'2026-01-01','2026-12-31')->>'sales_total')::numeric = 0, 'fuga métricas';
  perform pg_temp.fails(format('select public.void_sale(%L)', current_setting('t.s')), 'acceso');
  perform pg_temp.fails(format('select public.import_rows(%L,%L,%L)', current_setting('t.b'),'customers','[]'), 'acceso');
  perform pg_temp.fails(format('insert into public.customers (business_id,name) values (%L,%L)', current_setting('t.b'),'x'), 'row-level');
  assert public.accept_invitations() = 0, 'invitación ajena';
end $$;
-- invitado: entra y su modificación queda a su nombre
select pg_temp.login('00000000-0000-0000-0000-0000000000a2','b@test.test');
do $$ declare c public.customers; begin
  assert public.accept_invitations() = 1, 'invitación';
  update public.customers set phone = '0412', created_by = auth.uid() where id_number = 'V-1' returning * into c;
  assert c.updated_by::text like '%a2' and c.created_by::text like '%a1', 'auditoría de modificación';
  update public.businesses set iva_rate = 0; assert (select iva_rate from public.businesses) = 16, 'staff no configura';
end $$;
set local role anon;
do $$ begin perform pg_temp.fails('select * from public.sales','permission denied'); perform pg_temp.fails('select public.accept_invitations()','permission denied'); end $$;
rollback;
\echo TODO OK
