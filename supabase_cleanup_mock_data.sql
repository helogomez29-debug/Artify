-- Execute no SQL Editor do Supabase para remover dados de teste/mock.
-- Script SEGURO (padrao): limpa pedidos/itens/avaliacoes, sem apagar usuarios/lojas/produtos.
-- Se quiser reset total, use o bloco opcional no final.

begin;

truncate table public.item_pedido restart identity cascade;
truncate table public.pedido restart identity cascade;
truncate table public.product_review restart identity cascade;
truncate table public.product_like restart identity cascade;
truncate table public.store_like restart identity cascade;

commit;

-- RESET TOTAL (OPCIONAL):
-- begin;
-- truncate table public.item_pedido restart identity cascade;
-- truncate table public.pedido restart identity cascade;
-- truncate table public.product_review restart identity cascade;
-- truncate table public.product_like restart identity cascade;
-- truncate table public.store_like restart identity cascade;
-- truncate table public.produto restart identity cascade;
-- truncate table public.loja restart identity cascade;
-- truncate table public.users restart identity cascade;
-- commit;
