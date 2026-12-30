-- Etiquetas da vitrine (Novidade, Desconto e as que a loja criar). Só mexe em tabelas do site.
create table if not exists public.site_tags (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  cor text,              -- vazio = usa a cor escura da peça
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
alter table public.site_tags enable row level security;
drop policy if exists site_tags_ler on public.site_tags;
create policy site_tags_ler on public.site_tags for select to authenticated using ((select public.is_membro()));
drop policy if exists site_tags_inserir on public.site_tags;
create policy site_tags_inserir on public.site_tags for insert to authenticated with check ((select public.is_membro()));
drop policy if exists site_tags_editar on public.site_tags;
create policy site_tags_editar on public.site_tags for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));
drop policy if exists site_tags_apagar on public.site_tags;
create policy site_tags_apagar on public.site_tags for delete to authenticated using ((select public.is_membro()));
grant select, insert, update, delete on public.site_tags to authenticated;

insert into public.site_tags (nome, cor, ordem) values ('Novidade', null, 1), ('Desconto', '#d6334e', 2)
on conflict (nome) do nothing;
-- Etiquetas que já estão nas peças passam a existir na lista
insert into public.site_tags (nome, ordem)
select distinct t, 10 from public.site_itens, unnest(tags) t where coalesce(t, '') <> ''
on conflict (nome) do nothing;

create or replace function public.site_publico()
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'config', (select json_build_object('whatsapp', whatsapp, 'titulo', titulo, 'aviso', aviso) from site_config where id = 1),
    'abas', coalesce((select json_agg(json_build_object('id', a.id, 'nome', a.nome) order by a.ordem, a.nome)
                      from site_abas a where a.ativo), '[]'::json),
    'tags', coalesce((select json_agg(json_build_object('nome', t.nome, 'cor', t.cor) order by t.ordem, t.nome) from site_tags t), '[]'::json),
    'itens', coalesce((select json_agg(json_build_object(
        'id', i.id, 'aba_id', i.aba_id, 'nome', i.nome, 'curto', i.curto, 'descricao', i.descricao,
        'preco', coalesce(p.preco, i.preco), 'preco_de', i.preco_de, 'tags', i.tags,
        'foto_url', i.foto_url, 'miniatura_url', i.miniatura_url, 'modelo', i.modelo,
        'pos_l', i.pos_l, 'pos_t', i.pos_t, 'pos_w', i.pos_w,
        'cor', i.cor, 'cor_escura', i.cor_escura, 'fundo_url', i.fundo_url,
        'esgotado', (p.id is not null and p.estoque <= 0)
      ) order by i.ordem, i.criado_em)
      from site_itens i left join produtos p on p.id = i.produto_id
      where i.ativo and i.foto_url is not null and (p.id is null or p.ativo)
        and coalesce(p.preco, i.preco) is not null), '[]'::json)
  );
$$;
revoke all on function public.site_publico() from public;
grant execute on function public.site_publico() to anon, authenticated;
