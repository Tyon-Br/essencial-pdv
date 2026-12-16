-- Entradas e retiradas de dinheiro no caixa sem venda:
-- suprimento (ex.: R$ 150 de troco ao abrir) e sangria (ex.: retirada para o banco).
-- Entram no dinheiro esperado na gaveta, não no faturamento.

create table if not exists public.caixa_movimentos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  data date not null default (now() at time zone 'America/Sao_Paulo')::date,
  tipo text not null check (tipo in ('suprimento', 'sangria')),
  valor numeric(12,2) not null check (valor > 0),
  motivo text,
  usuario_email text default (auth.jwt() ->> 'email')
);
create index if not exists caixa_movimentos_data_idx on public.caixa_movimentos (data);

alter table public.caixa_movimentos enable row level security;
drop policy if exists caixa_movimentos_ler on public.caixa_movimentos;
create policy caixa_movimentos_ler on public.caixa_movimentos for select to authenticated using ((select public.is_membro()));

alter table public.caixa_fechamentos add column if not exists dinheiro_esperado numeric(12,2);

create or replace function public.registrar_movimento_caixa(p_tipo text, p_valor numeric, p_motivo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_id uuid;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if p_tipo not in ('suprimento', 'sangria') then raise exception 'Tipo inválido'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe um valor maior que zero'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = v_hoje) then
    raise exception 'O caixa de hoje já foi fechado';
  end if;
  insert into public.caixa_movimentos (data, tipo, valor, motivo)
  values (v_hoje, p_tipo, round(p_valor, 2), nullif(trim(p_motivo), ''))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.remover_movimento_caixa(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_data date;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  select data into v_data from public.caixa_movimentos where id = p_id;
  if v_data is null then raise exception 'Lançamento não encontrado'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = v_data) then
    raise exception 'O caixa deste dia já foi fechado';
  end if;
  delete from public.caixa_movimentos where id = p_id;
end $$;

create or replace function public.resumo_caixa(p_data date)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (select * from public.vendas where status = 'concluida' and (criado_em at time zone 'America/Sao_Paulo')::date = p_data),
  d as (select * from public.devolucoes where (criado_em at time zone 'America/Sao_Paulo')::date = p_data),
  m as (select * from public.caixa_movimentos where data = p_data),
  formas as (select forma, sum(valor) valor from (select forma_pagamento forma, total valor from v union all
             select forma_reembolso, -valor_reembolso from d where valor_reembolso > 0) x group by forma),
  t as (select
    coalesce((select sum(valor) from m where tipo = 'suprimento'), 0) sup,
    coalesce((select sum(valor) from m where tipo = 'sangria'), 0) san,
    coalesce((select valor from formas where forma = 'dinheiro'), 0) din)
  select case when not public.is_membro() then null else jsonb_build_object(
    'data', p_data, 'qtd_vendas', (select count(*) from v), 'total_vendas', (select coalesce(sum(total), 0) from v),
    'qtd_devolucoes', (select count(*) from d), 'total_reembolsos', (select coalesce(sum(valor_reembolso), 0) from d),
    'total', (select coalesce(sum(total), 0) from v) - (select coalesce(sum(valor_reembolso), 0) from d),
    'por_forma', coalesce((select jsonb_object_agg(forma, valor) from formas), '{}'::jsonb),
    'suprimentos', (select sup from t), 'sangrias', (select san from t),
    'dinheiro_esperado', (select din + sup - san from t),
    'movimentos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'criado_em', criado_em, 'tipo', tipo, 'valor', valor,
                     'motivo', motivo, 'usuario_email', usuario_email) order by criado_em) from m), '[]'::jsonb),
    'fechamento', (select to_jsonb(c) from public.caixa_fechamentos c where c.data = p_data)) end;
$$;

create or replace function public.fechar_caixa(p_data date, p_dinheiro_contado numeric default null, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_resumo jsonb;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = p_data) then
    raise exception 'O caixa deste dia já foi fechado';
  end if;
  v_resumo := public.resumo_caixa(p_data);
  insert into public.caixa_fechamentos (data, qtd_vendas, total, por_forma, dinheiro_contado, observacao, dinheiro_esperado)
  values (p_data, (v_resumo ->> 'qtd_vendas')::int, (v_resumo ->> 'total')::numeric, v_resumo -> 'por_forma',
          p_dinheiro_contado, p_observacao, (v_resumo ->> 'dinheiro_esperado')::numeric);
  return public.resumo_caixa(p_data);
end $$;

revoke execute on function public.registrar_movimento_caixa(text, numeric, text) from public, anon;
revoke execute on function public.remover_movimento_caixa(uuid) from public, anon;
grant execute on function public.registrar_movimento_caixa(text, numeric, text) to authenticated;
grant execute on function public.remover_movimento_caixa(uuid) to authenticated;
grant execute on function public.resumo_caixa(date) to authenticated;
grant execute on function public.fechar_caixa(date, numeric, text) to authenticated;
