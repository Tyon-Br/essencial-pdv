-- Rótulo curto da miniatura na vitrine (ex.: "Coração"). Só acrescenta coluna em tabela do site.
alter table public.site_itens add column if not exists curto text;

create or replace function public.site_publico()
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'config', (select json_build_object('whatsapp', whatsapp, 'titulo', titulo, 'aviso', aviso) from site_config where id = 1),
    'abas', coalesce((select json_agg(json_build_object('id', a.id, 'nome', a.nome) order by a.ordem, a.nome)
                      from site_abas a where a.ativo), '[]'::json),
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

-- Rótulos das peças da primeira vitrine (não faz nada se elas não existirem)
update public.site_itens set curto = v.c from (values
 ('Colar coração cadeado','Coração'),('Colar pingente redondo','Redondo'),('Colar gota vazada','Gota'),
 ('Colar de camadas','Camadas'),('Gargantilha trançada','Trançada'),('Bracelete cravejado','Cravejado'),
 ('Bracelete martelado','Martelado'),('Pulseira de pedras verdes','Verde'),('Pulseira de estrelas','Estrelas'),
 ('Magic Gloss Brilho Cereja Femme Paris','Cereja'),('Brilho labial Love Rain Goiaba','Goiaba'),
 ('Lip Gloss Mango Love Rain','Mango'),('Lip Gloss Mágico Jummy Ju','Jummy Ju'),('Lip Oil Pink 21','Lip Oil')
) as v(n,c) where site_itens.nome = v.n and site_itens.curto is null;
