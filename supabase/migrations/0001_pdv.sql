-- PDV Essencial Make e Acessórios
-- Esquema inicial: produtos, estoque, clientes, vendas, caixa e painel.
-- Rodar uma vez no SQL Editor do Supabase (ou via migração).

-- ============================================================
-- 1. Quem pode usar o sistema (lista de e-mails autorizados)
-- ============================================================
create table if not exists public.membros (
  email text primary key,
  nome text,
  papel text not null default 'vendedor' check (papel in ('dono','vendedor')),
  criado_em timestamptz not null default now()
);

create or replace function public.is_membro()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.membros
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ============================================================
-- 2. Formas de pagamento e parâmetros
-- ============================================================
create table if not exists public.formas_pagamento (
  codigo text primary key,
  nome text not null,
  taxa_percent numeric(6,3) not null default 0,  -- taxa da maquininha, em %
  ordem int not null default 0,
  ativo boolean not null default true
);

insert into public.formas_pagamento (codigo, nome, taxa_percent, ordem) values
  ('pix', 'Pix', 0, 1),
  ('dinheiro', 'Dinheiro', 0, 2),
  ('debito', 'Débito', 3, 3),
  ('credito_vista', 'Crédito à vista', 3, 4),
  ('credito_parcelado', 'Crédito parcelado', 3, 5)
on conflict (codigo) do nothing;

create table if not exists public.parametros (
  chave text primary key,
  valor numeric not null,
  descricao text
);

insert into public.parametros (chave, valor, descricao) values
  ('imposto_percent', 4, 'Imposto sobre a venda, em %'),
  ('dias_item_parado', 30, 'Dias sem venda para um item contar como parado')
on conflict (chave) do nothing;

-- ============================================================
-- 3. Produtos
-- ============================================================
create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,             -- código interno (ex.: BIJ-011)
  codigo_barras text unique,               -- opcional, para leitor
  nome text not null,                      -- nome interno (pode ter o custo)
  nome_cupom text not null,                -- nome que aparece para a cliente
  categoria text,
  fornecedor text,
  custo numeric(12,2) not null default 0 check (custo >= 0),
  preco numeric(12,2) not null default 0 check (preco >= 0),
  estoque int not null default 0,          -- atualizado pelos movimentos
  estoque_minimo int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists produtos_nome_idx on public.produtos using gin (to_tsvector('portuguese', nome || ' ' || nome_cupom));

create or replace function public.tg_atualizado_em()
returns trigger language plpgsql set search_path = public as $$
begin new.atualizado_em := now(); return new; end $$;

drop trigger if exists produtos_atualizado_em on public.produtos;
create trigger produtos_atualizado_em before update on public.produtos
for each row execute function public.tg_atualizado_em();

-- ============================================================
-- 4. Clientes
-- ============================================================
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome text,
  telefone text not null unique,           -- só dígitos, com DDI 55
  criado_em timestamptz not null default now()
);

-- ============================================================
-- 5. Vendas e itens
-- ============================================================
create table if not exists public.vendas (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  criado_em timestamptz not null default now(),
  vendedor_email text default (auth.jwt() ->> 'email'),
  cliente_id uuid references public.clientes(id),
  forma_pagamento text not null references public.formas_pagamento(codigo),
  parcelas int not null default 1 check (parcelas between 1 and 12),
  subtotal numeric(12,2) not null,
  desconto numeric(12,2) not null default 0 check (desconto >= 0),
  total numeric(12,2) not null,
  custo_total numeric(12,2) not null,
  taxa_percent numeric(6,3) not null default 0,  -- taxa da forma no momento da venda
  status text not null default 'concluida' check (status in ('concluida','cancelada')),
  cancelada_em timestamptz,
  observacao text
);

create index if not exists vendas_criado_em_idx on public.vendas (criado_em);
create index if not exists vendas_cliente_idx on public.vendas (cliente_id);
create index if not exists vendas_forma_idx on public.vendas (forma_pagamento);

create table if not exists public.venda_itens (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas(id) on delete cascade,
  produto_id uuid not null references public.produtos(id),
  nome_cupom text not null,                -- como saiu no cupom
  quantidade int not null check (quantidade > 0),
  preco_unit numeric(12,2) not null,
  custo_unit numeric(12,2) not null,
  total numeric(12,2) not null
);

create index if not exists venda_itens_venda_idx on public.venda_itens (venda_id);
create index if not exists venda_itens_produto_idx on public.venda_itens (produto_id);

-- ============================================================
-- 6. Movimentos de estoque (o histórico; o saldo fica em produtos.estoque)
-- ============================================================
create table if not exists public.movimentos_estoque (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  produto_id uuid not null references public.produtos(id),
  tipo text not null check (tipo in ('entrada','venda','cancelamento','perda','troca','brinde','ajuste')),
  quantidade int not null check (quantidade <> 0),  -- positivo entra, negativo sai
  venda_id uuid references public.vendas(id),
  observacao text,
  usuario_email text default (auth.jwt() ->> 'email')
);

create index if not exists movimentos_produto_idx on public.movimentos_estoque (produto_id, criado_em);
create index if not exists movimentos_venda_idx on public.movimentos_estoque (venda_id);


-- ============================================================
-- 7. Fechamento de caixa
-- ============================================================
create table if not exists public.caixa_fechamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null unique,
  qtd_vendas int not null,
  total numeric(12,2) not null,
  por_forma jsonb not null,               -- {"pix": 120.0, "debito": 59.8, ...}
  dinheiro_contado numeric(12,2),         -- o que tinha na gaveta (opcional)
  observacao text,
  fechado_por text default (auth.jwt() ->> 'email'),
  fechado_em timestamptz not null default now()
);

-- ============================================================
-- 8. Segurança (RLS): só e-mails da tabela membros acessam
-- ============================================================
alter table public.membros enable row level security;
alter table public.formas_pagamento enable row level security;
alter table public.parametros enable row level security;
alter table public.produtos enable row level security;
alter table public.clientes enable row level security;
alter table public.vendas enable row level security;
alter table public.venda_itens enable row level security;
alter table public.movimentos_estoque enable row level security;
alter table public.caixa_fechamentos enable row level security;

drop policy if exists membros_ler on public.membros;
create policy membros_ler on public.membros for select to authenticated using ((select public.is_membro()));

drop policy if exists formas_ler on public.formas_pagamento;
create policy formas_ler on public.formas_pagamento for select to authenticated using ((select public.is_membro()));
drop policy if exists formas_editar on public.formas_pagamento;
create policy formas_editar on public.formas_pagamento for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));

drop policy if exists parametros_ler on public.parametros;
create policy parametros_ler on public.parametros for select to authenticated using ((select public.is_membro()));

drop policy if exists produtos_ler on public.produtos;
create policy produtos_ler on public.produtos for select to authenticated using ((select public.is_membro()));
drop policy if exists produtos_inserir on public.produtos;
create policy produtos_inserir on public.produtos for insert to authenticated with check ((select public.is_membro()));
drop policy if exists produtos_editar on public.produtos;
create policy produtos_editar on public.produtos for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));

drop policy if exists clientes_ler on public.clientes;
create policy clientes_ler on public.clientes for select to authenticated using ((select public.is_membro()));
drop policy if exists clientes_editar on public.clientes;
create policy clientes_editar on public.clientes for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));

drop policy if exists vendas_ler on public.vendas;
create policy vendas_ler on public.vendas for select to authenticated using ((select public.is_membro()));
drop policy if exists venda_itens_ler on public.venda_itens;
create policy venda_itens_ler on public.venda_itens for select to authenticated using ((select public.is_membro()));
drop policy if exists movimentos_ler on public.movimentos_estoque;
create policy movimentos_ler on public.movimentos_estoque for select to authenticated using ((select public.is_membro()));
drop policy if exists caixa_ler on public.caixa_fechamentos;
create policy caixa_ler on public.caixa_fechamentos for select to authenticated using ((select public.is_membro()));

-- Vendas, movimentos e caixa só são gravados pelas funções abaixo
-- (o estoque nunca fica fora de sincronia).

-- O saldo de estoque só muda por movimento: impede editar a coluna direto.
create or replace function public.tg_protege_estoque()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.estoque is distinct from old.estoque and current_setting('pdv.movimento', true) is distinct from '1' then
    new.estoque := old.estoque;
  end if;
  return new;
end $$;

drop trigger if exists produtos_protege_estoque on public.produtos;
create trigger produtos_protege_estoque before update on public.produtos
for each row execute function public.tg_protege_estoque();

create or replace function public.tg_movimento_aplica_estoque()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform set_config('pdv.movimento', '1', true);
  update public.produtos set estoque = estoque + new.quantidade where id = new.produto_id;
  perform set_config('pdv.movimento', '0', true);
  return new;
end $$;

drop trigger if exists movimento_aplica_estoque on public.movimentos_estoque;
create trigger movimento_aplica_estoque after insert on public.movimentos_estoque
for each row execute function public.tg_movimento_aplica_estoque();

-- ============================================================
-- 9. Funções do PDV
-- ============================================================

-- Normaliza telefone brasileiro: só dígitos, com 55 na frente.
create or replace function public.normaliza_telefone(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when p is null or regexp_replace(p, '\D', '', 'g') = '' then null
    when length(regexp_replace(p, '\D', '', 'g')) in (10, 11) then '55' || regexp_replace(p, '\D', '', 'g')
    else regexp_replace(p, '\D', '', 'g')
  end;
$$;

-- Registra uma venda inteira de uma vez: itens, baixa de estoque e cliente.
-- p_itens: [{"produto_id": "...", "quantidade": 2, "preco_unit": 9.90}, ...]
-- preco_unit é opcional; sem ele usa o preço do cadastro.
create or replace function public.registrar_venda(
  p_itens jsonb,
  p_forma text,
  p_parcelas int default 1,
  p_desconto numeric default 0,
  p_cliente_telefone text default null,
  p_cliente_nome text default null,
  p_observacao text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_venda_id uuid;
  v_numero bigint;
  v_cliente_id uuid;
  v_tel text;
  v_subtotal numeric(12,2) := 0;
  v_custo numeric(12,2) := 0;
  v_taxa numeric(6,3);
  v_item jsonb;
  v_prod public.produtos%rowtype;
  v_qtd int;
  v_preco numeric(12,2);
begin
  if not public.is_membro() then
    raise exception 'Sem permissão';
  end if;
  if p_itens is null or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;

  select taxa_percent into v_taxa from public.formas_pagamento where codigo = p_forma and ativo;
  if not found then
    raise exception 'Forma de pagamento inválida: %', p_forma;
  end if;

  v_tel := public.normaliza_telefone(p_cliente_telefone);
  if v_tel is not null then
    insert into public.clientes (telefone, nome) values (v_tel, nullif(trim(p_cliente_nome), ''))
    on conflict (telefone) do update set nome = coalesce(excluded.nome, public.clientes.nome)
    returning id into v_cliente_id;
  end if;

  insert into public.vendas (forma_pagamento, parcelas, subtotal, desconto, total, custo_total, taxa_percent, cliente_id, observacao)
  values (p_forma, case when p_forma = 'credito_parcelado' then greatest(coalesce(p_parcelas, 2), 2) else 1 end,
          0, 0, 0, 0, v_taxa, v_cliente_id, p_observacao)
  returning id, numero into v_venda_id, v_numero;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_item ->> 'quantidade')::int;
    if v_qtd is null or v_qtd <= 0 then
      raise exception 'Quantidade inválida';
    end if;

    select * into v_prod from public.produtos where id = (v_item ->> 'produto_id')::uuid for update;
    if not found then
      raise exception 'Produto não encontrado';
    end if;

    v_preco := coalesce((v_item ->> 'preco_unit')::numeric, v_prod.preco);

    insert into public.venda_itens (venda_id, produto_id, nome_cupom, quantidade, preco_unit, custo_unit, total)
    values (v_venda_id, v_prod.id, v_prod.nome_cupom, v_qtd, v_preco, v_prod.custo, v_preco * v_qtd);

    insert into public.movimentos_estoque (produto_id, tipo, quantidade, venda_id, observacao)
    values (v_prod.id, 'venda', -v_qtd, v_venda_id, 'Venda nº ' || v_numero);

    v_subtotal := v_subtotal + v_preco * v_qtd;
    v_custo := v_custo + v_prod.custo * v_qtd;
  end loop;

  if coalesce(p_desconto, 0) > v_subtotal then
    raise exception 'Desconto maior que o total';
  end if;

  update public.vendas
     set subtotal = v_subtotal,
         desconto = coalesce(p_desconto, 0),
         total = v_subtotal - coalesce(p_desconto, 0),
         custo_total = v_custo
   where id = v_venda_id;

  return jsonb_build_object('venda_id', v_venda_id, 'numero', v_numero, 'total', v_subtotal - coalesce(p_desconto, 0));
end $$;

-- Cancela uma venda e devolve os itens ao estoque.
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

-- Entradas e saídas manuais: entrada (positivo), perda, troca, brinde (saída) e ajuste (+ ou -).
create or replace function public.movimentar_estoque(p_produto_id uuid, p_tipo text, p_quantidade int, p_observacao text default null)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_qtd int;
  v_saldo int;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if p_tipo not in ('entrada','perda','troca','brinde','ajuste') then
    raise exception 'Tipo inválido: %', p_tipo;
  end if;
  if p_quantidade is null or p_quantidade = 0 then raise exception 'Quantidade inválida'; end if;

  v_qtd := case
    when p_tipo = 'entrada' then abs(p_quantidade)
    when p_tipo in ('perda','troca','brinde') then -abs(p_quantidade)
    else p_quantidade
  end;

  insert into public.movimentos_estoque (produto_id, tipo, quantidade, observacao)
  values (p_produto_id, p_tipo, v_qtd, p_observacao);

  select estoque into v_saldo from public.produtos where id = p_produto_id;
  return v_saldo;
end $$;

-- Totais de vendas concluídas num dia (fuso de São Paulo), por forma de pagamento.
create or replace function public.resumo_caixa(p_data date)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case when not public.is_membro() then null else jsonb_build_object(
    'data', p_data,
    'qtd_vendas', (select count(*) from public.vendas v
                   where v.status = 'concluida' and (v.criado_em at time zone 'America/Sao_Paulo')::date = p_data),
    'total', (select coalesce(sum(total), 0) from public.vendas v
              where v.status = 'concluida' and (v.criado_em at time zone 'America/Sao_Paulo')::date = p_data),
    'por_forma', coalesce((select jsonb_object_agg(forma_pagamento, soma) from (
                   select forma_pagamento, sum(total) soma from public.vendas v
                   where v.status = 'concluida' and (v.criado_em at time zone 'America/Sao_Paulo')::date = p_data
                   group by forma_pagamento) t), '{}'::jsonb),
    'fechamento', (select to_jsonb(c) from public.caixa_fechamentos c where c.data = p_data)
  ) end;
$$;

create or replace function public.fechar_caixa(p_data date, p_dinheiro_contado numeric default null, p_observacao text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_resumo jsonb;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = p_data) then
    raise exception 'O caixa deste dia já foi fechado';
  end if;
  v_resumo := public.resumo_caixa(p_data);
  insert into public.caixa_fechamentos (data, qtd_vendas, total, por_forma, dinheiro_contado, observacao)
  values (p_data, (v_resumo ->> 'qtd_vendas')::int, (v_resumo ->> 'total')::numeric, v_resumo -> 'por_forma',
          p_dinheiro_contado, p_observacao);
  return public.resumo_caixa(p_data);
end $$;

-- Painel: vendas, lucro e itens parados entre duas datas (inclusive).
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
  ), totais as (
    select count(*) qtd,
           coalesce(sum(total), 0) faturamento,
           coalesce(sum(custo_total), 0) custo,
           coalesce(sum(total * taxa_percent / 100), 0) taxas,
           coalesce(sum(total * v_imposto / 100), 0) imposto
    from v
  ), itens as (
    select coalesce(sum(i.quantidade), 0) qtd_itens from public.venda_itens i join v on v.id = i.venda_id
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

-- Só usuários logados chamam as funções (e elas checam a lista de membros).
revoke execute on function public.is_membro() from public, anon;
revoke execute on function public.registrar_venda(jsonb, text, int, numeric, text, text, text) from public, anon;
revoke execute on function public.cancelar_venda(uuid, text) from public, anon;
revoke execute on function public.movimentar_estoque(uuid, text, int, text) from public, anon;
revoke execute on function public.resumo_caixa(date) from public, anon;
revoke execute on function public.fechar_caixa(date, numeric, text) from public, anon;
revoke execute on function public.painel(date, date) from public, anon;
revoke execute on function public.tg_movimento_aplica_estoque() from public, anon, authenticated;
grant execute on function public.is_membro() to authenticated;
grant execute on function public.registrar_venda(jsonb, text, int, numeric, text, text, text) to authenticated;
grant execute on function public.cancelar_venda(uuid, text) to authenticated;
grant execute on function public.movimentar_estoque(uuid, text, int, text) to authenticated;
grant execute on function public.resumo_caixa(date) to authenticated;
grant execute on function public.fechar_caixa(date, numeric, text) to authenticated;
grant execute on function public.painel(date, date) to authenticated;
