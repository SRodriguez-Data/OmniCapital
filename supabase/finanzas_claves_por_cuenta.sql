-- Despu?s de finanzas.sql. Conserva las claves vigentes y su cuenta de destino.
begin;
alter table public.finance_keys drop constraint finance_keys_pkey,
  add primary key (user_id,account_id);
notify pgrst, 'reload schema';
commit;
