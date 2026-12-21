-- Despesas avulsas (ex.: anúncio), descontadas da sobra do dia no fechamento do mês.
create table if not exists public.despesas (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  data date not null default (now() at time zone 'America/Sao_Paulo')::date,
  valor numeric(12,2) not null check (valor > 0),
  descricao text not null,
  usuario_email text default (auth.jwt() ->> 'email')
);
create index if not exists despesas_data_idx on public.despesas (data);
alter table public.despesas enable row level security;
drop policy if exists despesas_ler on public.despesas;
create policy despesas_ler on public.despesas for select to authenticated using ((select public.is_membro()));
drop policy if exists despesas_inserir on public.despesas;
create policy despesas_inserir on public.despesas for insert to authenticated with check ((select public.is_membro()));
drop policy if exists despesas_apagar on public.despesas;
create policy despesas_apagar on public.despesas for delete to authenticated using ((select public.is_membro()));
grant select, insert, delete on public.despesas to authenticated;
