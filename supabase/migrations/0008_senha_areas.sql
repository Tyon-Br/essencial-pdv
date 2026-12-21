-- Senha para liberar as áreas do PDV além da tela de venda.
-- Guardada só como hash (bcrypt); ninguém lê a tabela direto, só pelas funções.
create table if not exists public.pdv_senha (
  id smallint primary key default 1 check (id = 1),
  hash text not null,
  atualizado_em timestamptz not null default now(),
  atualizado_por text default (auth.jwt() ->> 'email')
);
alter table public.pdv_senha enable row level security;
revoke all on public.pdv_senha from anon, authenticated;

create or replace function public.senha_definida()
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  return exists (select 1 from public.pdv_senha);
end $$;

create or replace function public.conferir_senha(p_senha text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_hash text;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  select hash into v_hash from public.pdv_senha where id = 1;
  if v_hash is null then return false; end if;
  return extensions.crypt(coalesce(p_senha, ''), v_hash) = v_hash;
end $$;

create or replace function public.definir_senha(p_atual text, p_nova text)
returns void language plpgsql security definer set search_path = public as $$
declare v_hash text;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if length(coalesce(p_nova, '')) < 4 then raise exception 'A senha precisa ter pelo menos 4 caracteres'; end if;
  select hash into v_hash from public.pdv_senha where id = 1;
  if v_hash is not null and extensions.crypt(coalesce(p_atual, ''), v_hash) <> v_hash then
    raise exception 'Senha atual incorreta';
  end if;
  insert into public.pdv_senha (id, hash, atualizado_em, atualizado_por)
  values (1, extensions.crypt(p_nova, extensions.gen_salt('bf')), now(), auth.jwt() ->> 'email')
  on conflict (id) do update set hash = excluded.hash, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
end $$;

revoke execute on function public.senha_definida() from public, anon;
revoke execute on function public.conferir_senha(text) from public, anon;
revoke execute on function public.definir_senha(text, text) from public, anon;
grant execute on function public.senha_definida() to authenticated;
grant execute on function public.conferir_senha(text) to authenticated;
grant execute on function public.definir_senha(text, text) to authenticated;
