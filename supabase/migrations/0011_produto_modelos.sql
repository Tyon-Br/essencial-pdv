-- Produto com vários modelos/tons (pedido do dono, 29/12).
-- Cada linha de produtos continua sendo o item vendido (agora um "modelo", com foto, estoque e código próprios).
-- produto_grupos junta os modelos de um mesmo produto (ex.: Brinco R$ 9,90). Nada muda no histórico de vendas.
create table if not exists public.produto_grupos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  criado_em timestamptz not null default now()
);
alter table public.produtos add column if not exists grupo_id uuid references public.produto_grupos(id) on delete set null;
alter table public.produtos add column if not exists modelo text;
create index if not exists produtos_grupo_idx on public.produtos (grupo_id);

alter table public.produto_grupos enable row level security;
drop policy if exists produto_grupos_ler on public.produto_grupos;
create policy produto_grupos_ler on public.produto_grupos for select to authenticated using ((select public.is_membro()));
drop policy if exists produto_grupos_inserir on public.produto_grupos;
create policy produto_grupos_inserir on public.produto_grupos for insert to authenticated with check ((select public.is_membro()));
drop policy if exists produto_grupos_editar on public.produto_grupos;
create policy produto_grupos_editar on public.produto_grupos for update to authenticated using ((select public.is_membro())) with check ((select public.is_membro()));
drop policy if exists produto_grupos_apagar on public.produto_grupos;
create policy produto_grupos_apagar on public.produto_grupos for delete to authenticated using ((select public.is_membro()));
grant select, insert, update, delete on public.produto_grupos to authenticated;
