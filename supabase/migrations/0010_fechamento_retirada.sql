-- Ao fechar o caixa, lança sozinho a retirada do que passa do troco fixo (pedido do dono, 24/12).
-- O fechamento guarda o esperado antes da retirada, para conferir com o dinheiro contado.
create or replace function public.fechar_caixa(p_data date, p_dinheiro_contado numeric default null, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_resumo jsonb;
  v_retirar numeric;
  v_fundo numeric;
begin
  if not public.is_membro() then raise exception 'Sem permissão'; end if;
  if exists (select 1 from public.caixa_fechamentos where data = p_data) then
    raise exception 'O caixa deste dia já foi fechado';
  end if;
  v_resumo := public.resumo_caixa(p_data);
  insert into public.caixa_fechamentos (data, qtd_vendas, total, por_forma, dinheiro_contado, observacao, dinheiro_esperado)
  values (p_data, (v_resumo ->> 'qtd_vendas')::int, (v_resumo ->> 'total')::numeric, v_resumo -> 'por_forma',
          p_dinheiro_contado, p_observacao, (v_resumo ->> 'dinheiro_esperado')::numeric);
  v_retirar := coalesce((v_resumo ->> 'retirar')::numeric, 0);
  v_fundo := coalesce((v_resumo ->> 'fundo_troco')::numeric, 0);
  if v_retirar > 0 then
    insert into public.caixa_movimentos (data, tipo, valor, motivo)
    values (p_data, 'sangria', round(v_retirar, 2),
            'Retirada do fechamento (fica R$ ' || replace(to_char(v_fundo, 'FM999990.00'), '.', ',') || ' de troco)');
  end if;
  return public.resumo_caixa(p_data);
end $$;
