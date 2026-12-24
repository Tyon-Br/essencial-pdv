-- Fundo de troco fixo na gaveta (pedido do dono, 24/12): fica sempre R$ 150 e não precisa ser lançado todo dia.
-- Esperado na gaveta = fundo + dinheiro do dia + entradas extras − retiradas. No fechamento, sai o que passa do fundo.
insert into public.parametros (chave, valor, descricao)
values ('fundo_troco', 150, 'Dinheiro que fica sempre na gaveta como troco, em R$')
on conflict (chave) do nothing;

drop policy if exists parametros_editar_fechamento on public.parametros;
create policy parametros_editar_fechamento on public.parametros
  for update to authenticated
  using ((select public.is_membro()) and chave in ('fixo_mensal', 'dias_venda_mes', 'meta_caixa', 'fundo_troco'))
  with check ((select public.is_membro()) and chave in ('fixo_mensal', 'dias_venda_mes', 'meta_caixa', 'fundo_troco') and valor >= 0);

create or replace function public.resumo_caixa(p_data date)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (select * from public.vendas where status = 'concluida' and (criado_em at time zone 'America/Sao_Paulo')::date = p_data),
  d as (select * from public.devolucoes where (criado_em at time zone 'America/Sao_Paulo')::date = p_data),
  m as (select * from public.caixa_movimentos where data = p_data),
  f as (select * from public.caixa_fechamentos where data = p_data),
  formas as (select forma, sum(valor) valor from (select forma_pagamento forma, total valor from v union all
             select forma_reembolso, -valor_reembolso from d where valor_reembolso > 0) x group by forma),
  t as (select
    coalesce((select sum(valor) from m where tipo = 'suprimento'), 0) sup,
    coalesce((select sum(valor) from m where tipo = 'sangria'), 0) san,
    coalesce((select valor from formas where forma = 'dinheiro'), 0) din,
    coalesce((select valor from public.parametros where chave = 'fundo_troco'), 0) fundo)
  select case when not public.is_membro() then null else jsonb_build_object(
    'data', p_data, 'qtd_vendas', (select count(*) from v), 'total_vendas', (select coalesce(sum(total), 0) from v),
    'qtd_devolucoes', (select count(*) from d), 'total_reembolsos', (select coalesce(sum(valor_reembolso), 0) from d),
    'total', (select coalesce(sum(total), 0) from v) - (select coalesce(sum(valor_reembolso), 0) from d),
    'por_forma', coalesce((select jsonb_object_agg(forma, valor) from formas), '{}'::jsonb),
    'suprimentos', (select sup from t), 'sangrias', (select san from t),
    -- Dia já fechado mantém o esperado que foi gravado no fechamento.
    'fundo_troco', case when exists (select 1 from f) then null else (select fundo from t) end,
    'dinheiro_esperado', coalesce((select dinheiro_esperado from f), (select fundo + din + sup - san from t)),
    'retirar', case when exists (select 1 from f) then null else (select greatest(din + sup - san, 0) from t) end,
    'movimentos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'criado_em', criado_em, 'tipo', tipo, 'valor', valor,
                     'motivo', motivo, 'usuario_email', usuario_email) order by criado_em) from m), '[]'::jsonb),
    'fechamento', (select to_jsonb(c) from f c)) end;
$$;
