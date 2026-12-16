-- Devoluções e trocas a partir de uma venda.
-- Valor devolvido = preço pago (com o desconto da venda rateado).
-- Troca: os itens novos viram uma venda nova, com o crédito como desconto.
-- Se o crédito passar do valor da troca, a sobra é devolvida (reembolso).

alter table public.movimentos_estoque drop constraint if exists movimentos_estoque_tipo_check;
alter table public.movimentos_estoque add constraint movimentos_estoque_tipo_check
  check (tipo in ('entrada','venda','cancelamento','perda','troca','brinde','ajuste','devolucao'));

create table if not exists public.devolucoes (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  criado_em timestamptz not null default now(),
  venda_id uuid not null references public.vendas(id),
  cliente_id uuid references public.clientes(id),
  tipo text not null check (tipo in ('reembolso','troca')),
  valor_credito numeric(12,2) not null,          -- valor dos itens devolvidos
  valor_troca numeric(12,2) not null default 0,  -- parte do crédito usada na venda de troca
  valor_reembolso numeric(12,2) not null default 0, -- dinheiro que voltou para a cliente
  forma_reembolso text references public.formas_pagamento(codigo),
  venda_troca_id uuid references public.vendas(id),
  custo_retorno numeric(12,2) not null default 0, -- custo dos itens que voltaram ao estoque
  motivo text,
  usuario_email text default (auth.jwt() ->> 'email')
);
create index if not exists devolucoes_venda_idx on public.devolucoes (venda_id);
create index if not exists devolucoes_criado_idx on public.devolucoes (criado_em);
create index if not exists devolucoes_cliente_idx on public.devolucoes (cliente_id);

create table if not exists public.devolucao_itens (
  id uuid primary key default gen_random_uuid(),
  devolucao_id uuid not null references public.devolucoes(id) on delete cascade,
  venda_item_id uuid not null references public.venda_itens(id),
  produto_id uuid not null references public.produtos(id),
  nome_cupom text not null,
  quantidade int not null check (quantidade > 0),
  valor_unit numeric(12,2) not null,
  volta_estoque boolean not null default true
);
create index if not exists devolucao_itens_dev_idx on public.devolucao_itens (devolucao_id);
create index if not exists devolucao_itens_vi_idx on public.devolucao_itens (venda_item_id);

alter table public.devolucoes enable row level security;
alter table public.devolucao_itens enable row level security;
create policy devolucoes_ler on public.devolucoes for select to authenticated using ((select public.is_membro()));
create policy devolucao_itens_ler on public.devolucao_itens for select to authenticated using ((select public.is_membro()));

create or replace function public.registrar_devolucao(
  p_venda_id uuid,
  p_itens jsonb,                       -- [{"venda_item_id": "...", "quantidade": 1, "volta_estoque": true}]
  p_tipo text,                         -- 'reembolso' ou 'troca'
  p_forma_reembolso text default null,
  p_motivo text default null,
  p_troca_itens jsonb default null,    -- itens novos, no formato de registrar_venda
  p_troca_forma text default null,
  p_troca_parcelas int default 1
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_venda public.vendas%rowtype;
  v_cli public.clientes%rowtype;
  v_dev_id uuid;
  v_dev_num bigint;
  v_item jsonb;
  v_vi public.venda_itens%rowtype;
  v_qtd int;
  v_ja int;
  v_fator numeric;
  v_unit numeric(12,2);
  v_volta boolean;
  v_credito numeric(12,2) := 0;
  v_custo_ret numeric(12,2) := 0;
  v_sub_troca numeric(12,2) := 0;
  v_usado numeric(12,2) := 0;
  v_reemb numeric(12,2) := 0;
  v_troca jsonb;
  v_preco numeric(12,2);
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if p_tipo not in ('reembolso','troca') then raise exception 'Tipo inválido'; end if;
  if p_itens is null or jsonb_array_length(p_itens) = 0 then raise exception 'Escolha os itens devolvidos'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = (now() at time zone 'America/Sao_Paulo')::date) then
    raise exception 'O caixa de hoje já foi fechado';
  end if;

  select * into v_venda from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v_venda.status <> 'concluida' then raise exception 'Essa venda foi cancelada'; end if;
  v_fator := case when v_venda.subtotal > 0 then v_venda.total / v_venda.subtotal else 0 end;

  insert into public.devolucoes (venda_id, cliente_id, tipo, valor_credito, motivo)
  values (p_venda_id, v_venda.cliente_id, p_tipo, 0, nullif(trim(p_motivo), ''))
  returning id, numero into v_dev_id, v_dev_num;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_item ->> 'quantidade')::int;
    if v_qtd is null or v_qtd <= 0 then continue; end if;
    v_volta := coalesce((v_item ->> 'volta_estoque')::boolean, true);

    select * into v_vi from public.venda_itens where id = (v_item ->> 'venda_item_id')::uuid and venda_id = p_venda_id;
    if not found then raise exception 'Item não pertence a essa venda'; end if;
    select coalesce(sum(quantidade), 0) into v_ja from public.devolucao_itens where venda_item_id = v_vi.id;
    if v_ja + v_qtd > v_vi.quantidade then
      if v_vi.quantidade - v_ja <= 0 then raise exception '% já foi todo devolvido', v_vi.nome_cupom; end if;
      raise exception 'Só dá para devolver % de %', v_vi.quantidade - v_ja, v_vi.nome_cupom;
    end if;

    v_unit := round(v_vi.preco_unit * v_fator, 2);
    insert into public.devolucao_itens (devolucao_id, venda_item_id, produto_id, nome_cupom, quantidade, valor_unit, volta_estoque)
    values (v_dev_id, v_vi.id, v_vi.produto_id, v_vi.nome_cupom, v_qtd, v_unit, v_volta);
    v_credito := v_credito + v_unit * v_qtd;

    if v_volta then
      insert into public.movimentos_estoque (produto_id, tipo, quantidade, venda_id, observacao)
      values (v_vi.produto_id, 'devolucao', v_qtd, p_venda_id,
              'Devolução nº ' || v_dev_num || ' da venda nº ' || v_venda.numero || coalesce(': ' || nullif(trim(p_motivo), ''), ''));
      v_custo_ret := v_custo_ret + v_vi.custo_unit * v_qtd;
    end if;
  end loop;

  if v_credito <= 0 then raise exception 'Escolha os itens devolvidos'; end if;

  if p_tipo = 'troca' then
    if p_troca_itens is null or jsonb_array_length(p_troca_itens) = 0 then
      raise exception 'Escolha os produtos da troca';
    end if;
    for v_item in select * from jsonb_array_elements(p_troca_itens) loop
      select coalesce((v_item ->> 'preco_unit')::numeric, preco) into v_preco from public.produtos where id = (v_item ->> 'produto_id')::uuid;
      v_sub_troca := v_sub_troca + coalesce(v_preco, 0) * coalesce((v_item ->> 'quantidade')::int, 0);
    end loop;
    v_usado := least(v_credito, v_sub_troca);
    if v_venda.cliente_id is not null then
      select * into v_cli from public.clientes where id = v_venda.cliente_id;
    end if;
    v_troca := public.registrar_venda(p_troca_itens, coalesce(p_troca_forma, 'dinheiro'), coalesce(p_troca_parcelas, 1), v_usado,
                                      v_cli.telefone, v_cli.nome, 'Troca da devolução nº ' || v_dev_num || ' (venda nº ' || v_venda.numero || ')');
  end if;

  v_reemb := v_credito - v_usado;
  if v_reemb > 0 then
    if p_forma_reembolso is null or not exists (select 1 from public.formas_pagamento where codigo = p_forma_reembolso) then
      raise exception 'Escolha como o valor volta para a cliente';
    end if;
  end if;

  update public.devolucoes
     set valor_credito = v_credito, valor_troca = v_usado, valor_reembolso = v_reemb,
         forma_reembolso = case when v_reemb > 0 then p_forma_reembolso end,
         venda_troca_id = (v_troca ->> 'venda_id')::uuid, custo_retorno = v_custo_ret
   where id = v_dev_id;

  return jsonb_build_object('devolucao_id', v_dev_id, 'numero', v_dev_num, 'credito', v_credito,
                            'usado_troca', v_usado, 'reembolso', v_reemb, 'troca', v_troca);
end $$;

-- Venda com devolução não pode mais ser cancelada (o estoque voltaria duas vezes).
create or replace function public.cancelar_venda(p_venda_id uuid, p_motivo text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_venda public.vendas%rowtype;
  v_item public.venda_itens%rowtype;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;

  select * into v_venda from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v_venda.status = 'cancelada' then raise exception 'Venda já cancelada'; end if;
  if exists (select 1 from public.devolucoes where venda_id = p_venda_id) then
    raise exception 'Essa venda já tem devolução. Faça uma nova devolução em vez de cancelar';
  end if;
  if exists (select 1 from public.devolucoes where venda_troca_id = p_venda_id) then
    raise exception 'Essa venda é de uma troca e não pode ser cancelada';
  end if;
  if exists (select 1 from public.caixa_fechamentos where data = (v_venda.criado_em at time zone 'America/Sao_Paulo')::date) then
    raise exception 'O caixa deste dia já foi fechado';
  end if;

  for v_item in select * from public.venda_itens where venda_id = p_venda_id loop
    insert into public.movimentos_estoque (produto_id, tipo, quantidade, venda_id, observacao)
    values (v_item.produto_id, 'cancelamento', v_item.quantidade, p_venda_id,
            'Cancelamento da venda nº ' || v_venda.numero || coalesce(': ' || p_motivo, ''));
  end loop;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(),
         observacao = concat_ws(' | ', observacao, 'Cancelada: ' || coalesce(p_motivo, 'sem motivo'))
   where id = p_venda_id;
end $$;

-- Caixa do dia: vendas menos o dinheiro devolvido no dia.
create or replace function public.resumo_caixa(p_data date)
returns jsonb
language sql stable security definer set search_path = public
as $$
  with v as (
    select * from public.vendas
    where status = 'concluida' and (criado_em at time zone 'America/Sao_Paulo')::date = p_data
  ), d as (
    select * from public.devolucoes
    where (criado_em at time zone 'America/Sao_Paulo')::date = p_data
  ), formas as (
    select forma, sum(valor) valor from (
      select forma_pagamento forma, total valor from v
      union all
      select forma_reembolso, -valor_reembolso from d where valor_reembolso > 0
    ) x group by forma
  )
  select case when not public.is_membro() then null else jsonb_build_object(
    'data', p_data,
    'qtd_vendas', (select count(*) from v),
    'total_vendas', (select coalesce(sum(total), 0) from v),
    'qtd_devolucoes', (select count(*) from d),
    'total_reembolsos', (select coalesce(sum(valor_reembolso), 0) from d),
    'total', (select coalesce(sum(total), 0) from v) - (select coalesce(sum(valor_reembolso), 0) from d),
    'por_forma', coalesce((select jsonb_object_agg(forma, valor) from formas), '{}'::jsonb),
    'fechamento', (select to_jsonb(c) from public.caixa_fechamentos c where c.data = p_data)
  ) end;
$$;

-- Painel: desconta o que foi devolvido em dinheiro e o custo do que voltou ao estoque.
create or replace function public.painel(p_inicio date, p_fim date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_imposto numeric := coalesce((select valor from public.parametros where chave = 'imposto_percent'), 0);
  v_dias int := coalesce((select valor from public.parametros where chave = 'dias_item_parado'), 30)::int;
  v_res jsonb;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;

  with v as (
    select * from public.vendas
    where status = 'concluida'
      and (criado_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  ), d as (
    select * from public.devolucoes
    where (criado_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  ), totais as (
    select count(*) qtd,
           coalesce(sum(total), 0) - (select coalesce(sum(valor_reembolso), 0) from d) faturamento,
           coalesce(sum(custo_total), 0) - (select coalesce(sum(custo_retorno), 0) from d) custo,
           coalesce(sum(total * taxa_percent / 100), 0) taxas,
           (coalesce(sum(total), 0) - (select coalesce(sum(valor_reembolso), 0) from d)) * v_imposto / 100 imposto
    from v
  ), itens as (
    select coalesce(sum(i.quantidade), 0) - (select coalesce(sum(di.quantidade), 0) from public.devolucao_itens di join d on d.id = di.devolucao_id) qtd_itens
    from public.venda_itens i join v on v.id = i.venda_id
  )
  select jsonb_build_object(
    'qtd_vendas', t.qtd,
    'qtd_itens', it.qtd_itens,
    'faturamento', t.faturamento,
    'custo', t.custo,
    'lucro_bruto', t.faturamento - t.custo,
    'taxas', round(t.taxas, 2),
    'imposto', round(t.imposto, 2),
    'lucro_liquido', round(t.faturamento - t.custo - t.taxas - t.imposto, 2),
    'ticket_medio', case when t.qtd > 0 then round(t.faturamento / t.qtd, 2) else 0 end,
    'devolucoes', jsonb_build_object('qtd', (select count(*) from d),
                                     'reembolsado', (select coalesce(sum(valor_reembolso), 0) from d),
                                     'trocado', (select coalesce(sum(valor_troca), 0) from d)),
    'por_forma', coalesce((select jsonb_agg(jsonb_build_object('forma', fp.nome, 'qtd', x.qtd, 'total', x.total) order by fp.ordem)
                  from (select forma_pagamento, count(*) qtd, sum(total) total from v group by forma_pagamento) x
                  join public.formas_pagamento fp on fp.codigo = x.forma_pagamento), '[]'::jsonb),
    'mais_vendidos', coalesce((select jsonb_agg(m) from (
                  select p.codigo, p.nome, sum(i.quantidade) qtd, sum(i.total) total
                  from public.venda_itens i join v on v.id = i.venda_id join public.produtos p on p.id = i.produto_id
                  group by p.codigo, p.nome order by sum(i.quantidade) desc limit 10) m), '[]'::jsonb),
    'parados', coalesce((select jsonb_agg(z) from (
                  select p.codigo, p.nome, p.estoque, round(p.estoque * p.custo, 2) custo_parado,
                         (select max(vv.criado_em) from public.venda_itens ii join public.vendas vv on vv.id = ii.venda_id
                           where ii.produto_id = p.id and vv.status = 'concluida') ultima_venda
                  from public.produtos p
                  where p.ativo and p.estoque > 0
                    and not exists (select 1 from public.venda_itens ii join public.vendas vv on vv.id = ii.venda_id
                                    where ii.produto_id = p.id and vv.status = 'concluida'
                                      and vv.criado_em >= now() - make_interval(days => v_dias))
                  order by p.estoque * p.custo desc limit 30) z), '[]'::jsonb),
    'estoque_baixo', coalesce((select jsonb_agg(b) from (
                  select codigo, nome, estoque, estoque_minimo from public.produtos
                  where ativo and estoque <= estoque_minimo order by estoque limit 30) b), '[]'::jsonb),
    'estoque_total', (select jsonb_build_object('itens', coalesce(sum(greatest(estoque,0)),0),
                         'custo', coalesce(sum(greatest(estoque,0) * custo),0),
                         'venda', coalesce(sum(greatest(estoque,0) * preco),0)) from public.produtos where ativo),
    'dias_item_parado', v_dias
  ) into v_res
  from totais t, itens it;

  return v_res;
end $$;

revoke execute on function public.registrar_devolucao(uuid, jsonb, text, text, text, jsonb, text, int) from public, anon;
grant execute on function public.registrar_devolucao(uuid, jsonb, text, text, text, jsonb, text, int) to authenticated;
revoke execute on function public.cancelar_venda(uuid, text) from public, anon;
revoke execute on function public.resumo_caixa(date) from public, anon;
revoke execute on function public.painel(date, date) from public, anon;
