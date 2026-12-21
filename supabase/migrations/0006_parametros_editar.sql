-- Permite que membros editem, pelo PDV, o fixo do mês, os dias de venda e a meta do caixa.
drop policy if exists parametros_editar_fechamento on public.parametros;
create policy parametros_editar_fechamento on public.parametros
  for update to authenticated
  using ((select public.is_membro()) and chave in ('fixo_mensal', 'dias_venda_mes', 'meta_caixa'))
  with check ((select public.is_membro()) and chave in ('fixo_mensal', 'dias_venda_mes', 'meta_caixa') and valor >= 0);
