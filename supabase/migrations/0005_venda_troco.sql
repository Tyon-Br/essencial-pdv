-- Pagamento em dinheiro: guarda o valor recebido e o troco da venda,
-- para o cupom reenviado pelo histórico sair igual ao original.
alter table public.vendas add column if not exists valor_recebido numeric(12,2);
alter table public.vendas add column if not exists troco numeric(12,2);

create or replace function public.registrar_recebido(p_venda_id uuid, p_recebido numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.vendas%rowtype;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  select * into v from public.vendas where id = p_venda_id for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v.forma_pagamento <> 'dinheiro' then raise exception 'A venda não foi paga em dinheiro'; end if;
  if v.valor_recebido is not null then raise exception 'O valor recebido desta venda já foi registrado'; end if;
  if coalesce(p_recebido, 0) < v.total then raise exception 'O valor recebido é menor que o total'; end if;
  update public.vendas set valor_recebido = round(p_recebido, 2), troco = round(p_recebido - v.total, 2) where id = v.id;
  return jsonb_build_object('valor_recebido', round(p_recebido, 2), 'troco', round(p_recebido - v.total, 2));
end $$;

revoke execute on function public.registrar_recebido(uuid, numeric) from public, anon;
grant execute on function public.registrar_recebido(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';
