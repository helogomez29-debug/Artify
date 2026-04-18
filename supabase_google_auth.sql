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

-- NOME DE USUARIO UNICO (onboarding obrigatorio)
alter table if exists public.users
  add column if not exists nome_usuario text;

-- CONTROLE DE ONBOARDING (nao reabrir apos concluir)
alter table if exists public.users
  add column if not exists onboarding_concluido boolean not null default false;

create unique index if not exists idx_users_nome_usuario_unique
  on public.users (lower(nome_usuario))
  where nome_usuario is not null and btrim(nome_usuario) <> '';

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

-- CAMPOS FINANCEIROS DO PEDIDO (compativel com schema antigo e novo)
alter table if exists public.pedido
  add column if not exists subtotal numeric(12,2) not null default 0;

alter table if exists public.pedido
  add column if not exists frete numeric(12,2) not null default 0;

alter table if exists public.pedido
  add column if not exists total numeric(12,2) not null default 0;

alter table if exists public.pedido
  add column if not exists valor_subtotal numeric(12,2);

alter table if exists public.pedido
  add column if not exists valor_frete numeric(12,2);

alter table if exists public.pedido
  add column if not exists valor_total numeric(12,2);

alter table if exists public.pedido
  add column if not exists status text not null default 'pedido_registrado';

alter table if exists public.pedido
  add column if not exists situacao text;

alter table if exists public.pedido
  add column if not exists metodo_pagamento text;

-- CAMPOS DE ITEM DO PEDIDO (para calcular subtotal corretamente)
alter table if exists public.item_pedido
  add column if not exists quantidade integer not null default 1;

alter table if exists public.item_pedido
  add column if not exists preco_unitario numeric(12,2) not null default 0;

alter table if exists public.item_pedido
  add column if not exists subtotal numeric(12,2) not null default 0;

alter table if exists public.item_pedido
  add column if not exists qtd integer;

alter table if exists public.item_pedido
  add column if not exists valor_unitario numeric(12,2);

alter table if exists public.item_pedido
  add column if not exists valor_total numeric(12,2);

-- BACKFILL BASICO: preenche preco/subtotal em itens antigos quando possivel
update public.item_pedido ip
set
  quantidade = coalesce(ip.quantidade, ip.qtd, 1),
  preco_unitario = coalesce(ip.preco_unitario, ip.valor_unitario, p.preco, 0),
  subtotal = coalesce(
    nullif(ip.subtotal, 0),
    nullif(ip.valor_total, 0),
    coalesce(ip.quantidade, ip.qtd, 1) * coalesce(ip.preco_unitario, ip.valor_unitario, p.preco, 0)
  )
from public.produto p
where p.id = ip.produto_id;

-- BACKFILL BASICO: espelha subtotal/frete/total em aliases valor_*
update public.pedido
set
  valor_subtotal = coalesce(valor_subtotal, subtotal),
  valor_frete = coalesce(valor_frete, frete),
  valor_total = coalesce(valor_total, total),
  situacao = coalesce(situacao, status);

-- BACKFILL DE PEDIDOS: recalcula subtotal/total a partir dos itens ja gravados
with item_sum as (
  select
    ip.pedido_id as pedido_ref,
    sum(
      coalesce(
        nullif(ip.subtotal, 0),
        nullif(ip.valor_total, 0),
        coalesce(ip.quantidade, ip.qtd, 1) * coalesce(ip.preco_unitario, ip.valor_unitario, 0)
      )
    ) as subtotal_calc
  from public.item_pedido ip
  group by ip.pedido_id
)
update public.pedido p
set
  subtotal = case when coalesce(p.subtotal, 0) > 0 then p.subtotal else coalesce(item_sum.subtotal_calc, 0) end,
  total = case when coalesce(p.total, 0) > 0 then p.total else coalesce(item_sum.subtotal_calc, 0) + coalesce(p.frete, 0) end,
  valor_subtotal = coalesce(p.valor_subtotal, p.subtotal, item_sum.subtotal_calc, 0),
  valor_frete = coalesce(p.valor_frete, p.frete, 0),
  valor_total = coalesce(p.valor_total, p.total, coalesce(item_sum.subtotal_calc, 0) + coalesce(p.frete, 0))
from item_sum
where p.id::text = item_sum.pedido_ref::text;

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

-- FUNCOES AUXILIARES (SECURITY DEFINER) PARA EVITAR RECURSAO ENTRE POLICIES
create or replace function public.is_order_buyer(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.pedido p
    where p.id = p_order_id
      and p.comprador_id = auth.uid()
  );
$$;

create or replace function public.is_order_seller(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.item_pedido ip
    join public.produto pr on pr.id = ip.produto_id
    join public.loja l on l.id = pr.loja_id
    where ip.pedido_id = p_order_id
      and l.artesao_id = auth.uid()
  );
$$;

revoke all on function public.is_order_buyer(uuid) from public;
grant execute on function public.is_order_buyer(uuid) to authenticated;
revoke all on function public.is_order_seller(uuid) from public;
grant execute on function public.is_order_seller(uuid) to authenticated;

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
  or public.is_order_seller(id)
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
  or public.is_order_seller(id)
)
with check (
  comprador_id = auth.uid()
  or public.is_order_seller(id)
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
  public.is_order_buyer(pedido_id)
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
  public.is_order_buyer(pedido_id)
);

create policy "item_pedido_update_own_order"
on public.item_pedido
for update
to authenticated
using (
  public.is_order_buyer(pedido_id)
)
with check (
  public.is_order_buyer(pedido_id)
);

create policy "item_pedido_delete_own_order"
on public.item_pedido
for delete
to authenticated
using (
  public.is_order_buyer(pedido_id)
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
  updated_at timestamptz not null default now()
);

alter table if exists public.product_review
  drop constraint if exists product_review_product_id_buyer_id_key;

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

-- CURTIDAS (sem aba de favoritos no perfil; apenas contagem em detalhes)
create table if not exists public.product_like (
  id bigint generated by default as identity primary key,
  product_id uuid not null references public.produto(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create table if not exists public.store_like (
  id bigint generated by default as identity primary key,
  store_id uuid not null references public.loja(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (store_id, user_id)
);

create index if not exists idx_product_like_product on public.product_like(product_id, created_at desc);
create index if not exists idx_product_like_user on public.product_like(user_id);
create index if not exists idx_store_like_store on public.store_like(store_id, created_at desc);
create index if not exists idx_store_like_user on public.store_like(user_id);

alter table if exists public.product_like enable row level security;
alter table if exists public.store_like enable row level security;

drop policy if exists "product_like_select_public" on public.product_like;
drop policy if exists "product_like_insert_own" on public.product_like;
drop policy if exists "product_like_delete_own" on public.product_like;

create policy "product_like_select_public"
on public.product_like
for select
to anon, authenticated
using (true);

create policy "product_like_insert_own"
on public.product_like
for insert
to authenticated
with check (user_id = auth.uid());

create policy "product_like_delete_own"
on public.product_like
for delete
to authenticated
using (user_id = auth.uid());

drop policy if exists "store_like_select_public" on public.store_like;
drop policy if exists "store_like_insert_own" on public.store_like;
drop policy if exists "store_like_delete_own" on public.store_like;

create policy "store_like_select_public"
on public.store_like
for select
to anon, authenticated
using (true);

create policy "store_like_insert_own"
on public.store_like
for insert
to authenticated
with check (user_id = auth.uid());

create policy "store_like_delete_own"
on public.store_like
for delete
to authenticated
using (user_id = auth.uid());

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
