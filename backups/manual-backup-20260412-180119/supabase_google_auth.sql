-- Execute no SQL Editor do Supabase
-- Objetivo: corrigir RLS para login Google + fluxo comprador/artesao + loja/produto

alter table if exists public.users
  alter column tipo set default 'cliente';

alter table if exists public.users
  alter column tipo set not null;

-- CAMPOS DE LOCALIZACAO (coletados apos cadastro/login)
alter table if exists public.users
  add column if not exists cep varchar(9);

alter table if exists public.users
  add column if not exists cidade text;

alter table if exists public.users
  add column if not exists estado varchar(2);

-- CAMPOS DE CONTATO PUBLICO DO ARTESAO
alter table if exists public.users
  add column if not exists whatsapp text;

alter table if exists public.users
  add column if not exists instagram text;

alter table if exists public.users
  add column if not exists contato_email text;

alter table if exists public.users
  add column if not exists contato_externo text;

alter table if exists public.users enable row level security;
alter table if exists public.loja enable row level security;
alter table if exists public.produto enable row level security;
alter table if exists public.pedido enable row level security;
alter table if exists public.item_pedido enable row level security;

-- CAMPOS DE ACOMPANHAMENTO DA NEGOCIACAO
alter table if exists public.pedido
  add column if not exists observacao_pedido text;

alter table if exists public.pedido
  add column if not exists contato_preferido text;

alter table if exists public.pedido
  add column if not exists pagamento_confirmado boolean not null default false;

alter table if exists public.pedido
  add column if not exists pagamento_confirmado_em timestamptz;

alter table if exists public.pedido
  add column if not exists separacao_artesao_confirmada boolean not null default false;

alter table if exists public.pedido
  add column if not exists separacao_artesao_em timestamptz;

alter table if exists public.pedido
  add column if not exists entrega_combinada_confirmada boolean not null default false;

alter table if exists public.pedido
  add column if not exists entrega_combinada_em timestamptz;

alter table if exists public.pedido
  add column if not exists produto_recebido_confirmado boolean not null default false;

alter table if exists public.pedido
  add column if not exists produto_recebido_em timestamptz;

-- CAMPOS FINANCEIROS/ESTOQUE POR PRODUTO (definidos pelo artesao)
alter table if exists public.produto
  add column if not exists estoque integer not null default 1;

alter table if exists public.produto
  add column if not exists aceita_parcelamento boolean not null default false;

alter table if exists public.produto
  add column if not exists max_parcelas integer not null default 1;

-- USERS
drop policy if exists "users_select_all_authenticated" on public.users;
drop policy if exists "users_select_own" on public.users;
drop policy if exists "users_insert_own" on public.users;
drop policy if exists "users_update_own" on public.users;

create policy "users_select_all_authenticated"
on public.users
for select
to authenticated
using (true);

create policy "users_insert_own"
on public.users
for insert
to authenticated
with check (id = auth.uid());

create policy "users_update_own"
on public.users
for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- LOJA
drop policy if exists "loja_select_authenticated" on public.loja;
drop policy if exists "loja_insert_own_artisan" on public.loja;
drop policy if exists "loja_update_own_artisan" on public.loja;
drop policy if exists "loja_delete_own_artisan" on public.loja;

create policy "loja_select_authenticated"
on public.loja
for select
to anon, authenticated
using (true);

create policy "loja_insert_own_artisan"
on public.loja
for insert
to authenticated
with check (
  artesao_id = auth.uid()
  and exists (
    select 1
    from public.users u
    where u.id = auth.uid()
      and lower(u.tipo) in ('artesao', 'vendedor')
  )
);

create policy "loja_update_own_artisan"
on public.loja
for update
to authenticated
using (artesao_id = auth.uid())
with check (artesao_id = auth.uid());

create policy "loja_delete_own_artisan"
on public.loja
for delete
to authenticated
using (artesao_id = auth.uid());

-- PRODUTO
drop policy if exists "produto_select_authenticated" on public.produto;
drop policy if exists "produto_insert_on_owned_store" on public.produto;
drop policy if exists "produto_update_on_owned_store" on public.produto;
drop policy if exists "produto_delete_on_owned_store" on public.produto;

create policy "produto_select_authenticated"
on public.produto
for select
to anon, authenticated
using (true);

create policy "produto_insert_on_owned_store"
on public.produto
for insert
to authenticated
with check (
  exists (
    select 1
    from public.loja l
    where l.id = loja_id
      and l.artesao_id = auth.uid()
  )
);

create policy "produto_update_on_owned_store"
on public.produto
for update
to authenticated
using (
  exists (
    select 1
    from public.loja l
    where l.id = loja_id
      and l.artesao_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.loja l
    where l.id = loja_id
      and l.artesao_id = auth.uid()
  )
);

create policy "produto_delete_on_owned_store"
on public.produto
for delete
to authenticated
using (
  exists (
    select 1
    from public.loja l
    where l.id = loja_id
      and l.artesao_id = auth.uid()
  )
);

-- PEDIDO
drop policy if exists "pedido_select_own" on public.pedido;
drop policy if exists "pedido_insert_own" on public.pedido;
drop policy if exists "pedido_update_own" on public.pedido;

create policy "pedido_select_own"
on public.pedido
for select
to authenticated
using (
  comprador_id = auth.uid()
  or exists (
    select 1
    from public.item_pedido ip
    join public.produto pr on pr.id = ip.produto_id
    join public.loja l on l.id = pr.loja_id
    where ip.pedido_id = pedido.id
      and l.artesao_id = auth.uid()
  )
);

create policy "pedido_insert_own"
on public.pedido
for insert
to authenticated
with check (comprador_id = auth.uid());

create policy "pedido_update_own"
on public.pedido
for update
to authenticated
using (
  comprador_id = auth.uid()
  or exists (
    select 1
    from public.item_pedido ip
    join public.produto pr on pr.id = ip.produto_id
    join public.loja l on l.id = pr.loja_id
    where ip.pedido_id = pedido.id
      and l.artesao_id = auth.uid()
  )
)
with check (
  comprador_id = auth.uid()
  or exists (
    select 1
    from public.item_pedido ip
    join public.produto pr on pr.id = ip.produto_id
    join public.loja l on l.id = pr.loja_id
    where ip.pedido_id = pedido.id
      and l.artesao_id = auth.uid()
  )
);

-- ITEM_PEDIDO
drop policy if exists "item_pedido_select_own_order" on public.item_pedido;
drop policy if exists "item_pedido_insert_own_order" on public.item_pedido;
drop policy if exists "item_pedido_update_own_order" on public.item_pedido;
drop policy if exists "item_pedido_delete_own_order" on public.item_pedido;

create policy "item_pedido_select_own_order"
on public.item_pedido
for select
to authenticated
using (
  exists (
    select 1
    from public.pedido p
    where p.id = pedido_id
      and p.comprador_id = auth.uid()
  )
  or exists (
    select 1
    from public.produto pr
    join public.loja l on l.id = pr.loja_id
    where pr.id = item_pedido.produto_id
      and l.artesao_id = auth.uid()
  )
);

create policy "item_pedido_insert_own_order"
on public.item_pedido
for insert
to authenticated
with check (
  exists (
    select 1
    from public.pedido p
    where p.id = pedido_id
      and p.comprador_id = auth.uid()
  )
);

create policy "item_pedido_update_own_order"
on public.item_pedido
for update
to authenticated
using (
  exists (
    select 1
    from public.pedido p
    where p.id = pedido_id
      and p.comprador_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.pedido p
    where p.id = pedido_id
      and p.comprador_id = auth.uid()
  )
);

create policy "item_pedido_delete_own_order"
on public.item_pedido
for delete
to authenticated
using (
  exists (
    select 1
    from public.pedido p
    where p.id = pedido_id
      and p.comprador_id = auth.uid()
  )
);

-- REMOCAO DO CHAT INTERNO (fluxo agora e apenas contato externo)
drop table if exists public.private_message cascade;

-- AVALIACOES DE PRODUTOS (compradores)
create table if not exists public.product_review (
  id bigint generated by default as identity primary key,
  product_id uuid not null references public.produto(id) on delete cascade,
  buyer_id uuid not null references public.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id, buyer_id)
);

create index if not exists idx_product_review_product on public.product_review(product_id, created_at desc);
create index if not exists idx_product_review_buyer on public.product_review(buyer_id);

alter table if exists public.product_review enable row level security;

drop policy if exists "product_review_select_public" on public.product_review;
drop policy if exists "product_review_insert_buyer" on public.product_review;
drop policy if exists "product_review_update_own" on public.product_review;
drop policy if exists "product_review_delete_own" on public.product_review;

create policy "product_review_select_public"
on public.product_review
for select
to anon, authenticated
using (true);

create policy "product_review_insert_buyer"
on public.product_review
for insert
to authenticated
with check (
  buyer_id = auth.uid()
  and exists (
    select 1
    from public.users u
    where u.id = auth.uid()
      and lower(u.tipo) in ('cliente', 'comprador', 'usuario')
  )
);

create policy "product_review_update_own"
on public.product_review
for update
to authenticated
using (buyer_id = auth.uid())
with check (buyer_id = auth.uid());

create policy "product_review_delete_own"
on public.product_review
for delete
to authenticated
using (buyer_id = auth.uid());

-- EXCLUSAO DE CONTA (self-service)
-- Remove os dados do usuario e a conta em auth.users.
drop function if exists public.delete_own_account();

create or replace function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  -- Remove itens de pedidos do proprio comprador.
  delete from public.item_pedido ip
  using public.pedido p
  where ip.pedido_id = p.id
    and p.comprador_id = v_user_id;

  -- Remove itens que dependem de produtos das lojas do usuario.
  delete from public.item_pedido ip
  using public.produto pr, public.loja l
  where ip.produto_id = pr.id
    and pr.loja_id = l.id
    and l.artesao_id = v_user_id;

  -- Remove pedidos do proprio comprador.
  delete from public.pedido
  where comprador_id = v_user_id;

  -- Remove produtos e lojas do artesao.
  delete from public.produto pr
  using public.loja l
  where pr.loja_id = l.id
    and l.artesao_id = v_user_id;

  delete from public.loja
  where artesao_id = v_user_id;

  -- Remove perfil publico.
  delete from public.users
  where id = v_user_id;

  -- Remove usuario de autenticacao (encerramento real da conta).
  delete from auth.users
  where id = v_user_id;
end;
$$;

revoke all on function public.delete_own_account() from public;
grant execute on function public.delete_own_account() to authenticated;
