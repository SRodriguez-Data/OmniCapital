-- Aplicar una vez en Supabase. No modifica la cartera.
begin;
create table public.accounts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 60),
 type text not null check(type in ('Banco','Débito','Crédito','Billetera')),
 balance bigint, currency text not null default 'CLP' check(currency='CLP'),
 unique(user_id,id), unique(user_id,name)
);
create table public.categories (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 60), icon text not null check(length(icon) between 1 and 12),
 color text not null check(color ~ '^#[0-9a-fA-F]{6}$'), code text,
 unique(user_id,id),unique(user_id,code),unique(user_id,name)
);
create table public.merchant_rules (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 keyword_pattern text not null check(length(keyword_pattern)>0), merchant_name text not null,
 category_id uuid not null, match_type text not null check(match_type in ('contains','regex','exact')),
 hit_count bigint not null default 0, unique(user_id,keyword_pattern,match_type),
 foreign key(user_id,category_id) references public.categories(user_id,id)
);
create table public.transactions (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 account_id uuid not null, type text not null check(type in ('income','expense','transfer')),
 amount bigint not null check(amount between 1 and 999999999999), currency text not null default 'CLP' check(currency='CLP'),
 date date not null, raw_description text not null check(length(raw_description) between 1 and 400),
 merchant_name text not null, category_id uuid not null,
 classification_status text not null check(classification_status in ('auto_rule','auto_ai','needs_review','confirmed')),
 confidence_score real not null check(confidence_score between 0 and 1),
 dedup_hash text not null, unique(user_id,account_id,dedup_hash),
 foreign key(user_id,account_id) references public.accounts(user_id,id),
 foreign key(user_id,category_id) references public.categories(user_id,id),
 learn boolean not null default false,
 matched_rule uuid references public.merchant_rules(id) on delete set null
);
create index finance_history on public.transactions(user_id,date desc,id);
create table public.finance_keys (
 user_id uuid primary key references auth.users on delete cascade,
 digest text unique not null, account_id uuid not null,
 foreign key(user_id,account_id) references public.accounts(user_id,id)
);
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.merchant_rules enable row level security;
alter table public.finance_keys enable row level security;
revoke all on public.accounts,public.categories,public.transactions,public.merchant_rules,public.finance_keys from anon,authenticated,public;
grant all on public.accounts,public.categories,public.transactions,public.merchant_rules,public.finance_keys to service_role;
grant select on public.accounts,public.categories,public.transactions to authenticated;
grant insert(name,type,balance) on public.accounts to authenticated;
grant insert(name,icon,color),update(name,icon,color) on public.categories to authenticated;
create policy own_accounts on public.accounts for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own_categories on public.categories for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create policy own_transactions on public.transactions for select to authenticated using(user_id=auth.uid());

create function public.finance_start() returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 insert into public.accounts(user_id,name,type) values(u,'Principal','Banco') on conflict do nothing;
 insert into public.categories(user_id,code,name,icon,color) values
 (u,'market','Supermercado','🛒','#14b8a6'),(u,'food','Comida y Delivery','🍜','#f97316'),
 (u,'travel','Transporte y Combustible','🚗','#6366f1'),(u,'bills','Cuentas y Servicios','💡','#0ea5e9'),
 (u,'health','Salud y Farmacia','💊','#ec4899'),(u,'fun','Entretenimiento','🎟️','#a855f7'),
 (u,'shop','Compras','🛍️','#eab308'),(u,'transfer','Transferencias Enviadas','↗','#f43f5e'),
 (u,'income','Ingresos / Transferencias Recibidas','↙','#10b981'),(u,'other','Otros','•','#94a3b8')
 on conflict do nothing;
end $$;
create function public.finance_confirm(movement uuid,category uuid,pattern text,remember boolean)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); merchant text;
begin
 update public.transactions set category_id=category,classification_status='confirmed',confidence_score=1,learn=remember
 where user_id=u and id=movement returning merchant_name into strict merchant;
 if remember and length(pattern) between 2 and 420 then
 insert into public.merchant_rules(user_id,keyword_pattern,merchant_name,category_id,match_type)
 values(u,pattern,merchant,category,'exact')
 on conflict(user_id,keyword_pattern,match_type) do update set category_id=excluded.category_id,merchant_name=excluded.merchant_name;
 end if;
end $$;
revoke all on function public.finance_start(),public.finance_confirm(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.finance_start(),public.finance_confirm(uuid,uuid,text,boolean) to authenticated;
create function public.finance_count() returns trigger language plpgsql set search_path='' as $$
begin
 update public.merchant_rules set hit_count=hit_count+1 where id=new.matched_rule and user_id=new.user_id;
 return new;
end $$;
create trigger finance_hit after insert on public.transactions for each row when(new.matched_rule is not null) execute function public.finance_count();
commit;
