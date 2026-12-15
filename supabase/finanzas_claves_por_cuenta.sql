-- Despu?s de finanzas.sql. Conserva las claves vigentes y su cuenta de destino.
begin;
alter table public.finance_keys drop constraint finance_keys_pkey,
  add primary key (user_id,account_id);
create or replace function public.finance_start() returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 insert into public.accounts(user_id,name,type) values(u,'Principal','Banco') on conflict do nothing;
 insert into public.categories(user_id,code,name,icon,color) values
 (u,'internal','Entre mis cuentas','↔','#64748b'),(u,'market','Supermercado','🛒','#14b8a6'),(u,'food','Comida y Delivery','🍜','#f97316'),
 (u,'travel','Transporte y Combustible','🚗','#6366f1'),(u,'bills','Cuentas y Servicios','💡','#0ea5e9'),
 (u,'health','Salud y Farmacia','💊','#ec4899'),(u,'fun','Entretenimiento','🎟️','#a855f7'),
 (u,'shop','Compras','🛍️','#eab308'),(u,'transfer','Transferencias Enviadas','↗','#f43f5e'),
 (u,'income','Ingresos / Transferencias Recibidas','↙','#10b981'),(u,'other','Otros','•','#94a3b8')
 on conflict do nothing;
end $$;
notify pgrst, 'reload schema';
commit;
