-- Apaga tudo o que foi feito com os produtos de teste (TESTE-001 e TESTE-002):
-- vendas que tenham algum item de teste, as devoluções dessas vendas, os movimentos de estoque
-- e os dois produtos. Rodar no SQL Editor do Supabase antes da inauguração.
-- Clientes criados só para teste não são apagados aqui: confira na aba Clientes.
begin;
create temp table _vendas_teste on commit drop as
  select distinct vi.venda_id as id from public.venda_itens vi
  join public.produtos p on p.id = vi.produto_id where p.codigo like 'TESTE-%';
insert into _vendas_teste
  select d.venda_troca_id from public.devolucoes d
  where d.venda_id in (select id from _vendas_teste) and d.venda_troca_id is not null;
delete from public.devolucao_itens where devolucao_id in (
  select id from public.devolucoes where venda_id in (select id from _vendas_teste) or venda_troca_id in (select id from _vendas_teste));
delete from public.devolucoes where venda_id in (select id from _vendas_teste) or venda_troca_id in (select id from _vendas_teste);
delete from public.movimentos_estoque where venda_id in (select id from _vendas_teste)
  or produto_id in (select id from public.produtos where codigo like 'TESTE-%');
delete from public.venda_itens where venda_id in (select id from _vendas_teste);
delete from public.vendas where id in (select id from _vendas_teste);
delete from public.produtos where codigo like 'TESTE-%';
commit;
