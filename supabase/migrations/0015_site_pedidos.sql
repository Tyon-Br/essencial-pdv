-- Pedidos feitos na vitrine. O pedido NÃO mexe no estoque: o estoque só baixa quando a loja
-- confirma o pedido na retirada e ele vira uma venda normal do PDV (registrar_venda).
create table if not exists public.site_pedidos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity,
  status text not null default 'pendente' check (status in ('pendente','confirmado','cancelado')),
  itens jsonb not null,                -- [{site_item_id, produto_id, nome, qtd, preco}] como estava na hora do pedido
  total numeric(12,2) not null,
  venda_id uuid references public.vendas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists site_pedidos_numero_idx on public.site_pedidos (numero);
create index if not exists site_pedidos_status_idx on public.site_pedidos (status, criado_em desc);
drop trigger if exists site_pedidos_atualizado on public.site_pedidos;
create trigger site_pedidos_atualizado before update on public.site_pedidos
  for each row execute function public.tg_atualizado_em();

alter table public.site_pedidos enable row level security;
drop policy if exists site_pedidos_ler on public.site_pedidos;
create policy site_pedidos_ler on public.site_pedidos for select to authenticated using ((select public.is_membro()));
drop policy if exists site_pedidos_editar on public.site_pedidos;
create policy site_pedidos_editar on public.site_pedidos for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));
grant select, update on public.site_pedidos to authenticated;
-- Ninguém insere direto: a vitrine usa site_criar_pedido, que confere tudo no banco.

create or replace function public.site_criar_pedido(p_itens jsonb)
returns json
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_linhas jsonb;
  v_total numeric(12,2);
  v_qtd int;
  v_n int;
  v_numero bigint;
begin
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) < 1 or jsonb_array_length(p_itens) > 20 then
    raise exception 'pedido inválido';
  end if;
  -- proteção contra pedidos em massa: no máximo 20 pedidos em 10 minutos e 150 pendentes no total
  if (select count(*) from site_pedidos where criado_em > now() - interval '10 minutes') >= 20
     or (select count(*) from site_pedidos where status = 'pendente') >= 150 then
    raise exception 'muitos pedidos agora, tente de novo daqui a pouco';
  end if;

  with pedido as (
    select (e->>'id')::uuid as id, least(greatest(coalesce((e->>'qtd')::int, 1), 1), 9) as qtd
    from jsonb_array_elements(p_itens) e
  ), juntos as (
    select id, least(sum(qtd), 9)::int as qtd from pedido group by id
  ), linhas as (
    select i.id, i.produto_id, coalesce(nullif(p.nome_cupom, ''), i.nome) as nome_pdv, i.nome, j.qtd,
           coalesce(p.preco, i.preco)::numeric(12,2) as preco
    from juntos j
    join site_itens i on i.id = j.id and i.ativo and i.foto_url is not null
    left join produtos p on p.id = i.produto_id
    where (p.id is null or (p.ativo and p.estoque > 0)) and coalesce(p.preco, i.preco) is not null
  )
  select jsonb_agg(jsonb_build_object('site_item_id', id, 'produto_id', produto_id, 'nome', nome, 'qtd', qtd, 'preco', preco) order by nome),
         sum(qtd * preco), sum(qtd), count(*)
    into v_linhas, v_total, v_qtd, v_n
  from linhas;

  if v_n is null or v_n = 0 or v_n <> (select count(distinct (e->>'id')) from jsonb_array_elements(p_itens) e) then
    raise exception 'algum item do pedido não está mais disponível';
  end if;

  insert into site_pedidos (itens, total) values (v_linhas, v_total) returning numero into v_numero;
  return json_build_object('numero', v_numero, 'total', v_total);
exception when invalid_text_representation then
  raise exception 'pedido inválido';
end;
$$;
revoke all on function public.site_criar_pedido(jsonb) from public;
grant execute on function public.site_criar_pedido(jsonb) to anon, authenticated;
