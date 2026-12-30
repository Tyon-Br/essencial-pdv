-- 0016: limite de pedidos por visitante e endurecimento das permissões
alter table public.site_pedidos add column if not exists origem text;
create index if not exists site_pedidos_origem_idx on public.site_pedidos (origem, criado_em);

create or replace function public.site_criar_pedido(p_itens jsonb)
 returns json language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_linhas jsonb; v_total numeric(12,2); v_qtd int; v_n int; v_numero bigint;
  v_h json; v_ip text; v_origem text;
begin
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) < 1 or jsonb_array_length(p_itens) > 20 then
    raise exception 'pedido inválido';
  end if;

  -- quem está pedindo: IP do visitante, guardado só como código (não dá para ler o IP de volta)
  begin v_h := nullif(current_setting('request.headers', true), '')::json; exception when others then v_h := null; end;
  v_ip := coalesce(v_h->>'cf-connecting-ip', v_h->>'x-real-ip', trim(split_part(coalesce(v_h->>'x-forwarded-for',''), ',', 1)));
  v_origem := case when coalesce(v_ip,'') = '' then null else md5('essencial:' || v_ip) end;

  if v_origem is not null and (
       (select count(*) from site_pedidos where origem = v_origem and status = 'pendente' and criado_em > now() - interval '2 days') >= 3
    or (select count(*) from site_pedidos where origem = v_origem and criado_em > now() - interval '1 hour') >= 5) then
    raise exception 'você já tem pedidos em aberto, fale com a loja no WhatsApp';
  end if;
  if (select count(*) from site_pedidos where criado_em > now() - interval '10 minutes') >= 60
     or (select count(*) from site_pedidos where status = 'pendente' and criado_em > now() - interval '2 days') >= 150 then
    raise exception 'muitos pedidos agora, tente de novo daqui a pouco';
  end if;

  with pedido as (
    select (e->>'id')::uuid as id, least(greatest(coalesce((e->>'qtd')::int, 1), 1), 9) as qtd
    from jsonb_array_elements(p_itens) e
  ), juntos as (
    select id, least(sum(qtd), 9)::int as qtd from pedido group by id
  ), linhas as (
    select i.id, i.produto_id, i.nome, j.qtd, coalesce(p.preco, i.preco)::numeric(12,2) as preco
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

  insert into site_pedidos (itens, total, origem) values (v_linhas, v_total, v_origem) returning numero into v_numero;
  return json_build_object('numero', v_numero, 'total', v_total);
exception when invalid_text_representation then
  raise exception 'pedido inválido';
end;
$function$;
revoke execute on function public.site_criar_pedido(jsonb) from public;
grant execute on function public.site_criar_pedido(jsonb) to anon, authenticated;

-- visitante sem login não precisa de nenhuma permissão direta nas tabelas (a vitrine só usa as 2 funções)
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
