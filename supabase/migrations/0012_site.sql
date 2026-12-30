-- Site (vitrine 99acessorios), pedido do dono em 29/12.
-- Tabelas novas e uma função de leitura pública. Não altera nenhuma tabela existente.

create table if not exists public.site_config (
  id int primary key default 1 check (id = 1),
  whatsapp text,                                   -- só números, com DDI e DDD (ex.: 5543999999999)
  titulo text not null default 'Essencial Make e Acessórios',
  aviso text,                                      -- linha pequena no rodapé da vitrine
  atualizado_em timestamptz not null default now()
);
insert into public.site_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.site_abas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  ordem int not null default 0,
  ativo boolean not null default true
);

create table if not exists public.site_itens (
  id uuid primary key default gen_random_uuid(),
  aba_id uuid references public.site_abas(id) on delete set null,
  produto_id uuid references public.produtos(id) on delete set null,  -- preço e estoque vêm do PDV quando ligado
  nome text not null,
  descricao text,
  preco numeric(12,2) check (preco is null or preco >= 0),           -- usado só quando não há produto ligado
  preco_de numeric(12,2) check (preco_de is null or preco_de >= 0),  -- preço antigo, riscado (desconto)
  tags text[] not null default '{}',
  foto_url text,                                   -- foto da peça sem fundo
  miniatura_url text,
  modelo text not null default 'sozinha' check (modelo in ('busto','braco','sozinha')),
  pos_l numeric, pos_t numeric, pos_w numeric,     -- posição da peça no busto/braço, em % da cena
  cor text not null default '#e9c48f',
  cor_escura text,
  fundo_url text,                                  -- imagem de fundo opcional
  ordem int not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists site_itens_ordem_idx on public.site_itens (aba_id, ordem);

drop trigger if exists site_itens_atualizado on public.site_itens;
create trigger site_itens_atualizado before update on public.site_itens
  for each row execute function public.tg_atualizado_em();

alter table public.site_config enable row level security;
alter table public.site_abas enable row level security;
alter table public.site_itens enable row level security;

do $$
declare t text;
begin
  foreach t in array array['site_config','site_abas','site_itens'] loop
    execute format('drop policy if exists %1$s_ler on public.%1$s', t);
    execute format('create policy %1$s_ler on public.%1$s for select to authenticated using ((select public.is_membro()))', t);
    execute format('drop policy if exists %1$s_inserir on public.%1$s', t);
    execute format('create policy %1$s_inserir on public.%1$s for insert to authenticated with check ((select public.is_membro()))', t);
    execute format('drop policy if exists %1$s_editar on public.%1$s', t);
    execute format('create policy %1$s_editar on public.%1$s for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()))', t);
    execute format('drop policy if exists %1$s_apagar on public.%1$s', t);
    execute format('create policy %1$s_apagar on public.%1$s for delete to authenticated using ((select public.is_membro()))', t);
    execute format('grant select, insert, update, delete on public.%1$s to authenticated', t);
  end loop;
end $$;

-- Leitura pública da vitrine: só o que é ativo, sem custo nem dados internos.
create or replace function public.site_publico()
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'config', (select json_build_object('whatsapp', whatsapp, 'titulo', titulo, 'aviso', aviso) from site_config where id = 1),
    'abas', coalesce((select json_agg(json_build_object('id', a.id, 'nome', a.nome) order by a.ordem, a.nome)
                      from site_abas a where a.ativo), '[]'::json),
    'itens', coalesce((select json_agg(json_build_object(
        'id', i.id, 'aba_id', i.aba_id, 'nome', i.nome, 'descricao', i.descricao,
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

-- Fotos do site (público para ler; só membros enviam/trocam/apagam)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 5242880, array['image/png','image/webp','image/jpeg'])
on conflict (id) do nothing;
drop policy if exists site_fotos_enviar on storage.objects;
create policy site_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'site' and (select public.is_membro()));
drop policy if exists site_fotos_trocar on storage.objects;
create policy site_fotos_trocar on storage.objects for update to authenticated
  using (bucket_id = 'site' and (select public.is_membro()));
drop policy if exists site_fotos_apagar on storage.objects;
create policy site_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'site' and (select public.is_membro()));
drop policy if exists site_fotos_ver on storage.objects;
create policy site_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'site' and (select public.is_membro()));
